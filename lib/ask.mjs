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
  'Who is Universal Agents for?': 'customer industry sector fit suitable',
  'What does Universal Agents cost?': 'interplay pilot',
  'What makes Universal Agents different?': 'consultancy consultant competitor',
  'What happens to our data and proprietary thinking?': 'store stored retain retention',
  'How can a junior work the way our best strategist does?': 'living block',
  'How do I control what an AI agent is allowed to do?': 'approval approve delegation map',
  'Can one playbook work in both Claude and ChatGPT?': 'vendor locked portable',
  'What happens to our AI setup when a new model comes out?': 'gpt release version upgrade',
  'How do you keep an AI playbook up to date?': 'update often',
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
but by ca can come comes companies company could did do does doing firm firms for from get go going had happen
happens has have he her how i if in into is it its just keep left let like make makes may me mean mine more most much
my need new no not now of on one only or organisation organisations organization organizations other our out over
people please project really safe safely safety secure security shall she should so some someone something take
than that the their them then there these they thing this those to too up us use used using very want was way we
were what when where which while who whose why will with without wo work working would yes you your yours
`.trim().split(/\s+/));

// One word for words that ask the same thing. Both sides of a match go through it.
const SAME = Object.fromEntries(Object.entries({
  cost: 'price prices priced pricing charge charges fee fees rate rates expensive cheap',
  long: 'duration timeline timeframe',
  offer: 'offers service services product products',
  contact: 'email reach touch talk speak call meeting book',
  data: 'privacy confidential',
  done: 'end ends ended finish finished finishes',
  allow: 'permission permissions permitted',
  team: 'staff employees colleagues workforce',
}).flatMap(([word, same]) => same.split(' ').map(s => [s, word])));

// Phrases whose meaning is lost word by word. "Universal Agents" is us, so it says nothing about the question.
const PHRASES = [
  [/\b(do|does) (you|universal agents|ua) (sell|provide)\b/g, ' offer '],
  [/\b(do|does) (you|universal agents|ua) (only )?work with (creative|independent|other) agencies\b/g, ' customer '],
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
  [/\bhow (long|many weeks|many months)\b(.*)\b(runs?|lasts?)\b/g, ' long $2 '],
  [/\bhow many (weeks|months)\b/g, ' long '],
  [/\bhold of (you|someone)\b/g, ' contact '],
  [/\b(take|steal|lose) (my|our|their|peoples) jobs?\b/g, ' replace team '],
  [/\bshould not (we |i |you )?(go|be|belong|put|include)( in| into)?\b/g, ' stay '],
  [/\b(who are you|what (exactly |actually )?(do|does) (you|they) (exactly |actually )?do|(tell me )?about (you|yourself))\b/g, ' offer '],
  [/\btell me (more )?about\b/g, ' '],
];

const stem = word => word
  .replace(/^(.{4,}?)(ations?|ators?|ating|ated|ates?|ments?|ences?|ents?|ings?|ity|ers?|ies|ed|es|ly|s|e)$/, '$1')
  .replace(/^(.{3,})(s|e|ing)$/, '$1')
  .replace(/^(.{4,}[^aeiou])y$/, '$1')
  .replace(/([^aeiou])\1$/, '$1');

const plain = text => text.toLowerCase().replace(/https?:\S+|mailto:\S+/g, ' ').replace(/\bwon[’']t\b/g, 'will not')
  .replace(/\bcan[’']t\b/g, 'can not').replace(/n[’']t\b/g, ' not').replace(/[’'](s|re|ll|ve|d|m)?\b/g, '');

function words(text) {
  let s = plain(text);
  for (const [from, to] of PHRASES) s = s.replace(from, to);
  return new Set((s.match(/[\p{L}\p{N}]+/gu) || []).filter(w => !STOP.has(w)).map(w => stem(SAME[w] ?? w)));
}

// Words found in so many questions that they never carry a match alone: "How do I sell my agency?" isn't about us.
const LIGHT = words('team agency brain often own replace leave stop claude chatgpt consultant');

// Other ways people ask a question we answer. Each pattern is the shape of a whole question, not a word in it, and a
// question that also matches `not` is a different one. Add a row only where the published answer answers the rewording.
const STAFF = '(team|staff|employees|colleagues|people|workforce|everyone|creatives|designers|strategists|copywriters)';
const AGENCY = '(agency|agencies)';
const AI = '(ai|agents?|claude|chatgpt|copilot|gemini|openai|anthropic)';
const OURS = '((client|customer|confidential|sensitive|private|proprietary|company|our|my|your) )+(data|information|info|files|documents|work|material)';
const BRAIN = '(the |our |my |one |your )?(company )?(brain|playbook)';
const BRAND = '(our |my |the )?(brand|business|company|agency)';
const END = '\\s*([?.,!]|$)';
const any = (...patterns) => new RegExp(patterns.map(p => `\\b(${p})`).join('|'));
const REWORDED = [
  { to: 'How do we stop losing know-how when people leave?',
    all: [any('know[- ]?how\\b', 'knowledge\\b', 'expertise\\b', '(what|everything) (\\w+ ){1,5}knows?\\b', 'start from scratch\\b'),
      any('leav(e|es|ing)\\b', 'quits?\\b', 'resign(s|ed|ing)?\\b', 'hand(s|ed|ing)? in (\\w+ )?notice\\b', 'retir(e|es|ing)\\b', 'turn ?over\\b', 'walk(s|ing)? out\\b', 'when they go\\b', 'los(e|ing) what\\b'),
      any('keep(ing)?\\b', 'los(e|es|ing)\\b', 'stop\\b', '(hold|hang) on\\b', 'protect\\b', 'retain\\b', 'preserve\\b', 'happens to\\b', 'takes?\\b')],
    not: any('(i|we|you) (leave|quit|resign|retire)\\b', 'leav(e|ing) (you|universal agents)\\b', 'captur', 'writ', 'document', 'data\\b', 'clients?\\b', 'competitors?\\b') },
  // The same answer: "one place every AI tool can read" that "carries your identity".
  { to: 'How do we stop losing know-how when people leave?',
    all: [any(`(re-?)?explain(ing)? ${BRAND}\\b`, `re-?brief(ing)? .*${BRAND}\\b`, `repeat(ing)? ${BRAND}\\b`, `brief(ing)? (each|every) .*${BRAND}\\b`),
      any('re-?(explain|brief)', '(every|each) (single )?(ai )?(tool|time|chat|app|assistant|conversation)\\b', 'again\\b', 'over and over\\b'),
      any(`${AI}\\b`)],
    not: any(`${AI} (keeps? )?(re-?)?(repeat|explain)`) },
  { to: 'Will AI agents replace my team?',
    all: [any(
      `(will|can|could|would|is|are) (ai|agents|interplay)( agents)?( (really|ever|just|eventually|going to))* (replac(e|ing)|tak(e|ing)( over| away)?) ((my|our|your|all|human|ad|advertising|creative|marketing|independent|peoples|everyones) )*(${STAFF}|${AGENCY}|humans|us|jobs)( jobs)?${END}`,
      `(will|are|is|can|could) .*(${STAFF}|${AGENCY}|jobs) (be |get |going to be )?replaced by (ai|agents)${END}`,
      `ai (going to )?make .*(${STAFF}|${AGENCY}) (like (ours|us) )?(redundant|obsolete)${END}`,
      'do (i|we) still need people (if|when|once) .*(ai|agents)\\b')] },
  { to: 'How do we bring everyone along?',
    all: [any(
      `(get|getting|persuade|convince|encourage) (\\w+ ){0,3}${STAFF} (to )?(actually |really |start |all )*(use|using|adopt|adopting|embrace|embracing|on ?board with) (the |our |more )?ai( tools| agents)?${END}`,
      `${STAFF} (will not|do not|does not|refuses? to|is not|are not) (use|using|adopt|adopting) (the |our )?ai( tools| agents)?${END}`,
      `(nobody|no one) (in|on) (my|our) (team|company|agency) (uses|is using) (the |our )?ai\\b`,
      `buy[- ]in from (\\w+ )?${STAFF} (for|on|to) (\\w+ )?ai${END}`,
      `(roll out|rolling out|introduce|introducing) ai (to|across|in) (the |our |my )?(whole |entire )?(${STAFF}|company|business|agency|organi[sz]ation)${END}`)],
    not: any('stop\\b', 'why\\b') },
  { to: 'What happens to our data and proprietary thinking?',
    all: [any(
      `(is it|it is) (safe|ok|okay|secure|risky) to (put|share|upload|paste|give|store|use) ${OURS} (in|into|to|with|on) ${AI}${END}`,
      `(can|could) (i|we) (safely )?(put|share|upload|paste) ${OURS} (in|into|to|with) ${AI}${END}`,
      `(is|are) ${OURS} (safe|secure|private|kept private|protected|confidential) (in|with|if|when) (\\w+ ){0,2}${AI}${END}`,
      `is ${AI} (safe|secure) (for|with) ${OURS}${END}`,
      `^\\s*(do|does|will|is|are|can) ${AI}( models?)? (going to )?(train|training|learn|learning) (on|from) ${OURS}${END}`,
      `(do|does|will) ${AI}( (or|and) ${AI})? train (their|its) models? on (${OURS}|(the stuff|what|anything|everything) (i|we) (upload|send|share))\\b`)] },
  { to: 'Can one playbook work in both Claude and ChatGPT?',
    all: [any('(same|one|shared) (company )?(instructions|playbook|brain)\\b.*(claude\\b.*chatgpt|chatgpt\\b.*claude)\\b',
      '(claude\\b.*chatgpt|chatgpt\\b.*claude)\\b.*(same|one|shared) (company )?(instructions|playbook|brain)\\b',
      `${BRAIN} (be used|work) (in|with|across|on) (other|another|any|different|every) (ai )?(tools?|models?|platforms?|assistants?)\\b`)],
    not: any('better\\b', 'best\\b', 'difference\\b', 'mov(e|ing)\\b', 'switch', 'copy') },
  { to: 'How do I control what an AI agent is allowed to do?',
    all: [any(
      'what (should|can|could|may) ((an|our|my|the) )?(ai|agents?)( agents?)? (be allowed to )?do without (\\w+ )?(approval|permission|asking|person|human|sign[- ]?off|supervision|oversight)\\b',
      'how do (i|we) (limit|(set|put) (limits|boundaries) (on|for|around)) what ((an|our|my|the) )?(ai|agents?)\\b',
      'when (do|does|should) ((an|our|my|the) )?(ai|agents?)( agents?)? need (\\w+ ){0,2}(approval|permission|sign[- ]?off)\\b')] },
  { to: 'What if an agent reads something it should not trust?',
    all: [any('(ai|agents?) (be|get|gets) (tricked|fooled|manipulated|hijacked)\\b',
      'what (if|happens (if|when)) ((an|our|my|the) )?(ai )?agents? (reads?|opens?) (\\w+ )?(malicious|untrusted|poisoned|suspicious)\\b')] },
  { to: 'What about agents that run when nobody is watching?',
    all: [any('agents? (\\w+ )?(run|running|work|working)\\b.*(while (i|we|everyone) ?(am |are |is )?(sleeps?|asleep|away)|overnight)\\b')] },
  { to: 'What happens to our AI setup when a new model comes out?',
    all: [any('what (if|happens (if|when))\\b', 'do (we|i) (have|need) to (start again|start over|redo|rebuild)\\b', `${BRAIN} (break|still work|survive)\\b`),
      any('(new|newer|better|next) (\\w+ )?(model|version)\\b.*(comes? out|released|launche[sd]|ships|arrives)\\b'), any(`(model|${AI})\\b`)] },
  { to: 'How do you keep an AI playbook up to date?',
    all: [any(`(keep|keeping) ${BRAIN} (current|fresh|up to date)\\b`, `(stop|avoid|prevent) ${BRAIN} (from )?(going|getting|becoming) (out of date|outdated|stale)\\b`)] },
  { to: 'Who owns the playbook when the work is done?',
    all: [any(`who (owns|will own) ${BRAIN}\\b`, `do (i|we) (get to )?(own|keep) ${BRAIN}\\b`, `is ${BRAIN} (ours|mine)\\b`)] },
  { to: 'Do we have to replace our tools to use agents?',
    all: [any('(this|it|interplay) (work|fit in|integrate) with (the |our |my )?(tools|software|stack|systems) (we|i) (already |currently )?(have|use)\\b',
      `do (we|i) (have|need) to (give up|ditch|abandon|rip out) (the |our |my )(\\w+ )?(tools|software)( (i|we) (already |currently )?(have|use))?\\b`)] },
  { to: 'Where should our AI agents run?', all: [any('(do you|who) hosts? (the |our |my )?(ai )?agents\\b')] },
];
for (const { to } of REWORDED) if (!CORPUS.some(e => e.question === to)) throw new Error(`no question "${to}": update REWORDED`);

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
  // One of our own questions, word for word: the caller picked it from the list, so it gets that answer alone.
  const picked = CORPUS.find(e => e.question === question.trim());
  if (picked) return [picked];
  const said = plain(question);
  const reworded = REWORDED.find(({ all, not }) => all.every(p => p.test(said)) && !not?.test(said));
  if (reworded) return [CORPUS.find(e => e.question === reworded.to)];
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
    return { e, clears: inTitle.some(w => !LIGHT.has(w)) && share >= BAR, score: share + 2 * sum(inTitle) / total + titleCovered };
  }).filter(x => x.clears).sort((a, b) => b.score - a.score);
  return scored.filter(x => x.score >= CLOSE * scored[0].score).slice(0, MOST).map(x => x.e);
}
