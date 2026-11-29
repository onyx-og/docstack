import { test as it, expect } from './fixtures';

const describe = it.describe;

it.setTimeout(180_000);

/**
 * The runtime handler seam (`ports.md` §5.2).
 *
 * A runtime handler is source that arrived as data: an end user's trigger, an
 * admin-defined `~Job`, a patch job's `content`. Resolving one means evaluating a string,
 * and that is now the only thing the engine hands off. Everything around it stays put -
 * which handler runs, in what order, against what document, inside which transaction, and
 * what a fault does to the write.
 *
 * Three sites used to call `new Function` themselves: `Trigger`, the patch-job runner and
 * the `~Job` engine. All three now ask the stack for its evaluator, so a build either has
 * one or does not, and "can this application execute code that was not in it?" is a
 * question about what it installed rather than about what the engine does.
 *
 * What this is *not* is a sandbox. The evaluator the engine ships with is the same
 * `new Function` in the same realm, and it says so (`sandboxed: false`). The point of the
 * seam is that a sandboxed one can replace it without the engine changing.
 */
describe("the runtime evaluator", () => {
    /** A hash a `~Job` document needs, computed the way the engine computes it. */
    const HASH_FN = `
        const hashContent = async (content) => {
            const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
            return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
        };
    `;

    it("is the in-process one by default, and says it is not a sandbox", async ({ useDocStack }) => {
        const result = await useDocStack({
            name: "runtime-default",
            username: "rt-user1",
            password: "rt-pass1",
            evaluate: async ({ stack }) => {
                const evaluator = (stack as any).getRuntimeEvaluator();
                return { name: evaluator?.name, sandboxed: evaluator?.sandboxed };
            },
        });

        expect(result.name).toContain("in-process");
        // Declared, not implied. A body here runs with the application's own authority,
        // and class documents replicate.
        expect(result.sandboxed).toBe(false);
    });

    it("is what actually evaluates a trigger body - a replacement sees the source and decides the result", async ({ docStackPage }) => {
        const result = await docStackPage.evaluate(async () => {
            const { DocStack } = (window as any).docstack;
            const docStack = new DocStack();
            const name = `runtime-custom-${Date.now()}`;

            // A deliberately unfaithful evaluator: it ignores the body entirely and
            // stamps its own value. If the engine were still evaluating the string
            // itself, the body's `label` would win and this test would fail.
            const seen: any[] = [];
            const stack = await docStack.addStack({
                name, documentKey: "0".repeat(64),
                runtime: {
                    name: "test-double",
                    sandboxed: true,
                    evaluateTrigger: async (input: any) => {
                        // Records every trigger, system ones included: `~User` carries two
                        // of its own, and `authenticate` fires them. Filtered below.
                        seen.push({
                            source: input.source,
                            trigger: input.trigger,
                            hasStack: input.stack !== undefined,
                            hasClass: input.classObj !== undefined,
                            documentTitle: input.document?.title,
                        });
                        return { ...input.document, label: "from the evaluator" };
                    },
                    evaluateJob: async () => undefined,
                },
                patches: [{
                    _id: "rt-1.0.0", "~class": "patch", target: "app", version: "1.0.0",
                    changelog: "a class with a runtime trigger",
                    docs: [{
                        _id: "Noted", "~class": "class", active: true, name: "Noted", description: "d",
                        schema: {
                            title: { name: "title", type: "string", config: { mandatory: true } },
                            label: { name: "label", type: "string", config: {} },
                        },
                        triggers: [{
                            name: "stamp", order: "before",
                            run: "document.label = 'from the body'; return document;",
                        }],
                    }],
                }],
            });
            await stack.authenticate({ username: "system", password: "system" });

            const written: any = await (await stack.getClass("Noted"))!.addCard({ title: "t" });
            await docStack.removeStack(name, { destroy: true });
            return {
                written: written?.label,
                seen: seen.filter(entry => entry.trigger.name === "stamp"),
                systemTriggersSeen: seen
                    .filter(entry => entry.trigger.name !== "stamp")
                    .map(entry => entry.trigger.name),
            };
        });

        // The replacement decided the outcome, so the seam is real rather than decorative.
        expect(result.written).toBe("from the evaluator");

        // And it was handed what it needs: the body, which trigger this is, and the live
        // context today's bodies expect. Exactly once for one write.
        expect(result.seen.length).toBe(1);
        expect(result.seen[0].source).toContain("from the body");
        expect(result.seen[0].trigger).toEqual({ name: "stamp", order: "before", className: "Noted" });
        expect(result.seen[0].documentTitle).toBe("t");
        expect(result.seen[0].hasStack).toBe(true);
        expect(result.seen[0].hasClass).toBe(true);

        // And nothing else came through. `authenticate` fires the engine's own two
        // `~User` triggers, which used to arrive here as bodies; they are compiled
        // handlers since `~sys-0.0.20`, so an evaluator now sees application bodies only.
        expect(result.systemTriggersSeen).toEqual([]);
    });

    it("can be removed outright: a stack opens, and authenticates, evaluating nothing", async ({ docStackPage }) => {
        const result = await docStackPage.evaluate(async () => {
            const { DocStack } = (window as any).docstack;
            const docStack = new DocStack();
            const name = `runtime-none-${Date.now()}`;

            // `ports.md` §5.2's claim, now reachable: an application that installs no
            // evaluator cannot execute code that arrived as data - and still works. Until
            // the engine's own three bodies were compiled (`~sys-0.0.20`) this open failed
            // while the system patches applied, because password authentication *was*
            // replicated JavaScript.
            const stack = await docStack.addStack({
                name, documentKey: "0".repeat(64), runtime: null,
            });
            const evaluator = (stack as any).getRuntimeEvaluator();

            // Authentication is the hard part: `~User` has two triggers and the second
            // runs the job that derives key material. All three are compiled now.
            await stack.authenticate({ username: "system", password: "system" });
            const userClass = await stack.getClassModel("~User");
            const groupModel = await stack.getClassModel("~Group");
            await stack.createDoc("Group-Rt", "~Group", groupModel?.schema ?? {}, {
                _id: "Group-Rt", "~class": "~Group", name: "Rt",
            } as any);
            await stack.createDoc("user-rt", "~User", userClass?.schema ?? {}, {
                _id: "user-rt", "~class": "~User", username: "rt-user", password: "rt-pass",
                groupId: ["Group-Rt"], authMethod: "AuthMod-Classic",
            } as any);
            const user: any = await stack.db.get("user-rt");

            // And a runtime body still refuses, which is the other half of the claim.
            let refusal: any = null;
            try {
                await stack.applyPatch({
                    "~class": "patch", version: "9.0.0", target: "app", changelog: "a runtime trigger",
                    docs: [{
                        _id: "Bodied", "~class": "class", active: true, name: "Bodied", description: "d",
                        schema: { title: { name: "title", type: "string", config: { mandatory: true } } },
                        triggers: [{ name: "stamp", order: "before", run: "return document;" }],
                    }],
                } as any);
                await (await stack.getClass("Bodied"))!.addCard({ title: "t" });
            } catch (error: any) {
                refusal = { name: error?.name, message: String(error?.message ?? error) };
            }

            await docStack.removeStack(name, { destroy: true });
            return {
                opened: true,
                evaluator,
                triggerNames: (userClass?.triggers ?? []).map((t: any) => t.name),
                triggerHandlers: (userClass?.triggers ?? []).map((t: any) => t.handler),
                triggerBodies: (userClass?.triggers ?? []).map((t: any) => t.run ?? null),
                saltLength: typeof user?.keyDerivationSalt === "string" ? user.keyDerivationSalt.length : 0,
                wrapped: typeof user?.wrappedDocumentKey === "string" && user.wrappedDocumentKey.length > 0,
                refusal,
            };
        });

        // It opened with no evaluator at all.
        expect(result.opened).toBe(true);
        expect(result.evaluator).toBe(null);

        // The engine's own triggers are references now, with no bodies left in the
        // document that replicates.
        expect(result.triggerNames).toEqual(["ensure-salt", "auto-wrap-document-key"]);
        expect(result.triggerHandlers).toEqual(["docstack.ensureSalt", "docstack.autoWrapDocumentKey"]);
        expect(result.triggerBodies).toEqual([null, null]);

        // Both of them ran: a salt was generated, and the document key was wrapped under
        // material the compiled auth job derived. 32 bytes, hex-encoded.
        expect(result.saltLength).toBe(64);
        expect(result.wrapped).toBe(true);

        // A body that arrived as data is still refused, which is the point.
        expect(result.refusal?.name).toBe("RuntimeHandlerUnavailableError");
        expect(result.refusal?.message).toContain("No runtime evaluator is installed");
    });

    it("reserves its own handler namespace, so authentication cannot be replaced by naming it", async ({ docStackPage }) => {
        const result = await docStackPage.evaluate(async () => {
            const { DocStack, defineHandler } = (window as any).docstack;
            const docStack = new DocStack();
            let message: string | null = null;
            try {
                await docStack.addStack({
                    name: `runtime-claim-${Date.now()}`, documentKey: "0".repeat(64),
                    handlers: {
                        "docstack.classicAuth": defineHandler("docstack.classicAuth", {
                            kind: "job",
                            execute: async () => ({ metadata: { derivedKey: "0".repeat(64) } }),
                        }),
                    },
                });
            } catch (error: any) {
                message = String(error?.message ?? error);
            }
            return { message };
        });

        // Deriving key material is not something an application should be able to take
        // over by naming a handler. One that wants different authentication registers its
        // own `~AuthModule` pointing at its own job - the indirection that always existed.
        expect(result.message).toContain("docstack.classicAuth");
        expect(result.message).toContain("reserved");
    });

    it("can be wrapped to allow some bodies and refuse the rest, which works today", async ({ docStackPage }) => {
        const result = await docStackPage.evaluate(async () => {
            const { DocStack, functionEvaluator, RuntimeHandlerUnavailableError, defineHandler } =
                (window as any).docstack;
            const docStack = new DocStack();
            const name = `runtime-policy-${Date.now()}`;

            // The policy a host can apply right now: allow the bodies the engine itself
            // ships, refuse the trigger bodies that arrived as application or user data.
            // Not a sandbox - the allowed bodies still run with full authority - but it
            // does close the path by which a replicated class document gets to execute.
            //
            // The allow-list is by name, and it has to include the engine's own: `~User`
            // carries two `run` triggers, the second of which runs the `~Job` that derives
            // key material for password auth. Jobs are delegated wholesale here for that
            // reason - refusing them refuses authentication.
            const SYSTEM_TRIGGERS = ["ensure-salt", "auto-wrap-document-key"];
            const policy = {
                name: "system-triggers-only",
                sandboxed: false,
                evaluateTrigger: async (input: any) => {
                    if (!SYSTEM_TRIGGERS.includes(input.trigger.name)) {
                        throw new RuntimeHandlerUnavailableError(
                            "trigger", input.trigger.name, `class '${input.trigger.className}'`
                        );
                    }
                    return await functionEvaluator.evaluateTrigger(input);
                },
                evaluateJob: async (input: any) => await functionEvaluator.evaluateJob(input),
            };

            // A compiled handler, which must be untouched by any of this: it is a function
            // this build registered, so resolving it evaluates nothing.
            const compiled = defineHandler("test.compiledStamp", {
                kind: "trigger",
                run: (doc: any) => ({ ...doc, label: "compiled" }),
            });

            const classDoc = (id: string, triggers: any[]) => ({
                _id: id, "~class": "class", active: true, name: id, description: "d",
                schema: {
                    title: { name: "title", type: "string", config: { mandatory: true } },
                    label: { name: "label", type: "string", config: {} },
                },
                triggers,
            });

            const stack = await docStack.addStack({
                name, documentKey: "0".repeat(64),
                runtime: policy,
                handlers: { "test.compiledStamp": compiled },
                patches: [{
                    _id: "rt-1.0.0", "~class": "patch", target: "app", version: "1.0.0",
                    changelog: "one runtime trigger, one compiled",
                    docs: [
                        classDoc("Runtime", [{
                            name: "stamp", order: "before",
                            run: "document.label = 'body'; return document;",
                        }]),
                        classDoc("Compiled", [
                            { name: "stamp", order: "before", handler: "test.compiledStamp" },
                        ]),
                    ],
                }],
            });
            // The stack opened, which means the policy let the system triggers through.
            await stack.authenticate({ username: "system", password: "system" });

            // 1. A write needing the refused body is refused, not applied without it.
            let triggerRefusal: any = null;
            try {
                await (await stack.getClass("Runtime"))!.addCard({ title: "t" });
            } catch (error: any) {
                triggerRefusal = { name: error?.name, message: String(error?.message ?? error) };
            }
            const runtimeDocs = (await (await stack.getClass("Runtime"))!.getCards()).length;

            // 2. The compiled handler is unaffected.
            const compiledWrite: any = await (await stack.getClass("Compiled"))!.addCard({ title: "t" });

            await docStack.removeStack(name, { destroy: true });
            return {
                opened: true,
                triggerRefusal,
                runtimeDocs,
                compiledLabel: compiledWrite?.label,
            };
        });

        // Opening worked, so wrapping is a usable shape rather than a thought experiment.
        expect(result.opened).toBe(true);

        // A typed error, because "this host will not run that body" is a condition an
        // application may want to catch, and it is not the body failing.
        expect(result.triggerRefusal?.name).toBe("RuntimeHandlerUnavailableError");
        expect(result.triggerRefusal?.message).toContain("stamp");
        // Refused, never applied without its trigger: two devices deriving different data
        // from one write is what that rule prevents (`ports.md` §5.3 rule 1).
        expect(result.runtimeDocs).toBe(0);

        // And the compiled handler ran. Nothing about refusing runtime bodies reaches it,
        // which is the whole reason the compiled layer exists.
        expect(result.compiledLabel).toBe("compiled");
    });
});
