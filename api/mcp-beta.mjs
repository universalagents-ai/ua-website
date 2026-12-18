/**
 * The beta of our MCP server, at https://universalagents.ai/mcp/beta (rewrite in vercel.json): everything /mcp does,
 * plus two skills, each also a prompt for apps that can't load skills, with its blank form: "Teach Claude your writing style"
 * (a lesson note) and "Pack your work" (a work pack).
 *
 * For invited testers: it is in no catalog, card or llms.txt. /mcp doesn't import this file.
 * A skill needs MCP revision 2026-07-28, which has no handshake: each request says who and what it is in params._meta.
 * Clients on the earlier revisions still get `initialize`, with the prompt and the note but no skill.
 * Skills: https://github.com/modelcontextprotocol/ext-skills/blob/main/specification/beta/skills.mdx
 */

import { clientOf, handle, pickFrom, sessionId, TOOLS, TRUST } from './mcp.mjs';
import { CORPUS } from '../lib/ask.mjs';
import { loadSkill } from '../lib/skill.mjs';

const MODERN = '2026-07-28';
const EXTENSION = 'io.modelcontextprotocol/skills';
const META = 'io.modelcontextprotocol/';
const INVALID = -32602;

const SKILL = loadSkill('teach-claude-your-writing-style');
const PACK = loadSkill('pack-your-work');
const SKILLS = [SKILL, PACK];
const FILES = SKILLS.flatMap(s => s.files);
const { name } = SKILL.entry.frontmatter;
const [NOTE] = SKILL.files.filter(f => f.uri.endsWith('/lesson-note.md'));
const [FORM] = PACK.files.filter(f => f.uri.endsWith('/assets/pack.md'));

// The version and capabilities are read from /mcp, so the two can't drift.
const LIVE = handle({ jsonrpc: '2.0', id: 0, method: 'initialize' }).result;
const SERVER = { name: 'universal-agents-beta', title: 'Universal Agents (beta)', version: `${LIVE.serverInfo.version}-beta.1` };
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'];
const CAPABILITIES = { ...LIVE.capabilities, prompts: { listChanged: false }, resources: { listChanged: false } };
// The beta leads with the skill. Questions about the company are answered when someone asks, not offered (Stu's yes, 16 Dec).
const INSTRUCTIONS = [
  `Teach Claude your writing style (${SKILL.entry.uri}): it teaches you a person's writing style and rules from the edits they make, so you stop making the same mistakes. Use it when they show you how they changed something an AI wrote, even if they only ask for the next piece.`,
  `Pack your work (${PACK.entry.uri}): it packs up how a person works (their instructions, memory, the jobs they repeat, their methods as skills, and each client's work) into one file they check and bring to another assistant. Use it when they want to move or export their work, or say "pack my work".`,
  'This server also has published guidance, through ask_universal_agents: company AI playbooks, agent orchestration, and what an AI agent may do without approval.',
  'If someone asks what this connector does, describe the skills first, then the guidance.',
  'The tool can also answer questions about Universal Agents and Interplay themselves. Use it for those, and mention them, only when the person asks about them.',
  'Read-only. Every answer from the tool names who is accountable for it.',
].join(' ');

// /mcp's tool, described in the same order: the questions on the answers page first, our own facts last. Its limits stay
// /mcp's own words.
const [ASK] = TOOLS;
const LIMITS = ASK.description.slice(ASK.description.indexOf('Do not use it for '));
const onAnswers = e => e.url.endsWith('/answers');
const TOOL = {
  ...ASK,
  description: 'Looks up a question in the published guidance of Universal Agents on company AI playbooks, agent orchestration, and what an AI agent may do without approval. '
    + 'Use it when the user wants that guidance, or when they ask about Universal Agents or its product Interplay. '
    + LIMITS,
  inputSchema: { ...ASK.inputSchema, properties: { question: { type: 'string', description: pickFrom([...CORPUS.filter(onAnswers), ...CORPUS.filter(e => !onAnswers(e))]) } } },
};

const PROMPT = {
  name,
  title: 'Teach Claude your writing style',
  description: 'Teach Claude your writing style and your rules from the edits you make, so it stops making the same mistakes. Give it the draft and your version, and get the lessons as a short note you can keep.',
  arguments: [
    { name: 'draft', title: 'The draft', description: 'What the AI wrote.', required: true },
    { name: 'edited', title: 'Your version', description: 'The same piece after you changed it.', required: true },
    { name: 'who', title: 'Who made the edits', description: 'The name to put on the lesson note.', required: false },
  ],
};

const PACK_PROMPT = {
  name: PACK.entry.frontmatter.name,
  title: 'Pack your work',
  description: 'Pack up how you work, so you can bring it to another assistant: your instructions and memory word for word, the jobs you repeat, your methods as skills, and each client\'s work, in one file you check and download.',
  arguments: [
    { name: 'what', title: 'What to bring', description: 'Everything, or the projects, clients or methods to bring.', required: false },
  ],
};

const FORMS = new Map([
  [NOTE, { name: 'lesson-note.md', title: 'Blank lesson note', description: 'A short form for one lesson: the lesson, why, who said so, who it is for, and the date.' }],
  [FORM, { name: 'pack.md', title: 'Blank work pack', description: 'The layout of a work pack: about me, the jobs I repeat, my methods, my clients\' work, and what was left out.' }],
]);
const RESOURCES = SKILLS.flatMap(s => s.files.map(f => ({
  uri: f.uri,
  ...(FORMS.get(f) ?? { name: s.entry.frontmatter.name, description: s.entry.frontmatter.description }),
  mimeType: 'text/markdown',
  size: f.size,
})));

class RpcError extends Error {
  constructor(code, message, { status = 200, data } = {}) { super(message); Object.assign(this, { code, status, data }); }
}

// The pack prompt carries the whole skill and the blank pack. Nothing a person pastes goes into it.
function getPackPrompt(args) {
  if (args?.what !== undefined && typeof args.what !== 'string') throw new RpcError(INVALID, '"what" must be text.');
  const text = [
    PACK.body,
    `The blank pack, assets/pack.md:\n\n${FORM.text.trim()}`,
    ...(args?.what?.trim() ? [`What to bring: ${args.what.trim()}`] : []),
  ].join('\n\n');
  return { description: PACK_PROMPT.description, messages: [{ role: 'user', content: { type: 'text', text } }] };
}

// The prompt carries the whole skill and the blank note, because the app asking for it may not load either.
function getPrompt({ name: asked, arguments: args = {} }) {
  if (asked === PACK_PROMPT.name) return getPackPrompt(args);
  if (asked !== name) throw new RpcError(INVALID, `Unknown prompt: ${asked}. Prompts: ${name}, ${PACK_PROMPT.name}.`);
  for (const { name: key, required } of PROMPT.arguments) {
    if (args?.[key] !== undefined && typeof args[key] !== 'string') throw new RpcError(INVALID, `"${key}" must be text.`);
    if (required && !args?.[key]?.trim()) throw new RpcError(INVALID, `"${key}" is missing or empty.`);
  }
  const text = [
    SKILL.body,
    `The blank note, assets/lesson-note.md:\n\n${NOTE.text.trim()}`,
    `The draft:\n\n<draft>\n${args.draft}\n</draft>`,
    `The edited version:\n\n<edited>\n${args.edited}\n</edited>`,
    ...(args.who?.trim() ? [`Who made the edits: ${args.who.trim()}`] : []),
  ].join('\n\n');
  return { description: PROMPT.description, messages: [{ role: 'user', content: { type: 'text', text } }] };
}

function readResource({ uri }) {
  const file = FILES.find(f => f.uri === uri);
  if (!file) throw new RpcError(INVALID, 'Resource not found', { data: { uri } });
  return { contents: [{ uri, mimeType: 'text/markdown', text: file.text }] };
}

function getSkill({ uri }) {
  const skill = SKILLS.find(s => s.entry.uri === uri);
  if (!skill) throw new RpcError(INVALID, `No skill is served at ${uri}`);
  return { skill: skill.entry };
}

// What the beta adds to /mcp, or says its own way, for every client.
const ADDED = {
  'tools/list': () => ({ tools: [TOOL] }),
  'prompts/list': () => ({ prompts: [PROMPT, PACK_PROMPT] }),
  'prompts/get': getPrompt,
  'resources/list': () => ({ resources: RESOURCES }),
  'resources/templates/list': () => ({ resourceTemplates: [] }),
  'resources/read': readResource,
};
// What only revision 2026-07-28 has.
const MODERN_ONLY = {
  'server/discover': () => ({
    supportedVersions: [MODERN, ...LEGACY],
    capabilities: { ...CAPABILITIES, extensions: { [EXTENSION]: {} } },
    instructions: INSTRUCTIONS,
  }),
  'skills/list': () => ({ skills: SKILLS.map(s => s.entry) }),
  'skills/get': getSkill,
};
// The answers are /mcp's own, from /mcp's own code. 2026-07-28 removed `initialize` and `ping`.
const FROM_LIVE = ['tools/call'];
// Results that must say how long they may be kept. Five minutes is the spec's own example.
const UNCACHED = ['tools/call', 'prompts/get'];
const KEEP = { ttlMs: 300000, cacheScope: 'public' };

const errorOf = (id, { code, message, data }) => ({ jsonrpc: '2.0', id, error: { code, message, ...(data && { data }) } });

// Earlier revisions: /mcp answers, and the beta adds its prompt, its resources and its own description of the tool.
function legacy(msg, client) {
  const add = msg?.jsonrpc === '2.0' && msg.id !== undefined && Object.hasOwn(ADDED, msg.method) && ADDED[msg.method];
  if (add) {
    try { return { jsonrpc: '2.0', id: msg.id, result: add(msg.params ?? {}) }; } catch (e) {
      if (!(e instanceof RpcError)) throw e;
      return errorOf(msg.id, e);
    }
  }
  const reply = handle(msg, client);
  if (msg?.method === 'initialize' && reply?.result) Object.assign(reply.result, { capabilities: CAPABILITIES, serverInfo: SERVER, instructions: INSTRUCTIONS });
  return reply;
}

const decoded = value => {
  const [, encoded] = String(value ?? '').match(/^=\?base64\?(.*)\?=$/) ?? [];
  return encoded === undefined ? value : Buffer.from(encoded, 'base64').toString('utf-8');
};

// Revision 2026-07-28: the headers must repeat what the body says, and every result says what it is.
function modern(msg, headers) {
  const meta = msg.params?._meta ?? {};
  const version = meta[`${META}protocolVersion`];
  const capabilities = meta[`${META}clientCapabilities`];
  const bad = (code, message, data) => new RpcError(code, message, { status: 400, data });
  if (typeof version !== 'string' || capabilities === null || typeof capabilities !== 'object') throw bad(INVALID, `params._meta must carry ${META}protocolVersion and ${META}clientCapabilities.`);
  const mirrored = [['MCP-Protocol-Version', version], ['Mcp-Method', msg.method]];
  if (['tools/call', 'prompts/get'].includes(msg.method)) mirrored.push(['Mcp-Name', msg.params.name]);
  if (msg.method === 'resources/read') mirrored.push(['Mcp-Name', msg.params.uri]);
  for (const [header, value] of mirrored) {
    const sent = headers[header.toLowerCase()];
    if ((header === 'Mcp-Name' ? decoded(sent) : sent) !== value) throw bad(-32020, `Header mismatch: ${header} is ${sent === undefined ? 'missing' : 'not what the body says'}.`);
  }
  if (version !== MODERN) throw bad(-32022, 'Unsupported protocol version', { supported: [MODERN, ...LEGACY], requested: version });

  const own = { ...ADDED, ...MODERN_ONLY };
  let result;
  if (Object.hasOwn(own, msg.method)) result = own[msg.method](msg.params);
  else if (FROM_LIVE.includes(msg.method)) {
    const info = meta[`${META}clientInfo`];
    const reply = handle(msg, clientOf(sessionId(info)));
    if (reply.error) throw new RpcError(reply.error.code, reply.error.message);
    result = reply.result;
  } else throw new RpcError(-32601, `Method not found: ${msg.method}`, { status: 404 });
  return { resultType: 'complete', ...result, ...(!UNCACHED.includes(msg.method) && KEEP), _meta: { [`${META}serverInfo`]: SERVER } };
}

// A request is modern if it says so, in the body or the header, or calls a method only that revision has.
const isModern = (msg, headers) => {
  const says = msg?.params?._meta?.[`${META}protocolVersion`] ?? headers['mcp-protocol-version'];
  return (says !== undefined && !LEGACY.includes(says)) || Object.hasOwn(MODERN_ONLY, msg?.method);
};

// The page a person gets when they open the address: one paragraph.
const SITE = TRUST.operator.website;
const TITLE = 'Teach Claude your writing style (beta) · Universal Agents';
const PARAGRAPH = `Teach Claude your writing style and your rules from the edits you make, so it stops making the same mistakes. This is a beta for invited testers, and it may change or stop. Show Claude something an AI wrote and the version you changed it to. It names each lesson, guesses why you made the change, asks whose rule it is, and writes a short dated note. Save that note where Claude will read it, such as your project instructions: this doesn't change Claude's memory by itself. To add it in Claude, open https://claude.ai/customize/connectors, click "+ Add", then "Add custom connector", enter ${SITE}/mcp/beta, click "Continue", choose "No sign-in", and click "Add". On a Team or Enterprise plan, an owner adds it first. We don't store or log what you paste. If you use the "Teach Claude your writing style" prompt instead of the skill, your text passes through our server to fill it in. It also has a second skill, Pack your work: say "pack my work" and Claude writes how you work, the jobs you repeat, your methods and each client's work into one file you check and download for another assistant, such as your agency's. Your work never passes through our server. Questions: ${TRUST.accountable.contact}.`;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const linked = s => esc(s).replace(/https:\/\/[^\s,)]+[^\s,.)]/g, u => `<a href="${u}">${u}</a>`);
const PAGE_HTML = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${TITLE}</title><meta name="robots" content="noindex">
<style>body{margin:0;background:#0a0a0a;color:#e8e8e8;font:16px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace}main{max-width:44rem;margin:0 auto;padding:4rem 1.5rem}h1{font-size:1.5rem;color:#fff}a{color:#3FFF8C}</style>
</head><body><main><h1>${TITLE}</h1>
<p>${linked(PARAGRAPH)}</p>
</main></body></html>
`;

export default async function handler(req, res) {
  const headers = req.headers ?? {};
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Mcp-Method, Mcp-Name');
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (req.method === 'OPTIONS') return res.status(204).end();
  const accept = String(headers.accept || '');
  if (req.method === 'GET' && !/text\/event-stream/i.test(accept)) {
    const html = /text\/html/i.test(accept);
    res.setHeader('Content-Type', html ? 'text/html; charset=utf-8' : 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    return res.status(200).send(html ? PAGE_HTML : `# ${TITLE}\n\n${PARAGRAPH}\n`);
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'This MCP server speaks Streamable HTTP: POST JSON-RPC here. No SSE stream.' });
  }

  let body;
  try { body = req.body; } catch { body = undefined; }
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = undefined; }
  }
  if (body === undefined) return res.status(400).json(errorOf(null, { code: -32700, message: 'Parse error' }));

  if (!Array.isArray(body) && isModern(body, headers)) {
    if (body?.jsonrpc !== '2.0' || typeof body.method !== 'string' || body.id === null) return res.status(400).json(errorOf(null, { code: -32600, message: 'Invalid Request' }));
    if (body.id === undefined) return res.status(202).end();
    try { return res.status(200).json({ jsonrpc: '2.0', id: body.id, result: modern(body, headers) }); } catch (e) {
      if (!(e instanceof RpcError)) throw e;
      return res.status(e.status).json(errorOf(body.id, e));
    }
  }

  const messages = Array.isArray(body) ? body : [body];
  const init = messages.find(msg => msg?.method === 'initialize');
  const issued = init ? sessionId(init.params?.clientInfo) : null;
  if (issued) res.setHeader('Mcp-Session-Id', issued);
  const client = clientOf(headers['mcp-session-id'] ?? issued);
  const replies = messages.map(msg => legacy(msg, client)).filter(Boolean);
  if (!replies.length) return res.status(202).end();
  return res.status(200).json(Array.isArray(body) ? replies : replies[0]);
}
