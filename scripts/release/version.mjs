#!/usr/bin/env node
/**
 * Sets one version across the release set and keeps every internal reference in step.
 *
 * Usage: node scripts/release/version.mjs <version>      e.g. 2.0.0-beta.1
 *
 * For each package in RELEASE_SET it writes `version`, and `publishConfig.tag`: the
 * prerelease identifier for a prerelease (`2.0.0-beta.1` -> `beta`), so a bare
 * `npm publish` can never land a prerelease on `latest`; removed for a stable version.
 *
 * In every workspace package (released or not, e.g. `@docstack/server`) it rewrites the
 * ranges that point at a released package: the exact version for a prerelease (the line
 * moves together; a caret on a prerelease would also accept the next beta of a sibling),
 * `^<version>` for a stable one. `file:`/`link:`/`workspace:` specifiers are left alone.
 *
 * It does not touch package-lock.json: run `npm install --package-lock-only` afterwards.
 * It does not commit, tag or publish.
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RELEASE_SET, DEP_FIELDS } from './packages.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

const version = process.argv[2];
const match = version && SEMVER.exec(version);
if (!match) {
  console.error('Usage: node scripts/release/version.mjs <version>   (e.g. 2.0.0-beta.1)');
  process.exit(1);
}
const prerelease = match[4];
// `beta.1` -> `beta`; a numeric-only prerelease (`2.0.0-1`) has no name to tag with.
const tag = prerelease ? prerelease.split('.')[0] : undefined;
if (prerelease && (/^\d+$/.test(tag) || tag === 'latest')) {
  console.error(`Prerelease "${prerelease}" needs a name (e.g. beta.0), and it cannot be "latest".`);
  process.exit(1);
}
const range = prerelease ? version : `^${version}`;

const pkgDir = (name) => join(root, 'packages', name);
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
// Keep each file's indentation, so the diff is the version lines only.
const write = (file, json, raw) => {
  const indent = /^\{\n( +|\t)/.exec(raw)?.[1] ?? 2;
  writeFileSync(file, JSON.stringify(json, null, indent) + '\n');
};

const released = new Set(RELEASE_SET.map((name) => read(join(pkgDir(name), 'package.json')).name));

for (const dir of readdirSync(join(root, 'packages'))) {
  const file = join(pkgDir(dir), 'package.json');
  if (!existsSync(file)) continue;
  const raw = readFileSync(file, 'utf8');
  const pkg = JSON.parse(raw);
  const changes = [];

  if (RELEASE_SET.includes(dir)) {
    if (pkg.version !== version) changes.push(`version ${pkg.version} -> ${version}`);
    pkg.version = version;
    pkg.publishConfig = { ...pkg.publishConfig, access: 'public' };
    if (tag) pkg.publishConfig.tag = tag;
    else delete pkg.publishConfig.tag;
  }

  for (const field of DEP_FIELDS) {
    for (const [dep, spec] of Object.entries(pkg[field] ?? {})) {
      if (!released.has(dep) || /^(file|link|workspace):/.test(spec) || spec === range) continue;
      changes.push(`${field}.${dep} ${spec} -> ${range}`);
      pkg[field][dep] = range;
    }
  }

  // Untouched files are not rewritten: a reserialisation would reformat them.
  if (JSON.stringify(pkg) === JSON.stringify(JSON.parse(raw))) continue;
  write(file, pkg, raw);
  console.log(`${pkg.name}\n  ${changes.length ? changes.join('\n  ') : 'publishConfig'}`);
}

console.log(`\nNext: npm install --package-lock-only, then review and commit.`);
