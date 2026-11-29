import { test as it, expect } from './fixtures';

const describe = it.describe;

it.setTimeout(180_000);

/**
 * The sandboxed evaluator: `ports.md` §5.2's browser row, a dedicated Web Worker per
 * invocation with a watchdog.
 *
 * It is reached through `@docstack/client/sandbox`, a separate entry, so these tests load
 * it the way an application would rather than off `window.docstack` - testing it there
 * would be testing a shape nobody has.
 *
 * What it is for: a `run` body is source that arrived in a replicated document, and the
 * in-process evaluator runs it with the application's own authority and no time limit. A
 * `while (true)` in such a body hangs the write pipeline on every device that received the
 * class, with nothing to interrupt it. That is the case these tests are about.
 *
 * What it costs is the subject of the second half: nothing live crosses a worker boundary,
 * so a body that reaches the stack is refused rather than served. §5.5's answer to that is
 * to compile the handler.
 */
describe("the sandboxed evaluator", () => {
    /** Opens a stack whose runtime bodies run in the sandbox. */
    const OPEN = `
        const open = async (docStack, name, triggers, timeoutMs) => {
            const { createWorkerEvaluator } = window.docstackSandbox;
            const stack = await docStack.addStack({
                name, documentKey: "0".repeat(64),
                runtime: createWorkerEvaluator({ timeoutMs }),
                patches: [{
                    _id: "sb-1.0.0", "~class": "patch", target: "app", version: "1.0.0",
                    changelog: "a class with runtime triggers",
                    docs: [{
                        _id: "Sandboxed", "~class": "class", active: true, name: "Sandboxed",
                        description: "d",
                        schema: {
                            title: { name: "title", type: "string", config: { mandatory: true } },
                            label: { name: "label", type: "string", config: {} },
                            realm: { name: "realm", type: "string", config: {} },
                        },
                        triggers,
                    }],
                }],
            });
            await stack.authenticate({ username: "system", password: "system" });
            return stack;
        };
    `;

    it("runs a body that derives from its document, in a realm with no application globals", async ({ docStackPage }) => {
        const result = await docStackPage.evaluate(async (openSource) => {
            const { DocStack } = (window as any).docstack;
            const open = new Function("openSource", `${openSource} return open;`)(openSource);
            const docStack = new DocStack();
            const name = `sandbox-pure-${Date.now()}`;

            const stack = await open(docStack, name, [{
                name: "stamp", order: "before",
                // Derives from the document, and reports what the realm looks like.
                // `document` is the parameter, so the DOM one is reached as `self.document`.
                run: `
                    document.label = String(document.title).toUpperCase();
                    document.realm = [
                        typeof self.window, typeof self.document, typeof self.fetch,
                        typeof self.indexedDB, typeof self.Worker, typeof self.crypto,
                    ].join(",");
                    return document;
                `,
            }], 2000);

            const evaluator = (stack as any).getRuntimeEvaluator();
            const written: any = await (await stack.getClass("Sandboxed"))!.addCard({ title: "rent" });
            const stored: any = (await (await stack.getClass("Sandboxed"))!.getCards())
                .find((doc: any) => doc._id === written._id);

            await docStack.removeStack(name, { destroy: true });
            return {
                evaluatorName: evaluator?.name,
                sandboxed: evaluator?.sandboxed,
                label: stored?.label,
                realm: stored?.realm,
            };
        }, OPEN);

        // It declares what it is, which is how a host can report it.
        expect(result.sandboxed).toBe(true);
        expect(result.evaluatorName).toContain("web worker");

        // The body ran and its result was stored: a derivation works unchanged.
        expect(result.label).toBe("RENT");

        // And it ran somewhere else. No `window`, no DOM - a Worker realm - and the
        // network and storage handles are shadowed before any body runs, so a body cannot
        // reach them by name (§5.3 rule 2, as far as a Worker takes it). `crypto` stays,
        // because bodies legitimately hash and generate ids with it.
        expect(result.realm).toBe("undefined,undefined,undefined,undefined,undefined,object");
    });

    it("terminates a body that will not finish, and the write is refused", async ({ docStackPage }) => {
        const result = await docStackPage.evaluate(async (openSource) => {
            const { DocStack } = (window as any).docstack;
            const open = new Function("openSource", `${openSource} return open;`)(openSource);
            const docStack = new DocStack();
            const name = `sandbox-runaway-${Date.now()}`;

            const stack = await open(docStack, name, [{
                name: "stamp", order: "before",
                // The case no in-process evaluator can handle: nothing interrupts this.
                run: "while (true) {} return document;",
            }], 800);

            const started = Date.now();
            let refusal: any = null;
            try {
                await (await stack.getClass("Sandboxed"))!.addCard({ title: "rent" });
            } catch (error: any) {
                refusal = { name: error?.name, message: String(error?.message ?? error) };
            }
            const elapsed = Date.now() - started;
            const stored = (await (await stack.getClass("Sandboxed"))!.getCards()).length;

            // The stack is still usable afterwards: a terminated worker takes nothing
            // with it.
            const after: any = await (await stack.getClass("Sandboxed"))!
                .addCard({ title: "after" })
                .catch((error: any) => ({ failed: String(error?.message ?? error) }));

            await docStack.removeStack(name, { destroy: true });
            return { refusal, elapsed, stored, afterFailed: after?.failed ?? null };
        }, OPEN);

        // Terminated on the budget, not waited on. A typed error, because the host ended
        // the body - the body did not refuse the write.
        expect(result.refusal?.name).toBe("SandboxTimeoutError");
        expect(result.refusal?.message).toContain("800ms");
        expect(result.elapsed).toBeLessThan(10_000);

        // The write was refused rather than applied without its trigger (§5.3 rule 1).
        expect(result.stored).toBe(0);

        // And the next write still works: the runaway was contained, not fatal. The
        // second one has the same body, so it is refused the same way rather than
        // succeeding - what matters is that it is refused by the watchdog again and not
        // by a broken stack.
        expect(result.afterFailed).toContain("800ms");
    });

    it("refuses a body that reaches the stack, naming what it reached for", async ({ docStackPage }) => {
        const result = await docStackPage.evaluate(async (openSource) => {
            const { DocStack } = (window as any).docstack;
            const open = new Function("openSource", `${openSource} return open;`)(openSource);
            const docStack = new DocStack();
            const name = `sandbox-reaching-${Date.now()}`;

            const stack = await open(docStack, name, [{
                name: "stamp", order: "before",
                run: "const other = await stack.db.get('whatever'); return document;",
            }], 2000);

            let refusal: any = null;
            try {
                await (await stack.getClass("Sandboxed"))!.addCard({ title: "rent" });
            } catch (error: any) {
                refusal = { name: error?.name, message: String(error?.message ?? error) };
            }
            const stored = (await (await stack.getClass("Sandboxed"))!.getCards()).length;

            await docStack.removeStack(name, { destroy: true });
            return { refusal, stored };
        }, OPEN);

        // A distinct error from a body fault: this body did not fail, it asked for
        // something a sandbox does not hand across its boundary.
        expect(result.refusal?.name).toBe("SandboxCapabilityError");
        expect(result.refusal?.message).toContain("stack.db");
        // And the message says what to do instead, which is §5.5's conclusion.
        expect(result.refusal?.message).toContain("compiled handler");
        // Refused, not applied without its trigger.
        expect(result.stored).toBe(0);
    });

    it("lets a body refuse a write, which is how validation in a trigger works", async ({ docStackPage }) => {
        const result = await docStackPage.evaluate(async (openSource) => {
            const { DocStack } = (window as any).docstack;
            const open = new Function("openSource", `${openSource} return open;`)(openSource);
            const docStack = new DocStack();
            const name = `sandbox-refusing-${Date.now()}`;

            const stack = await open(docStack, name, [{
                name: "stamp", order: "before",
                run: `
                    if (String(document.title).length < 3) {
                        throw new Error("A title needs three characters");
                    }
                    return document;
                `,
            }], 2000);

            let refusal: string | null = null;
            try {
                await (await stack.getClass("Sandboxed"))!.addCard({ title: "no" });
            } catch (error: any) {
                refusal = String(error?.message ?? error);
            }
            const accepted: any = await (await stack.getClass("Sandboxed"))!.addCard({ title: "yes it is" });

            await docStack.removeStack(name, { destroy: true });
            return { refusal, accepted: accepted?.title };
        }, OPEN);

        // The body's own message, through the sandbox and out: a trigger refuses a write
        // by throwing, and that has to keep working or every validating trigger breaks.
        expect(result.refusal).toContain("A title needs three characters");
        // And a document that satisfies it still goes in.
        expect(result.accepted).toBe("yes it is");
    });

    it("runs a job body that computes, which is what a sandboxed job can do", async ({ docStackPage }) => {
        const result = await docStackPage.evaluate(async () => {
            const { DocStack } = (window as any).docstack;
            const { createWorkerEvaluator } = (window as any).docstackSandbox;
            const docStack = new DocStack();
            const name = `sandbox-job-${Date.now()}`;

            const hashContent = async (content: string) => {
                const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
                return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
            };

            const stack = await docStack.addStack({
                name, documentKey: "0".repeat(64),
                runtime: createWorkerEvaluator({ timeoutMs: 2000 }),
            });
            await stack.authenticate({ username: "system", password: "system" });

            // A computing job: parameters in, metadata out, nothing written. Which is
            // exactly the shape of the key-derivation job the engine used to carry as a
            // body - and the shape a sandbox can serve, because it needs no stack.
            const content = `
function execute(_stack, params) {
    const total = (params.values || []).reduce((sum, n) => sum + n, 0);
    return { metadata: { total, crypto: typeof crypto.subtle } };
}
`;
            await stack.db.bulkDocs([{
                _id: "Job-sum", "~class": "~Job", name: "Job-sum", type: "user",
                workerPlatform: "client", content, hash: await hashContent(content),
                isEnabled: true, isSingleton: false,
            }]);
            const run: any = await stack.jobEngine.executeJob("Job-sum", { values: [1, 2, 3] }, "manual");
            const stored: any = await stack.db.get(run._id);

            await docStack.removeStack(name, { destroy: true });
            return { status: stored?.status, metadata: stored?.finalMetadata };
        });

        expect(result.status).toBe("SUCCESS");
        expect(result.metadata?.total).toBe(6);
        // `crypto` is deliberately left in the sandbox: a job that derives key material -
        // which is what the engine's own auth job does - needs `crypto.subtle`, and it
        // grants no reach into the application.
        expect(result.metadata?.crypto).toBe("object");
    });
});
