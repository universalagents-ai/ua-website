// Search for Agents (Cloudflare's convention): GET /.well-known/search?q= returns passages from our own pages as
// markdown, under a "# Search results for:" heading, and every page and markdown mirror advertises it. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler, { PASSAGES, search } from '../api/search.mjs';
import { FRONT, SEARCH } from '../lib/agent-search.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf-8');
async function get(q, method = 'GET') {
  const res = { code: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, status(c) { this.code = c; return this; }, send(b) { this.body = b; return this; } };
  await handler({ method, query: q === undefined ? {} : { q } }, res);
  return res;
}

test('a query returns markdown results under the heading the scanner looks for, most relevant first', async () => {
  const res = await get('how do I control what an agent can do');
  assert.equal(res.code, 200);
  assert.match(res.headers['content-type'], /^text\/markdown/);
  assert.ok(res.body.startsWith('# Search results for: "how do I control what an agent can do"'));
  assert.match(res.body.split('\n## ')[1], /^Control: How do I control what an AI agent is allowed to do\?/);
  assert.equal(res.headers['accept-query'], undefined, 'no Accept-Query: we serve no HTTP QUERY method');
});

test('the price comes back from our own pages, and nothing matching says so plainly', async () => {
  assert.ok(search('what does it cost').some(r => r.text.includes('$24–28K')));
  const none = await get('zzzz qqqq');
  assert.equal(none.code, 200);
  assert.match(none.body, /No passage matched/);
});

test('no query, an over-long one, or another method gets a clear markdown error, not a page', async () => {
  assert.equal((await get(undefined)).code, 400);
  assert.equal((await get('x'.repeat(301))).code, 400);
  assert.equal((await get('agents', 'POST')).code, 405);
});

test('every passage points at a real page of ours and its markdown', () => {
  assert.ok(PASSAGES.length > 40);
  for (const p of PASSAGES) assert.match(p.url, /^https:\/\/universalagents\.ai\//) && assert.match(p.markdown, /^https:\/\/universalagents\.ai\//);
});

test('every built page advertises the endpoint in its head; every markdown mirror in its front matter', () => {
  for (const page of ['index.html', 'interplay.html', 'trust.html', 'privacy.html', 'answers.html']) {
    const head = read(page).split('</head>')[0];
    for (const [k, v] of Object.entries(SEARCH)) assert.ok(head.includes(`<meta name="agent:${k}" content="${v}">`), `${page} agent:${k}`);
  }
  for (const md of ['index.md', 'interplay.md', 'trust.md', 'privacy.md', 'answers.md']) assert.ok(read(md).startsWith(FRONT), md);
  const vercel = JSON.parse(read('vercel.json'));
  assert.ok(vercel.rewrites.some(r => r.source === '/.well-known/search' && r.destination === '/api/search'));
  assert.ok(vercel.functions['api/search.mjs'].includeFiles.includes('answers.md'));
});
