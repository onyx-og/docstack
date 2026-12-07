#!/usr/bin/env node
/**
 * Builds and publishes the release set as a prerelease. A dry run unless `--publish`.
 *
 * Usage:
 *   node scripts/release/publish.mjs              build, then `npm publish --dry-run` each
 *   node scripts/release/publish.mjs --publish    build, then publish for real
 *   add --skip-build to reuse the current lib/ outputs
 *
 * Prereleases only: it refuses a stable version, and it never publishes to `latest`.
 * Each package goes out with an explicit `--tag <prerelease id>` (and carries the same
 * tag in publishConfig, set by version.mjs). Promoting a version to `latest` is a
 * separate, manual `npm dist-tag` step and not part of this script.
 *
 * Preflight, all before anything is built or published:
 * - every package in the set has the same prerelease version, and publishConfig.tag is
 *   its prerelease id;
 * - every internal `@docstack/*` dependency of the set points at exactly that version;
 * - with --publish: the git tree is clean, npm is logged in, and no package in the set
 *   is already on the registry at that version (a dry run only reports these).
 *
 * Packages publish in RELEASE_SET order, dependencies first. If one fails, the run stops;
 * rerunning skips the ones that are already on the registry.
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { RELEASE_SET, DEP_FIELDS } from './packages.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = new Set(process.argv.slice(2));
const live = args.has('--publish');
const skipBuild = args.has('--skip-build');
for (const arg of args) {
  if (!['--publish', '--skip-build'].includes(arg)) fail(`Unknown option ${arg}`);
}

/** Runs a command in the repo root; returns its result without throwing. */
function run(cmd, cmdArgs, { quiet = false } = {}) {
  return spawnSync(cmd, cmdArgs, {
    cwd: root,
    encoding: 'utf8',
    stdio: quiet ? 'pipe' : 'inherit',
    shell: process.platform === 'win32',
  });
}

function fail(message) {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

// ── Preflight ────────────────────────────────────────────────────────────────
const pkgs = RELEASE_SET.map((dir) => ({
  dir,
  json: JSON.parse(readFileSync(join(root, 'packages', dir, 'package.json'), 'utf8')),
}));
const names = new Set(pkgs.map((p) => p.json.name));
const version = pkgs[0].json.version;
const problems = [];

for (const { json } of pkgs) {
  if (json.version !== version) problems.push(`${json.name} is ${json.version}, not ${version}`);
}
const prerelease = /^\d+\.\d+\.\d+-([0-9A-Za-z-]+)/.exec(version)?.[1];
if (!prerelease) fail(`${version} is not a prerelease. This script publishes prereleases only.`);
const tag = prerelease;
if (tag === 'latest' || /^\d+$/.test(tag)) fail(`Prerelease ${version} has no usable tag name.`);

for (const { json } of pkgs) {
  if (json.publishConfig?.tag !== tag) {
    problems.push(`${json.name} publishConfig.tag is ${json.publishConfig?.tag ?? 'unset'}, not ${tag}`);
  }
  if (json.publishConfig?.access !== 'public') problems.push(`${json.name} publishConfig.access is not public`);
  if (json.private) problems.push(`${json.name} is private`);
  for (const field of DEP_FIELDS) {
    for (const [dep, spec] of Object.entries(json[field] ?? {})) {
      if (names.has(dep) && field !== 'devDependencies' && spec !== version) {
        problems.push(`${json.name} ${field}.${dep} is ${spec}, not ${version}`);
      }
    }
  }
}
if (problems.length) {
  fail(`The release set is not in step (run scripts/release/version.mjs ${version}):\n  ${problems.join('\n  ')}`);
}

const blockers = [];
const status = run('git', ['status', '--porcelain', '--untracked-files=no', '--ignore-submodules'], { quiet: true });
if (status.stdout.trim()) blockers.push(`the git tree has uncommitted changes:\n${status.stdout}`);

if (live) {
  const who = run('npm', ['whoami'], { quiet: true });
  if (who.status !== 0) blockers.push('npm is not logged in (npm login)');
  else console.log(`npm user: ${who.stdout.trim()}`);
}

const pending = [];
for (const p of pkgs) {
  const seen = run('npm', ['view', `${p.json.name}@${version}`, 'version'], { quiet: true });
  if (seen.status === 0 && seen.stdout.trim() === version) {
    console.log(`${p.json.name}@${version} is already on the registry: skipped`);
  } else pending.push(p);
}
if (!pending.length) fail(`Every package is already published at ${version}.`);

if (blockers.length) {
  if (live) fail(blockers.join('\n'));
  for (const b of blockers) console.warn(`! (would block --publish) ${b}`);
}

console.log(`\n${live ? 'PUBLISHING' : 'Dry run'}: ${version} under the "${tag}" dist-tag`);
console.log(`  ${pending.map((p) => p.json.name).join('\n  ')}\n`);

// ── Build ────────────────────────────────────────────────────────────────────
// The whole set first, so nothing is published unless everything builds.
if (!skipBuild) {
  for (const { dir, json } of pending) {
    console.log(`── build ${json.name}`);
    if (run('npm', ['run', 'build', '--workspace', `packages/${dir}`]).status !== 0) {
      fail(`${json.name} failed to build; nothing was published.`);
    }
  }
}

// ── Publish ──────────────────────────────────────────────────────────────────
for (const { dir, json } of pending) {
  console.log(`\n── publish ${json.name}@${version}${live ? '' : ' (dry run)'}`);
  const publishArgs = ['publish', '--workspace', `packages/${dir}`, '--tag', tag];
  if (!live) publishArgs.push('--dry-run');
  if (run('npm', publishArgs).status !== 0) fail(`${json.name} failed to publish; stopped here.`);
}

if (live) {
  console.log('\nDist-tags now:');
  for (const { json } of pending) {
    const tags = run('npm', ['view', json.name, 'dist-tags', '--json'], { quiet: true });
    const parsed = tags.status === 0 ? JSON.parse(tags.stdout) : {};
    console.log(`  ${json.name}  ${JSON.stringify(parsed)}`);
    // A package new to the registry may get `latest` on its first publish; reported, not changed.
    if (parsed.latest === version) console.log(`    note: latest points at ${version} (first publish of this package)`);
  }
}
console.log(`\n✓ ${live ? 'Published' : 'Dry run complete'}.`);
