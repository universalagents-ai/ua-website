// The checker's verdicts on small fake sites, one per rule that has got a real site wrong before
// (tests/calibration/README.md lists them). Each site is served on a local port and checked by the
// real scripts/agent-check.py, so a rule that drifts fails here, not on a visitor's site.
// Run: node --test tests/*.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CHECKER = fileURLToPath(new URL('../scripts/agent-check.py', import.meta.url));
const BOT = /ClaudeBot|Claude-User|GPTBot|ChatGPT-User|PerplexityBot/;
const words = n => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
const page = (body, head = '') => `<!doctype html><html><head><title>Fake</title>${head}</head><body><p>${words(160)}</p>${body}</body></html>`;

// routes: path -> body (200 text/html) or { status, type, body }. botStatus / allStatus turn visitors away.
async function check(routes, { botStatus, allStatus, delay = 0, budget = null } = {}) {
  const server = createServer(async (req, res) => {
    if (delay) await new Promise(done => setTimeout(done, delay));
    const ua = req.headers['user-agent'] || '';
    const path = req.url.split('?')[0];
    if (allStatus || (botStatus && BOT.test(ua) && path !== '/robots.txt')) return res.writeHead(allStatus || botStatus, { 'Content-Type': 'text/html' }).end('<title>Just a moment...</title>');
    const route = routes[path];
    if (route === undefined) return res.writeHead(404, { 'Content-Type': 'text/html' }).end('not found');
    const r = typeof route === 'string' ? { status: 200, type: 'text/html', body: route } : route;
    const headers = { 'Content-Type': r.type ?? 'text/html', ...(r.auth ? { 'WWW-Authenticate': r.auth } : {}) };
    res.writeHead(r.status ?? 200, headers).end(r.body.replace('MCP_URL', `${base}mcp`));
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const script = [
    'import importlib.util, json, sys',
    `spec = importlib.util.spec_from_file_location("agent_check", ${JSON.stringify(CHECKER)})`,
    'm = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    `r = m.check_site(sys.argv[1], budget=${budget ?? 'None'})`,
    'print(json.dumps({"results": {n.split(" ")[0]: [v, d] for n, v, d in r}, "tiers": m.tier_summary(r)}))',
  ].join('\n');
  try {
    const child = spawn('python3', ['-c', script, base], { env: { ...process.env, NO_PROXY: '*', no_proxy: '*' } });
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    const code = await new Promise(done => child.on('close', done));
    assert.equal(code, 0, err);
    return JSON.parse(out);
  } finally {
    server.close();
  }
}

test('1: a robots.txt block is a fail; a turned-away test visit is couldnt-check, with the reason', async () => {
  const blocked = await check({ '/': page(''), '/robots.txt': { type: 'text/plain', body: 'User-agent: GPTBot\nDisallow: /\n' } });
  assert.equal(blocked.results['1'][0], 'fail');
  assert.match(blocked.results['1'][1], /robots\.txt blocks GPTBot/);

  const screened = await check({ '/': page('<a href="/contact">Contact</a>') }, { botStatus: 403 });
  assert.equal(screened.results['1'][0], 'couldnt-check', 'a site may let the real agent in by address');
  assert.match(screened.results['1'][1], /a browser got in/);
  assert.equal(screened.results['5'][0], 'pass', 'the other checks read the page the browser got');

  const walledOff = await check({ '/': page('') }, { allStatus: 403 });
  assert.equal(walledOff.results['1'][0], 'couldnt-check');
  assert.match(walledOff.results['1'][1], /even as a browser/);
});

test('5: a contact link on the page is a next step, without llms.txt', async () => {
  const r = await check({ '/': page('<a href="mailto:hello@example.com">Email us</a>') });
  assert.equal(r.results['5'][0], 'pass');
  assert.equal((await check({ '/': page('<a href="/about">About</a>') })).results['5'][0], 'fail');
});

test('3: a price on a linked pricing page, or a plain word on how pricing works, passes; a bare big number does not', async () => {
  const linked = await check({ '/': page('<a href="/pricing">Pricing</a>'), '/pricing': page('<p>Team plan: $29 per month</p>') });
  assert.equal(linked.results['3'][0], 'pass');
  assert.match(linked.results['3'][1], /\$29 per month' on \/pricing/);
  const how = await check({ '/': page('<p>Every project is different, so pricing is available on request.</p>') });
  assert.equal(how.results['3'][0], 'pass');
  assert.match(how.results['3'][1], /says how pricing works/);
  const css = await check({ '/': page('<link rel="stylesheet" href="/assets/css/pricing.css"><a href="/pricing">Pricing</a>'), '/pricing': page('<p>$29 /mo</p>') });
  assert.equal(css.results['3'][0], 'pass', 'a stylesheet named pricing is not the pricing page');
  assert.equal((await check({ '/': page('<p>Cosy cabin, $638 CAD total</p>') })).results['3'][0], 'pass', 'a listing total is a price');
  const funding = await check({ '/': page('<p>Backed by investors, we raised from $490 million in total.</p>') });
  assert.equal(funding.results['3'][0], 'fail', 'a funding figure is not a price');
});

test('6: a page description or an llms.txt summary line says what you do', async () => {
  const meta = await check({ '/': page('', '<meta name="description" content="We fix boilers across north London, same day.">') });
  assert.equal(meta.results['6'][0], 'pass');
  const llms = await check({ '/': page(''), '/llms.txt': { type: 'text/plain', body: '# Fake\n\n> Same-day boiler repair across north London.\n' } });
  assert.equal(llms.results['6'][0], 'pass');
  assert.equal((await check({ '/': page('', '<meta name="description" content="Home">') })).results['6'][0], 'fail', 'one word is not a summary');
});

test('2c: a short page with no scripts is readable; a script shell is not', async () => {
  const short = await check({ '/': '<!doctype html><title>Short</title><p>We fix boilers in north London. Call us.</p>' });
  assert.equal(short.results['2c'][0], 'pass');
  assert.match(short.results['2c'][1], /a short page/);
  const shell = await check({ '/': '<!doctype html><title>App</title><div id="root"></div><script src="/app.js"></script>' });
  assert.equal(shell.results['2c'][0], 'fail');
});

test("5: a link's words are a next step too, wherever it points", async () => {
  const r = await check({ '/': page('<a class="cta" href="https://app.example.net/">Try it free</a>') });
  assert.equal(r.results['5'][0], 'pass');
  assert.match(r.results['5'][1], /'Try' link/);
  assert.equal((await check({ '/': page('<a href="https://donate.example.org/">Donate</a>') })).results['5'][0], 'fail', 'a donate link is not a next step');
  assert.equal((await check({ '/': page('<a href="//www.wikibooks.org/">Wikibooks</a>') })).results['5'][0], 'fail', '"wikibooks" is not "book"');
});

test('4: an MCP server that answers with the spec\'s sign-in passes; its tools can\'t be scanned', async () => {
  const r = await check({
    '/': page(''),
    '/.well-known/mcp.json': { type: 'application/json', body: JSON.stringify({ endpoint: 'MCP_URL' }) },
    '/mcp': { status: 401, type: 'application/json', body: '{}', auth: 'Bearer resource_metadata="https://example.com/.well-known/oauth-protected-resource"' },
  });
  assert.equal(r.results['4'][0], 'pass', r.results['4'][1]);
  assert.match(r.results['4'][1], /sign in/);
  assert.equal(r.results['11'][0], 'couldnt-check');
});

test("tiers: a check we couldn't run is left out of the count, never counted against the site", async () => {
  const r = await check({ '/': page('<a href="/contact">Contact</a>', '<meta name="description" content="We fix boilers across north London, same day.">') });
  const frontier = r.tiers.find(t => t.tier === 'frontier');
  assert.equal(frontier.unchecked, 3, 'no MCP server: the registry and scan checks cannot run, and there is no traffic report');
  assert.equal(frontier.checked, 2);
  const essentials = r.tiers.find(t => t.tier === 'essentials');
  assert.deepEqual([essentials.passed, essentials.checked], [4, 5], 'all but the price');
});

test('8: a free plan in the structured data is not a price that must match llms.txt', async () => {
  const ld = { '@context': 'https://schema.org', '@type': 'Organization', name: 'Fake', url: 'https://fake.example',
    makesOffer: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } };
  const r = await check({ '/': page('', `<script type="application/ld+json">${JSON.stringify(ld)}</script>`),
    '/llms.txt': { type: 'text/plain', body: '# Fake\n\n> A fake company for a test, with no prices here.\n' } });
  assert.equal(r.results['8'][0], 'pass', r.results['8'][1]);
});

test('budget: a slow site still gets an answer inside the budget, and what ran out of time never passes', async () => {
  const started = Date.now();
  const r = await check({ '/': page('<a href="/contact">Contact</a>') }, { delay: 1500, budget: 1 });
  assert.ok(Date.now() - started < 15000, `took ${Date.now() - started}ms`);
  for (const [id, [verdict, detail]] of Object.entries(r.results)) {
    assert.notEqual(verdict, 'pass', `${id} passed after the budget ran out: ${detail}`);
  }
});

test('8: an organisation nested in a page, or a subtype like Corporation, is found', async () => {
  const nested = { '@context': 'https://schema.org', '@type': 'WebPage', name: 'Home', publisher: { '@type': 'Organization', name: 'Fake', url: 'https://fake.example' } };
  const r = await check({ '/': page('', `<script type="application/ld+json">${JSON.stringify(nested)}</script>`) });
  assert.equal(r.results['8'][0], 'pass', r.results['8'][1]);
  const corp = { '@context': 'https://schema.org', '@type': 'Corporation', name: 'Fake', url: 'https://fake.example' };
  assert.equal((await check({ '/': page('', `<script type="application/ld+json">${JSON.stringify(corp)}</script>`) })).results['8'][0], 'pass');
});

test('1 with the rest: when robots.txt blocks agents, the content checks still read the page', async () => {
  const r = await check({ '/': page('<a href="/contact">Contact</a>'), '/robots.txt': { type: 'text/plain', body: 'User-agent: ClaudeBot\nDisallow: /\n' } }, { botStatus: 403 });
  assert.equal(r.results['1'][0], 'fail');
  assert.equal(r.results['5'][0], 'pass');
  assert.equal(r.results['2c'][0], 'pass');
});

test('overall: one score out of 100, weighted 60/25/15, and "Agent ready" needs every essential', async () => {
  const t = (tier, passed, checked, unchecked = 0) => ({ tier, passed, checked, unchecked });
  const score = async tiers => {
    const child = spawn('python3', ['-c', [
      'import importlib.util, json, sys',
      `spec = importlib.util.spec_from_file_location("agent_check", ${JSON.stringify(CHECKER)})`,
      'm = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
      'print(json.dumps(m.overall(json.loads(sys.argv[1]))))',
    ].join('\n'), JSON.stringify(tiers)]);
    let out = '';
    child.stdout.on('data', d => { out += d; });
    await new Promise(done => child.on('close', done));
    return JSON.parse(out);
  };
  assert.deepEqual(await score([t('essentials', 5, 5), t('better', 3, 3), t('frontier', 5, 5)]), { score: 100, band: 'Agent ready' });
  assert.deepEqual(await score([t('essentials', 5, 5), t('better', 3, 3), t('frontier', 0, 2, 3)]), { score: 85, band: 'Agent ready' },
    'every essential and every better check is agent ready without the frontier');
  assert.deepEqual(await score([t('essentials', 4, 5), t('better', 3, 3), t('frontier', 5, 5)]), { score: 88, band: 'Partly agent ready' },
    'a missing essential is never agent ready, whatever the number');
  assert.deepEqual(await score([t('essentials', 2, 5), t('better', 0, 3), t('frontier', 0, 2, 3)]), { score: 24, band: 'Not agent ready yet' });
  assert.deepEqual(await score([t('essentials', 0, 0, 5), t('better', 3, 3), t('frontier', 1, 1)]), { score: null, band: "Couldn't score" },
    'no essentials checked, no score: the rest alone would mislead');
});
