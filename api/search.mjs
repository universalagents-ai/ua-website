/**
 * Search for Agents: GET /.well-known/search?q={query} (rewrite in vercel.json).
 * Cloudflare's convention (https://developers.cloudflare.com/ai-search/how-to/search-for-agents/): one request
 * returns the most relevant passages from across the site as markdown, so an agent needn't crawl page by page.
 * The index is the site's own markdown: the page mirrors and llms.txt, split at their headings. Plain word
 * matching, no model. The query is never logged by this code.
 * We send no Accept-Query header: it would advertise the HTTP QUERY method, which we don't serve. The body's
 * "# Search results for:" heading is the signal instead.
 */
import { readFileSync } from 'node:fs';

const SITE = 'https://universalagents.ai';
// [file, the page a person reads, the markdown an agent reads]
const SOURCES = [
  ['answers.md', '/answers', '/answers.md'],
  ['index.md', '/', '/index.md'],
  ['interplay.md', '/interplay', '/interplay.md'],
  ['trust.md', '/trust', '/trust.md'],
  ['privacy.md', '/privacy', '/privacy.md'],
  ['llms.txt', '/llms.txt', '/llms.txt'],
];
const MAX_RESULTS = 6;
const MAX_QUERY = 300;
const STOP = new Set('a an and are as at be by can do does for from how i if in is it me my of on or our the to us we what when where which who why will with you your'.split(' '));

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf-8');
const stripFront = text => text.replace(/^---\n[\s\S]*?\n---\n+/, '');

// One passage per heading (## or ###), carrying the page title and its section, so a hit reads on its own.
export const PASSAGES = SOURCES.flatMap(([file, page, md]) => {
  const lines = stripFront(read(file)).split('\n');
  const pageTitle = (lines.find(l => l.startsWith('# ')) || `# ${page}`).slice(2).trim();
  const out = [];
  let section = null, title = pageTitle, body = [];
  const flush = () => {
    const text = body.join('\n').trim();
    if (text) out.push({ page: pageTitle, title, url: SITE + page, markdown: SITE + md, text });
  };
  for (const line of lines) {
    const h = line.match(/^(#{2,3}) (.+)$/);
    if (h) {
      flush();
      if (h[1] === '##') section = h[2].trim();
      title = h[1] === '###' && section ? `${section}: ${h[2].trim()}` : h[2].trim();
      body = [];
    } else if (!line.startsWith('# ')) body.push(line);
  }
  flush();
  return out;
});

const words = q => q.toLowerCase().split(/[^a-z0-9$]+/).filter(w => w.length > 1 && !STOP.has(w));
const stem = w => w.length > 4 ? w.replace(/(ings|ing|ers|er|ed|es|e|s)$/, '') : w;

export function search(q, limit = MAX_RESULTS) {
  const terms = [...new Set(words(q).map(stem))];
  if (!terms.length) return [];
  return PASSAGES.map(p => {
    const title = p.title.toLowerCase(), text = p.text.toLowerCase();
    const hits = terms.filter(t => title.includes(t) || text.includes(t));
    const score = terms.reduce((n, t) => n + (title.includes(t) ? 3 : 0) + Math.min(text.split(t).length - 1, 3), 0);
    return { ...p, score: hits.length ? score * (hits.length / terms.length) : 0 };
  }).filter(p => p.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
}

function markdown(q, results) {
  const top = results[0]?.score || 1;
  const head = `# Search results for: "${q.replace(/"/g, "'")}"\n\nFrom universalagents.ai. Passages from our own pages, most relevant first. Not an AI-written answer.\n`;
  if (!results.length) return `${head}\nNo passage matched. Try other words, or read everything we say about ourselves at ${SITE}/llms.txt. An AI assistant can also ask us directly at ${SITE}/mcp.\n`;
  return head + results.map(r =>
    `\n## ${r.title} (score: ${(r.score / top).toFixed(3)})\n\nOn: ${r.page}, ${r.url} · Markdown: ${r.markdown}\n\n${r.text}\n\n---\n`).join('');
}

export default function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).send(`# Method not allowed\n\nUse GET ${SITE}/.well-known/search?q={query}\n`);
  }
  const q = String(req.query?.q ?? '').trim();
  if (!q) return res.status(400).send(`# Search needs a query\n\nUse GET ${SITE}/.well-known/search?q={query}, with your words URL-encoded.\n`);
  if (q.length > MAX_QUERY) return res.status(400).send(`# Query too long\n\n${MAX_QUERY} characters at most.\n`);
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.status(200).send(markdown(q, search(q)));
}
