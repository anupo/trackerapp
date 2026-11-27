#!/usr/bin/env node
// CI guard: fails when manifests disagree with VERSION or the changelog lacks an entry.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const v = read('VERSION').trim();
const found = {
  'app/package.json': JSON.parse(read('app/package.json')).version,
  'backend/package.json': JSON.parse(read('backend/package.json')).version,
  'app/app.json': JSON.parse(read('app/app.json')).expo.version
};
const errors = Object.entries(found).filter(([, x]) => x !== v).map(([f, x]) => `${f} is ${x}, expected ${v}`);
if (!read('CHANGELOG.md').includes(`## [${v}]`)) errors.push(`CHANGELOG.md has no entry for ${v}`);
if (!existsSync(path.join(root, `release-notes/${v}.md`))) errors.push(`release-notes/${v}.md is missing`);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`Versions OK (${v})`);
