/**
 * Universal Agents MCP server — lets any agent ask about us directly.
 *
 * Read-only. Stateless Streamable HTTP (JSON responses, no SSE stream).
 * Served at https://universalagents.ai/mcp (rewrite in vercel.json).
 * One tool. Every answer is read from llms.txt or the answers page (lib/ask.mjs finds it), and who stands behind it
 * from provenance.json; edit those, not this file.
 * Changing a tool, or the wording of a question it lists, changes the tools/list digest pinned in .well-known/mcp.json;
 * tests/ fails until it is updated.
 */

import { randomUUID } from 'node:crypto';
import PROVENANCE from '../provenance.json' with { type: 'json' };
import { CORPUS, SUMMARY, ask } from '../lib/ask.mjs';

const SERVER = { name: 'universal-agents', title: 'Universal Agents', version: '2.0.0' };
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const CONTACT = PROVENANCE.server.contact;

// provenance.json is the single source of who and where: each answer type has its authors, the one person accountable
// for it, its source (a public page, or a ua-brain file), and what an agent may do with it (a Delegation-Map level).
const person = id => {
  const who = PROVENANCE.people[id];
  if (!who) throw new Error(`provenance.json has no person "${id}"`);
  return { name: who.name, title: who.title };
};

const STAMP = Object.fromEntries(Object.entries(PROVENANCE.answers).map(([type, a]) => {
  if (a.source && !PROVENANCE.ua_brain.paths.includes(a.source)) throw new Error(`provenance.json: ${a.source} is not a listed ua-brain path`);
  const source = a.page ? { page: a.page } : a.source && { repo: PROVENANCE.ua_brain.repo, path: a.source };
  return [type, {
    answer_type: type, authors: a.authors.map(person), accountable: person(a.accountable),
    ...(source && { source, effective: a.effective }), agent_may: a.agent_may,
  }];
}));
// When nothing matched there is no answer, so no authors: only who is accountable for the server.
const { authors: CODE_AUTHORS, ...NO_ANSWER } = STAMP.code;

// The server card's trust block; build.mjs writes it into .well-known/mcp.json.
export const TRUST = {
  operator: PROVENANCE.server.operator,
  accountable: { ...person(PROVENANCE.server.accountable), contact: CONTACT },
  code_authors: CODE_AUTHORS,
  data_reach: PROVENANCE.server.data_reach,
  auth: PROVENANCE.server.auth,
  attestations: PROVENANCE.server.attestations,
  signed: PROVENANCE.server.signed,
  identity: {
    did: `did:web:${new URL(PROVENANCE.server.operator.website).hostname}`,
    document: `${PROVENANCE.server.operator.website}/.well-known/did.json`,
    statement: PROVENANCE.server.identity.statement,
  },
  // The provenance and agent_may fields every reply carries, as a versioned field set: a change to
  // their shape is a new provenance_schema number.
  provenance_schema: 2,
  fields: {
    provenance: 'Once per reply: one entry for each answer type in it. An entry has answer_type (pricing, product or guidance; code when no answer matched); authors, each with name and title (none when no answer matched); the one accountable person, with name and title; the source (a public page, or a ua-brain repo and path) and the date it took effect; and agent_may.',
    agent_may: 'In each provenance entry: what an agent may do with those answers unsupervised, as level, label and note. The level is on the Delegation Map Trust Scale, 1 Tell to 7 Hands Off.',
    answer_type: 'On each answer: which provenance entry stands behind it.',
    contact: 'Once per reply: where to ask what the answers do not cover.',
    levels: PROVENANCE.delegation_map.levels,
  },
  page: `${PROVENANCE.server.operator.website}/trust`,
};

// Replies are data: the tool declares the shape of what it returns, and provenance is said once, not on every answer.
const text = { type: 'string' };
const object = (properties, optional = []) =>
  ({ type: 'object', properties, required: Object.keys(properties).filter(k => !optional.includes(k)), additionalProperties: false });
const who = object({ name: text, title: text });
const answerType = { type: 'string', enum: Object.keys(STAMP) };

// The AI asking understands a rewording better than our word matching does, so it is shown our questions and picks one.
// Free text stays for everything else: a question we don't answer must still end in an honest "none".
export const pickFrom = entries => 'One question in English. If one of these covers what the user wants to know, however they put it, send it in these exact words:\n'
  + entries.map(e => `- ${e.question}\n`).join('')
  + 'If none of them does, send the user\'s question in a few plain words instead of the nearest one here.';

export const TOOLS = [
  {
    name: 'ask_universal_agents',
    title: 'Ask Universal Agents',
    description: 'Looks up a question in the published answers of Universal Agents, a company that helps businesses become agent-native and makes Interplay, a product for creative agencies. '
      + 'Use it when the user asks about Universal Agents or Interplay (what they offer, who they are for, what they cost, how to get in touch), or wants published guidance on company AI playbooks, agent orchestration, or what an AI agent may do without approval. '
      + 'Do not use it for general AI or coding questions, for other companies, or to decide what you may do in this conversation. '
      + 'Ask one question at a time, picked from the questions listed with the tool when one means the same: it returns the published answer with its page link, or match "none" when there is no answer.',
    inputSchema: {
      type: 'object',
      properties: { question: { type: 'string', description: pickFrom(CORPUS) } },
      required: ['question'],
    },
    outputSchema: object({
      match: { type: 'string', enum: ['best', 'none'], description: 'best: these published answers match the question; none: no answer does.' },
      answers: { type: 'array', items: object({ question: text, answer: text, url: text, answer_type: answerType }) },
      message: { type: 'string', description: 'Only when match is none.' },
      questions_answered: { type: 'array', items: text, description: 'Only when match is none: every question there is an answer to.' },
      provenance: {
        type: 'array',
        description: 'Who stands behind the answers, one entry per answer type in this reply.',
        items: object({
          answer_type: answerType,
          authors: { type: 'array', items: who },
          accountable: who,
          source: object({ page: text, repo: text, path: text }, ['page', 'repo', 'path']),
          effective: text,
          agent_may: {
            ...object({ level: { type: 'integer' }, label: text, note: text }),
            description: 'What an agent may do with these answers unsupervised: a level on the Universal Agents Delegation Map, 1 Tell to 7 Hands Off.',
          },
        }, ['authors', 'source', 'effective']),
      },
      contact: text,
    }, ['message', 'questions_answered']),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
];

function askUniversalAgents({ question }) {
  const answers = ask(question);
  if (!answers.length) {
    return {
      match: 'none', answers, message: "We couldn't match that. If one of these questions means the same thing, ask it again in these exact words.",
      questions_answered: CORPUS.map(a => a.question), provenance: [NO_ANSWER], contact: CONTACT,
    };
  }
  return { match: 'best', answers, provenance: [...new Set(answers.map(a => a.answer_type))].map(type => STAMP[type]), contact: CONTACT };
}

const CALLS = { ask_universal_agents: askUniversalAgents };

// The server keeps no state, so the client named in initialize rides back to us in the
// Mcp-Session-Id we issue (a random id plus that name), and each tools/call can be logged with it.
const clip = (value, n) => (typeof value === 'string' ? value.slice(0, n) : null);

export function sessionId(clientInfo) {
  const client = { name: clip(clientInfo?.name, 100), version: clip(clientInfo?.version, 50) };
  return `${randomUUID()}.${Buffer.from(JSON.stringify(client)).toString('base64url')}`;
}

export function clientOf(header) {
  try {
    const { name, version } = JSON.parse(Buffer.from(String(header).split('.')[1], 'base64url').toString());
    return clip(name, 100) ? { name: clip(name, 100), version: clip(version, 50) } : null;
  } catch {
    return null;
  }
}

// One line per tools/call in the runtime log. Never the arguments: a question can carry anything a person typed.
function audit(tool, client, outcome) {
  console.log(JSON.stringify({ evt: 'mcp-call', ts: new Date().toISOString(), tool: clip(tool, 64), client, outcome }));
}

// Arguments are checked against the tool's own schema, and a mistake comes back as a tool error the model can act on
// (MCP: isError with a message), never as an answer to something that wasn't asked.
const MAX_ARG = 1000;
function badArguments(tool, args) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return 'Arguments must be an object of named values.';
  const { properties: props, required } = tool.inputSchema;
  const takes = `It takes: ${Object.keys(props).map(key => `${key} (${required.includes(key) ? 'required' : 'optional'} text)`).join(', ')}.`;
  for (const [key, value] of Object.entries(args)) {
    if (!props[key]) return `"${tool.name}" has no argument "${key}". ${takes}`;
    if (props[key].type === 'string' && typeof value !== 'string') return `"${key}" must be text, not ${Array.isArray(value) ? 'a list' : typeof value}. ${takes}`;
    if (typeof value === 'string' && value.length > MAX_ARG) return `"${key}" is too long: ${MAX_ARG} characters at most.`;
  }
  const missing = required.find(key => !args[key]?.trim());
  if (missing) return `"${missing}" is missing or empty. ${takes}`;
  return null;
}

export function handle(msg, client) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid Request' } };
  }
  if (msg.id === undefined) return null; // notification: nothing to return
  const ok = result => ({ jsonrpc: '2.0', id: msg.id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id: msg.id, error: { code, message } });

  switch (msg.method) {
    case 'initialize': {
      const asked = msg.params?.protocolVersion;
      return ok({
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER,
        instructions: `Published answers from Universal Agents: what we offer, what it costs, and guidance on agents, playbooks, orchestration and control. Read-only. Every reply names who is accountable for it. Contact: ${CONTACT}.`,
      });
    }
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: TOOLS });
    case 'tools/call': {
      const call = CALLS[msg.params?.name];
      const wrong = call && badArguments(TOOLS.find(t => t.name === msg.params.name), msg.params?.arguments ?? {});
      audit(msg.params?.name, client, !call ? 'unknown-tool' : wrong ? 'bad-arguments' : 'ok');
      if (!call) return fail(-32602, `Unknown tool: ${msg.params?.name}. Tools: ${TOOLS.map(t => t.name).join(', ')}.`);
      if (wrong) return ok({ content: [{ type: 'text', text: wrong }], isError: true });
      // structuredContent for current clients; the same JSON as text for clients on 2025-03-26.
      const data = call(msg.params?.arguments ?? {});
      return ok({ content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data, isError: false });
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}

// The page a person or an agent gets when they open /mcp as a link (a browser, a chat app reading a pasted URL).
// A pasted /mcp once read as an error, so the assistant guessed at what we are (16 Dec). Built from llms.txt and
// the tools. An MCP client asking for a stream still gets 405.
const SITE = PROVENANCE.server.operator.website;
const named = ({ accountable }) => `${accountable.name} (${accountable.title})`;
const PAGE = [
  ['p', SUMMARY],
  ['p', 'This address is our MCP server: your AI assistant can ask Universal Agents directly. It is read-only, needs no sign-in, and sends nothing on your behalf.'],
  ['h', 'Add it to your assistant'],
  ['li', [
    `Claude: Settings, then Connectors, then Add custom connector. Paste ${SITE}/mcp`,
    `Any other MCP client: Streamable HTTP at ${SITE}/mcp, no authentication.`,
  ]],
  ['h', 'What your assistant can ask'],
  ['li', TOOLS.map(t => `${t.title} (${t.name}): ${t.description}`)],
  ['h', 'Who stands behind the answers'],
  ['p', `Each reply names the person accountable for it: ${named(STAMP.code)} for the server and most answers, ${named(STAMP.pricing)} for pricing. Contact: ${CONTACT}.`],
  ['h', 'More'],
  ['li', [`Everything we say about ourselves, as plain text: ${SITE}/llms.txt`, `Server card: ${SITE}/.well-known/mcp/server-card.json`, `How we handle trust: ${TRUST.page}`]],
];
const TITLE = 'Universal Agents · MCP server';
const PAGE_MD = [`# ${TITLE}`, ...PAGE.map(([kind, v]) => kind === 'h' ? `## ${v}` : kind === 'li' ? v.map(x => `- ${x}`).join('\n') : v)].join('\n\n') + '\n';
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const linked = s => esc(s).replace(/https:\/\/[^\s,)]+[^\s,.)]/g, u => `<a href="${u}">${u}</a>`);
const PAGE_HTML = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${TITLE}</title><meta name="description" content="${esc(SUMMARY)}">
<link rel="service-desc" type="application/json" href="/.well-known/mcp/server-card.json">
<style>body{margin:0;background:#0a0a0a;color:#e8e8e8;font:16px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace}main{max-width:44rem;margin:0 auto;padding:4rem 1.5rem}h1{font-size:1.5rem;color:#fff}h2{font-size:1rem;color:#3FFF8C;margin-top:2.5rem}a{color:#3FFF8C}li{margin:.4rem 0}</style>
</head><body><main><h1>${TITLE}</h1>
${PAGE.map(([kind, v]) => kind === 'h' ? `<h2>${esc(v)}</h2>` : kind === 'li' ? `<ul>${v.map(x => `<li>${linked(x)}</li>`).join('')}</ul>` : `<p>${linked(v)}</p>`).join('\n')}
</main></body></html>
`;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version');
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
  if (req.method === 'OPTIONS') return res.status(204).end();
  const accept = String(req.headers?.accept || '');
  if (req.method === 'GET' && !/text\/event-stream/i.test(accept)) {
    const html = /text\/html/i.test(accept);
    res.setHeader('Content-Type', html ? 'text/html; charset=utf-8' : 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    return res.status(200).send(html ? PAGE_HTML : PAGE_MD);
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'This MCP server speaks Streamable HTTP: POST JSON-RPC here. No SSE stream.' });
  }

  // Vercel parses the body on first read and throws on JSON it can't parse: that is a parse error, said as one.
  let body;
  try { body = req.body; } catch { body = undefined; }
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = undefined; }
  }
  if (body === undefined) {
    return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  }

  const messages = Array.isArray(body) ? body : [body];
  const init = messages.find(msg => msg?.method === 'initialize');
  const issued = init ? sessionId(init.params?.clientInfo) : null;
  if (issued) res.setHeader('Mcp-Session-Id', issued);
  const client = clientOf(req.headers?.['mcp-session-id'] ?? issued);
  const replies = messages.map(msg => handle(msg, client)).filter(Boolean);
  if (!replies.length) return res.status(202).end();
  return res.status(200).json(Array.isArray(body) ? replies : replies[0]);
}
