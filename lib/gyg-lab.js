// PROTOTYPE (local only): GetYourGuide tours in our own style. Backs /admin/gyg-lab.html through /api/gyg-lab.
// Nothing here is used by the site or the build. To remove: delete this file, public/admin/gyg-lab.html and the
// /api/gyg-lab line in server.js.
//
// Input (one box): any GetYourGuide link (city page …-l39/, tour page …-t313598/, several tour links, a search
// link /s/?q=…), pasted widget code (<div data-gyg-widget=…>), or plain words (searched).
// Data: the page GetYourGuide's own widget loads in its iframe (activities.frame). Its tours sit in the props of an
// Astro island, serialised as [type, value] pairs (0 = value, 1 = array).

const PARTNER = 'S2DTQS4';
const FRAME = 'https://widget.getyourguide.com/default/activities.frame';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- what the box says → the frame's query ----------
function parseInput(raw, count, currency = 'USD') {
  const s = String(raw || '').trim();
  const q = { locale_code: 'en-US', currency, number_of_items: String(count), cmp: 'gyg-lab' };
  if (!s) return { error: 'Paste a GetYourGuide link, widget code, or type a search.' };

  // widget code
  if (/data-gyg-/.test(s)) {
    const a = {};
    for (const m of s.matchAll(/data-gyg-([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) a[m[1].toLowerCase()] = (m[2] ?? m[3] ?? '').trim();
    if (a.cmp) q.cmp = a.cmp;
    if (a.widget === 'availability' && a['tour-id']) return { q: { ...q, tour_ids: a['tour-id'], number_of_items: '1' }, kind: 'One tour (from widget code)' };
    if (a['tour-ids']) return { q: { ...q, tour_ids: a['tour-ids'].replace(/\s+/g, '') }, kind: 'Chosen tours (from widget code)' };
    if (a['location-id']) return { q: { ...q, location_id: a['location-id'], ...(a['excluded-tour-ids'] ? { excluded_tour_ids: a['excluded-tour-ids'] } : {}) }, kind: 'A city\'s top tours (from widget code)' };
    if (a.q) return { q: { ...q, q: a.q }, kind: `Search "${a.q}" (from widget code)` };
    return { error: 'That widget code has no city, tour or search in it.' };
  }

  // links
  const urls = s.match(/https?:\/\/[^\s"'<>]*getyourguide\.[a-z.]+[^\s"'<>]*/gi) || [];
  if (urls.length) {
    const tours = [...new Set(urls.map(u => (u.match(/-t(\d+)\/?(?:[?#]|$)/) || [])[1]).filter(Boolean))];
    if (tours.length) return { q: { ...q, tour_ids: tours.join(','), number_of_items: String(Math.max(tours.length, 1)) }, kind: tours.length === 1 ? 'One tour (tour link)' : `${tours.length} chosen tours (tour links)` };
    const loc = (urls[0].match(/-l(\d+)\/?(?:[?#]|$)/) || [])[1];
    if (loc) return { q: { ...q, location_id: loc }, kind: 'A city\'s top tours (city link)' };
    let search = ''; try { search = new URL(urls[0]).searchParams.get('q') || ''; } catch {}
    if (search) return { q: { ...q, q: search }, kind: `Search "${search}" (search link)` };
    return { error: 'That link is not a city, tour or search page on GetYourGuide.' };
  }

  // plain words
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

async function fetchTours(q) {
  const res = await fetch(`${FRAME}?${new URLSearchParams({ widget: 'activities', partner_id: PARTNER, ...q })}`, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`GetYourGuide answered ${res.status}`);
  const m = (await res.text()).match(/<astro-island\b[^>]*\bprops="([^"]*)"/);
  if (!m) throw new Error('GetYourGuide sent no tour data');
  const props = JSON.parse(unhtml(m[1]));
  const acts = unwrap(props.widgetJson)?.activities;
  if (!Array.isArray(acts)) throw new Error('GetYourGuide sent no tours');
  const currency = acts[0]?.price?.currency || q.currency;
  const tours = acts.map(x => {
    const has = t => (x.attributes || []).some(a => a.type === t);
    const p = x.price || {};
    return {
      id: x.tourId, title: x.title, text: x.abstract || '', url: x.urlToAdp || x.href,
      photo: String(x.image || (x.images || [])[0] || '').replace(/\/\d+\.jpg$/, '/145.jpg'),
      stars: x.stars || 0, reviews: x.reviewCount || 0, duration: x.duration || '',
      from: p.formattedStartingPrice || '', was: p.hasDeal ? p.formattedBasePrice || '' : '', per: p.priceCategoryLabel || '',
      bestseller: !!x.isBestseller, freeCancel: has('freeCancellation'), pickup: has('transportationIncluded'), skipLine: has('skipTheLine'),
      place: x.primaryLocation || null,
    };
  }).filter(t => t.id && t.title && t.url);
  return { tours, currency };
}

// ---------- rendering (the same markup the site would get) ----------
const CLOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.6 2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17.2l-5.9 3.2 1.3-6.5-4.9-4.5 6.6-.8z"/></svg>';
// Layout by count (all CSS, from the classes set here):
//   full cards (photo, rating, title, description, Book): desktop with 1–3 tours, phone with 1–2, stacked one under another.
//   compact cards (photo, rating, title, Book; no description): desktop with 4+ in rows of 3, the leftover row on top
//   (4: 2/2, 5: 2/3, 7: 2/2/3, 8: 2/3/3); phone with 3+ in a sideways row with ← → buttons.
// No prices: tours are written in at publish, so prices would go stale.
function card(t, half) {
  return `<a class="gyg__card${half ? ' gyg__card--half' : ''}" href="${esc(t.url)}" target="_blank" rel="sponsored noopener">
<span class="gyg__ph">${t.photo ? `<img src="${esc(t.photo)}" alt="" loading="lazy">` : ''}</span>
<span class="gyg__body">
<span class="gyg__t">${esc(t.title)}</span>
${t.text ? `<span class="gyg__x">${esc(t.text)}</span>` : ''}
<span class="gyg__foot"><span class="gyg__meta">${t.stars ? `<span class="gyg__rate">${STAR}<b>${Number(t.stars).toFixed(1)}</b>${t.reviews ? `<span class="gyg__n">(${Number(t.reviews).toLocaleString('en-US')})</span>` : ''}</span>` : '<span class="gyg__rate gyg__rate--new">New!</span>'}${t.duration ? `<span class="gyg__dur">${CLOCK}${esc(t.duration)}</span>` : ''}</span><span class="gyg__go">Book</span></span>
</span></a>`;
}
// desktop grid: rows of 3 (cards a third wide), the leftover first: 1 left over → the first 4 cards are halves (2 + 2), 2 → the first 2
const halves = n => n < 4 ? 0 : [0, 4, 2][n % 3];
function render(tours, q) {
  const n = tours.length, h = halves(n);
  const place = tours[0]?.place;
  const sameCity = place && tours.every(t => t.place?.name === place.name);
  const track = `partner_id=${PARTNER}&utm_medium=online_publisher&cmp=${encodeURIComponent(q.cmp)}`;
  // "All tours": the city's page for a city, GetYourGuide's search for a search; none for hand-picked tours.
  const href = q.location_id && place?.urlPath ? `https://www.getyourguide.com${place.urlPath}?${track}`
    : q.q ? `https://www.getyourguide.com/s/?q=${encodeURIComponent(q.q)}&${track}` : '';
  const more = href && n > 1 ? `<a class="gyg__more" href="${esc(href)}" target="_blank" rel="sponsored noopener">All tours</a>` : '';
  const cls = ['gyg', n >= 4 && 'gyg--grid', n >= 3 && 'gyg--scroll'].filter(Boolean).join(' ');
  return `<div class="${cls}" data-n="${n}">
<span class="gyg__k">${n === 1 ? 'Book this one' : 'Tours worth booking'}</span>
${n >= 3 ? '<span class="gyg__nav"><button class="gyg__arrow" type="button" data-dir="-1" aria-label="Previous tours" hidden></button><button class="gyg__arrow" type="button" data-dir="1" aria-label="More tours" hidden></button></span>' : ''}
${more}
<div class="gyg__row">${tours.map((t, i) => card(t, i < h)).join('\n')}</div>
</div>`;
}

// GET /api/gyg-lab?input=…&n=4&currency=INR → { kind, query, count, currency, note, html } or { error }
// currency: the visitor's (worked out in the browser from their time zone). GetYourGuide silently answers in EUR for
// a currency it doesn't offer, so when the answer's currency differs we ask again in USD.
async function handle(url) {
  const n = Math.min(Math.max(+url.searchParams.get('n') || 4, 1), 12);
  const wanted = /^[A-Z]{3}$/.test(url.searchParams.get('currency') || '') ? url.searchParams.get('currency') : 'USD';
  const parsed = parseInput(url.searchParams.get('input'), n, wanted);
  if (parsed.error) return { error: parsed.error };
  try {
    let r = await fetchTours(parsed.q), note = '';
    if (r.tours.length && r.currency !== wanted) {
      note = `GetYourGuide has no ${wanted} prices, so USD`;
      parsed.q.currency = 'USD';
      r = await fetchTours(parsed.q);
    }
    if (!r.tours.length) return { error: 'GetYourGuide found no tours for that.', kind: parsed.kind, query: parsed.q };
    return { kind: parsed.kind, query: parsed.q, count: r.tours.length, currency: r.currency, note, html: render(r.tours, parsed.q) };
  } catch (e) { return { error: e.message, kind: parsed.kind, query: parsed.q }; }
}

module.exports = { handle, parseInput };
