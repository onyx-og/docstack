---
title: "Upgrade to 2.0"
description: "What 2.0 changes for an application already running on 0.x or 1.x: the stored-data strictness, the API changes, what to run before you upgrade, and what is still coming."
sidebar_position: 2
---

2.0 makes the data model something TypeScript can see. Most of that is additive — you can adopt it a class at a time — but some of it is **stricter about data you already have**, and those are the parts worth reading before you install anything.

This page covers what changes and what to do about it. The reasoning behind each change is in [ADR-0048](https://github.com/onyx-og/docstack/blob/main/specs/adr/0048-the-data-model-is-declared-in-code.md) and the package changelogs.

## Before you upgrade: find out what would break

```bash
npx @docstack/cli doctor --patches src/patches
```

`doctor` reads your patch chain and lists every attribute whose **stored values 2.0 would newly reject**. You do not need a declared model for this, and you do not need to restructure anything: if your chain is an array in source — `export const PATCHES = [...]`, which is how it was written before 2.0 — point `--patches` straight at that file.

```bash
npx @docstack/cli doctor --patches src/data/schema.ts
```

If one module holds more than one chain, it will refuse to pick between them and tell you how to name one:

```bash
npx @docstack/cli doctor --patches 'src/data/schema.ts#WORKSPACE_PATCHES'
```

A real report looks like this:

```
note: [data] 8 attribute(s) are stricter in 2.0 than when existing documents were written.
  This process cannot read your data - it lives where the application runs - so check
  these where it does, before upgrading. A document that fails is still readable; it is
  the next WRITE that is refused.
    - Profile.createdTimestamp (integer: rejects a decimal, which it used to accept)
    - Settings.theme (enum: accepts only the declared string members; a numeric enum
      used to reject everything)
```

**It cannot check the data itself, and does not pretend to.** Your documents live in a browser's IndexedDB, a native store or a server volume — none of which a terminal can open. The list tells you *which attributes to look at*; running the check belongs in your app, where the database is.

Note what a failure means: a document that no longer validates is **still readable**. It is the next write to it that is refused. So the risk is a user editing an old record, not an app that will not start.

## What is stricter about stored data

Each of these was a case where the declaration did not mean what it read like.

| Attribute | Before | 2.0 |
| :--- | :--- | :--- |
| `integer` | accepted `1.5` — no integer check was applied at all | rejects a decimal |
| `enum` | config allowed numbers, and `z.enum` then rejected *every* value, so a numeric enum had never accepted one | string members only; a non-string raises a named error |
| `date` | threw `Unsupported schema type` when the class was built, so the type was unusable | an ISO-8601 string in UTC; `format: "date"` for date-only. Offsets are refused so lexicographic order matches chronological order |
| `defaultValue` | accepted on a write and **stored nothing** — `mandatory` with a default validated and persisted no value | written on a document's **first** write |
| `object` | stripped unknown keys while parsing | keeps them (`z.looseObject`) |

The first two are the ones to check your data against. `date` and `object` change nothing already stored, and `defaultValue` adds values rather than rejecting them.

**On defaults specifically:** documents written before 2.0 do not have the filled value. A read of such a document gives `undefined` where `InferDoc` promises a value. That is a migration concern rather than a typing one — a `postApply` job in your next patch is the place to backfill, and `doctor` lists the attributes that declare defaults so you know which.

## What changes in the API

- **`Class.get(id)` returns one document, not a one-element array.** The implementation took rest parameters, so its single-id branch could never run. If you wrote `(await cls.get(id))[0]`, drop the `[0]`. Several ids still return an array.
- **A write returns the document it wrote.** `addCard` and `updateCard` used to hand back a draft the pipeline had never touched — missing filled defaults and the `~createdBy` / `~updatedBy` attribution. They return the stored document now. If you re-read after writing just to get the real values, you can stop.
- **A failed write rejects instead of hanging.** `updateCard`, `addOrUpdateCard`, `Class.build` and `Domain.build` were written as `new Promise(async …)`, which never forwarded a rejection: the promise never settled. **Code that never handled a rejection from these will now see one** — most visibly a `conflict` when two writes race for one document. That is the one change here that can surface as a new error in working code, so it is worth a look at your error handling before you ship.
- **These four reject with `Error` objects** rather than bare strings.
- **`createRelationDoc` returns the relation at the revision it was written at**, so a relation that landed is distinguishable from one that did not.
- **A patch declaring an attribute the engine cannot build is refused.** Before, it applied and left a class that could not be built: reads and writes to it failed, the whole class list failed with it, and — worst — *any later patch touching that class failed to apply*, so neither repairing nor dropping the attribute was possible. If you have ever seen `getClasses` fail with something like `Invalid attribute type`, that is this, and the chain is where it lives. The symptom changes: instead of one broken class, a **fresh install replays the chain and refuses to open**. Loud, but recoverable — fix the patch and reinstall, which was not previously an option.
- **A schema key and its attribute's own `name` must agree.** `schema: { x: { name: "wrong", … } }` used to register an attribute called `wrong` and ignore the key, silently. It is refused now.
- **`docstack.` is a reserved handler-name prefix.** Only relevant if you use `defineHandler` (below), but it is a hard failure: a stack refuses to open if your model registers a name under it, because that prefix is how the engine names its own.
- **`~Job` documents may carry `handler` instead of `content`.** `content` and `hash` are optional on the class model now, with exactly one of `content` and `handler` required. If you validate job documents yourself, loosen it. The engine's own `Job-Auth-Classic` is a `handler` reference as of this release, so if you read its `content` you will find none.

## Triggers and jobs can be compiled

A trigger's `run` and a job's `content` are JavaScript **stored in a document**, hydrated with `new Function` when they fire. That keeps working and is not going away — end users define triggers, and a string is how they do it. But for logic *you* wrote, 2.0 adds a better form: declare the function in your own code and let the document carry only its name.

```typescript
import { defineClass, defineHandler, defineModel, a, type InferDoc } from '@docstack/client/model';

type PostDoc = InferDoc<typeof Post>;

export const generateSlug = defineHandler('blog.generateSlug', {
    kind: 'trigger',
    run: (doc: PostDoc, ctx) => ({ ...doc, slug: doc.title.toLowerCase().replace(/\s+/g, '-') }),
});

export const Post = defineClass('Post', {
    attributes: { title: a.string({ mandatory: true }), slug: a.string() },
    triggers: [{ name: 'generate-slug', order: 'before', handler: generateSlug }],
});

export const model = defineModel({ classes: [Post] });
```

Then hand the registry over when the stack opens: `new DocStack({ name, patches, handlers: model.handlers })`.

What you get for it: TypeScript checks the body against the document type, your build versions it, it runs on a host with no JavaScript interpreter, and it can `import` anything your bundler resolves — which is what makes a real integration possible in a job. What it costs: it ships with your app, so an end user cannot write one, and changing it is a release rather than a data change.

A name that your build does not register is an error **when the stack opens**, not at the first write, and `docstack revision --check` catches it in CI. That is deliberate: the alternative is a write that silently skipped its trigger, and then two devices deriving different data from the same input.

### Sandboxing the bodies you did not write

If you accept end-user trigger bodies, `new Function` is not what you want running them: it has your application's authority and no time limit, so `while (true)` in a body hangs the write pipeline on every device that received the class. 2.0 adds a seam and a sandbox:

```typescript
import { createWorkerEvaluator } from '@docstack/client/sandbox';

const docstack = new DocStack({ name: 'app', patches, runtime: createWorkerEvaluator({ timeoutMs: 500 }) });
```

Each body runs in a Worker and is terminated if it outruns its budget, with the write refused rather than applied without its trigger. The trade is that nothing live crosses the boundary: a body that derives from its document works unchanged, and one that reaches `stack` is refused and told to become a compiled handler. [Validate & react with triggers](./guides/triggers.md#sandboxing-a-run-body) has the detail.

`runtime: null` installs no evaluator at all, and then any `run` or `content` body is refused. A stack still opens and authenticates normally, because the engine's own handlers are compiled.

**One thing to plan for.** Nothing here changes today's default: the in-process evaluator is still installed unless you say otherwise, so your existing bodies keep working untouched. A later release makes "none" the default and moves that evaluator out of the client, so that an application which cannot execute code it did not ship is provable from its dependency list. Moving your own logic to compiled handlers now is how you get ahead of it.

## What changes in packaging

- **Every package goes to 2.0.0 together**, so you can pin `2.x` across `client`, `react`, `shared` and the adapters instead of tracking four version lines.
- **Zod is a peer dependency** of `@docstack/shared`. Install `zod@^4` yourself. This is what makes an application resolve **one** copy: two copies are two schema identities, and a schema built by one and parsed by the other fails in ways that read as a validation bug. `doctor` reports it if you have two.
- **`@docstack/client/model`** is a new entry point carrying the model builders with no engine behind them. Your model file imports from there, because the CLI loads it in Node and the main entry carries the storage layer.
- **If your `tsconfig` sets `compilerOptions.types`, add `"pouchdb"`.** Setting it at all turns off automatic `@types` inclusion, and DocStack's engine-facing types are declared through the ambient `PouchDB` namespace; without it they silently resolve to `any` and `skipLibCheck` hides why. The Vite React template sets it. `doctor` reports this too.

## Adopting the declared model

Nothing above requires it, and the untyped `Class` API is unchanged — runtime-created and `simple` classes still need it. When you are ready:

```bash
npx docstack init          # a starter model, its first patch, the scripts, an AGENTS.md section
```

[Declare your model in code](./guides/code-defined-model.md) is the guide. Two things to know when converting an existing app:

1. **Your existing patches stay.** Generate the next one from the model and leave history alone; `revision --autogenerate` diffs the model against what the chain already produces, so a converted model with matching patches generates nothing.
2. **Do not mix runtime class edits with a declared model on the same class.** `Class.create` and `addAttribute` stay supported and stay untyped, but a typed wrapper describes the class *as declared* — if a runtime edit has changed the stored class since, the types describe something the database no longer holds.

## Still coming

These are part of 2.0 as planned but are **not** in the model-track releases, so they do not affect an upgrade today:

- **An explicit `backend:` option**, selecting the built-in engine or a PouchDB instance, with PouchDB becoming an optional peer dependency.
- **The runtime evaluator becoming opt-in**: the default changing from "installed" to "none", and the in-process evaluator moving out of `@docstack/client`. Compiled handlers and the sandbox have landed (above); this is the part that changes a default, so it waits for a release that is allowed to.
- **A sandbox for Node**, and a way for a sandboxed body to reach the stack under a declared authority — which is what would let an end user's body do anything beyond deriving from its own document.

The embedded-JS port track (`docstack-headless`) is **dropped**, not deferred. A host without a WebView is served by the Rust core instead.
