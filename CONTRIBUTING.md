# Contributing to DocStack

Contributions are welcome. Before opening a PR, please make sure your change builds cleanly and the relevant package's test suite passes.

See [AGENTS.md](AGENTS.md) for the full policy on repository layout, code style, and when cross-package integration tests are expected.

## Why tests matter here

Because DocStack packages share types and runtime behavior across a monorepo (`shared` → `client`/`server` → `react`/`ui`), a change that looks safe in isolation can silently break a consumer. The test suites are what catch that — and in practice they catch more than just regressions: they're also the first thing to notice broken build pipelines, misconfigured plugins, or data seeded by a system patch that no longer matches its own schema. A PR that "looks right" but skips tests is not considered reviewable — **tests are a required part of the contribution, not an optional follow-up.**

Concretely:

* **New functions, branches, or conditions** should ship with tests that exercise them.
* **Bug fixes must include a regression test** — a test that fails on `main` and passes with your fix. This is how a fix stays fixed.
* **Don't weaken a test to make it pass.** If a test's expectation seems wrong, that's worth raising explicitly (in the PR description, or as a question) rather than quietly loosening an assertion — tests exist to enforce real behavior, and a validation check that's disabled "to unblock CI" defeats the point of having it.

## Running tests per package

Each package runs its own suite from its own directory (`cd packages/<name>` first):

| Package | Runner | Command |
|---|---|---|
| `@docstack/client` | Playwright (real browser) | `npm run test` |
| `@docstack/client` | type-level tests, which fail by failing to compile | `npm run test:types` |
| `@docstack/cli` | `node --test`, driving the real command against throwaway projects | `npm run test` |
| `@docstack/server` | `node --test` (Node's built-in runner) | `npm run test` |
| `@docstack/ui` | Playwright smoke test against the production build | `npm run test` |
| `@docstack/abe` | Node smoke script | `npm run test` |

`examples/react-todo` is not a package but is checked like one: `npx tsc -b` typechecks the application against its own strict config, and `npm run revision:check` fails when its declared model and its generated patch chain disagree. It is the only place the library is consumed the way an application consumes it, so it catches things no package suite can — a public type that resolves to `any` in a consumer, for instance.

Cross-package/integration tests exist for scenarios spanning multiple packages (e.g. client + server). These are heavier and are **not** run automatically as part of a normal package change — see [AGENTS.md](AGENTS.md) for the full policy on when to run them.

## What CI runs

[`.github/workflows/tests.yml`](.github/workflows/tests.yml) runs, on every pull request and every push to `main` and `develop`: the `shared`, `client`, `react` and `cli` builds, the client's type-level tests, the CLI suite, the client's Playwright suite, and the example's typecheck and `revision --check`.

It does **not** run `@docstack/server` (it does not currently compile), `@docstack/ui`'s smoke test (it needs a production build and a served app — it is a pre-publish gate), `@docstack/abe` or the adapter submodules. The workflow's own header says why for each, and what it would take to add one. A red run there means the change is broken, so anything added to that file should be green locally first.

## Releasing 2.0 prereleases

The 2.0 line is published to npm as prereleases (`2.0.0-beta.N`) under the `beta`
dist-tag, so applications can depend on `@docstack/*@beta` instead of building this
repository. Versions follow [2.0.md §5](2.0.md): the packages move together as one line.
`latest` stays on the 0.x releases until 2.0.0 itself ships.

The release set lives in [`scripts/release/packages.mjs`](scripts/release/packages.mjs):
`shared`, `abe`, `client`, `cli` and `react`, in publish order. `@docstack/server` joins
once it compiles, and the pouchdb adapters join at a later beta.

1. **Version.** `npm run release:version -- 2.0.0-beta.1` sets the version on every package
   in the set. It pins their internal `@docstack/*` dependencies, including the server's,
   to exactly that version and sets `publishConfig.tag` to `beta`. Then run
   `npm install --package-lock-only`, review the diff and commit it.
2. **Gate.** Run the suites from the table above for the released packages, and the
   `examples/react-todo` checks.
3. **Dry run.** `npm run release:dry` builds the whole set, then runs
   `npm publish --dry-run --tag beta` for each package. Check the file lists it prints.
4. **Publish.** Start from a clean tree and `npm login`, then run `npm run release:publish`.
   It refuses a stable version, a set that is not in step, a dirty tree, or no npm
   login. It skips packages already on the registry at that version, so a failed run can
   be rerun. When it finishes it prints each package's dist-tags.

A package that has never been published may have `latest` pointed at its first beta by
the registry, because it has no `latest` yet. The script reports it if that happens. It
never moves `latest` on packages that already have one.

Consumers install with `npm install @docstack/client@beta` or pin an exact version.
Note that a caret range like `^2.0.0-beta.0` also accepts later betas.

## `@docstack/client`'s Playwright suite — what to know

This package's tests run in a real Chromium instance loading the actual compiled library, so a few things are worth knowing before you run it:

* `npm run test` first rebuilds the package (`pretest` runs `npm run build && npm run build:vendor`) — the library bundle and its browser vendor bundle must be current, since the tests load them directly via a static test page (`test/index.html`), not the TypeScript source.
* Playwright needs its browser binaries installed once per machine: `npx playwright install chromium` (add `--with-deps` the first time to pull in required OS libraries, e.g. via `npx playwright install-deps chromium`, if you're on a fresh Linux box).
* If you're on a very recent Linux distro that Playwright doesn't yet recognize, browser install/launch may fail with an "OS not supported" error. Set `PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=<closest supported platform>` (e.g. `ubuntu24.04-x64`) to work around it — this is a Playwright limitation, not a DocStack one.
* `playwright.config.ts` reuses an already-running dev server on port 3000 outside of CI (`reuseExistingServer`), so a stale server from a previous run won't necessarily reflect your latest build — if results look stale, kill anything listening on port 3000 and rerun.
* Tests run in parallel by default locally. If a failure looks timing-related (e.g. only reproduces intermittently), rerun with `npx playwright test --workers=1` to rule out cross-test resource contention before assuming it's a real bug.

### Benchmarks

The client's performance suite is skipped unless explicitly enabled:

```bash
cd packages/client
BENCH=1 npx playwright test zz-bench --reporter=list
```

It reports timings and backend query counts for the hot paths (writes, `findDocuments`, SQL planning and pushdown, joins, top-K, streaming, transactions), and also gates correctness assertions on those paths. The figures quoted in the READMEs come from this suite and are recorded in the relevant ADR under `specs/adr/`.

## Architecture decisions

Non-trivial changes are recorded as ADRs in [`specs/adr/`](specs/adr/). If your change alters an invariant one of them states, update or supersede that ADR in the same PR — the ADRs are the reason the code looks the way it does, and a silent divergence costs more than the write-up.
