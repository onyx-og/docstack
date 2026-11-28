import {
    Class, Document, Handler, RuntimeEvaluator, Trigger as Trigger_, TriggerModel,
    TriggerRunFunction, StackSession,
} from "@docstack/shared";
import { RuntimeHandlerUnavailableError } from "../runtime/index.js";

/**
 * A trigger, resolved from its model.
 *
 * Three forms, in the order `ports.md` §5.1 resolves them:
 *
 * - `handler`, a **compiled** handler declared with `defineHandler` and registered on the
 *   stack. Nothing is evaluated from a string, so this is the form that works on a host
 *   with no interpreter.
 * - `jobId`, a `~Job` document run through the job engine.
 * - `run`, the **runtime** form: JavaScript source, evaluated by whichever evaluator the
 *   stack installed (`core/runtime/index.ts`). Kept because end users define triggers.
 *   Nothing is evaluated here - this class decides *which* resolver answers, never how.
 *
 * A model states exactly one of the three - enforced when a patch writes it
 * (`ClientStack.assertPatchHandlers`). Stored history is read leniently here, in the
 * precedence this constructor has always used, because a document written before that
 * rule cannot be rejected at read time without making the class unopenable.
 */
export class Trigger extends Trigger_ {
    /** The declarative model for the trigger. */
    public readonly model: TriggerModel;
    public readonly name: TriggerModel["name"];
    public readonly order: TriggerModel["order"];

    /** A reference to the parent Class instance. */
    public readonly classObj: Class | undefined;

    /** The dynamically hydrated function that executes the trigger logic. */
    public readonly run: TriggerRunFunction;

    constructor(model: TriggerModel, classObj?: Class) {
        super();
        this.model = model;
        this.name = model.name;
        this.order = model.order;
        this.classObj = classObj;

        if (model.run !== undefined && typeof model.run !== "string") {
            throw new Error("Trigger model's 'run' field must be a string representation of a function.");
        }

        if (!model.run && !model.jobId && !model.handler) {
            throw new Error("Trigger requires a 'handler' name, a 'run' script or a 'jobId'.");
        }

        if (model.handler) {
            const handlerName = model.handler;
            // Resolved per invocation, like the `jobId` branch, not captured here: a
            // Class is often built before it is attached to a stack (`Class.get` with a
            // model, the detached builds in the sweep and the write pipeline), and a
            // registry read at construction would be read from whatever stack - or none -
            // happened to be in hand then.
            this.run = async (document, callClass, callStack, session) => {
                const stack: any = callStack ?? this.classObj?.getStack();
                const handler = stack?.getHandler?.(handlerName) as Handler | undefined;
                if (!handler) {
                    throw new Error(
                        `Trigger '${model.name}' names the compiled handler '${handlerName}', ` +
                        "which is not registered on this stack. Pass it in `handlers` when the " +
                        "stack opens."
                    );
                }
                if (handler.kind !== "trigger") {
                    throw new Error(
                        `Trigger '${model.name}' names '${handlerName}', which is declared as a ` +
                        `'${handler.kind}' handler.`
                    );
                }
                const result = await handler.fn(document, {
                    classObj: callClass ?? this.classObj,
                    stack,
                    session,
                    now: () => Date.now(),
                });
                return (result ?? document) as Document;
            };
        } else if (model.jobId) {
            this.run = async (document, _classObj, stack, session) => {
                if (!stack || !stack.jobEngine) {
                    throw new Error(`Stack does not expose a job engine for trigger '${model.name}'.`);
                }
                // The session rides along to the job, so a job started by a trigger
                // knows who wrote the document that started it.
                await (stack as any).jobEngine.executeJob(model.jobId as string, { document }, "event", session);
                return document;
            }
        } else if (model.run) {
            const source = model.run;
            // Evaluated by whoever the stack installed, not here: a body is source that
            // arrived as data, and evaluating a string is the one thing the engine does
            // not do itself (`ports.md` §5.2, `core/runtime/index.ts`). Resolved per
            // invocation for the same reason the compiled branch is - a Class is often
            // built before it is attached to a stack - and because an application may
            // legitimately open two stacks with different evaluators.
            this.run = async (document, callClass, callStack, session) => {
                const stack: any = callStack ?? this.classObj?.getStack();
                const evaluator = stack?.getRuntimeEvaluator?.() as RuntimeEvaluator | null | undefined;
                if (!evaluator) {
                    throw new RuntimeHandlerUnavailableError(
                        "trigger", model.name,
                        `class '${this.classObj?.getName() ?? "?"}'`
                    );
                }
                return await evaluator.evaluateTrigger({
                    source,
                    trigger: {
                        name: model.name,
                        order: model.order,
                        className: this.classObj?.getName(),
                    },
                    document,
                    classObj: callClass ?? this.classObj,
                    stack,
                    session,
                });
            };
        }
    }

    /**
     * Executes the hydrated run function with the necessary context.
     * The method is now asynchronous by default.
     * @param document The document to be processed by the trigger.
     * @param session The session the write runs under, when there is one. Reaches the
     * body as its fourth argument, so a trigger can attribute or refuse by principal.
     * @returns The updated document returned by the trigger logic as a Promise.
     */
    public execute = async (document: Document, session?: StackSession): Promise<Document> => {
        const stack = this.classObj ? this.classObj.getStack() : undefined;
        
        // Call the dynamically created function with the required arguments.
        // It's crucial to pass the `document` argument and await the result.
        const result = await this.run(document, this.classObj, stack, session);

        if (result === undefined) {
            console.warn(`Trigger '${this.model.name}' did not return a document. Returning the original document.`);
            return document;
        }

        return result;
    }

    /**
     * Executes the hydrated run function without providing class or stack context.
     * This is useful for testing or previews where cross-document
     * behaviors are not desired.
     * @param document The document to be processed by the trigger.
     * @returns The updated document returned by the trigger logic as a Promise.
     */
    public executeLimited = async (document: Document): Promise<Document> => {
        // Call the dynamically created function, providing null for classObj and stack.
        const result = await this.run(document);

        if (result === undefined) {
             console.warn(`Trigger '${this.model.name}' did not return a document. Returning the original document.`);
            return document;
        }

        return result;
    }
}
