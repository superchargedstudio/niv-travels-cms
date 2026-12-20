// Turns plain brand links into Travelpayouts partner links on every editor save (server.js), so a hotel page copied
// from Agoda or Booking.com can be pasted straight into a post or a Stays block. Uses the partner links API
// (POST https://api.travelpayouts.com/links/v1/create) with the settings in .env (git-ignored, never published):
//   TRAVELPAYOUTS_TOKEN   the API token (Travelpayouts → Profile → API token)
//   TRAVELPAYOUTS_TRS     the project ID
//   TRAVELPAYOUTS_MARKER  the partner ID
// Every string in the saved value is searched; a link to one of BRANDS that isn't a partner link yet (no cid= / aid=)
// is swapped for the short partner link (agoda.tpk.lv/…, booking.tpk.lv/…), with the post's slug as sub_id so
// Travelpayouts reports bookings per post. Short links already made in the dashboard are left alone.
// No token, or the API failing, leaves the links as they are (logged); it never stops a save.
const API = 'https://api.travelpayouts.com/links/v1/create';
const BRANDS = /^https?:\/\/(?:[\w-]+\.)?(?:agoda\.com|booking\.com)\//i;
const AFFILIATE = /[?&](?:cid|aid)=/i; // already carries someone's partner ID
const URL_RE = /https?:\/\/[^\s"'<>()\]]+/g;

const needs = u => BRANDS.test(u) && !AFFILIATE.test(u);

async function create(urls, subId) {
  const { TRAVELPAYOUTS_TOKEN: token, TRAVELPAYOUTS_TRS: trs, TRAVELPAYOUTS_MARKER: marker } = process.env;
  if (!token || !trs || !marker) { console.warn('Travelpayouts links not made: TRAVELPAYOUTS_TOKEN, _TRS and _MARKER are missing from .env'); return new Map(); }
  const out = new Map();
  for (let i = 0; i < urls.length; i += 10) { // the API takes 10 links per request
    const links = urls.slice(i, i + 10).map(url => ({ url, ...(subId ? { sub_id: String(subId).slice(0, 60) } : {}) }));
    const r = await fetch(API, { method: 'POST', headers: { 'X-Access-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ trs: +trs, marker: +marker, shorten: true, links }), signal: AbortSignal.timeout(20000) });
    if (!r.ok) { console.warn(`Travelpayouts answered ${r.status}`); continue; }
    const j = await r.json();
    for (const l of j.result?.links || []) {
      if (l.code === 'success' && l.partner_url) out.set(l.url, l.partner_url);
      else console.warn(`No partner link for ${l.url}: ${l.message || l.code}`);
    }
  }
  return out;
}

// Swaps brand links everywhere in `value` (a post, a country). Returns how many links were swapped.
async function partnerLinks(value) {
  const found = new Set();
  const scan = v => { if (typeof v === 'string') (v.match(URL_RE) || []).forEach(u => needs(u) && found.add(u)); else if (Array.isArray(v)) v.forEach(scan); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'auto') scan(x); };
  scan(value);
  if (!found.size) return 0;
  const map = await create([...found], value.slug || value.id).catch(e => { console.warn(`Travelpayouts: ${e.message}`); return new Map(); });
  if (!map.size) return 0;
  const swap = s => s.replace(URL_RE, u => map.get(u) || u);
  const walk = v => {
    if (Array.isArray(v)) v.forEach((x, i) => { if (typeof x === 'string') v[i] = swap(x); else walk(x); });
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (k === 'auto') continue; if (typeof x === 'string') v[k] = swap(x); else walk(x); }
  };
  walk(value);
  return map.size;
}

module.exports = { partnerLinks };
