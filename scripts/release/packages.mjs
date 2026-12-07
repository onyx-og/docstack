/**
 * The release set: the `@docstack/*` packages that are versioned and published together
 * as one line (2.0.md §5), in publish order — every package comes after the packages it
 * depends on, so a consumer never resolves a version that is not on the registry yet.
 *
 * Not in the set, deliberately:
 * - `@docstack/server` — does not compile yet; joins the line once it does.
 * - the pouchdb adapters — join at a later beta (two of them are submodules with their
 *   own repositories, versioned there).
 * - `@docstack/ui` and `@docstack/docs` — applications, not libraries.
 *
 * Adding a package here is the whole change needed for `version.mjs` and `publish.mjs`
 * to pick it up.
 */
export const RELEASE_SET = [
  /** Types and builders; no `@docstack/*` dependencies. */
  'shared',
  /** The access-policy engine (prebuilt WASM); no `@docstack/*` dependencies. */
  'abe',
  /** Bundles shared and abe; its declarations import `@docstack/shared`. */
  'client',
  /** Imports `@docstack/shared` at runtime; loads the app's model through the app's client. */
  'cli',
  /** Imports `@docstack/client` at runtime. */
  'react',
];

/** The dependency fields whose `@docstack/*` ranges follow the release version. */
export const DEP_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];
