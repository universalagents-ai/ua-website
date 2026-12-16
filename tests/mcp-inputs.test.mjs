// Bad input gets an error the model can act on, never a draft built from the wrong data. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/mcp.mjs';

async function post(body, { throws = false } = {}) {
  const res = {
    code: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.code = code; return this; },
    json(b) { this.body = b; return this; }, send(b) { this.body = b; return this; }, end() { return this; },
  };
  const req = { method: 'POST', headers: {} };
  Object.defineProperty(req, 'body', { get() { if (throws) throw new Error('Invalid JSON'); return body; } });
  const log = console.log; console.log = () => {};
  try { await handler(req, res); } finally { console.log = log; }
  return res;
}
const call = (name, args) => post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });

test('a non-text argument is refused with what the tool takes, not drafted into the email', async () => {
  const { body } = await call('request_intro', { name: { first: 'A' }, size: 40 });
  assert.equal(body.result.isError, true);
  assert.match(body.result.content[0].text, /"name" must be text/);
  assert.match(body.result.content[0].text, /It takes: name, agency, size, goal/);
});

test('an argument the tool does not have is named in the error', async () => {
  const { body } = await call('answer_faq', { query: 'data' });
  assert.equal(body.result.isError, true);
  assert.match(body.result.content[0].text, /no argument "query"/);
});

test('arguments that are not an object, and over-long text, are refused', async () => {
  assert.equal((await call('get_pricing', ['x'])).body.result.isError, true);
  assert.match((await call('answer_faq', { question: 'x'.repeat(1001) })).body.result.content[0].text, /too long/);
});

test('good arguments, and none, still work', async () => {
  assert.equal((await call('request_intro', { name: 'Sam', size: '40' })).body.result.isError, false);
  assert.equal((await call('get_pricing')).body.result.isError, false);
});

test('an unknown tool lists the real ones', async () => {
  assert.match((await call('nope', {})).body.error.message, /Tools: about_universal_agents, get_pricing, answer_faq, request_intro/);
});

test('JSON the host cannot parse is a JSON-RPC parse error, not an empty 400', async () => {
  const res = await post(undefined, { throws: true });
  assert.equal(res.code, 400);
  assert.equal(res.body.error.code, -32700);
});
