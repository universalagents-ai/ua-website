// "Pack your work", the beta's second skill: a person packs how they work into one file for another assistant.
// Held to the same Skills extension as the first (tests/mcp-beta.test.mjs). Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import beta from '../api/mcp-beta.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf-8');
const DIR = 'src/skills/pack-your-work';
const URI = 'skill://pack-your-work/SKILL.md';
const FORM_URI = 'skill://pack-your-work/assets/pack.md';
const MODERN = '2026-07-28';
const META = { 'io.modelcontextprotocol/protocolVersion': MODERN, 'io.modelcontextprotocol/clientInfo': { name: 'beta-test', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': {} };

async function now(method, params = {}) {
  const name = { 'prompts/get': params.name, 'resources/read': params.uri }[method];
  const res = { code: 200, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, status(c) { this.code = c; return this; }, json(v) { this.body = v; return this; }, send(v) { this.body = v; return this; }, end() { return this; } };
  const logs = [];
  const log = console.log;
  console.log = (...args) => logs.push(args.join(' '));
  try {
    await beta({ method: 'POST', headers: { 'mcp-protocol-version': MODERN, 'mcp-method': method, ...(name && { 'mcp-name': name }) }, body: { jsonrpc: '2.0', id: 1, method, params: { ...params, _meta: META } } }, res);
  } finally { console.log = log; }
  return { ...res, logs };
}
const sha = text => `sha256:${createHash('sha256').update(text).digest('hex')}`;

test('the pack skill is listed and served as written, each file with its digest', async () => {
  const { skills } = (await now('skills/list')).body.result;
  const skill = skills.find(s => s.uri === URI);
  assert.deepEqual(skill.resources.map(r => r.uri), [URI, FORM_URI].sort());
  for (const { uri, digest, size } of skill.resources) {
    const [{ text }] = (await now('resources/read', { uri })).body.result.contents;
    assert.equal(text, read(uri.replace('skill://pack-your-work', DIR)));
    assert.deepEqual([digest, size], [sha(text), Buffer.byteLength(text)]);
  }
  assert.deepEqual((await now('skills/get', { uri: URI })).body.result.skill, skill);
});

test('it is in Agent Skills format, short enough to load, and every file it names exists', async () => {
  const { frontmatter } = (await now('skills/get', { uri: URI })).body.result.skill;
  const file = read(`${DIR}/SKILL.md`);
  assert.equal(Object.entries(frontmatter).map(([k, v]) => `${k}: ${v}`).join('\n'), file.match(/^---\n([\s\S]*?)\n---\n/)[1]);
  assert.equal(frontmatter.name, 'pack-your-work');
  assert.ok(frontmatter.description.length <= 1024);
  assert.ok(file.split(/\n---\n/)[1].split(/\s+/).filter(Boolean).length < 800, 'its body under 800 words');
  for (const path of file.matchAll(/`(assets\/[^`]+)`/g)) read(`${DIR}/${path[1]}`);
});

test('it keeps their words, keeps method and client apart, and carries nothing it must not', () => {
  const skill = read(`${DIR}/SKILL.md`);
  for (const says of [/word for word, exactly as stored/, /"stated by me" or "inferred"/, /Count only what you found/, /Export memory/, /count nothing from memory alone/, /project's own instructions and memory word for word/, /pack-files\.zip/, /Name no client in a method/,
    /never a decision later reversed/, /never the contents/, /final or replaced/, /pack this project/, /strike anything/, /wait for their answer before you save/, /exactly as written/, /fenced block/,
    /Never invent/, /Never write a password, key or token/, /Leave out anything personal/, /only by its kind/, /by role/]) assert.match(skill, says);
  const form = read(`${DIR}/assets/pack.md`);
  for (const part of ['## About me', '## The jobs I do again and again', '## My methods', '## My clients\' work', '## Left out', '"the client"', '· stated by me', '· inferred', '· final', '· replaced']) assert.ok(form.includes(part), part);
  // A public skill names no agency, client or person of ours.
  assert.doesNotMatch(skill + form, /\bLC\b|Cat's Pride|QuikTrip|Hudson|Island|Mia|Anthony|Tristan/);
  const rules = JSON.parse(read('scripts/agent-check.py').match(/^SCAN_RULES = json\.loads\(r"""([\s\S]*?)"""\)/m)[1]);
  for (const phrase of rules.phrases) assert.doesNotMatch(skill + form, new RegExp(phrase, 'i'));
});

test('the prompt of the same name carries the skill and the blank pack, and logs nothing', async () => {
  const prompt = (await now('prompts/list')).body.result.prompts.find(p => p.name === 'pack-your-work');
  assert.equal(prompt.title, 'Pack your work');
  assert.deepEqual(prompt.arguments.map(a => [a.name, a.required]), [['what', false]]);
  const got = await now('prompts/get', { name: 'pack-your-work', arguments: { what: 'only the launch project' } });
  const { text } = got.body.result.messages[0].content;
  for (const part of ['Name no client in a method', '## My methods', 'What to bring: only the launch project']) assert.ok(text.includes(part), part);
  assert.ok(!text.includes('description:'), 'no frontmatter');
  assert.deepEqual(got.logs, []);
  assert.ok((await now('prompts/get', { name: 'pack-your-work' })).body.result.messages[0].content.text.includes('# Pack your work'));
  assert.equal((await now('prompts/get', { name: 'pack-your-work', arguments: { what: 3 } })).body.error.code, -32602);
});

test('the server says what the pack skill is for, after the first skill', async () => {
  const { instructions } = (await now('server/discover')).body.result;
  assert.ok(instructions.indexOf('Teach Claude your writing style') < instructions.indexOf('Pack your work'));
  assert.ok(instructions.includes(URI));
  assert.match(instructions, /"pack my work"/);
  const form = (await now('resources/list')).body.result.resources.find(r => r.uri === FORM_URI);
  assert.deepEqual([form.title, form.mimeType], ['Blank work pack', 'text/markdown']);
});
