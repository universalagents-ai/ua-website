// Bad input gets an error the model can act on, never an answer to something that wasn't asked. Run: node --test tests/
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

const refused = async (name, args, message) => {
  const { body } = await call(name, args);
  assert.equal(body.result.isError, true);
  assert.match(body.result.content[0].text, message);
};

test('a question that is not text is refused with what the tool takes', () =>
  refused('ask_universal_agents', { question: 123 }, /"question" must be text.*It takes: question \(required text\)/));

test('a missing or empty question is refused, not answered with everything', async () => {
  for (const args of [undefined, {}, { question: '' }, { question: '  ' }]) await refused('ask_universal_agents', args, /"question" is missing or empty/);
});

test('an argument the tool does not have is named in the error', () =>
  refused('ask_universal_agents', { question: 'pricing', currency: 'EUR' }, /no argument "currency"/));

test('arguments that are not an object, and over-long text, are refused', async () => {
  await refused('ask_universal_agents', ['x'], /must be an object/);
  await refused('ask_universal_agents', { question: 'x'.repeat(1001) }, /too long/);
});

test('a good question still works', async () => {
  assert.equal((await call('ask_universal_agents', { question: 'What does it cost?' })).body.result.isError, false);
});

test('an unknown tool, or one from before 2.0.0, lists the real one', async () => {
  for (const name of ['nope', 'get_pricing']) assert.match((await call(name, {})).body.error.message, /Tools: ask_universal_agents\./);
});

test('JSON the host cannot parse is a JSON-RPC parse error, not an empty 400', async () => {
  const res = await post(undefined, { throws: true });
  assert.equal(res.code, 400);
  assert.equal(res.body.error.code, -32700);
});
