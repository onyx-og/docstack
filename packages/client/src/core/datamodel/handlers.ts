import { defineHandler, Document, Handler } from "@docstack/shared";
import type ClientStack from "../stack.js";

/**
 * The engine's own handlers, compiled.
 *
 * These three used to be JavaScript *strings* in the system datamodel: two `run` triggers
 * on `~User` and the `content` of the `~Job` the second one calls. Which meant password
 * authentication was implemented as replicated source, and every DocStack application
 * evaluated at least three strings before it could log anybody in.
 *
 * Two things that cost, beyond the obvious one:
 *
 * - `ports.md` §5.2's claim - that an application which installs no runtime plugin
 *   *cannot* execute end-user code - was unreachable. A stack opened with no evaluator
 *   failed while the system patches applied.
 * - And a sandbox would have been pointless. §5.5: a sandbox that must keep the engine's
 *   own bodies working has to expose `cryptoEngine`, `db.get` and the job engine to
 *   **every** body, which is most of what a sandbox exists to withhold. Compiling these
 *   is what lets the facade be small.
 *
 * They are compiled handlers like any other (`proposal.md` §13) and resolve the same way,
 * with one difference: the engine registers them itself, and `docstack.` is reserved so an
 * application cannot replace the function that derives key material. An application that
 * wants different authentication registers its own `~AuthModule` pointing at its own job,
 * which is the indirection that was always there.
 */

/** The reserved prefix for the engine's own handler names. */
export const SYSTEM_HANDLER_PREFIX = "docstack.";

/**
 * Gives a `~User` document a key-derivation salt if it has none.
 *
 * Was `~User`'s `ensure-salt` trigger. A salt is per user and per device-independent: it
 * has to be stored beside the user, not derived, or two devices would wrap the document
 * key under different material.
 */
export const ensureSalt = defineHandler("docstack.ensureSalt", {
    kind: "trigger",
    run: (doc: Document, ctx) => {
        if ((doc as any).keyDerivationSalt) return doc;
        const stack = ctx.stack as unknown as ClientStack;
        return { ...doc, keyDerivationSalt: stack.cryptoEngine.generateRandomString(32) };
    },
});

/**
 * Wraps the stack's document key under key material derived from the user's password.
 *
 * Was `~User`'s `auto-wrap-document-key` trigger. The shape is unchanged, deliberately:
 * it recalculates only when the password or the salt actually changed, because deriving
 * key material is PBKDF2 over 120k iterations and a `~User` write is not rare.
 *
 * The derivation itself stays behind `~AuthModule.jobId`, so an application can still
 * supply its own. What changed is that the default job is now compiled too
 * ({@link classicAuth}).
 */
export const autoWrapDocumentKey = defineHandler("docstack.autoWrapDocumentKey", {
    kind: "trigger",
    run: async (doc: Document, ctx) => {
        const user = doc as any;
        const stack = ctx.stack as unknown as ClientStack;
        if (!user.password || !user.keyDerivationSalt || !stack.cryptoEngine.getDocumentKey()) {
            return doc;
        }

        // An unchanged password over an unchanged salt keeps the wrapped key it already
        // has. Carried over verbatim from the string body, including its silence on a
        // read that fails: a user document that is not there yet is the create case.
        if (user._id) {
            const current: any = await stack.db.get(user._id).catch(() => null);
            if (current
                && current.password === user.password
                && current.keyDerivationSalt === user.keyDerivationSalt
                && current.wrappedDocumentKey) {
                return user.wrappedDocumentKey
                    ? doc
                    : { ...doc, wrappedDocumentKey: current.wrappedDocumentKey };
            }
        }

        const authModuleId = user.authMethod || "AuthMod-Classic";
        const authModule: any = await stack.db.get(authModuleId);
        const run: any = await stack.jobEngine.executeJob(authModule.jobId, {
            password: user.password,
            salt: user.keyDerivationSalt,
            keyDerivationSalt: user.keyDerivationSalt,
        });
        const derivedKey = run?.finalMetadata?.derivedKey ?? run?.initialMetadata?.derivedKey;
        // Checked, where the string body read it straight through. A failed run is
        // *returned* by `executeJob`, not thrown, so an auth job that failed used to
        // arrive here as `undefined` and fail inside `wrapDocumentKey` with
        // "Cannot read properties of undefined (reading 'length')" - a crypto error for
        // an authentication fault (`ports.md` §5.4).
        if (typeof derivedKey !== "string" || !derivedKey) {
            throw new Error(
                `Authentication job '${authModule.jobId}' derived no key material for user ` +
                `'${user.username ?? user._id}'` +
                (run?.status ? ` (run ${run.status}${run.errorMessage ? `: ${run.errorMessage}` : ""})` : "") +
                ". The document key cannot be wrapped without it."
            );
        }
        const wrappedDocumentKey = await stack.cryptoEngine.wrapDocumentKey(
            stack.cryptoEngine.getDocumentKey(), derivedKey
        );
        return { ...doc, wrappedDocumentKey };
    },
});

/**
 * Hex-encodes a buffer.
 *
 * @param buffer - The bytes.
 * @returns Lower-case hex.
 */
const toHex = (buffer: ArrayBuffer): string =>
    Array.from(new Uint8Array(buffer)).map(b => b.toString(16).padStart(2, "0")).join("");

/**
 * Derives key material from a password and a salt, with PBKDF2.
 *
 * @param password - The user's password.
 * @param salt - The user's stored `keyDerivationSalt`.
 * @param iterations - PBKDF2 iterations. The default is the value the string body used,
 * and changing it would invalidate every wrapped document key in existence.
 * @param length - Output length in bytes.
 * @returns The derived material, hex-encoded.
 * @throws If WebCrypto is unavailable.
 */
const deriveKeyMaterial = async (
    password: string, salt: string, iterations = 120000, length = 32
): Promise<string> => {
    if (!globalThis.crypto || !globalThis.crypto.subtle) {
        throw new Error("WebCrypto unavailable for key derivation");
    }
    const encoder = new TextEncoder();
    const keyMaterial = await globalThis.crypto.subtle.importKey(
        "raw", encoder.encode(String(password)), { name: "PBKDF2" }, false, ["deriveBits"]
    );
    const derived = await globalThis.crypto.subtle.deriveBits(
        { name: "PBKDF2", salt: encoder.encode(String(salt)), iterations, hash: "SHA-256" },
        keyMaterial,
        length * 8
    );
    return toHex(derived);
};

/**
 * The default authentication job: password plus salt to key material.
 *
 * Was `Job-Auth-Classic`'s `content`. `requiresKey: false` because it derives material
 * *from* a password and touches no encrypted attribute - it is what produces the key the
 * rest of the crypto engine needs, so it cannot require it.
 *
 * The parameters and the returned `metadata` shape are what the string body used, because
 * `~AuthModule` indirection means an application may already have its own job answering
 * the same contract.
 */
export const classicAuth = defineHandler("docstack.classicAuth", {
    kind: "job",
    requiresKey: false,
    execute: async (_stack, params) => {
        const password = (params?.password as string) ?? "";
        const salt = (params?.salt as string) ?? (params?.keyDerivationSalt as string) ?? "";
        if (!password) throw new Error("Password is required for key derivation");
        if (!salt) throw new Error("Salt is required for key derivation");
        return { metadata: { derivedKey: await deriveKeyMaterial(password, salt), derivedAt: Date.now() } };
    },
});

/**
 * Every handler the engine registers itself, by name.
 *
 * Merged under an application's own at open, and the `docstack.` prefix is refused to an
 * application, so none of these can be replaced by one.
 */
export const SYSTEM_HANDLERS: Readonly<Record<string, Handler>> = Object.freeze({
    [ensureSalt.name]: ensureSalt,
    [autoWrapDocumentKey.name]: autoWrapDocumentKey,
    [classicAuth.name]: classicAuth,
});
