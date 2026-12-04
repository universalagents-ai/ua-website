// The site agent reads only brain/, and brain/ holds only what public-brain.txt names, byte for byte
// what the manifest says. Run: node --test tests/*.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { FORBIDDEN, readList } from '../lib/public-brain.mjs';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root));
const listed = readList(read('public-brain.txt').toString());
const onDisk = existsSync(new URL('brain/', root))
  ? readdirSync(new URL('brain/', root), { recursive: true, withFileTypes: true })
      .filter(d => d.isFile() && d.name !== 'manifest.json')
      .map(d => `${d.parentPath ?? d.path}/${d.name}`.split('/brain/')[1])
  : [];
const manifest = existsSync(new URL('brain/manifest.json', root)) ? JSON.parse(read('brain/manifest.json')) : { files: [] };

test('no listed path sits in a private folder', () => {
  assert.deepEqual(listed.filter(p => FORBIDDEN.some(f => p.startsWith(f))), []);
});

test('brain/ holds exactly the listed files', () => {
  assert.deepEqual([...onDisk].sort(), [...listed].sort());
  assert.deepEqual(manifest.files.map(f => f.path).sort(), [...listed].sort());
});

test('every copied file matches its manifest hash', () => {
  for (const { path, sha256 } of manifest.files) {
    assert.equal(createHash('sha256').update(read(`brain/${path}`)).digest('hex'), sha256, path);
  }
});
