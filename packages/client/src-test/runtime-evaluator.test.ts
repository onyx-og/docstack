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

        // Worth stating, because it is what the next section is about: the engine's own
        // `~User` class carries two `run` triggers, and they came through this evaluator
        // too. The runtime layer is not only for application code today.
        expect(result.systemTriggersSeen).toContain("ensure-salt");
        expect(result.systemTriggersSeen).toContain("auto-wrap-document-key");
    });

    it("cannot be removed outright yet, because the engine's own datamodel needs one", async ({ docStackPage }) => {
        const result = await docStackPage.evaluate(async () => {
            const { DocStack } = (window as any).docstack;
            const docStack = new DocStack();
            const name = `runtime-none-${Date.now()}`;
            let message: string | null = null;
            try {
                await docStack.addStack({ name, documentKey: "0".repeat(64), runtime: null });
            } catch (error: any) {
                message = String(error?.message ?? error);
            }
            return { message, opened: docStack.getStack(name) !== undefined };
        });

        // `ports.md` §5.2's claim is that an application not installing a runtime plugin
        // *cannot* execute end-user code, auditable from its dependency list. The seam now
        // makes that expressible - and immediately shows it is not yet reachable: the
        // system datamodel's own `~User` class carries two `run` triggers, applied while
        // the stack opens, so a stack with no evaluator does not open at all.
        //
        // This test exists to pin that, not to bless it. Converting those two to compiled
        // handlers is what makes `runtime: null` usable - and it is a prerequisite for a
        // *restricted* sandbox too, because a sandbox that must keep the engine's own
        // triggers working has to expose `cryptoEngine` and `db.get` to every body, which
        // is most of what a sandbox is meant to withhold.
        expect(result.opened).toBe(false);
        expect(result.message).toContain("No runtime evaluator is installed");
        expect(result.message).toContain("ensure-salt");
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
