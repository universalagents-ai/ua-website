// Opening /mcp as a link (a browser, or a chat app reading a pasted URL) gets a readable page, not an error.
// An MCP client asking for an SSE stream still gets 405. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler, { TOOLS } from '../api/mcp.mjs';

const summary = readFileSync(new URL('../llms.txt', import.meta.url), 'utf-8').match(/^> (.+)$/m)[1];

async function get(accept) {
  const res = {
    code: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.code = code; return this; },
    send(body) { this.body = body; return this; },
    json(body) { this.body = body; return this; },
    end() { return this; },
  };
  await handler({ method: 'GET', headers: accept ? { accept } : {} }, res);
  return res;
}

for (const [accept, type] of [['text/html,application/xhtml+xml,*/*;q=0.8', 'text/html'], ['*/*', 'text/markdown'], [undefined, 'text/markdown'], ['text/markdown', 'text/markdown']]) {
  test(`GET /mcp with Accept ${accept ?? '(none)'} reads as ${type}: what we are, that it needs no sign-in, every tool, how to add it`, async () => {
    const res = await get(accept);
    assert.equal(res.code, 200);
    assert.match(res.headers['content-type'], new RegExp(`^${type}`));
    const text = res.body.replace(/&amp;/g, '&');
    assert.ok(text.includes(summary), 'leads with the llms.txt summary');
    assert.match(text, /no sign-in/);
    assert.match(text, /Add custom connector/);
    for (const t of TOOLS) assert.ok(text.includes(t.name), t.name);
    // Who is accountable, from provenance.json: one person for the server and most answers, another for pricing.
    const { people, answers } = JSON.parse(readFileSync(new URL('../provenance.json', import.meta.url), 'utf-8'));
    const who = type => `${people[answers[type].accountable].name} (${people[answers[type].accountable].title})`;
    assert.ok(text.includes(`${who('code')} for the server and most answers, ${who('pricing')} for pricing`));
    assert.doesNotMatch(text, /accountable for every answer/);
  });
}

test('GET /mcp asking for an event stream still gets 405: we offer no SSE stream', async () => {
  const res = await get('text/event-stream');
  assert.equal(res.code, 405);
  assert.equal(res.headers.allow, 'POST, OPTIONS');
});
