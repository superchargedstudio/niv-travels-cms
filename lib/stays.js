// Stays block (`stays`): hostels and hotels in our own style (staysBlock() in lib/render.js, styles in post.css).
// Each item is a link plus optional words typed in the editor. On every editor save (server.js), and when publishing
// (scripts/tours.js, every 30 days), links we can read are filled from the site itself into `item.auto`:
// - Hostelworld (a hostel page or our Partnerize link): name, rating, photo, description, city, type. Data from
//   Hostelworld's app API. The visitor's link always goes through our Partnerize camref.
// - Agoda (agoda.com or our agoda.tpk.lv short link): the same, from the endpoint Agoda's hotel page calls.
// - Anything else (Booking.com, Expedia, Airbnb…): nothing can be read, so the editor's own name, photo and words show.
// Words typed in the editor always win over `auto`. Photos are downloaded to content/uploads/stays/ (never hot-linked).
// A failed fetch keeps the old `auto` and is logged; it never stops a save.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'content', 'uploads', 'stays');
const MONTH = 30 * 24 * 3600 * 1000;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const HW_CAMREF = 'https://hostelworld.prf.hn/click/camref:1011lFZH5/[p_id:1011l479488]/destination:';
const get = (url, opts = {}) => fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-GB,en;q=0.9', ...(opts.headers || {}) }, redirect: opts.redirect || 'follow', signal: AbortSignal.timeout(25000) });
const strip = html => String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
// The first real paragraph of a property description, cut at a sentence end near 300 characters.
function firstPara(t) {
  // skip a headline line (no sentence ending, e.g. "FUSE Old Town - Your Launchpad into Hoi An's Culture & Charm")
  const s = strip(t), paras = s.split(/\r?\n\s*\r?\n|\r?\n/).map(x => x.trim()).filter(x => x.length > 40);
  const p = paras.find(x => /[.!?]["'”’)]?$/.test(x) || /[.!?] /.test(x)) || paras[0] || s.trim();
  if (p.length <= 320) return p;
  const cut = p.slice(0, 320), end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '));
  return end > 120 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + '…';
}

// Which site a link is, and what we need to read it.
function linkKind(u) {
  u = String(u || '').trim();
  if (/hostelworld\.prf\.hn/i.test(u)) {
    const dest = decodeURIComponent((u.match(/destination:([^\s]+)/i) || [])[1] || '');
    return { kind: 'hostelworld', source: 'Hostelworld', id: hwId(dest), link: u };
  }
  if (/hostelworld\.com/i.test(u)) return { kind: 'hostelworld', source: 'Hostelworld', id: hwId(u), link: HW_CAMREF + encodeURIComponent(u.split('?')[0]) };
  if (/agoda\.(tpk\.lv|tp\.st)|agoda\.com/i.test(u)) return { kind: 'agoda', source: 'Agoda', link: u };
  const site = [[/booking\.(com|tp\.st|tpk\.lv)/i, 'Booking.com'], [/expedia\./i, 'Expedia'], [/airbnb\./i, 'Airbnb'], [/vrbo\.|prf\.hn\/click\/camref:1100lviEx/i, 'Vrbo'], [/hotels\.com/i, 'Hotels.com']].find(([re]) => re.test(u));
  return { kind: 'other', source: site ? site[1] : '', link: u };
}
function hwId(u) { return (u.match(/hosteldetails\.php\/[^/]+\/[^/]+\/(\d+)/i) || u.match(/\/hostels\/p\/(\d+)/i) || u.match(/\/(\d{3,})(?:[/?#]|$)/) || [])[1] || null; }

async function grab(url, file) {
  if (!url) return '';
  if (fs.existsSync(path.join(DIR, file))) return `/uploads/stays/${file}`;
  const res = await get(url);
  if (!res.ok) return '';
  const buf = Buffer.from(await res.arrayBuffer());
  if (!(buf[0] === 0xff && buf[1] === 0xd8)) return ''; // JPEG only
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, file), buf);
  return `/uploads/stays/${file}`;
}

const HW_TYPES = { HOSTEL: 'Hostel', HOTEL: 'Hotel', GUESTHOUSE: 'Guesthouse', APARTMENT: 'Apartment', CAMPSITE: 'Campsite', BNB: 'B&B' };
async function hostelworld(k) {
  if (!k.id) throw new Error('no hostel number in that Hostelworld link');
  const r = await get(`https://api.m.hostelworld.com/2.2/properties/${k.id}/?currency=USD`, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`Hostelworld answered ${r.status}`);
  const d = await r.json(), img = (d.images || [])[0], overall = d.rating?.overall || 0;
  return {
    name: d.name, type: HW_TYPES[d.type] || 'Hostel', city: d.city?.name || '',
    score: overall ? (overall / 10).toFixed(1) : '', text: firstPara(d.description),
    photo: img ? await grab(`https://${img.prefix}${img.suffix}`, `hostelworld-${k.id}.jpg`).catch(() => '') : '',
  };
}
async function agoda(k) {
  let url = k.link;
  if (/tpk\.lv|tp\.st/i.test(url)) { const r = await get(url, { redirect: 'manual' }); url = r.headers.get('location') || ''; if (!/agoda\.com/.test(url)) throw new Error('that Agoda short link no longer leads to a hotel'); }
  let id = (url.match(/[?&]hotel_?id=(\d+)/i) || [])[1];
  if (!id) { const page = await (await get(url.split('?')[0])).text(); id = (page.match(/hotel_id=(\d+)/) || page.match(/hotelId:(\d+)/) || [])[1]; }
  if (!id) throw new Error('Agoda didn\'t say which hotel that is');
  const r = await get(`https://www.agoda.com/api/cronos/property/BelowFoldParams/GetSecondaryData?hotel_id=${id}&currencyCode=USD`, { headers: { Accept: 'application/json', Referer: 'https://www.agoda.com/' } });
  if (!r.ok) throw new Error(`Agoda answered ${r.status}`);
  const d = await r.json(), img = (d.mosaicInitData?.images || [])[0], overview = d.aboutHotel?.hotelDesc?.overview || '';
  return {
    name: d.hotelInfo?.name || d.aboutHotel?.hotelName, type: 'Hotel', city: d.hotelInfo?.address?.cityName || '',
    score: d.reviews?.score && d.reviews.score !== '0' ? d.reviews.score : '',
    // Agoda opens with a bold headline ("Experience Tranquility at …"): skip it, keep the first real paragraph
    text: firstPara(overview.replace(/^\s*<b>[\s\S]*?<\/b>\s*(<br\s*\/?>\s*)+/i, '')),
    photo: img?.location ? await grab(`https:${img.location.replace(/^https?:/, '')}`, `agoda-${id}.jpg`).catch(() => '') : '',
  };
}

// Fills one item's `auto` when its link is new or changed, or (with maxAge) older than that.
// Returns 'filled', 'same' or an error message.
async function fillItem(it, { maxAge = Infinity } = {}) {
  if (!it || !it.url) { if (it) delete it.auto; return 'same'; }
  const k = linkKind(it.url);
  const fresh = it.auto && it.auto.for === it.url && (k.kind === 'other' || Date.now() - Date.parse(it.auto.fetchedAt || 0) < maxAge);
  if (fresh) return 'same';
  const base = { for: it.url, source: k.source, link: k.link, fetchedAt: new Date().toISOString() };
  if (k.kind === 'other') { it.auto = base; return 'filled'; }
  try {
    const d = k.kind === 'hostelworld' ? await hostelworld(k) : await agoda(k);
    it.auto = { ...base, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v)) };
    return 'filled';
  } catch (e) {
    if (!it.auto || it.auto.for !== it.url) it.auto = base; // keep the old data for the same link
    return e.message;
  }
}

// Walks any saved value (a post, a country) and fills its stays blocks. Logs failures; returns how many items were filled.
async function fillStays(value, opts = {}) {
  const items = [];
  const walk = v => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (v.type === 'stays') items.push(...(v.items || [])); else Object.values(v).forEach(walk); } };
  walk(value);
  let n = 0;
  for (const it of items) {
    const r = await fillItem(it, opts);
    if (r === 'filled') n++; else if (r !== 'same') console.warn(`Stay "${String(it.url).slice(0, 70)}": ${r}`);
  }
  return n;
}

module.exports = { linkKind, fillItem, fillStays, MONTH };
