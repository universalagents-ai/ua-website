// The agent standards Cloudflare's agent-readiness scan (isitagentready.com) reads, held here so a
// change can't quietly drop one. The scan itself is the bar; this only guards what we publish.
// Run: node --test tests/*.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { TOOLS } from '../api/mcp.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf-8');
const VERCEL = JSON.parse(read('vercel.json'));
const headersFor = source => Object.fromEntries((VERCEL.headers.find(h => h.source === source)?.headers ?? []).map(h => [h.key, h.value]));

test('robots.txt declares Content Signals and points to the ai-catalog', () => {
  const robots = read('robots.txt');
  assert.match(robots, /^Content-Signal: search=yes, ai-input=yes, ai-train=yes$/m);
  assert.match(robots, /^Agentmap: https:\/\/universalagents\.ai\/\.well-known\/ai-catalog\.json$/m);
});

test('the homepage sends Link headers to the API catalog, the server card, llms.txt and its markdown', () => {
  const link = headersFor('/').Link;
  for (const rel of ['rel="api-catalog"', 'rel="service-desc"', 'rel="describedby"', 'rel="alternate"; type="text/markdown"']) {
    assert.ok(link.includes(rel), rel);
  }
});

test('the API catalog (RFC 9727) lists the MCP server with its description and docs', () => {
  const catalog = JSON.parse(read('.well-known/api-catalog'));
  assert.equal(catalog.linkset[0].anchor, 'https://universalagents.ai/mcp');
  assert.ok(catalog.linkset[0]['service-desc'].length && catalog.linkset[0]['service-doc'].length);
  assert.match(headersFor('/.well-known/api-catalog')['Content-Type'], /^application\/linkset\+json/);
});

test('the ai-catalog has a host, and each entry exactly one of url or data', () => {
  const catalog = JSON.parse(read('.well-known/ai-catalog.json'));
  assert.ok(catalog.specVersion && catalog.host.displayName && catalog.host.identifier);
  for (const entry of catalog.entries) {
    assert.match(entry.identifier, /^urn:air:universalagents\.ai:/);
    assert.ok(entry.displayName && entry.type);
    assert.equal(('url' in entry) + ('data' in entry), 1, entry.identifier);
    assert.ok(entry.representativeQueries.length >= 2 && entry.representativeQueries.length <= 5);
  }
  assert.equal(headersFor('/.well-known/ai-catalog.json')['Access-Control-Allow-Origin'], '*');
});

test('the agent skills index lists each skill with the digest of the file served', () => {
  const index = JSON.parse(read('.well-known/agent-skills/index.json'));
  assert.equal(index.$schema, 'https://schemas.agentskills.io/discovery/0.2.0/schema.json');
  assert.ok(index.skills.length);
  for (const skill of index.skills) {
    const path = new URL(skill.url).pathname.slice(1);
    assert.equal(skill.digest, `sha256:${createHash('sha256').update(readFileSync(new URL(path, root))).digest('hex')}`, skill.name);
    assert.match(skill.name, /^[a-z0-9-]+$/);
  }
});

test('the skill names only tools the MCP server has, with their real arguments', () => {
  const skill = read('.well-known/agent-skills/universal-agents/SKILL.md');
  const named = [...skill.matchAll(/`([a-z_]+)`/g)].map(m => m[1]).filter(n => n.includes('_') && !n.startsWith('agent_may'));
  for (const name of named) assert.ok(TOOLS.some(t => t.name === name), name);
  const intro = TOOLS.find(t => t.name === 'request_intro');
  for (const arg of Object.keys(intro.inputSchema.properties)) assert.ok(skill.includes(`\`${arg}\``), arg);
});

test('WebMCP offers the same tools as /mcp, on the pages that load it', () => {
  const script = read('assets/webmcp.js');
  for (const tool of TOOLS) assert.ok(script.includes(`"name": "${tool.name}"`), tool.name);
  assert.match(script, /document\.modelContext \|\| navigator\.modelContext/);
  for (const page of ['index.html', 'interplay.html']) {
    assert.ok(read(page).includes('<script defer src="/assets/webmcp.js"></script>'), page);
    assert.ok(read(page).includes('<link rel="ai-catalog" href="/.well-known/ai-catalog.json">'), page);
  }
});
