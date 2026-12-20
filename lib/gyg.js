// Tours blocks: GetYourGuide tours drawn in our own style (gygCard() in lib/render.js, styles in post.css, the phone's
// ← → buttons in site.js). The tours are written into the post when it is saved, so the page is complete HTML and
// visitors' browsers never ask GetYourGuide for anything.
//
// A block is { type: 'gyg', src, count, heading?, tours: [...], more?: { href, label }, key, fetchedAt }.
//   src    what the editor pasted: a GetYourGuide link (city page …-l39/, tour page …-t313598/, several tour links,
//          a search link /s/?q=…), GetYourGuide widget code (<div data-gyg-widget=…>), or plain words (searched).
//   count  how many tours (1–12, default 4). Ignored for hand-picked tours (every one is shown).
//   tours  filled here: id, title, text, url, photo, stars, reviews, duration. No prices: they would go stale.
//   key    the query the tours came from; a changed src or count fetches again on Save.
// fillTours() runs on every editor save (server.js) for new or changed blocks, and `npm run tours` (run by publish)
// refreshes blocks older than a week. A failed fetch keeps the old tours; a block with none doesn't show.
//
// Data: the page GetYourGuide's own widget loads in its iframe (activities.frame). Its tours sit in the props of an
// Astro island, serialised as [type, value] pairs (0 = value, 1 = array). It sends no CORS headers, so only a server
// (this file, on the laptop) can read it.

const PARTNER = 'S2DTQS4';
const FRAME = 'https://widget.getyourguide.com/default/activities.frame';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const WEEK = 7 * 24 * 3600 * 1000;

// ---------- what the editor pasted → the frame's query ----------
function parseInput(raw, count = 4, cmp = 'niv-travels') {
  const s = String(raw || '').trim();
  const n = String(Math.min(Math.max(+count || 4, 1), 12));
  const q = { locale_code: 'en-US', currency: 'USD', number_of_items: n, cmp };
  if (!s) return { error: 'Paste a GetYourGuide link, widget code, or type a search.' };

  if (/data-gyg-/.test(s)) {
    const a = {};
    for (const m of s.matchAll(/data-gyg-([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) a[m[1].toLowerCase()] = (m[2] ?? m[3] ?? '').trim();
    if (a.cmp) q.cmp = a.cmp;
    if (a.widget === 'availability' && a['tour-id']) return { q: { ...q, tour_ids: a['tour-id'], number_of_items: '1' }, kind: 'One tour' };
    if (a['tour-ids']) { const ids = a['tour-ids'].replace(/\s+/g, ''); return { q: { ...q, tour_ids: ids, number_of_items: String(ids.split(',').length) }, kind: 'Chosen tours' }; }
    if (a['location-id']) return { q: { ...q, location_id: a['location-id'], ...(a['excluded-tour-ids'] ? { excluded_tour_ids: a['excluded-tour-ids'].replace(/\s+/g, '') } : {}) }, kind: 'A city\'s top tours' };
    if (a.q) return { q: { ...q, q: a.q }, kind: `Search "${a.q}"` };
    return { error: 'That widget code has no city, tour or search in it.' };
  }

  const urls = s.match(/https?:\/\/[^\s"'<>]*getyourguide\.[a-z.]+[^\s"'<>]*/gi) || [];
  if (urls.length) {
    let c = ''; try { c = new URL(urls[0]).searchParams.get('cmp') || ''; } catch {}
    if (c) q.cmp = c;
    const tours = [...new Set(urls.map(u => (u.match(/-t(\d+)\/?(?:[?#]|$)/) || [])[1]).filter(Boolean))];
    if (tours.length) return { q: { ...q, tour_ids: tours.join(','), number_of_items: String(tours.length) }, kind: tours.length === 1 ? 'One tour' : `${tours.length} chosen tours` };
    const loc = (urls[0].match(/-l(\d+)\/?(?:[?#]|$)/) || [])[1];
    if (loc) return { q: { ...q, location_id: loc }, kind: 'A city\'s top tours' };
    let search = ''; try { search = new URL(urls[0]).searchParams.get('q') || ''; } catch {}
    if (search) return { q: { ...q, q: search }, kind: `Search "${search}"` };
    return { error: 'That link is not a city, tour or search page on GetYourGuide.' };
  }
  return { q: { ...q, q: s.slice(0, 80) }, kind: `Search "${s.slice(0, 80)}"` };
}

// ---------- fetching ----------
function unwrap(v) {
  if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'number') {
    const [t, x] = v;
    if (t === 1) return x.map(unwrap);
    if (t === 0 && x && typeof x === 'object' && !Array.isArray(x)) return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, unwrap(y)]));
    return x;
  }
  return v;
}
const unhtml = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const track = cmp => `partner_id=${PARTNER}&utm_medium=online_publisher&cmp=${encodeURIComponent(cmp)}`;

async function fetchOnce(q) {
  const res = await fetch(`${FRAME}?${new URLSearchParams({ widget: 'activities', partner_id: PARTNER, ...q })}`, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`GetYourGuide answered ${res.status}`);
  const m = (await res.text()).match(/<astro-island\b[^>]*\bprops="([^"]*)"/);
  if (!m) throw new Error('GetYourGuide sent no tour data');
  const acts = unwrap(JSON.parse(unhtml(m[1])).widgetJson)?.activities;
  if (!Array.isArray(acts)) throw new Error('GetYourGuide sent no tours');
  return acts;
}

// Transport is not a thing to do: city and search results drop airport services (transfers, fast-track, lounges, meet & greet)
// and tours whose main thing is getting from A to B (private/shared/one-way transfers, shuttles, colectivos). Activities that
// include a pickup stay ("Kazbegi trip with return transfer"). Hand-picked tours are never filtered.
const AIRPORT = /\bairports?\b|lounge access|meet (&|and) greet/i;
const TRANSPORT = /\b(private|shared|one-way|round-trip|return)\s+(hotel\s+|car\s+)?transfers?\b|^transfers?\b|\btransfers? (from|to|between)\b|\btransfer:|\bto [^:|]{2,40}\btransfer\b|\bshuttle\b|\bcolectivo\b|\btrain transfer\b|fast[- ]?track (arrival|service)/i;
const WITH_PICKUP = /\bwith\b[^:|]*\b(transfers?|pick-?ups?)\b/i;
// Not things to do either: train and ferry tickets, "A to/from B" speedboats, eSIMs.
const NOT_ACTIVITY = /\b(train|ferry|bus) tickets?\b|\bto\/from\b|\be-?sim\b/i;
const isTransport = title => AIRPORT.test(title) || NOT_ACTIVITY.test(title) || (TRANSPORT.test(title) && !WITH_PICKUP.test(title));

// The tours for a parsed query, plus the "All tours" link (a city's page or the search; none for hand-picked tours).
// City and search results ask for a few extra so the block still has its count after transport is filtered out.
async function fetchTours(q) {
  const picked = !!q.tour_ids, want = +q.number_of_items || 4;
  const ask = picked ? q : { ...q, number_of_items: String(Math.min(want + 8, 20)) };
  let acts; try { acts = await fetchOnce(ask); } catch (e) { acts = await fetchOnce(ask); } // GetYourGuide is sometimes slow: one more try
  const tours = acts.map(x => {
    let url = x.urlToAdp || x.href || '';
    try { const u = new URL(url, 'https://www.getyourguide.com'); url = `${u.origin}${u.pathname}?${track(q.cmp)}`; } catch {}
    return {
      id: x.tourId, title: x.title, text: x.abstract || '', url,
      photo: String(x.image || (x.images || [])[0] || '').replace(/\/\d+\.jpg$/, '/146.jpg'), // 146: 709 × 532
      stars: x.stars || 0, reviews: x.reviewCount || 0, duration: x.duration || '',
      place: x.primaryLocation ? { name: x.primaryLocation.name, urlPath: x.primaryLocation.urlPath } : null,
    };
  }).filter(t => t.id && t.title && t.url && (picked || !isTransport(t.title))).slice(0, picked ? undefined : want);
  const place = tours[0]?.place;
  const sameCity = place && tours.every(t => t.place?.name === place.name);
  const more = tours.length < 2 ? null
    : q.location_id && place?.urlPath ? { href: `https://www.getyourguide.com${place.urlPath}?${track(q.cmp)}`, label: 'All tours' }
    : q.q ? { href: `https://www.getyourguide.com/s/?q=${encodeURIComponent(q.q)}&${track(q.cmp)}`, label: 'All tours' } : null;
  tours.forEach(t => delete t.place);
  return { tours, more };
}

// ---------- filling blocks ----------
const keyOf = q => JSON.stringify(q);

// Fetches one block's tours when they're missing, its src/count changed, or (with maxAge) they're older than that.
// Returns 'filled', 'same' or an error message.
async function fillBlock(b, { cmp = 'niv-travels', maxAge = Infinity } = {}) {
  const p = parseInput(b.src, b.count, cmp);
  if (p.error) return p.error;
  const key = keyOf(p.q);
  const fresh = b.key === key && Array.isArray(b.tours) && b.tours.length && Date.now() - Date.parse(b.fetchedAt || 0) < maxAge;
  if (fresh) return 'same';
  try {
    const r = await fetchTours(p.q);
    if (!r.tours.length) return 'GetYourGuide found no tours for that';
    b.tours = r.tours; if (r.more) b.more = r.more; else delete b.more;
    b.key = key; b.fetchedAt = new Date().toISOString();
    return 'filled';
  } catch (e) { return e.message; }
}

// Walks any saved value (a post, a country) and fills its tours blocks. Logs failures; returns how many were filled.
async function fillTours(value, opts = {}) {
  const blocks = [];
  const walk = v => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (v.type === 'gyg') blocks.push(v); else Object.values(v).forEach(walk); } };
  walk(value);
  // A whole collection (the editor saves all cities at once): each item tracks as itself.
  if (Array.isArray(value) && !opts.cmp && value.some(v => v && v.id)) { let n = 0; for (const v of value) n += await fillTours(v, opts); return n; }
  // Posts track as their slug, country pages as destination-<id>, cities (which have countries) as city-<id>: the same in the
  // editor and in scripts/tours.js, so keys match.
  const cmp = opts.cmp || value?.slug || (value?.id ? `${Array.isArray(value.countries) ? 'city' : 'destination'}-${value.id}` : 'niv-travels');
  let n = 0;
  for (const b of blocks) {
    const r = await fillBlock(b, { ...opts, cmp });
    if (r === 'filled') n++; else if (r !== 'same') console.warn(`Tours "${String(b.src || '').slice(0, 60)}": ${r}`);
  }
  return n;
}

// Pasted widget code → a new block's fields, or null when it isn't a GetYourGuide widget.
function fromWidget(html) {
  const s = String(html || '').trim();
  if (!/<div[^>]*data-gyg-widget/i.test(s)) return null;
  const n = (s.match(/data-gyg-number-of-items\s*=\s*["'](\d+)/) || [])[1];
  const div = (s.match(/<div[^>]*data-gyg-[^>]*>/i) || [])[0];
  return { src: div, count: /data-gyg-widget\s*=\s*["']availability/.test(s) ? 1 : Math.min(+n || 4, 12) };
}

module.exports = { parseInput, fetchTours, fillBlock, fillTours, fromWidget, isTransport, PARTNER, WEEK };
