#!/usr/bin/env node
// Usage: node scripts/bump-version.mjs <major|minor|patch|x.y.z>
// Single source of truth is the VERSION file; this keeps every manifest in sync.
// Store build numbers (iOS buildNumber / Android versionCode) are auto-incremented by EAS (eas.json).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = (p) => path.join(root, p);
const readJson = (p) => JSON.parse(readFileSync(file(p), 'utf8'));
const writeJson = (p, d) => writeFileSync(file(p), JSON.stringify(d, null, 2) + '\n');

export function nextVersion(current, bump) {
  if (/^\d+\.\d+\.\d+$/.test(bump)) return bump;
  const [maj, min, pat] = current.split('.').map(Number);
  if (bump === 'major') return `${maj + 1}.0.0`;
  if (bump === 'minor') return `${maj}.${min + 1}.0`;
  if (bump === 'patch') return `${maj}.${min}.${pat + 1}`;
  throw new Error('Use major, minor, patch or an explicit x.y.z version');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const current = readFileSync(file('VERSION'), 'utf8').trim();
  const next = nextVersion(current, process.argv[2] || '');

  writeFileSync(file('VERSION'), next + '\n');
  for (const p of ['app/package.json', 'backend/package.json']) writeJson(p, { ...readJson(p), version: next });
  const app = readJson('app/app.json');
  app.expo.version = next;
  writeJson('app/app.json', app);

  console.log(`Version ${current} -> ${next}`);
  console.log('Next: add a CHANGELOG.md entry and release-notes/' + next + '.md, then git tag v' + next);
}
