// A Shabbat link shows the sender's cycle and maftir, whatever the
// recipient's browser has saved. Real browser; Hebcal and Sefaria are
// stubbed from the embedded data, so no network is needed.
// Run with: node tests/validate-share-links.js
const { chromium } = require('playwright');
const path = require('path');
const PAGE_URL = 'file://' + path.resolve(process.env.INDEX_HTML || path.join(__dirname, '..', 'index.html'));
let failures = 0;
const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) failures++; };
const json = b => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });

(async () => {
  const html = require('fs').readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const list = JSON.parse(html.match(/const PARASHA_LISTS = \{\s*diaspora:\s*(.*?),?\n/)[1]);
  // A Shabbat whose cycles and maftirs differ, so a mix-up is visible.
  const P = list.find(p => p.ranges['1'] !== p.triennial['1'] && p.ranges.maftir !== p.triennial.maftir);
  const browser = await chromium.launch();

  // saved = the recipient's localStorage; returns what the page shows.
  async function open(query, saved, after) {
    const ctx = await browser.newContext();
    await ctx.addInitScript(s => { for (const k in s) if (localStorage.getItem(k) === null) localStorage.setItem(k, s[k]); }, saved);
    await ctx.route(/^https?:/, r => {
      const u = new URL(r.request().url());
      if (u.hostname === 'www.sefaria.org') return r.fulfill(json({ he: Array(80).fill('בְּרֵאשִׁ֖ית בָּרָ֣א אֱלֹהִ֑ים׃') }));
      if (u.hostname === 'www.hebcal.com' && u.pathname === '/hebcal') {
        const p = list.find(x => x.date === u.searchParams.get('start'));
        return r.fulfill(json({ items: p ? [{ category: 'parashat', title: 'Parashat ' + p.name, hebrew: p.name, date: p.date, hdate: '1 Tevet 5787', leyning: { ...p.ranges, triennial: p.triennial } }] : [] }));
      }
      return r.fulfill({ status: 200, body: '' });
    });
    const page = await ctx.newPage();
    const ready = () => page.waitForFunction(() => document.querySelector('.practice-section .aliyah') && !document.querySelector('#statusArea .spinner'), null, { timeout: 15000 });
    await page.goto(PAGE_URL + query);
    await ready();
    if (after) { await after(page); await ready(); }
    const out = await page.evaluate(() => ({
      ranges: Object.fromEntries(state.lastAliyot.map(a => [a.key, a.range])), url: location.search,
      active: document.querySelector('#modeToggle .active').dataset.val,
      saved: localStorage.getItem('tikkunMode'),
    }));
    await ctx.close();
    return out;
  }
  const FULL = { tikkunMode: 'full', regularMaftir: 'true' }, TRI = { tikkunMode: 'triennial', regularMaftir: 'false' };
  const d = `?d=${P.date}`;
  const is = (o, mode, maftir) => o.active === mode && o.ranges['1'] === P[mode === 'full' ? 'ranges' : 'triennial']['1'] && o.ranges.maftir === maftir;
  const tm = P.triennial.maftir, rm = P.ranges.maftir;

  const [sent, sentFull, old, oldFull, regular, noLink, switched, holiday] = await Promise.all([
    open(d, TRI), open(d + '&mode=full', TRI), open(d, FULL), open(d + '&mode=full', FULL),
    open(d + '&maftir=1', TRI), open('', FULL),
    open(d, TRI, p => p.click('#modeToggle [data-val="full"]')),
    open('?h=' + encodeURIComponent('rosh-chodesh|Rosh Chodesh'), TRI),
  ]);
  check(/mode=triennial/.test(sent.url) && /maftir=0/.test(sent.url), `Triennial link states both settings (${sent.url})`);
  check(/mode=full/.test(sentFull.url), `Full Kriyah link says so (${sentFull.url})`);
  check(is(await open(sent.url, FULL), 'triennial', tm), 'Triennial link opens Triennial, triennial maftir, for a Full Kriyah + Regular Maftir user');
  check(is(await open(sentFull.url, TRI), 'full', rm), 'Full Kriyah link opens Full Kriyah for a Triennial user');
  check(is(old, 'triennial', tm), 'old link without mode/maftir: same');
  check(is(oldFull, 'full', rm), 'old Full Kriyah link still opens Full Kriyah');
  check(is(regular, 'triennial', rm), 'maftir=1 still gives the regular maftir');
  check(old.saved === 'full', "opening a link doesn't overwrite the recipient's saved cycle");
  check(noLink.active === 'full', 'without a link the saved cycle still applies');
  check(/mode=full/.test(switched.url) && is(switched, 'full', rm), 'switching the cycle updates the link');
  check(!/mode=|maftir=/.test(holiday.url), `holiday links stay short (${holiday.url})`);

  await browser.close();
  console.log(failures ? `\nFAIL — ${failures} check(s) failed` : '\nPASS — share links');
  process.exit(failures ? 1 : 0);
})();
