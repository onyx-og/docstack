import {
    Document, RuntimeEvaluator, RuntimeJobInput, RuntimeTriggerInput, TriggerRunFunction,
} from "@docstack/shared";

/**
 * The runtime handler layer: evaluating a body that arrived as data.
 *
 * `ports.md` §5.1 resolves a handler in two ways. A **compiled** handler is a function
 * this build registered and resolving it is a lookup (`proposal.md` §13). A **runtime**
 * handler is *source* - an end user's trigger, an admin-defined job - and resolving it
 * means evaluating a string.
 *
 * This file is the only place in the engine that does that. Everything about *when* a
 * handler runs stays where it was: the trigger order, the document it is given, the
 * transaction it writes inside, what a fault does to the write. What moved out is the
 * evaluation, so that it can be replaced per host without the engine changing, and so
 * that a build which must not evaluate anything can simply not have one.
 *
 * **This module is what moves to its own package.** §5.2's claim is that an application
 * not depending on a runtime plugin *structurally cannot* execute end-user code, and that
 * claim is only provable from a dependency list once this lives outside the engine. The
 * seam is what makes that move mechanical; the move itself waits for the sandboxed
 * evaluator, which is the version worth publishing separately.
 */

/**
 * Raised when a runtime body needs evaluating and no evaluator is installed.
 *
 * A *typed* error on purpose (`ports.md` §5.3 rule 1): "this host cannot run that
 * handler" is a condition an application may want to catch and present, and it is not the
 * same as the handler itself failing. A write that needed a trigger and could not run it
 * is refused, never applied without it - two devices deriving different data from the
 * same write is the outcome that rule exists to prevent.
 */
export class RuntimeHandlerUnavailableError extends Error {
    public override readonly name = "RuntimeHandlerUnavailableError";
    /** What could not be run: a trigger or a job. */
    public readonly kind: "trigger" | "job";
    /** Its name, for the message a host shows.  */
    public readonly handlerName: string;

    constructor(kind: "trigger" | "job", handlerName: string, where: string) {
        super(
            `No runtime evaluator is installed, so the ${kind} '${handlerName}' in ${where} ` +
            "cannot run. Its body is source that arrived as data, which this build does not " +
            "evaluate. Declare it as a compiled handler instead (`defineHandler`, " +
            "`proposal.md` §13), or pass a `runtime` evaluator when the stack opens."
        );
        this.kind = kind;
        this.handlerName = handlerName;
    }
}

/**
 * Hydrates a trigger body into a function.
 *
 * Kept as its own step because the hydration can fail on its own - a body that is not
 * parseable - and that is a different fault from a body that throws while running. The
 * wrapper is an async IIFE, so `await` works anywhere in a body, and the four arguments
 * are the ones a `run` string has always received (`session` is ADR-0046).
 *
 * @param source - The body, as the class document carries it.
 * @param label - What to name if hydration fails.
 * @returns The hydrated function.
 * @throws If the body cannot be compiled.
 */
const hydrate = (source: string, label: string): TriggerRunFunction => {
    try {
        return new Function("document", "classObj", "stack", "session", `
                    "use strict";
                    // The developer's code is placed here.
                    return (async () => {
                        ${source}
                    })();
                `) as TriggerRunFunction;
    } catch (error) {
        throw new Error(`Failed to hydrate trigger '${label}': ${error}`);
    }
};

/**
 * The evaluator the engine ships with: `new Function`, in the application's own realm.
 *
 * Behaviour is exactly what it was before the seam existed - the same wrapper, the same
 * arguments, the same absence of limits - because the point of the extraction is to make
 * the evaluation replaceable, not to change it.
 *
 * It declares `sandboxed: false`, which is the truth and not a disclaimer. A body here
 * runs with the authority of the application that loaded it: network, storage, the user's
 * session. Class documents replicate, so a trigger written on one device runs on every
 * device that receives the class. A sandboxed evaluator is a separate implementation of
 * this same interface, and swapping one in *reduces* what a body can reach - which is a
 * change bodies can notice, and why the flag is on the interface.
 *
 * Pattern: Strategy.
 */
export const functionEvaluator: RuntimeEvaluator = {
    name: "in-process (new Function)",
    sandboxed: false,

    evaluateTrigger: async (input: RuntimeTriggerInput): Promise<Document> => {
        const run = hydrate(input.source, input.trigger.name);
        const result = await run(input.document, input.classObj, input.stack, input.session);
        // A body that returns nothing has always been read as "no change", with a warning.
        // Preserved here rather than tightened: bodies in the wild rely on it.
        if (result === undefined) {
            console.warn(
                `Trigger '${input.trigger.name}' did not return a document. ` +
                "Returning the original document."
            );
            return input.document;
        }
        return result;
    },

    evaluateJob: async (input: RuntimeJobInput): Promise<unknown> => {
        // The ~Job convention, verbatim: content defines execute(stack, params, job),
        // with `session` as an optional fourth (ADR-0046). Both callers are served by
        // passing all four - a patch-job body that declares three simply ignores it, and
        // a patch never has a session to pass anyway.
        const fn = new Function(
            "stack", "params", "job", "session",
            `"use strict"; ${input.source}; return execute(stack, params, job, session);`
        );
        return await fn(input.stack, input.params, input.job, input.session);
    },
};

/**
 * Resolves which evaluator a stack should use.
 *
 * @param configured - `StackOptions.runtime`: an evaluator, `null` for none, or
 * `undefined` for the built-in one.
 * @returns The evaluator, or `null` when the stack is to evaluate nothing.
 */
export const resolveEvaluator = (
    configured: RuntimeEvaluator | null | undefined
): RuntimeEvaluator | null => (configured === undefined ? functionEvaluator : configured);
