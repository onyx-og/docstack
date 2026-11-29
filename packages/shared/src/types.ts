import type { Handler } from "./utils/stack/model/handlers.js";
import Domain from "./utils/stack/domain.js";
import Stack from "./utils/stack/index.js";
import type Class from "./utils/stack/class/index.js";
import Trigger from "./utils/stack/trigger.js";

export type JobStatus = "PENDING" | "RUNNING" | "SUCCESS" | "FAILURE" | "CANCELED" | "SKIPPED";
export type JobTriggerType = "manual" | "scheduled" | "event";
export type JobType = "system" | "user";
export type JobWorkerPlatform = "client" | "server" | "hybrid";


export const ATTRIBUTE_TYPES = ["string", "decimal", "integer", "foreign_key", "date", "enum", "reference", "object", "boolean"];

export type AttributeTypeConfig = {
    isArray?: boolean,
    primaryKey?: boolean,
    mandatory?: boolean,
    encrypted?: boolean,
    defaultValue?: any,
    [key: string]: any
}
export type AttributeTypeDecimal = {
    type: "decimal",
    name: string,
    config: {max?: number, min?: number, precision?: number, defaultValue?: number} & AttributeTypeConfig
}
export type AttributeTypeInteger = {
    type: "integer",
    name: string,
    config: {max?: number, min?: number, defaultValue?: number} & AttributeTypeConfig
}
export type AttributeTypeString = {
    type: "string",
    name: string,
    config: {maxLength?: number, defaultValue?: string} & AttributeTypeConfig
}

export type AttributeTypeDate = {
    type: "date",
    name: string,
    config: {
        /**
         * `"date"` for a date-only value (`YYYY-MM-DD`); a full ISO-8601 UTC timestamp
         * otherwise.
         */
        format?: "date" | "datetime",
        /** ISO-8601 string, matching {@link format}. */
        defaultValue?: string,
        /** ISO-8601 string. Compared as an instant, not as text. */
        max?: string,
        /** ISO-8601 string. Compared as an instant, not as text. */
        min?: string
    } & AttributeTypeConfig
}

/**
 * @deprecated Misspelling kept so existing imports keep resolving. Use
 * {@link AttributeTypeDate}.
 */
export type AttribruteTypeDate = AttributeTypeDate;

export type AttributeTypeBoolean = {
    type: "boolean",
    name: string,
    config: {defaultValue?: boolean} & AttributeTypeConfig
}
export type AttributeTypeForeignKey = {
    type: "foreign_key",
    name: string,
    config: {targetClass?: string} & AttributeTypeConfig
}
export type AttributeTypeObject = {
    type: "object",
    name: string,
    config: {} & AttributeTypeConfig
}
export type AttributeTypeEnum = {
    type: "enum",
    name: string,
    config: {
        values: {
            /**
             * Strings only. `z.enum`, which validates this attribute, accepts nothing
             * else: given a number it builds without complaint and then rejects every
             * input, so a numeric enum never accepted a value. Narrowed to what the
             * validator always enforced.
             */
            value: string
        }[],
        type?: AttributeType["type"]
    } & AttributeTypeConfig
}
export type AttributeTypeReference = {
    type: "reference",
    name: string,
    config: {
        domain: string,
    } & AttributeTypeConfig
}
export type AttributeType =
    AttributeTypeString | AttributeTypeInteger | AttributeTypeDate |
    AttributeTypeDecimal | AttributeTypeBoolean | AttributeTypeForeignKey |
    AttributeTypeObject | AttributeTypeEnum | AttributeTypeReference;
export type AttributeModel = {
    name: string,
    description?: string,
    config: AttributeType["config"],
    type: AttributeType["type"] 
}

export interface ClassModel extends Document {
    "~class": "class" | "~self",
    name: string,
    description?: string,
    parentClass?: string,
    /**
     * Documents of this class describe *this run of this client* rather than the stack's
     * data.
     *
     * Two consequences, both structural rather than conventional: they are emptied when
     * the stack next opens, and they never replicate. Declared once on the class instead
     * of being a shape the sync filter has to recognise document by document - which is
     * what the client's own log records needed before, and what any other kind of derived
     * local state would have needed again. See ADR-0028.
     */
    ephemeral?: boolean,
    /**
     * Documents of this class are stored as given.
     *
     * No schema, so no validation, no triggers, no relation checks and no field
     * encryption - the authoring path is skipped entirely, which is what makes such a
     * write cost what a plain PouchDB write costs. The point is somewhere to put
     * documents whose shape is not known in advance, which is what a document database is
     * for; a class that wants guarantees simply does not set this.
     *
     * Reads are unaffected: the query engine keys on `~class` and the class model's name,
     * never on its attributes, so a simple class is queried like any other. See ADR-0028.
     */
    simple?: boolean,
    /**
     * The tenant spaces this class belongs to.
     *
     * A tenant is a stack (ADR-0030): declaring `tenants: ["workspace"]` says documents
     * of this class live in the workspace tenant's stack, and a replication channel
     * entitled to that tenant may carry them. A static list on purpose, so partitioning
     * and channel scopes are derivable before any data exists; dynamic tenant spaces are
     * dynamic stacks, not resolver-valued declarations. A class with no declaration is
     * tenant-neutral - it follows its stack, and single-tenant consumers pay nothing.
     */
    tenants?: string[],
    /**
     * The access scope documents of this class default into (spec 02 §2.2).
     *
     * Applied at write time when a document states no `~scope` of its own; the
     * document's own label always wins. The scope decides *under which key* the
     * class's `encrypted: true` attributes seal - the schema still decides
     * *what* encrypts. A class with neither declaration follows the legacy
     * document key. See ADR-0045.
     */
    defaultScope?: string,
    _rev?: string | undefined;
    schema: {[name: string]: AttributeModel};
    triggers: TriggerModel[];
}

export interface DomainModel extends Document {
    "~class": "domain" | "~self",
    name: string,
    relation: "1:1" | "1:N" | "N:1" | "N:N";
    sourceClass: string;
    targetClass: string;
    description?: string,
    _rev?: string | undefined;
}

export type DomainRelationParams = {
    sourceClass: string;
    targetClass: string;
    sourceId: string;
    targetId: string;
}

export interface DomainRelationValidation {
    params: DomainRelationParams;
    exists: boolean;
    relation?: RelationDocument | null;
}

type BaseDocumentFields = {
    "~createTimestamp"?: number; // [TODO] Error prone
    "~updateTimestamp"?: number | null;
    active?: boolean;
    [key: string]: any
}

/** Arbitrary structured context attached to a log line. */
export type LogFields = Record<string, unknown>;

/** Severity, most severe first. */
export type LogLevel = "error" | "warn" | "info" | "debug";

/**
 * The logging surface DocStack uses.
 *
 * Declared here, structurally, rather than taken from a logging library. It used to be
 * winston's `Logger`, which made every consumer of a browser package configure Node
 * polyfills - `fs`, `http`, `zlib` and the rest - for a type. Anything with these five
 * methods satisfies it, so an application can supply its own.
 */
export interface Logger {
    /** Returns a logger that adds `fields` to everything it writes, cumulatively. */
    child(fields: LogFields): Logger;
    error(message: string, fields?: unknown): void;
    warn(message: string, fields?: unknown): void;
    info(message: string, fields?: unknown): void;
    debug(message: string, fields?: unknown): void;
}

/**
 * A document's identity, declared here rather than taken from `PouchDB.Core`.
 *
 * Structurally identical to what it replaces - `PouchDB.Core.Document<T>` is
 * `T & { _id: string }` and `RevisionId` is `string` - but **independent of the ambient
 * `PouchDB` namespace**, which is the whole point. That namespace comes from
 * `@types/pouchdb` and is only in a consumer's program if the consumer includes it. A
 * project that sets `compilerOptions.types` does not, and the Vite React template sets it
 * to `["vite/client"]`; so does any project listing its own types. In such a program every
 * type declared through the namespace resolves to `any`, `skipLibCheck` hides the cause,
 * and `InferDoc` - an intersection with `Document` - becomes `any` as well. The typed
 * model would then typecheck everything and promise nothing, which is worse than being
 * untyped, because it reads as a guarantee.
 *
 * So the types a model touches stand alone. Engine-facing signatures still use the
 * namespace (a `PouchDB.Plugin` has no local equivalent worth writing), and
 * `@types/pouchdb` is a dependency of this package so those at least resolve in a
 * consumer that does not restrict `types`.
 */
type IdMeta = { _id: string };

/** A stored document's revision. See {@link IdMeta} for why this is not `PouchDB.Core`. */
type RevisionMeta = { _rev?: string | undefined };

export type Document = {
    "~class": string;
    "~domain"?: never;
} & BaseDocumentFields & IdMeta

export type RelationDocument = {
    "~domain": string;
    "~class"?: never;
} & BaseDocumentFields & IdMeta

export interface SystemDoc {
    _id: string;
    appVersion: string;
    schemaVersion: string | undefined;
    dbInfo: PouchDB.Core.DatabaseInfo;
    startupTime: number;
}

// The idea is to make this patch object be processed
// storing the version of the patch and the documents contained in it
/**
 * A one-shot job carried by a patch (ADR-0044): `preApply` massages data so the
 * patch's model can validate, `postApply` backfills what needs the model landed.
 * Never persisted as a `~Job` - a migration is not a schedulable job, and
 * replicable executable content keeps its one existing surface.
 */
export type PatchJob = {
    name: string;

    /**
     * Job body, `~Job`-style: must define `execute(stack, params, job)`.
     *
     * The **runtime** half, evaluated from source. Optional since the compiled layer
     * landed: exactly one of `content` and `handler` may be set.
     */
    content?: string;

    /**
     * A **compiled** handler, by name: declared in code with `defineHandler` and
     * registered on the stack (`proposal.md` §13).
     *
     * A compiled job's `requiresKey` comes from its declaration when the patch does not
     * state one, so the lock barrier reads the same answer either way (ADR-0044).
     */
    handler?: string;

    params?: { [key: string]: any };
    /**
     * Whether the job needs the document key. Defaults to `true`: an undeclared
     * job defers while the stack is locked, which can cost latency but never
     * correctness. `false` opts into locked execution - the author's explicit
     * claim that the job touches no encrypted data (ADR-0044).
     */
    requiresKey?: boolean;
};

export interface Patch extends Document {
    "~class": "patch";
    target: string;
    version: string;
    changelog?: string;
    /**
     * The documents this patch carries, as authored. `_rev: "auto"` on one of them is the
     * engine's merge marker (ADR-0038); any other document is a fresh insert.
     */
    docs: ({ [key: string]: any } & IdMeta & RevisionMeta)[]
    /** Runs before this patch's docs stage, writes staged into the chain transaction (ADR-0044). */
    preApply?: PatchJob;
    /** Runs after the chain commit, in a second staged transaction, before the ledger arms (ADR-0044). */
    postApply?: PatchJob;
}

export interface SystemDoc {
    _id: string;
    appVersion: string;
    schemaVersion: string | undefined;
    dbInfo: PouchDB.Core.DatabaseInfo;
    startupTime: number;
}

export type StackOptions = {
    name?: string,
    plugins?: PouchDB.Plugin[],
    patches?: Patch[];
    /**
     * Who evaluates **runtime** handler bodies - a `run` string on a trigger, a
     * `content` string on a patch job (`ports.md` §5.2).
     *
     * Omitted, the engine uses its own in-process evaluator, which is today's behaviour
     * exactly: `new Function`, full application authority, no limits. `null` installs
     * none, and a runtime body then refuses rather than running - which is what an
     * application that must not execute code it did not ship passes.
     */
    runtime?: RuntimeEvaluator | null;
    /**
     * The compiled handlers this build registers, by name - `model.handlers` from
     * `defineModel` (`proposal.md` §13).
     *
     * A stored trigger or patch job naming a `handler` resolves against this. A name that
     * does not resolve fails when the stack opens rather than at the first write, so a
     * build missing a handler is a startup error and not a write that quietly skipped its
     * trigger (`ports.md` §5.3).
     */
    handlers?: Readonly<Record<string, Handler>>;
    credentials?: ClientCredentials;
    /**
     * Disable the client-side crypto engine for this stack. This flag is persisted on
     * first use and cannot be changed when reopening the same database.
     */
    disableCryptoEngine?: boolean;

    /**
     * The document encryption key, as a hex string, supplied by the application.
     *
     * DocStack never invents this key: one generated per session could not outlive it,
     * and a second device would generate a different one. Provision it from wherever the
     * application can hand the same value to every device of a user - typically its own
     * server - or let {@link ClientCredentials} recover it through the wrapped-key path.
     *
     * Omitting it opens the stack locked: readable, but refusing writes to any class
     * carrying encrypted attributes until `stack.unlock(key)` supplies one. See
     * ADR-0018.
     */
    documentKey?: string;

    /**
     * Most verbose level this stack's loggers emit, on console and into the stack's
     * own log sink alike. `"silent"` turns them off entirely - what a production
     * build wants. Omitted, the library defaults apply (console shows `warn` and
     * above, the sink records `info` and above).
     */
    logLevel?: "error" | "warn" | "info" | "debug" | "silent";

    /**
     * Enables named write transactions on this stack (`stack.beginTransaction()`,
     * `stack.commit(t)`, `stack.discardTransaction(t)`). Off by default. The flag
     * only unlocks the capability: direct writes stay immediate next to open
     * transactions, and staged writes live in memory until commit - a reload
     * discards them. See ADR-0039.
     */
    transactions?: boolean;

    /**
     * The consumer key contract for cryptographic access scopes (ADR-0045,
     * spec 02 §4). DocStack never runs the authority and never invents key
     * material: the application adopts the session's attribute key from its
     * own infrastructure (its server, a Drive grant, Firebase) and persists it
     * consumer-side, exactly as it provisions {@link documentKey} today.
     */
    accessKeys?: {
        /** The session's ABE attribute secret key, serialized (opaque blob from `@docstack/abe` keygen). */
        attributeKey?: string;
        /**
         * Called once at open when active scopes remain locked after the
         * supplied material was attempted. The consumer may fetch newer
         * material and return it - it is attempted immediately - or return
         * null to stay partially locked (later adoption goes through
         * `stack.unlockScopes(key)`).
         */
        requestAttributeKey?: (lockedScopes: string[]) => Promise<string | null>;
    };
} & PouchDB.Configuration.DatabaseConfiguration

export type StackConfig = ({
    connection?: string;
    plugins?: any[];
    /**
     * `"remote"` opens a thin stack against a DocStack server: `connection` is the
     * stack's URL (`https://host/s/<name>`), nothing is replicated, every read and
     * write runs on the host under a session. `"local"` (the default) opens the engine
     * on this device. See spec 03.
     */
    mode?: "local" | "remote";
    /** Remote mode: the bearer token, or a function returning it, sent with every request. */
    token?: string | (() => string | Promise<string>);
    /** Remote mode: extra headers on every request. */
    headers?: Record<string, string>;
    /** Remote mode: a `fetch` implementation; the global one by default. */
    fetch?: (input: string, init?: any) => Promise<any>;
} & StackOptions) | string | `db-${string}`;

export type CachedClass = Class & {
    ttl: number
}

export type CachedDomain = Domain & {
    ttl: number
}

export interface ClassModelPropagationStart {
    className: string;
}

export interface ClassModelPropagationComplete {
    className: string;
    success: boolean;
    message?: string;
}

// Interfaces for the Trigger's data model and hydrated function signature.
export interface TriggerModel {
    name: string;

    order: "before" | "after";

    /**
     * A **runtime** handler: JavaScript source, evaluated when the trigger fires.
     *
     * Resolved only where a runtime layer exists - which today's JS client effectively is
     * (`ports.md` §5.4). Exactly one of `handler`, `run` and `jobId` may be set.
     */
    run?: string;

    /** A `~Job` document to run, by id. */
    jobId?: string;

    /**
     * A **compiled** handler, by name: declared in code with `defineHandler` and
     * registered on the stack (`proposal.md` §13).
     *
     * Nothing is evaluated from a string for this one, so it works on a host with no
     * interpreter. An unregistered name fails when the stack opens, not at the first
     * write (`ports.md` §5.3).
     */
    handler?: string;
}

/**
 * The signature of the dynamically generated 'run' function.
 * It takes a document and returns the updated document.
 * It is now asynchronous by default.
 */
export type TriggerRunFunction = (document: Document, classObj?: Class, stack?: Stack, session?: StackSession) => Document | Promise<Document>;

/** What a runtime trigger body is evaluated against. */
export type RuntimeTriggerInput = {
    /** The body, as the class document carries it. */
    source: string;
    /** Which trigger this is, for diagnostics and limits. */
    trigger: { name: string; order: "before" | "after"; className?: string };
    /** The document the trigger is to return, changed or not. */
    document: Document;
    /**
     * The live class and stack, and the session the write runs under.
     *
     * Present for an **in-process** evaluator, which is what the engine ships with and
     * what today's `run` bodies expect - they reach the stack, and many do. A sandboxed
     * evaluator cannot hand a live object across its boundary: it offers a
     * capability-limited facade or nothing (`ports.md` §5.1, §5.3 rule 2), so a body that
     * reaches the stack behaves differently under one. That difference is the evaluator's
     * to declare, not to hide - see {@link RuntimeEvaluator.sandboxed}.
     */
    classObj?: Class;
    stack?: Stack;
    session?: StackSession;
};

/** What a runtime job body is evaluated against. */
export type RuntimeJobInput = {
    /** The body, which must define `execute(stack, params, job, session)`. */
    source: string;
    /** Names the job in diagnostics and in a failure. */
    name: string;
    /**
     * The third argument the body receives, passed through unchanged.
     *
     * Deliberately opaque: the two callers have different conventions and both are
     * load-bearing. A patch job is given `{ name, phase, version }` (ADR-0044); a `~Job`
     * is given its own document, and bodies read `defaultParams` and `metadata` off it.
     * Narrowing this to one shape would quietly take fields away from one of them.
     */
    job: unknown;
    /** The stack the job writes through - a transaction-scoped facade, for a patch job. */
    stack: Stack;
    /** The job's resolved parameters. */
    params: { [key: string]: any };
    /** The session the run was started under, or `undefined` for a scheduled one (ADR-0046). */
    session?: StackSession;
};

/**
 * Evaluates a **runtime** handler body - the second resolver of `ports.md` §5.1.
 *
 * A runtime handler is source that arrived as data: an end user's trigger, an
 * admin-defined job. Resolving it means evaluating a string, which is the one thing the
 * engine deliberately does not do itself. The engine owns everything around it - which
 * handler runs, in what order, against what document, inside which transaction, and what
 * a fault does to the write - and calls an evaluator for the evaluation alone.
 *
 * That split is what makes "can this build execute code that was not in it?" a question
 * about dependencies rather than about behaviour, and what lets a sandbox be swapped in
 * per host without the engine changing (`ports.md` §5.2).
 *
 * Compiled handlers never come through here: they are functions this build registered,
 * and resolving one is a lookup (`proposal.md` §13).
 */
export type RuntimeEvaluator = {
    /** Names the evaluator in diagnostics, so a failure says which one answered. */
    readonly name: string;
    /**
     * Whether bodies are isolated from the application.
     *
     * `false` is the honest answer for an in-process evaluator: `new Function` is not a
     * sandbox - a body runs with the authority of the application that loaded it, and
     * class documents replicate. Declared rather than assumed so a host can report it,
     * and so swapping a sandbox in is a visible change in what a body may reach.
     */
    readonly sandboxed: boolean;
    /** Runs a trigger body and resolves to the document it returns. */
    evaluateTrigger: (input: RuntimeTriggerInput) => Promise<Document>;
    /**
     * Runs a job body and resolves to whatever it returned.
     *
     * A patch job's effect is its writes and its return value is unused; a `~Job`'s
     * return value is read for `metadata`, so it has to come back.
     */
    evaluateJob: (input: RuntimeJobInput) => Promise<unknown>;
};

export interface JobModel extends Document {
    "~class": "~Job";
    name: string;
    description?: string;
    type: JobType;
    /**
     * Where the job is *meant* to run.
     *
     * **Declared, not enforced.** Nothing reads this field: a job runs wherever it is
     * executed from, so a `"server"` job triggered on a device runs on the device. That
     * is deliberate and the field stays - it is the hook for client/server job routing,
     * which cannot be specified until `@docstack/server` is the thing that runs jobs
     * unattended (`ROADMAP.md` "Server", `specs/03-server.md` §7).
     *
     * The mechanism forming on the server side is an allow-list in its own configuration
     * (`jobScheduler.start({ jobs: allow, pinnedHashes })`), not a read of this field, so
     * the spec that is missing is how the two meet: whether the host's allow-list is the
     * whole answer, whether this field gates a device from running what it says is the
     * server's, or both.
     *
     * It matters most for integrations. A compiled job handler can call anything its
     * build can import (`ports.md` §5.5), and an integration usually needs a secret,
     * which has no business in a browser bundle - so "this one runs on the host" is the
     * distinction that has to become real before such jobs are written against it.
     *
     * Until then: do not read it as a guarantee, and do not wire it half-way. A field
     * that routes some jobs and not others is worse than one that routes none.
     */
    workerPlatform: JobWorkerPlatform;
    /**
     * The job body: JavaScript defining `execute(stack, params, job, session)`.
     *
     * The **runtime** half, evaluated from source and verified against {@link hash}.
     * Optional since the compiled layer landed: exactly one of `content` and `handler`.
     */
    content?: string;
    /**
     * SHA-256 of {@link content}, hex-encoded. Required with `content`, meaningless
     * without it - a compiled handler is versioned by the application build.
     */
    hash?: string;
    /**
     * A **compiled** handler, by name, instead of a body (`proposal.md` §13).
     *
     * Nothing is evaluated from a string, so the job runs on a host with no interpreter -
     * and an application can be unable to evaluate one at all (`ports.md` §5.2). A
     * compiled job's `requiresKey` comes from its declaration.
     */
    handler?: string;
    schedule?: string | null;
    isSingleton?: boolean;
    isEnabled: boolean;
    nextRunTimestamp?: number | null;
    defaultParams?: Record<string, any>;
    metadata?: Record<string, any>;
}

export interface JobRunModel extends Document {
    "~class": "~JobRun";
    jobId: string;
    status: JobStatus;
    triggerType: JobTriggerType;
    startTime: number;
    endTime?: number;
    durationMs?: number;
    runtimeArgs?: Record<string, any>;
    initialMetadata?: Record<string, any>;
    finalMetadata?: Record<string, any>;
    errorMessage?: string;
    errorStack?: string;
    logs?: string | string[];
    workerId?: string;
}

/**
 * @deprecated The JS-rule policy engine retired with ADR-0045's
 * single-vocabulary ruling: the attribute formula on an {@link AccessScopeModel}
 * is DocStack's one access-control language, enforced by encryption. `~Policy`
 * documents are inert legacy data - nothing evaluates them.
 */
export interface PolicyModel extends Document {
    "~class": "~Policy";
    userId?: string;
    groupId?: string;
    rule: string;
    description?: string;
    targetClass: string[];
}

/**
 * An access scope (ADR-0045, spec 02 §2.1): a named set of content whose
 * encrypted attributes seal under one CEK, itself ABE-encrypted under the
 * scope's attribute policy. Replicates with the data; a device whose attribute
 * key does not satisfy `policyString` holds the blob and cannot open it.
 */
export interface AccessScopeModel extends Document {
    "~class": "~AccessScope";
    /** The label documents carry in `~scope` (and classes in `defaultScope`). */
    scopeId: string;
    /** Monotone attribute formula, e.g. `("role:manager" and "dept:sales") or "clearance:secret"`. Public by design. */
    policyString: string;
    /** The scope's 32-byte CEK, ABE-sealed under `policyString`. Opaque blob - never parsed. */
    abeWrappedCek: string;
    /** Key id of the CEK (first 8 bytes of SHA-256), matching payload stamping. */
    kid: string;
    /** Increments on rotation; the highest active version's CEK writes, older ones read (spec 02 §7). */
    version: number;
    /** Per-scope canary: AES-GCM over a random nonce under the CEK (ADR-0018 discipline, per scope). */
    encryptedMarker: unknown;
}

export interface AuthModuleModel extends Document {
    "~class": "~AuthModule";
    name: string;
    config?: Record<string, any>;
    jobId: string;
}

export interface UserModel extends Document {
    "~class": "~User";
    username: string;
    password: string;
    groupId: string[];
    email?: string;
    firstName?: string;
    lastName?: string;
    authMethod: string;
    externalId?: string;
    keyDerivationSalt: string;
    wrappedDocumentKey?: string;
}

export interface UserSessionModel extends Document {
    "~class": "~UserSession";
    userId: string;
    groupId: string[];
    username: string;
    sessionId: string;
    sessionStart: string;
    sessionStatus: string;
    sessionEnd?: string;
}

export interface AuthSessionProof {
    session: UserSessionModel;
    derivedKey?: string;
    documentKey?: string;
}

/**
 * A request-scoped view of who is acting on a stack, and what they may open.
 *
 * The engine is single-user by construction: one keyring, one auth session, one
 * class cache. A host serving many principals from one stack (`@docstack/server`)
 * cannot express "this read is Alice's" through any of that state, and a facade
 * wrapped around the stack from outside would leave triggers and jobs blind to the
 * principal. A `StackSession` is the engine's own notion of that context: handed to
 * `stack.session(session)`, it narrows every read to the scopes the session may
 * open, refuses writes into scopes it may not, attributes writes to the principal,
 * and reaches triggers (fourth argument) and jobs (fourth argument of `execute`).
 *
 * Entitlement is decided by whoever constructs the session - a host that holds the
 * authority decides it with the same CP-ABE math a device would run - and the engine
 * enforces it against the keys it actually holds: a session may never open more
 * than the stack's keyring can. See ADR-0046.
 */
export interface StackSession {
    /** Opaque identifier: a request id, a JWT `jti`, a socket id. Recorded, never interpreted. */
    id: string;
    /** The acting principal as the host knows it. `sub` is what writes are attributed to. */
    principal: {
        /** Stable subject identifier, stamped as `~createdBy` / `~updatedBy`. */
        sub: string;
        /** The attribute set the host derived for this principal (`role:hr`, `tenant:acme`). Informational for triggers. */
        attributes?: string[];
        [key: string]: unknown;
    };
    /**
     * Access scope ids this session may open. Content sealed under any other scope
     * reads `null` and refuses writes, whatever keys the stack itself holds.
     */
    scopes: string[];
    /**
     * Whether content sealed under the stack's document key - unlabelled encrypted
     * attributes - is open to this session.
     */
    documentKey: boolean;
}

export type ClientCredentials = {
    username: string;
    password: string;
    stackName?: string;
};

export type DocstackReady = CustomEventInit<{
    stack: Stack
}>

export const isDocument = (object: object): object is Document => {
    return object.hasOwnProperty("~class");
}

export const isRelation = (object: {[key: string]: any}): object is RelationDocument => {
    if (object.hasOwnProperty("~domain") && !object.hasOwnProperty("~class")) {
        return true;
    }
    return false;
}

export const isPatch = (object: {[key: string]: any}): object is Patch => {
    if (object.hasOwnProperty("~class") && object["~class"] === "patch") {
        return true;
    }
    return false;
}

export const isClassModel = (object: {[key: string]: any}): object is ClassModel => {
    if (object.hasOwnProperty("~class") && ["class","~self"].includes(object["~class"])) {
        return true;
    }
    return false;
}

export const isAttributeModel = (object: {[key: string]: any}): object is AttributeModel => {
    if (object.hasOwnProperty("name") && object.hasOwnProperty("type") && object.hasOwnProperty("config")) {
        return true;
    }
    return false;
}

/**
 * A handle on a live stream of changes.
 *
 * A PouchDB `Changes` feed satisfies this, and so does a subscription onto a feed that is
 * shared with other subscribers. The distinction matters because PouchDB registers a
 * `destroyed` listener on the database for every `db.changes({ live: true })` and holds it
 * until that feed is cancelled: one feed per watched class reaches Node's ten-listener
 * ceiling - and prints `MaxListenersExceededWarning` - on an app that is doing nothing
 * wrong. Handing back a handle rather than the feed itself lets a stack serve many
 * subscribers from a single feed.
 *
 * `cancel` is the whole contract on the release side, and must be safe to call twice.
 */
export interface ChangesSubscription {
    on(event: "change", listener: (change: any) => void): ChangesSubscription;
    on(event: "error", listener: (error: any) => void): ChangesSubscription;
    on(event: "complete", listener: (response: any) => void): ChangesSubscription;
    cancel(): void;
}

/**
 * The database methods a stack plugin wraps, captured before it replaces them.
 *
 * Unbound: the plugin forwards with `.call(this, ...)` so the receiver is whichever
 * database is being written to.
 */
export type PristineDbMethods = {
    bulkDocs: Function;
    bulkGet: Function;
    get: Function;
};

/**
 * Builds the plugin that wraps a stack's database methods.
 *
 * `pristine` is an argument rather than something the plugin looks up, and that is
 * load-bearing. It cannot be taken from `pouch.prototype`: PouchDB installs the core
 * document methods per instance, so `PouchDB.prototype.bulkDocs` is `undefined` on
 * PouchDB 9 and the capture would silently be nothing. It cannot be taken from
 * `stack.db` either: by the time the plugin runs, `stack.db` *is* the plugin, so
 * forwarding through it recurses until the tab stops responding. See ADR-0019.
 */
export type StackPluginType = (pouch: PouchDB.Static, stackInstance: Stack, pristine: PristineDbMethods) => {
    bulkDocs<Model>(
        docs: Array<PouchDB.Core.PutDocument<{} & Model>>,
        options: PouchDB.Core.BulkDocsOptions | null,
        callback: PouchDB.Core.Callback<Array<PouchDB.Core.Response | PouchDB.Core.Error>>,
    ): void;
    // put<Model>(
    //     doc: PouchDB.Core.PutDocument<{} & Model>,
    //     options?: PouchDB.Core.PutOptions | null,
    //     callback?: PouchDB.Core.Callback<PouchDB.Core.Response>,
    // ): void;
    get?<Model>(
        docId: PouchDB.Core.DocumentId,
        options?: PouchDB.Core.GetOptions | null,
        callback?: PouchDB.Core.Callback<PouchDB.Core.Document<{} & Model>>,
    ): void;
    bulkGet?<Model>(
        options: PouchDB.Core.BulkGetOptions,
        callback?: PouchDB.Core.Callback<PouchDB.Core.BulkGetResponse<{} & Model>>,
    ): void;
    /**
     * Confirms the plugin is installed on a database.
     *
     * `initialize` calls it right after construction: the plugin's methods are assigned
     * onto the instance, so a failure to do so would otherwise only surface later, as a
     * write that quietly skipped validation.
     */
    ping?(): Promise<string>;
}

export interface DesignDocument extends PouchDB.Core.Document<any> {
  _id: `_design/${string}`;
  _rev: string;
  views: {
    [viewName: string]: {
      map: string;
      reduce?: string;
    };
  };
}

export type SelectAST = {
  type: 'select';
  distinct: boolean;
  columns: any[];
  from: any[];
  joins: any[];
  where: any | null;
  groupBy: { type: 'group_by'; columns: any[] } | null;
  having: any | null;
  orderBy: Array<{ expr: any; order: 'ASC' | 'DESC' }> | null;
  limit: number | null;
  offset?: number | null;
};

export type UnionAST = {
  type: 'union';
  /** upper SelectAST's index */
  top: number;
  /** lower SelectAST's index */
  bottom: number;
  distinct: boolean;
}

export {Class};