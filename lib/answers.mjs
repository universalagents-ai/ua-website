// The /answers page: plain answers on agents, playbooks, orchestration and control.
// src/answers.md is the source. The price answer is read from llms.txt's Pricing section, never typed here.
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf-8');

export function pilotPrice(llms = read('llms.txt')) {
  const line = llms.split('\n').find(l => l.startsWith('- Paid pilot: '));
  if (!line) throw new Error('llms.txt has no "- Paid pilot: " line in its Pricing section');
  return line.slice('- Paid pilot: '.length).trim();
}

// The server card, trimmed to who we are and who stands behind it, as served at /.well-known/mcp/server-card.json.
export function manifest(card = JSON.parse(read('.well-known/mcp.json'))) {
  const t = card.trust;
  const shown = {
    name: card.name, description: card.description, url: card.url, authentication: card.authentication, tools: card.tools,
    trust: { accountable: { name: t.accountable.name, title: t.accountable.title }, reads: t.data_reach.reads, stores: t.data_reach.stores,
      attestations: t.attestations, signed: t.signed, page: t.page },
  };
  return '```json\n// universalagents.ai/.well-known/mcp/server-card.json (trimmed)\n' + JSON.stringify(shown, null, 2) + '\n```';
}

export function answersMarkdown(src = read('src/answers.md'), llms = read('llms.txt'), card) {
  for (const token of ['{{pilot}}', '{{manifest}}']) if (!src.includes(token)) throw new Error(`src/answers.md has no ${token}`);
  return src.replace('{{pilot}}', pilotPrice(llms)).replace('{{manifest}}', () => manifest(card));
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = s => esc(s).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => `<a href="${href}">${text}</a>`);

export function answersHtml(md = answersMarkdown()) {
  return md.trim().split(/\n{2,}/).map(block => {
    if (block.startsWith('```')) return `<pre><code>${esc(block.replace(/^```\w*\n/, '').replace(/\n```$/, ''))}</code></pre>`;
    if (block.startsWith('### ')) return `<h3>${inline(block.slice(4))}</h3>`;
    if (block.startsWith('## ')) return `<h2>${inline(block.slice(3))}</h2>`;
    if (block.startsWith('# ')) return `<h1>${inline(block.slice(2))}</h1>`;
    if (block.startsWith('> ')) return `<p class="trust__lede">${inline(block.slice(2))}</p>`;
    return `<p>${inline(block)}</p>`;
  }).join('\n');
}
