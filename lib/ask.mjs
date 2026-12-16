// What the MCP server can answer, and how a question finds its answer. Nothing is written here: the answers are read
// from src/answers.md (the /answers page) and llms.txt. tests/ask.test.mjs holds the matching to a table of real questions.
import { readFileSync } from 'node:fs';
import { pilotPrice } from './answers.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf-8');
const LLMS = read('llms.txt');

// The sections under headings of one level: [heading, text] pairs, in order. A higher heading ends a section.
function sections(text, level) {
  const out = [];
  let open = null;
  for (const line of text.split('\n')) {
    const depth = line.match(/^(#+) /)?.[1].length;
    if (depth === level) out.push(open = [line.slice(level + 1).trim(), []]);
    else if (depth < level) open = null;
    else open?.[1].push(line);
  }
  return out.map(([heading, lines]) => [heading, lines.join('\n').trim()]);
}

const H2 = Object.fromEntries(sections(LLMS, 2));
const need = name => {
  if (!H2[name]) throw new Error(`llms.txt has no "## ${name}" section`);
  return H2[name];
};
export const SUMMARY = LLMS.match(/^> (.+)$/m)?.[1];
if (!SUMMARY) throw new Error('llms.txt has no "> " summary');

const PAGE = { answers: 'https://universalagents.ai/answers', llms: 'https://universalagents.ai/llms.txt' };

// llms.txt FAQ entries the answers page already answers, so each question has one answer here.
const COVERED = {
  'What does "agent ready" mean?': 'What does it mean for a business to be agent ready?',
  'Will agents replace my team?': 'Will AI agents replace my team?',
  'How long does it take?': 'How much does an Agent Sprint cost, and how long does it take?',
};

const guidance = sections(read('src/answers.md').replace('{{pilot}}', () => pilotPrice(LLMS)), 3);
const faq = sections(need('FAQ'), 3);
for (const [ours, theirs] of Object.entries(COVERED)) {
  if (!faq.some(([q]) => q === ours)) throw new Error(`llms.txt FAQ has no "${ours}": update COVERED`);
  if (!guidance.some(([q]) => q === theirs)) throw new Error(`src/answers.md has no "${theirs}": update COVERED`);
}

// Words people use for a question that its title doesn't carry. Matched like the title, never returned.
const ALSO = {
  'Who is Universal Agents for?': 'customer industry sector fit suitable creative agency',
  'What does Universal Agents cost?': 'interplay pilot',
  'What makes Universal Agents different?': 'consultancy consultant competitor',
  'What happens to our data and proprietary thinking?': 'store stored retain retention',
  'How do we bring everyone along?': 'adopt adoption team',
  'How can a junior work the way our best strategist does?': 'living block',
  'How do I control what an AI agent is allowed to do?': 'approval approve delegation map',
  'Can one playbook work in both Claude and ChatGPT?': 'vendor locked portable',
  'What happens to our AI setup when a new model comes out?': 'gpt release version upgrade',
  'How do you keep an AI playbook up to date?': 'update often refresh',
  'What if an agent reads something it should not trust?': 'prompt injection',
  'What about agents that run when nobody is watching?': 'unattended overnight background autonomous',
};

const entry = (page, type) => ([question, answer]) =>
  ({ question, answer, url: PAGE[page], answer_type: /\$\d/.test(answer) ? 'pricing' : type });
export const CORPUS = [
  ...[
    ['What does Universal Agents offer, and how does it start?', `${SUMMARY}\n\n${need('How it starts')}`],
    ['What does Universal Agents cost?', need('Pricing')],
    ['Who is Universal Agents for?', need('Who it is for')],
    ['How do I contact Universal Agents?', need('Next step')],
    ...faq.filter(([q]) => !COVERED[q]),
  ].map(entry('llms', 'product')),
  ...guidance.map(entry('answers', 'guidance')),
];
for (const q of Object.keys(ALSO)) if (!CORPUS.some(e => e.question === q)) throw new Error(`no question "${q}": update ALSO`);

// Words that don't tell one question from another. "AI", "agent" and "business" could be in any of them.
const STOP = new Set(`
a about after agent agents ai all already am an and any are as at be been being best between both business businesses
but by ca can come comes companies company could did do does doing firm firms for from get give go going had happen
happens has have he her how i if in into is it its just keep left let like make makes may me mean mine more most much
my need new no not now of on one only or organisation organisations organization organizations other our out over
people please project put really safe safely safety secure security shall she should so some someone something take
tell than that the their them then there these they thing this those to too up us use used using very want was way we
were what when where which while who whose why will with without wo work working would yes you your yours
`.trim().split(/\s+/));

// One word for words that ask the same thing. Both sides of a match go through it.
const SAME = Object.fromEntries(Object.entries({
  cost: 'price prices priced pricing charge charges fee fees rate rates expensive cheap',
  long: 'duration timeline timeframe',
  offer: 'offers sell sells selling service services product products provide',
  contact: 'email reach touch talk speak call meeting book',
  data: 'privacy confidential',
  done: 'end ends ended finish finished finishes',
  allow: 'permission permissions permitted',
  team: 'staff employees colleagues workforce',
}).flatMap(([word, same]) => same.split(' ').map(s => [s, word])));

// Phrases whose meaning is lost word by word. "Universal Agents" is us, so it says nothing about the question.
const PHRASES = [
  [/\bwho (is|are) (universal agents|ua|you|it|this) for\b/g, ' customer '],
  [/\b(leave|stop working with) (you|universal agents)\b/g, ' own '],
  [/\bowns? (universal agents|ua)\b/g, ' ownership '],
  [/\buniversal agents\b|\bua\b/g, ' '],
  [/\buniversal agent\b/g, ' universalagent '],
  [/\b(my|our|your|his|her|its|their) own\b/g, ' '],
  [/\bhow much (is|are|does|do|would|will)\b/g, ' cost '],
  [/\b(used? (to|for) train(ing)?|(data|work|files|content) to train)\b( ai| models?| your| the)*/g, ' data '],
  [/\brun(ning)? an? /g, ' manage '],
  [/\bnew (ai )?models?\b|\b(gpt|claude|gemini)[- ]?\d[\d.]*/g, ' newmodel '],
  [/\b(better|worse|versus|vs)\b/g, ' compare '],
  [/\bhow many (weeks|months)\b/g, ' long '],
  [/\b(take|steal|lose) (my|our|their|peoples) jobs?\b/g, ' replace team '],
  [/\bshould not (go|be|belong) (in|into)\b/g, ' stay '],
  [/\b(who are you|what (do|does) (you|they) do|(tell me )?about (you|yourself))\b/g, ' offer '],
];

const stem = word => word
  .replace(/^(.{4,}?)(ations?|ators?|ating|ated|ates?|ments?|ences?|ents?|ings?|ity|ers?|ies|ed|es|ly|s|e)$/, '$1')
  .replace(/^(.{3,})(s|e|ing)$/, '$1')
  .replace(/^(.{4,}[^aeiou])y$/, '$1')
  .replace(/([^aeiou])\1$/, '$1');

function words(text) {
  let s = text.toLowerCase().replace(/https?:\S+|mailto:\S+/g, ' ').replace(/n[’']t\b/g, ' not').replace(/[’'](s|re|ll|ve|d|m)\b/g, '');
  for (const [from, to] of PHRASES) s = s.replace(from, to);
  return new Set((s.match(/[\p{L}\p{N}]+/gu) || []).filter(w => !STOP.has(w)).map(w => stem(SAME[w] ?? w)));
}

const INDEX = CORPUS.map(e => {
  const title = words(e.question);
  return { e, title, asked: new Set([...title, ...words(ALSO[e.question] ?? '')]), body: words(e.answer) };
});
// A word found in few answers says more than one found in many; a word found in none says the most.
const spread = w => INDEX.filter(x => x.asked.has(w) || x.body.has(w)).length;
const weight = w => Math.log(1 + INDEX.length / (1 + spread(w)));
const sum = list => list.reduce((n, w) => n + weight(w), 0);

const BAR = 0.6;   // the share of the question, by weight, that an answer must match
const CLOSE = 0.8; // a second or third answer must score at least this share of the first
const MOST = 3;

// The answers that clear the bar, best first; none is an honest result.
export function ask(question) {
  let q = [...words(question)];
  // Only our name was left: the question is about us.
  if (!q.length && /\buniversal agents\b|\bua\b/i.test(question)) q = [...words('offer')];
  if (!q.length) return [];
  const total = sum(q);
  const scored = INDEX.map(({ e, title, asked, body }) => {
    const inTitle = q.filter(w => asked.has(w));
    const inBody = q.filter(w => !asked.has(w) && body.has(w));
    // A word in the answer but not its title counts half, and never carries a match alone: "client" proves nothing.
    const share = (sum(inTitle) + sum(inBody) / 2) / total;
    const titleCovered = title.size ? sum([...title].filter(w => q.includes(w))) / sum([...title]) : 0;
    return { e, clears: inTitle.length > 0 && share >= BAR, score: share + 2 * sum(inTitle) / total + titleCovered };
  }).filter(x => x.clears).sort((a, b) => b.score - a.score);
  return scored.filter(x => x.score >= CLOSE * scored[0].score).slice(0, MOST).map(x => x.e);
}
