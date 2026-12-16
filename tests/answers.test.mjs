// The /answers page: every answer in src/answers.md is served as HTML and markdown, the price comes from llms.txt,
// and nothing private (brain paths, client names) reaches the page. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answersHtml, answersMarkdown, pilotPrice } from '../lib/answers.mjs';
import { withFront } from '../lib/agent-search.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf-8');
const questions = [...read('src/answers.md').matchAll(/^### (.+)$/gm)].map(m => m[1]);

test('the built answers.md and answers.html are current with src/answers.md', () => {
  assert.equal(read('answers.md'), withFront(answersMarkdown()));
  const html = read('answers.html');
  assert.ok(html.includes(answersHtml()), 'answers.html holds the current body: run node build.mjs');
  for (const q of questions) assert.ok(html.includes(`<h3>${q}</h3>`), q);
  assert.ok(!html.includes('<!-- @answers -->'));
});

test('the price answer is the paid-pilot line in llms.txt, not a typed figure', () => {
  assert.ok(read('src/answers.md').includes('{{pilot}}'));
  assert.ok(!/\$\d/.test(read('src/answers.md')), 'no price typed in the source');
  assert.ok(read('answers.md').includes(pilotPrice()));
});

test('/answers is routed, served as markdown on request, in the sitemap, llms.txt and the footer', () => {
  const vercel = JSON.parse(read('vercel.json'));
  assert.ok(vercel.rewrites.some(r => r.source === '/answers' && r.destination === '/answers.html'));
  assert.match(read('middleware.js'), /'\/answers': '\/answers\.md'/);
  assert.ok(read('sitemap.xml').includes('https://universalagents.ai/answers'));
  assert.ok(read('llms.txt').includes('https://universalagents.ai/answers.md'));
  assert.ok(read('src/partials/footer.html').includes('href="/answers"'));
});

test('nothing private reaches the page: no brain paths, no client names', () => {
  const page = read('answers.md');
  assert.ok(!/knowledge\/|governance\/|identity\/|docs\/|\.md §/.test(page), 'a brain path');
  for (const name of ['LC', 'Bridge', 'Island', 'Admire', 'Bravo', 'Mower', 'Hudson']) {
    assert.ok(!new RegExp(`\\b${name}\\b`).test(page), name);
  }
});

test('the page shows the live server card: the accountable person, what it reads and stores, no attestations claimed', () => {
  const card = JSON.parse(read('.well-known/mcp.json'));
  const page = read('answers.md');
  assert.ok(page.includes(`"name": "${card.trust.accountable.name}"`));
  assert.ok(page.includes(card.trust.data_reach.reads) && page.includes(card.trust.data_reach.stores));
  assert.ok(page.includes(card.trust.attestations.statement));
  assert.ok(!/certif(ied|ies)|compliant|gold standard/i.test(read('src/answers.md')), 'no claim of a standard met');
});
