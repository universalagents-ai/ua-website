// Copies the UA brain files named in public-brain.txt into brain/, and nothing else.
// brain/ is what the site's agent may read, and it is served publicly at /brain/<path>, so every
// answer can link the file it came from. Files no longer on the list are removed.
// The copy is committed: a pull request shows exactly what goes public, and a person merges it.
//
// Run: UA_BRAIN=~/Developer/ua-brain node scripts/sync-public-brain.mjs [ref]   (ref defaults to origin/main)

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { FORBIDDEN, readList } from '../lib/public-brain.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const brainRepo = process.env.UA_BRAIN || join(homedir(), 'Developer', 'ua-brain');
const ref = process.argv[2] || 'origin/main';
const git = (...args) => execFileSync('git', ['-C', brainRepo, ...args], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });

const paths = readList(readFileSync(join(root, 'public-brain.txt'), 'utf-8'));
const refused = paths.filter(p => FORBIDDEN.some(f => p === f || p.startsWith(f)));
if (refused.length) throw new Error(`public-brain.txt names private paths: ${refused.join(', ')}`);

if (ref.startsWith('origin/')) git('fetch', '-q', 'origin', ref.slice('origin/'.length));
const commit = git('rev-parse', ref).trim();

const out = join(root, 'brain');
rmSync(out, { recursive: true, force: true });
const files = [];
for (const path of paths) {
  const body = git('show', `${commit}:${path}`);
  mkdirSync(dirname(join(out, path)), { recursive: true });
  writeFileSync(join(out, path), body);
  files.push({ path, sha256: createHash('sha256').update(body).digest('hex') });
}
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ source: 'universalagents-ai/ua-brain', commit, files }, null, 2) + '\n');

const written = readdirSync(out, { recursive: true }).filter(f => f.endsWith('.md'));
console.log(`brain/: ${files.length} file(s) from ua-brain ${commit.slice(0, 8)} (${written.length} .md on disk)`);
