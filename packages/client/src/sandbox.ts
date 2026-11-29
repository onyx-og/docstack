import {
    Document, RuntimeEvaluator, RuntimeJobInput, RuntimeTriggerInput,
} from "@docstack/shared";

/**
 * A sandboxed evaluator for runtime handler bodies: a dedicated Web Worker per
 * invocation, with a watchdog (`ports.md` §5.2, browser row).
 *
 * Imported separately - `@docstack/client/sandbox` - because an application that does not
 * want it should not carry it, and because an application that wants *nothing* evaluated
 * passes `runtime: null` and needs neither this nor the in-process evaluator.
 *
 * ```typescript
 * import { DocStack } from "@docstack/client";
 * import { createWorkerEvaluator } from "@docstack/client/sandbox";
 *
 * const docstack = new DocStack({ name: "app", runtime: createWorkerEvaluator({ timeoutMs: 500 }) });
 * ```
 *
 * ## What it isolates, and what it costs
 *
 * A Worker is a separate realm: no DOM, no `window`, none of the application's globals,
 * and no reference to the stack. A runaway body is *terminated* rather than waited on,
 * which is the thing `new Function` can never do - a `while (true)` in a trigger hangs the
 * write pipeline on every device otherwise.
 *
 * The cost is that a body gets **no live objects**, because nothing live crosses a worker
 * boundary. It receives the document, its params, the session, and a `classObj` shim with
 * the class's name - all data. `stack` is a proxy that throws on any access, naming what
 * was reached for. So:
 *
 * - A body that **derives from its document** - a slug, a total, a stamp, a validation -
 *   works unchanged. That is most of what triggers do.
 * - A body that **reaches the stack** is refused, and the message says so. This is a real
 *   difference in semantics from the in-process evaluator, not a bug: §5.3 rule 3's "same
 *   semantics in both layers" is about ordering, visibility and error propagation, and a
 *   capability a sandbox withholds is not one of those. The answer for a body that needs
 *   the stack is to compile it (`proposal.md` §13), which is §5.5's conclusion.
 *
 * A *proxied* facade - the stack reachable over the message channel, under the authority
 * the session already describes - is the next step and is deliberately not here: it needs
 * `ports.md` §12.9 and §12.10 answered first. The session is already pure data, which is
 * what makes that step possible.
 *
 * ## Limits
 *
 * Time is enforced. **Memory is not**, because the platform offers no way to cap a
 * worker's heap; §5.2 lists memory limits for the QuickJS row, where they exist. A body
 * can still exhaust memory, and the watchdog is what ends it.
 *
 * Network and storage handles - `fetch`, `XMLHttpRequest`, `WebSocket`, `indexedDB`,
 * `importScripts`, `Worker` - are shadowed before any body runs, so a body cannot reach
 * them by name. That is hardening rather than a proof: the body shares a realm with the
 * prototypes they came from. SES `Compartment`s, §5.2's other option, are what close that,
 * and are not built.
 */

/** Options for {@link createWorkerEvaluator}. */
export type WorkerEvaluatorOptions = {
    /**
     * How long a body may run before its worker is terminated, in milliseconds.
     *
     * Default 1000. A trigger runs inside a write, so this is a budget for a derivation,
     * not for work: the point of the limit is that exceeding it refuses the write rather
     * than hanging it.
     */
    timeoutMs?: number;
    /**
     * Creates the worker, for a host whose Content-Security-Policy forbids `blob:`
     * workers.
     *
     * By default the worker is built from a `Blob` URL, which needs `worker-src blob:`.
     * An application with a stricter policy ships `sandbox-worker.js` itself and passes
     * `() => new Worker("/sandbox-worker.js")`; the protocol is the one in
     * {@link WORKER_SOURCE}, which is exported so that file can be generated from it.
     */
    workerFactory?: () => Worker;
};

/**
 * Raised when a body is terminated for exceeding its time budget.
 *
 * Typed because it is not a body fault: the body did not refuse the write, the host did.
 */
export class SandboxTimeoutError extends Error {
    public override readonly name = "SandboxTimeoutError";
    constructor(what: string, timeoutMs: number) {
        super(`${what} ran longer than ${timeoutMs}ms and was terminated.`);
    }
}

/**
 * Raised when a sandboxed body reaches for something the sandbox does not provide.
 *
 * Thrown *inside* the worker by the proxy standing in for the stack, and re-thrown here
 * with its name intact so a caller can tell "this body needs more than a sandbox allows"
 * from "this body threw".
 */
export class SandboxCapabilityError extends Error {
    public override readonly name = "SandboxCapabilityError";
}

/**
 * The worker's own source.
 *
 * Exported so an application under a strict CSP can write it to a file of its own and
 * pass a `workerFactory` (see {@link WorkerEvaluatorOptions}). The protocol: one message
 * in, one message out, one body per worker.
 */
export const WORKER_SOURCE = `
"use strict";

// A Worker is a separate realm, not an empty one: it still has \`fetch\`, \`indexedDB\`,
// \`importScripts\` and the ability to start workers of its own - the last of which would
// let a body outlive the watchdog. These are shadowed with own properties before any body
// runs, which is §5.3 rule 2's "no network, filesystem or host access" as far as a Worker
// can take it.
//
// **Hardening, not a proof.** The body shares a realm with the prototypes these came
// from, and a determined one may find a path back; SES \`Compartment\`s, the other option
// in §5.2, are what close that properly. What this does stop is a body reaching for them
// by name, which is how a body reaches for anything.
for (const name of [
    "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts",
    "indexedDB", "caches", "Worker", "SharedWorker", "BroadcastChannel",
]) {
    try {
        Object.defineProperty(self, name, { value: undefined, configurable: true, writable: true });
    } catch (error) {
        // Nothing to do: a handle that cannot be shadowed is reported by the test that
        // asserts the list, not hidden here.
    }
}

// Stands in for anything live that cannot cross a worker boundary. A function target, so
// that calling it fails as clearly as reading from it.
const unavailable = (name) => new Proxy(function () {}, {
    get(_target, prop) { refuse(name + "." + String(prop)); },
    set(_target, prop) { refuse(name + "." + String(prop)); },
    apply() { refuse(name + "()"); },
    construct() { refuse("new " + name + "()"); },
});

const refuse = (what) => {
    const error = new Error(
        "'" + what + "' is not available to a sandboxed handler body: nothing live crosses "
        + "the sandbox boundary. A body that needs the stack has to be a compiled handler "
        + "(defineHandler), or run under the in-process evaluator."
    );
    error.name = "SandboxCapabilityError";
    throw error;
};

self.onmessage = async (event) => {
    const message = event.data || {};
    try {
        let result;
        if (message.kind === "trigger") {
            // A shim, not the class: the two accessors bodies actually use, closing over
            // data that was cloned in.
            const classObj = message.className === undefined ? undefined : {
                name: message.className,
                getName: () => message.className,
                getType: () => message.classType,
            };
            const run = new Function(
                "document", "classObj", "stack", "session",
                'return (async () => {' + message.source + '})();'
            );
            result = await run(message.document, classObj, unavailable("stack"), message.session);
            if (result === undefined) result = message.document;
        } else {
            const run = new Function(
                "stack", "params", "job", "session",
                message.source + '; return execute(stack, params, job, session);'
            );
            result = await run(unavailable("stack"), message.params, message.job, message.session);
        }
        self.postMessage({ ok: true, result });
    } catch (error) {
        self.postMessage({
            ok: false,
            error: String((error && error.message) || error),
            name: (error && error.name) || "Error",
        });
    }
};
`;

/**
 * Runs one body in one worker and resolves to its result.
 *
 * A worker per invocation, deliberately. Terminating is the only way to stop a runaway
 * body, and a terminated worker cannot be reused; a fresh one also means no body can
 * leave state behind for the next. The cost is worker startup per invocation, which is
 * the trade this evaluator makes for being able to end a body at all.
 *
 * @param message - What the worker needs: the body, and the data it runs against.
 * @param what - How to describe the body in an error.
 * @param options - See {@link WorkerEvaluatorOptions}.
 * @returns Whatever the body returned.
 * @throws {SandboxTimeoutError} If the body outran its budget.
 * @throws {SandboxCapabilityError} If it reached for something the sandbox withholds.
 * @throws If the body itself threw, with its own message - which is how a trigger refuses
 * a write, and must keep working.
 */
const runInWorker = async (
    message: Record<string, unknown>, what: string, options: WorkerEvaluatorOptions
): Promise<unknown> => {
    const timeoutMs = options.timeoutMs ?? 1000;
    let url: string | null = null;
    let worker: Worker;
    try {
        if (options.workerFactory) {
            worker = options.workerFactory();
        } else {
            if (typeof Worker === "undefined") {
                throw new Error(
                    "No `Worker` in this environment. This evaluator is the browser one "
                    + "(`ports.md` §5.2); Node needs a `worker_threads` evaluator, which is "
                    + "not built. Pass `workerFactory` if this host has a Worker by another name."
                );
            }
            url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
            worker = new Worker(url);
        }
    } catch (error: any) {
        if (url) URL.revokeObjectURL(url);
        throw new Error(
            `Could not start the sandbox worker for ${what}: ${error?.message ?? error}. `
            + "A Content-Security-Policy that forbids `worker-src blob:` is the usual cause; "
            + "ship the worker as a file and pass `workerFactory`."
        );
    }

    try {
        return await new Promise((resolve, reject) => {
            const done = (finish: () => void) => {
                clearTimeout(timer);
                worker.terminate();
                finish();
            };
            const timer = setTimeout(
                () => done(() => reject(new SandboxTimeoutError(what, timeoutMs))),
                timeoutMs
            );
            worker.onmessage = (event: MessageEvent) => {
                const reply = event.data ?? {};
                if (reply.ok) {
                    done(() => resolve(reply.result));
                    return;
                }
                done(() => {
                    // The body's own error, reconstructed: a trigger refuses a write by
                    // throwing, and that has to keep working through the sandbox.
                    const error = reply.name === "SandboxCapabilityError"
                        ? new SandboxCapabilityError(reply.error)
                        : new Error(reply.error);
                    reject(error);
                });
            };
            worker.onerror = (event: ErrorEvent) => done(() => reject(new Error(
                `${what} failed in the sandbox: ${event?.message ?? "worker error"}`
            )));
            try {
                worker.postMessage(message);
            } catch (error: any) {
                // Structured clone refused something in the document or the params.
                done(() => reject(new Error(
                    `${what} could not be sent to the sandbox: ${error?.message ?? error}. `
                    + "Only data crosses the boundary, so a document holding something "
                    + "unclonable cannot be handled by a sandboxed body."
                )));
            }
        });
    } finally {
        if (url) URL.revokeObjectURL(url);
    }
};

/**
 * Builds a sandboxed {@link RuntimeEvaluator}.
 *
 * Pattern: Strategy - the same interface the in-process evaluator implements, so
 * installing it is a one-line change at the stack's options and nothing in the engine
 * knows the difference (`ports.md` §5.2).
 *
 * @param options - See {@link WorkerEvaluatorOptions}.
 * @returns An evaluator that declares `sandboxed: true`.
 *
 * @example
 * ```typescript
 * const docstack = new DocStack({ name: "app", runtime: createWorkerEvaluator() });
 * ```
 */
export const createWorkerEvaluator = (options: WorkerEvaluatorOptions = {}): RuntimeEvaluator => ({
    name: `web worker (${options.timeoutMs ?? 1000}ms)`,
    sandboxed: true,

    evaluateTrigger: async (input: RuntimeTriggerInput): Promise<Document> => {
        const what = `Trigger '${input.trigger.name}'`
            + (input.trigger.className ? ` on class '${input.trigger.className}'` : "");
        const result = await runInWorker({
            kind: "trigger",
            source: input.source,
            document: input.document,
            className: input.trigger.className,
            classType: input.classObj?.getType?.(),
            // Pure data, and an authority description rather than key material: the
            // principal, the scopes it may open, whether the document key is open to it.
            session: input.session,
        }, what, options);
        return (result ?? input.document) as Document;
    },

    evaluateJob: async (input: RuntimeJobInput): Promise<unknown> => runInWorker({
        kind: "job",
        source: input.source,
        // `job` is whatever the caller passes as the third argument and may be a whole
        // `~Job` document; it is cloned in, so a body reads it and cannot write it back.
        job: input.job,
        params: input.params,
        session: input.session,
    }, `Job '${input.name}'`, options),
});
