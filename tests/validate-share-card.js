// Link-preview text per shared link (share-card.mjs + functions/index.js).
// No browser, no network. Run: node tests/validate-share-card.js
// Expectations come from the embedded data, so a schedule refresh that moves
// the window doesn't break them.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let failures = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) failures++; };

(async () => {
  const { shareCard, withShareCard } = await import('../share-card.mjs');
  const card = q => shareCard(html, new URLSearchParams(q));
  const both = name => {
    const m = html.match(new RegExp(`const ${name} = \\{\\s*diaspora:\\s*(.*?),?\\n\\s*israel:\\s*(.*?),?\\n`));
    return { diaspora: JSON.parse(m[1]), israel: JSON.parse(m[2]) };
  };
  const lists = both('PARASHA_LISTS'), hol = both('HOLIDAY_DATA');
  const rcs = JSON.parse(html.match(/const ROSH_CHODESH = (\{.*\});/)[1]);
  const shift = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);

  const taken0 = d => Object.keys(hol.diaspora).some(k => k.startsWith(d));

  let bad = [];
  for (const loc of ['diaspora', 'israel']) {
    const il = loc === 'israel' ? '&il=1' : '';
    for (const p of lists[loc]) for (const mode of ['', '&mode=full']) {
      const c = card(`d=${p.date}${il}${mode}`);
      if (!c || !c.title.startsWith(p.name + ' ·') || !c.description.includes(mode ? 'Full Kriyah' : 'Triennial') || /undefined|NaN/.test(c.description)) bad.push([loc, p.date, c]);
    }
    for (const key of Object.keys(hol[loc])) {
      const c = card('h=' + encodeURIComponent(key) + il);
      if (!c || !c.title.startsWith(key.split('|')[1]) || /undefined|NaN/.test(c.description)) bad.push([loc, key, c]);
    }
    for (const p of lists[loc]) for (const back of [5, 2]) {
      const c = card(`wd=1&d=${shift(p.date, -back)}${il}`);
      const beforeSimchatTorah = p.name === 'Bereshit' && Object.keys(hol[loc]).some(k => k.includes('Shmini Atzeret') && k.slice(0, 10) > shift(p.date, -back) && k.slice(0, 10) < p.date);
      if (!c || c.title !== `${beforeSimchatTorah ? 'Vezot Haberakhah' : p.name} · Weekday Reading · Tikkun`) bad.push([loc, p.date, back, c]);
    }
  }
  for (const [k, rc] of Object.entries(rcs)) { const c = card('h=rc|' + k); if (!c || !c.title.startsWith(rc.title)) bad.push([k, c]); }
  check(!bad.length, 'every embedded parasha, weekday, holiday and Rosh Chodesh link names its reading ' + JSON.stringify(bad.slice(0, 3)));

  // Every reading has its own picture, and every listed picture exists.
  const { default: images } = await import('../card-images.mjs');
  const exists = f => fs.existsSync(path.join(__dirname, '..', f));
  const noPic = [];
  for (const loc of ['diaspora', 'israel']) {
    const qs = [...lists[loc].flatMap(p => [`d=${p.date}`, `d=${shift(p.date, -5)}&wd=1`]), ...Object.keys(hol[loc]).map(k => 'h=' + encodeURIComponent(k)), ...Object.keys(rcs).map(k => 'h=rc|' + k)];
    for (const q of qs) { const c = card(q + (loc === 'israel' ? '&il=1' : '')); if (!c.image || !exists(c.image)) noPic.push(q); }
  }
  // In the calendar refresh a new name without a picture is no reason to
  // reject the data (the general picture is used), so it only warns there.
  if (noPic.length && process.env.CALENDAR_REFRESH) console.log('  warn no picture for ' + noPic.splice(0).join(' '));
  check(!noPic.length && [...images].every(n => exists(`img/cards/${n}.png`)), 'every reading has its own picture ' + noPic.slice(0, 5));
  check(card('cr=1_Genesis.1.1-1.5').image === null, 'a custom reading keeps the general picture');
  const stDay = Object.keys(hol.diaspora).find(k => /\|Shmini Atzeret/.test(k)).slice(0, 10);
  let thuBefore = shift(stDay, -1);
  while (taken0(thuBefore) || ![1, 4].includes(new Date(thuBefore).getUTCDay())) thuBefore = shift(thuBefore, -1);
  check(card(`d=${thuBefore}&wd=1`).title.startsWith('Vezot Haberakhah ·'), `weekday before Simchat Torah is Vezot Haberakhah (${thuBefore})`);

  // A plain week: Monday and Thursday are one stop; the old Shabbat-date
  // links give the same card.
  const taken = new Set([...Object.keys(hol.diaspora).map(k => k.split('|')[0]), ...Object.values(rcs).flatMap(r => r.days)]);
  const plain = lists.diaspora.find(p => !taken.has(shift(p.date, -5)) && !taken.has(shift(p.date, -2)));
  const [mon, thu, sat] = [-5, -2, 0].map(n => card(`d=${shift(plain.date, n)}&wd=1`).description);
  check(/^Mon .* \/ Thu /.test(mon) && mon === thu && thu === sat, `Monday/Thursday share one card (${mon})`);

  const one = card(`d=${plain.date}&al=2`).description;
  check(one.includes('Sheni ' + plain.triennial['2'].split(' ')[0]) && !one.includes('Rishon'), `a narrowed aliyah selection is named (${one})`);
  const st = Object.keys(hol.diaspora).find(k => /\|Simchat Torah/.test(k));
  check(card('al=6,7&h=' + encodeURIComponent(st)).description.includes('Chatan Torah'), 'Simchat Torah honours are named');

  const cu = card('ct=Bar Mitzvah&cr=2_Genesis.28.13-28.15,3_Genesis.28.16-29.2');
  check(cu.title === 'Bar Mitzvah · Tikkun' && cu.description.startsWith('Genesis 28:13-15, Genesis 28:16-29:2.'), `custom reading (${cu.description})`);
  check(['', 'd=nonsense', 'd=2027-02-31', 'h=constructor', 'h=2027-01-01|Nope', 'cr=x', 'h=rc|1999-01-01'].every(q => card(q) === null), 'unusable links keep the generic card');
  check(!!card('d=2050-01-01') && !!card('d=2050-01-03&wd=1'), 'dates outside the embedded window still get a dated card');

  const out = withShareCard(html, new URLSearchParams({ ct: `"><script>alert(1)</script>$&'`, cr: '1_Genesis.1.1-1.5' }));
  check(!out.includes('<script>alert(1)') && (out.match(/og:title" content="&#34;&#62;&#60;script/) || []).length === 1, 'a custom title is escaped');
  const tags = withShareCard(html, new URLSearchParams(`d=${plain.date}&il=1`));
  check(['og:title', 'twitter:title', 'og:description', 'twitter:description'].every(t => new RegExp(`"${t}" content="[^"]*(${plain.name}|Israel)`).test(tags))
    && tags.includes(`"og:url" content="https://tikkun.kahal-masorti.org/?d=${plain.date}&#38;il=1"`), 'all five tags are replaced');
  check(tags.slice(tags.indexOf('<link rel="icon"')) === html.slice(html.indexOf('<link rel="icon"')), 'nothing after the meta tags changes');

  console.log(failures ? `\nFAIL — ${failures} check(s) failed` : '\nPASS — share card');
  process.exit(failures ? 1 : 0);
})();
