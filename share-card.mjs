// Link-preview (og:/twitter:) text for a shared reading. Used by
// functions/index.js on Cloudflare Pages; pure functions, no DOM, so
// tests/validate-share-card.js can run them in Node.
//
// The calendar data is read out of index.html itself, so refresh_data.py
// keeps updating one place only. The URL scheme is syncUrl()'s:
// d (+wd), h, ct/cr, al, mode, il.

import CARD_IMAGES from './card-images.mjs';

const SITE = 'https://tikkun.kahal-masorti.org/';
const RC_GENERIC_KEY = 'rosh-chodesh|Rosh Chodesh';
const NAMES = { 1: 'Rishon', 2: 'Sheni', 3: 'Shlishi', 4: "Revi'i", 5: 'Chamishi', 6: 'Shishi', 7: "Shvi'i", maftir: 'Maftir' };
const KEYS = [...Array.from({ length: 20 }, (_, i) => String(i + 1)), 'maftir'];
const BOOKS = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy'];

// Only the requested locale's line is parsed, to keep CPU time low.
function embedded(html, name, loc) {
  const start = html.indexOf(`const ${name} = {`);
  if (start < 0) throw new Error(`${name} not found`);
  if (!loc) return JSON.parse(html.slice(html.indexOf('{', start), html.indexOf('\n', start)).replace(/;\s*$/, ''));
  const from = html.indexOf(`${loc}:`, start) + loc.length + 1;
  return JSON.parse(html.slice(from, html.indexOf('\n', from)).trim().replace(/,$/, ''));
}

// Dates are plain YYYY-MM-DD strings, calculated in UTC throughout.
const DAY = 86400000;
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
const addDays = (iso, n) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10);
const dow = iso => new Date(iso).getUTCDay();
const toShabbat = iso => addDays(iso, 6 - dow(iso));
const fmt = (iso, o) => new Date(iso).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
function daysLabel(days) {
  const full = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' };
  const last = fmt(days[days.length - 1], full).replace(',', '');
  if (days.length < 2) return last;
  const sameMonth = days[0].slice(0, 7) === days[1].slice(0, 7);
  return fmt(days[0], sameMonth ? { weekday: 'short', day: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '') + ' / ' + last;
}

// "Exodus 14:15-14:20" -> "Exodus 14:15-20"
const shortRange = r => r.replace(/(\d+):(\d+)-\1:(\d+)$/, (m, c, a, b) => (a === b ? `${c}:${a}` : `${c}:${a}-${b}`));
function span(ranges) {
  const r = KEYS.filter(k => k !== 'maftir' && ranges[k]).map(k => ranges[k]);
  if (!r.length) return '';
  return shortRange(`${r[0].split('-')[0]}-${r[r.length - 1].split('-')[1]}`);
}
function aliyahName(key, range, simchatTorah) {
  if (simchatTorah && /-34:12$/.test(range)) return 'Chatan Torah';
  if (simchatTorah && /^Genesis 1:1-/.test(range)) return 'Chatan Bereshit';
  return NAMES[key] || `Hosafah ${key - 7}`;
}
// A link narrowed to some aliyot (al=2,3) names those instead of the whole.
function verses(ranges, al, whole, simchatTorah) {
  const picked = al ? KEYS.filter(k => al.split(',').includes(k) && ranges[k]) : [];
  if (!picked.length) return whole;
  return picked.map(k => `${aliyahName(k, ranges[k], simchatTorah)} ${shortRange(ranges[k])}`).join(', ');
}

// File name of a reading's picture in img/cards/ (weekday ones get "weekday-").
export const slug = name => name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function weekdayCard(d, html, loc) {
  const holidays = embedded(html, 'HOLIDAY_DATA', loc);
  // Same rule as buildChronologicalEntries(): Monday and Thursday are one
  // reading unless a holiday or Rosh Chodesh takes one of the two days.
  const taken = new Set(Object.keys(holidays).map(k => k.split('|')[0]));
  Object.values(embedded(html, 'ROSH_CHODESH')).forEach(rc => rc.days.forEach(x => taken.add(x)));
  const sat = toShabbat(d);
  const free = [addDays(sat, -5), addDays(sat, -2)].filter(x => !taken.has(x));
  // Links to the day itself, or old ones carrying the Shabbat date.
  const days = free.includes(d) || (dow(d) === 6 && free.length) ? free : [d];
  // The weekday reading is the start of the next parasha read on a Shabbat
  // (not always this week's: a Yom Tov Shabbat has no parasha).
  const list = embedded(html, 'PARASHA_LISTS', loc);
  const p = d >= addDays(list[0].date, -6) ? list.find(x => x.date >= d) : null;
  let name = p && p.name, from = p && p.ranges['1'].split('-')[0];
  // Between the last parasha and Simchat Torah the weekday reading is Vezot
  // Haberakhah, which is never a Shabbat parasha and so not in the list.
  if (name === 'Bereshit' && Object.keys(holidays).some(k => /\|(Shmini Atzeret|Simchat Torah)/.test(k) && k.slice(0, 10) > d && k.slice(0, 10) < p.date)) {
    name = 'Vezot Haberakhah'; from = 'Deuteronomy 33:1';
  }
  return {
    title: name ? `${name} · Weekday Reading` : 'Weekday Reading',
    parts: [daysLabel(days), from && `from ${from}`],
    image: name && 'weekday-' + slug(name),
  };
}

function holidayCard(key, html, loc, al) {
  const data = embedded(html, 'HOLIDAY_DATA', loc);
  let title, days, r;
  if (key.startsWith('rc|')) {
    const rc = embedded(html, 'ROSH_CHODESH')[key.slice(3)];
    if (!rc) return null;
    const holidayDates = new Set(Object.keys(data).map(k => k.split('|')[0]));
    title = rc.title;
    days = rc.days.filter(x => dow(x) !== 6 && !holidayDates.has(x));
    r = data[RC_GENERIC_KEY];
  } else {
    if (!Object.hasOwn(data, key)) return null;
    r = data[key];
    const [date, ...rest] = key.split('|');
    title = rest.join('|');
    days = isDate(date) ? [date] : [];
  }
  const simchatTorah = /^Simchat Torah/.test(title);
  return { title, parts: [days.length && daysLabel(days), verses(r, al, r.torah || span(r), simchatTorah)], image: slug(title) };
}

function shabbatCard(d, html, loc, al, mode) {
  const date = toShabbat(d);
  const p = embedded(html, 'PARASHA_LISTS', loc).find(x => x.date === date);
  if (!p) {
    // Yom Tov on Shabbat: the app shows the holiday reading instead.
    const key = Object.keys(embedded(html, 'HOLIDAY_DATA', loc)).find(k => k.startsWith(date + '|') && !k.includes('Mincha'));
    return key ? holidayCard(key, html, loc, al) : { title: 'Shabbat Reading', parts: [daysLabel([date])] };
  }
  const triennial = mode !== 'full' && p.triennial;
  const r = triennial || p.ranges;
  return { title: p.name, parts: [daysLabel([date]), verses(r, al, span(r)), triennial ? 'Triennial' : 'Full Kriyah'], image: slug(p.name) };
}

function customCard(ct, cr, al) {
  const ranges = {};
  for (const part of cr.split(',')) {
    const m = part.match(/^(\w+)_([A-Za-z]+)\.(\d+)\.(\d+)-(\d+)\.(\d+)$/);
    if (m && KEYS.includes(m[1]) && BOOKS.includes(m[2]) && !ranges[m[1]]) ranges[m[1]] = `${m[2]} ${m[3]}:${m[4]}-${m[5]}:${m[6]}`;
  }
  const list = KEYS.filter(k => ranges[k]).map(k => shortRange(ranges[k]));
  if (!list.length) return null;
  const simchatTorah = Object.values(ranges).some(x => /^Deuteronomy .*-34:12$/.test(x));
  return { title: (ct || '').slice(0, 80) || 'Custom reading', parts: [verses(ranges, al, list.join(', '), simchatTorah)] };
}

// {title, description, image} for a link (image null: general picture), or null to keep the generic card.
export function shareCard(html, params) {
  const get = k => params.get(k);
  const loc = get('il') === '1' ? 'israel' : 'diaspora';
  let card = null, custom = false;
  // Same precedence as init()/generate().
  if (get('cr')) { card = customCard(get('ct'), get('cr'), get('al')); custom = !!card; }
  if (!card && get('h')) card = holidayCard(get('h'), html, loc, get('al'));
  else if (!card && isDate(get('d'))) {
    card = get('wd') === '1' ? weekdayCard(get('d'), html, loc) : shabbatCard(get('d'), html, loc, get('al'), get('mode'));
  }
  if (!card) return null;
  const parts = card.parts.filter(Boolean);
  if (!custom) parts.push(loc === 'israel' ? 'Israel' : 'Diaspora');
  return { title: `${card.title} · Tikkun`, description: `${parts.join(' · ')}. Practice sheet for Torah readers.`,
    image: CARD_IMAGES.has(card.image) ? `img/cards/${card.image}.png` : null };
}

const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function withShareCard(html, params, origin = SITE) {
  const card = shareCard(html, params);
  if (!card) return html;
  const set = (tag, value) => {
    html = html.replace(new RegExp(`(<meta (?:property|name)="${tag}" content=")[^"]*`), (m, head) => head + esc(value));
  };
  set('og:title', card.title);
  set('twitter:title', card.title);
  set('og:description', card.description);
  set('twitter:description', card.description);
  if (card.image) {
    set('og:image', new URL(card.image, origin).href);
    set('twitter:image', new URL(card.image, origin).href);
  }
  // Without this, Facebook & co. treat the link as the start page and show
  // the start page's card.
  set('og:url', `${SITE}?${params}`);
  return html;
}
