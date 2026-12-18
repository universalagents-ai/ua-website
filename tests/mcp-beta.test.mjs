// The beta server at /mcp/beta: /mcp's tools plus the "Teach Claude your writing style" skill, prompt and blank note.
// "Pack your work", the second skill, has its own file: tests/mcp-beta-pack.test.mjs.
// Held to the MCP Skills extension and revision 2026-07-28. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import beta from '../api/mcp-beta.mjs';
import live, { TOOLS } from '../api/mcp.mjs';
import { CORPUS } from '../lib/ask.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf-8');
const SKILL_URI = 'skill://teach-claude-your-writing-style/SKILL.md';
const NOTE_URI = 'skill://teach-claude-your-writing-style/assets/lesson-note.md';
const DIR = 'src/skills/teach-claude-your-writing-style';
const MODERN = '2026-07-28';
const META = { 'io.modelcontextprotocol/protocolVersion': MODERN, 'io.modelcontextprotocol/clientInfo': { name: 'beta-test', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': {} };

async function send(handler, { method = 'POST', headers = {}, body }) {
  const res = {
    code: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.code = code; return this; },
    json(value) { this.body = value; return this; },
    send(value) { this.body = value; return this; },
    end() { return this; },
  };
  const logs = [];
  const log = console.log;
  console.log = (...args) => logs.push(args.join(' '));
  try { await handler({ method, headers, body }, res); } finally { console.log = log; }
  return { ...res, logs };
}
const old = (handler, method, params, headers) => send(handler, { headers, body: { jsonrpc: '2.0', id: 1, method, params } });
function now(method, params = {}, { headers = {}, meta = META, id = 1 } = {}) {
  const name = { 'tools/call': params.name, 'prompts/get': params.name, 'resources/read': params.uri }[method];
  return send(beta, {
    headers: { 'mcp-protocol-version': MODERN, 'mcp-method': method, ...(name && { 'mcp-name': name }), ...headers },
    body: { jsonrpc: '2.0', id, method, params: { ...params, _meta: meta } },
  });
}
const sha = text => `sha256:${createHash('sha256').update(text).digest('hex')}`;

test('server/discover declares the Skills extension, resources and prompts on revision 2026-07-28', async () => {
  const { code, body: { result } } = await now('server/discover');
  assert.equal(code, 200);
  assert.ok(result.supportedVersions.includes(MODERN));
  assert.deepEqual(result.capabilities.extensions, { 'io.modelcontextprotocol/skills': {} });
  assert.ok(result.capabilities.resources && result.capabilities.prompts && result.capabilities.tools);
  assert.ok(result.instructions.includes(SKILL_URI));
});

test('every complete result says so, names the server, and the cacheable ones carry ttlMs and cacheScope', async () => {
  const cacheable = [['server/discover'], ['tools/list'], ['prompts/list'], ['resources/list'], ['resources/templates/list'], ['resources/read', { uri: NOTE_URI }], ['skills/list'], ['skills/get', { uri: SKILL_URI }]];
  const plain = [['tools/call', { name: 'ask_universal_agents', arguments: { question: 'What does it cost?' } }], ['prompts/get', { name: 'teach-claude-your-writing-style', arguments: { draft: 'a', edited: 'b' } }]];
  for (const [method, params] of [...cacheable, ...plain]) {
    const { code, body: { result } } = await now(method, params);
    assert.equal(code, 200, method);
    assert.equal(result.resultType, 'complete', method);
    assert.equal(result._meta['io.modelcontextprotocol/serverInfo'].name, 'universal-agents-beta', method);
    const keeps = cacheable.some(([m]) => m === method);
    assert.deepEqual([Number.isInteger(result.ttlMs) && result.ttlMs >= 0, result.cacheScope], keeps ? [true, 'public'] : [false, undefined], method);
  }
});

test('skills/list is a complete manifest: each file once, with the digest and size of the bytes resources/read returns', async () => {
  const { body: { result: { skills } } } = await now('skills/list');
  assert.deepEqual(skills.map(s => s.uri), [SKILL_URI, 'skill://pack-your-work/SKILL.md']);
  const [skill] = skills;
  assert.equal(skill.uri, SKILL_URI);
  const onDisk = readdirSync(new URL(DIR, root), { recursive: true, withFileTypes: true }).filter(f => f.isFile() && !f.name.startsWith('.')).length;
  assert.equal(skill.resources.length, onDisk);
  assert.deepEqual(skill.resources.map(r => r.uri).sort(), [SKILL_URI, NOTE_URI].sort());
  for (const { uri, digest, size } of skill.resources) {
    const { body: { result: { contents } } } = await now('resources/read', { uri });
    assert.equal(contents.length, 1);
    assert.deepEqual([contents[0].uri, contents[0].mimeType], [uri, 'text/markdown']);
    assert.equal(digest, sha(contents[0].text));
    assert.equal(size, Buffer.byteLength(contents[0].text));
    assert.equal(contents[0].text, read(uri.replace('skill://teach-claude-your-writing-style', DIR)), 'served as written');
  }
  assert.deepEqual((await now('skills/get', { uri: SKILL_URI })).body.result.skill, skill, 'skills/get returns the same entry');
});

test('the skill is in Agent Skills format, and its listed frontmatter is the file\'s own', async () => {
  const { body: { result: { skill: { frontmatter, uri } } } } = await now('skills/get', { uri: SKILL_URI });
  const file = read(`${DIR}/SKILL.md`);
  const head = file.match(/^---\n([\s\S]*?)\n---\n/)[1];
  assert.equal(Object.entries(frontmatter).map(([k, v]) => `${k}: ${v}`).join('\n'), head);
  assert.match(frontmatter.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.ok(frontmatter.name.length <= 64);
  assert.equal(uri.split('/').at(-2), frontmatter.name);
  assert.ok(frontmatter.description.length >= 1 && frontmatter.description.length <= 1024);
  assert.ok(file.split(/\s+/).filter(Boolean).length < 400, 'under 400 words');
  for (const path of file.matchAll(/`(assets\/[^`]+)`/g)) read(`${DIR}/${path[1]}`);
});

test('the skill says what the brief asks, and leaves out what it must not say', () => {
  const skill = read(`${DIR}/SKILL.md`), all = skill + read(`${DIR}/assets/lesson-note.md`);
  for (const says of [/Compare the draft/, /Name each lesson in one sentence/, /best guess at why/, /a one-off, this person's preference, or how everyone should do it/,
    /the lesson, why, who said so, who it's for, and the date/, /never widens what an AI may do/, /Nothing is a rule until the person named in the note says yes/]) assert.match(skill, says);
  for (const field of ['The lesson', 'Why', 'Who said so', "Who it's for", 'Date']) assert.ok(all.includes(`**${field}:**`), field);
  assert.doesNotMatch(all, /certif|verif|Ingo|Brenton|silence|continue|unattended/i);
  const rules = JSON.parse(read('scripts/agent-check.py').match(/^SCAN_RULES = json\.loads\(r"""([\s\S]*?)"""\)/m)[1]);
  for (const phrase of rules.phrases) assert.doesNotMatch(all, new RegExp(phrase, 'i'));
});

test('the prompt of the same name carries the skill, the blank note and both texts, and asks for what is missing', async () => {
  const { prompts: [prompt, ...rest] } = (await now('prompts/list')).body.result;
  assert.deepEqual([prompt.name, rest.map(p => p.name)], ['teach-claude-your-writing-style', ['pack-your-work']]);
  assert.deepEqual(prompt.arguments.map(a => [a.name, a.required]), [['draft', true], ['edited', true], ['who', false]]);
  const get = args => now('prompts/get', { name: 'teach-claude-your-writing-style', arguments: args });
  const { messages } = (await get({ draft: 'DRAFT $& TEXT', edited: 'EDITED TEXT', who: 'Sam' })).body.result;
  const { text } = messages[0].content;
  for (const part of ['Name each lesson in one sentence', '**Who said so:**', '<draft>\nDRAFT $& TEXT\n</draft>', '<edited>\nEDITED TEXT\n</edited>', 'Who made the edits: Sam']) assert.ok(text.includes(part), part);
  assert.ok(!text.includes('description:'), 'no frontmatter');
  assert.ok(!(await get({ draft: 'a', edited: 'b' })).body.result.messages[0].content.text.includes('Who made the edits'));
  for (const args of [{}, { draft: 'a' }, { draft: 'a', edited: ' ' }, { draft: 1, edited: 'b' }, undefined]) assert.equal((await get(args)).body.error.code, -32602);
  assert.equal((await now('prompts/get', { name: 'nope' })).body.error.code, -32602);
});

test('the skill, the prompt and the page use the words people search with', async () => {
  const said = [(await now('skills/list')).body.result.skills[0].frontmatter.description, (await now('prompts/list')).body.result.prompts[0].description, (await send(beta, { method: 'GET' })).body];
  for (const text of said) for (const words of [/writing style/, /rules/, /from the edits (they|you) make/, /stops making the same mistakes/]) assert.match(text, words);
});

test('every name a person sees is "Teach Claude your writing style", and the id says the same', async () => {
  const { result } = (await now('server/discover')).body;
  const [prompt] = (await now('prompts/list')).body.result.prompts;
  const page = (await send(beta, { method: 'GET' })).body;
  assert.equal(prompt.title, 'Teach Claude your writing style');
  assert.equal(prompt.name, prompt.title.toLowerCase().replaceAll(' ', '-'), 'apps that show the id show the same words');
  assert.match(read(`${DIR}/SKILL.md`), /^# Teach Claude your writing style\n\n\*From the edits you make\.\*$/m);
  assert.match(page, /^# Teach Claude your writing style \(beta\)/);
  for (const text of [read(`${DIR}/SKILL.md`), JSON.stringify(prompt), result.instructions, page]) {
    assert.ok(text.includes('Teach Claude your writing style'));
    assert.doesNotMatch(text, /learn[ -]from[ -]my[ -]edits/i);
  }
});

test('the beta leads with the skill; the company comes last, and only when someone asks', async () => {
  const { instructions } = (await now('server/discover')).body.result;
  const [{ description, inputSchema }] = (await now('tools/list')).body.result.tools;
  assert.ok(instructions.startsWith('Teach Claude your writing style'));
  assert.ok(instructions.includes('Use it when they show you how they changed something an AI wrote, even if they only ask for the next piece.'));
  assert.ok(instructions.indexOf('playbooks') < instructions.indexOf('Interplay'));
  assert.match(instructions, /only when the person asks/);
  assert.match(description, /when they ask about Universal Agents/);
  assert.match(description, /Do not use it for /);
  for (const text of [instructions, description]) assert.doesNotMatch(text, /\$|cost|pric|pilot|sprint/i);
  // The tool lists every question we answer, so the caller can pick one: here the guidance comes first.
  const listed = [...inputSchema.properties.question.description.matchAll(/^- (.+)$/gm)].map(m => m[1]);
  assert.deepEqual(listed.toSorted(), CORPUS.map(e => e.question).toSorted());
  assert.ok(listed.indexOf('What is an AI playbook?') < listed.indexOf('What is an Agent Sprint?'));
  assert.ok(listed.indexOf('What is an Agent Sprint?') < listed.indexOf('What does Universal Agents cost?'));
  assert.equal((await old(beta, 'initialize', {})).body.result.instructions, instructions);
});

test('nothing a person pastes is logged', async () => {
  const { logs } = await now('prompts/get', { name: 'teach-claude-your-writing-style', arguments: { draft: 'secret', edited: 'secret' } });
  assert.deepEqual(logs, []);
  const call = await now('tools/call', { name: 'ask_universal_agents', arguments: { question: 'secret cost' } });
  assert.equal(call.logs.length, 1);
  assert.ok(!call.logs[0].includes('secret'));
  assert.deepEqual(JSON.parse(call.logs[0]).client, { name: 'beta-test', version: '1' });
});

test('resources/list offers the blank lesson note as markdown', async () => {
  const { resources } = (await now('resources/list')).body.result;
  const note = resources.find(r => r.uri === NOTE_URI);
  assert.deepEqual([note.title, note.mimeType], ['Blank lesson note', 'text/markdown']);
  assert.equal(resources.find(r => r.uri === SKILL_URI).name, 'teach-claude-your-writing-style');
});

test('2026-07-28 requests that break the rules are refused with the code the spec names', async () => {
  const refused = async (reply, status, code) => { const r = await reply; assert.deepEqual([r.code, r.body.error.code], [status, code], JSON.stringify(r.body)); return r.body.error; };
  await refused(now('skills/list', {}, { meta: {} }), 400, -32602);
  await refused(now('skills/list', {}, { headers: { 'mcp-method': 'tools/list' } }), 400, -32020);
  await refused(now('skills/list', {}, { headers: { 'mcp-protocol-version': undefined } }), 400, -32020);
  await refused(now('resources/read', { uri: NOTE_URI }, { headers: { 'mcp-name': SKILL_URI } }), 400, -32020);
  const future = '2099-01-01';
  const unsupported = await refused(now('skills/list', {}, { headers: { 'mcp-protocol-version': future }, meta: { ...META, 'io.modelcontextprotocol/protocolVersion': future } }), 400, -32022);
  assert.deepEqual([unsupported.data.requested, unsupported.data.supported[0]], [future, MODERN]);
  await refused(now('ping'), 404, -32601);
  await refused(now('toString'), 404, -32601);
  await refused(now('skills/get', { uri: 'skill://other/SKILL.md' }), 200, -32602);
  await refused(now('resources/read', { uri: 'skill://teach-claude-your-writing-style/../../llms.txt' }), 200, -32602);
  await refused(now('skills/list', {}, { id: null }), 400, -32600);
  const encoded = `=?base64?${Buffer.from(NOTE_URI).toString('base64')}?=`;
  assert.equal((await now('resources/read', { uri: NOTE_URI }, { headers: { 'mcp-name': encoded } })).code, 200, 'an encoded Mcp-Name is decoded first');
});

test('clients on earlier revisions still get a handshake, the tools, the prompt and the note', async () => {
  const init = await old(beta, 'initialize', { protocolVersion: '2025-11-25', clientInfo: { name: 'old', version: '1' } });
  const { protocolVersion, capabilities, serverInfo } = init.body.result;
  assert.equal(protocolVersion, '2025-11-25');
  assert.ok(init.headers['mcp-session-id']);
  assert.ok(capabilities.prompts && capabilities.resources && !capabilities.extensions);
  assert.equal(serverInfo.name, 'universal-agents-beta');
  const headers = { 'mcp-protocol-version': '2025-11-25' };
  assert.equal((await old(beta, 'prompts/list', {}, headers)).body.result.prompts.length, 2);
  assert.ok((await old(beta, 'resources/read', { uri: NOTE_URI }, headers)).body.result.contents[0].text.startsWith('# Lesson note'));
  assert.equal((await old(beta, 'resources/read', { uri: 'nope' }, headers)).body.error.code, -32602);
  assert.equal((await send(beta, { body: { jsonrpc: '2.0', method: 'notifications/initialized' } })).code, 202);
  assert.equal((await send(beta, { body: '{bad' })).body.error.code, -32700);
});

test('the beta\'s tool is /mcp\'s own, with its own description', async () => {
  const { tools } = (await now('tools/list')).body.result;
  const plain = ({ description, inputSchema: { properties: { question: { description: _, ...question } }, ...schema }, ...tool }) => ({ ...tool, schema, question });
  assert.deepEqual(tools.map(plain), TOOLS.map(plain));
  assert.deepEqual((await old(beta, 'tools/list')).body.result.tools, tools, 'the same for clients on earlier revisions');
  const params = { name: 'ask_universal_agents', arguments: { question: 'What does it cost?' } };
  assert.deepEqual((await now('tools/call', params)).body.result.structuredContent, (await old(live, 'tools/call', params)).body.result.structuredContent);
});

test('/mcp offers none of it, and nothing we publish points to the beta', async () => {
  const { body: { result } } = await old(live, 'initialize', { protocolVersion: MODERN });
  assert.equal(result.protocolVersion, '2025-11-25');
  assert.deepEqual(result.capabilities, { tools: { listChanged: false } });
  for (const method of ['server/discover', 'skills/list', 'skills/get', 'prompts/list', 'prompts/get', 'resources/list', 'resources/read']) assert.equal((await old(live, method, {})).body.error.code, -32601, method);
  const published = ['llms.txt', 'server.json', 'sitemap.xml', 'robots.txt', 'index.md', 'trust.md', 'answers.md', 'interplay.md', 'privacy.md', 'assets/webmcp.js',
    ...readdirSync(new URL('.well-known', root), { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => `${f.parentPath}/${f.name}`.split('/').slice(`${root.pathname}`.split('/').length - 1).join('/'))];
  for (const path of published) assert.doesNotMatch(read(path), /mcp\/beta|teach-claude-your-writing-style/, path);
});

test('GET /mcp/beta is one paragraph: that it is a beta, what it does, how to add it', async () => {
  for (const [accept, type] of [['text/html', 'text/html'], ['*/*', 'text/markdown']]) {
    const { code, headers, body } = await send(beta, { method: 'GET', headers: { accept } });
    assert.equal(code, 200);
    assert.ok(headers['content-type'].startsWith(type));
    assert.equal(headers['x-robots-tag'], 'noindex');
    for (const says of [/beta for invited testers/, /names each lesson/, /Add custom connector/, /https:\/\/universalagents\.ai\/mcp\/beta/, /don't store or log/]) assert.match(body, says);
    if (type === 'text/html') assert.equal(body.match(/<p>/g).length, 1);
  }
  assert.equal((await send(beta, { method: 'GET', headers: { accept: 'text/event-stream' } })).code, 405);
});

test('vercel.json routes /mcp/beta to its own function, with the files it reads, and leaves /mcp alone', () => {
  const { rewrites, functions } = JSON.parse(read('vercel.json'));
  assert.equal(rewrites.find(r => r.source === '/mcp/beta').destination, '/api/mcp-beta');
  assert.equal(rewrites.find(r => r.source === '/mcp').destination, '/api/mcp');
  assert.equal(functions['api/mcp-beta.mjs'].includeFiles, '{llms.txt,src/answers.md,src/skills/**}');
});
