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
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.6 2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17.2l-5.9 3.2 1.3-6.5-4.9-4.5 6.6-.8z"/></svg>';
function card(t, wide) {
  return `<a class="gyg__card${wide ? ' gyg__card--wide' : ''}" href="${esc(t.url)}" target="_blank" rel="sponsored noopener">
<span class="gyg__ph">${t.photo ? `<img src="${esc(t.photo)}" alt="" loading="lazy">` : ''}${t.bestseller ? '<span class="gyg__tag">Bestseller</span>' : ''}</span>
<span class="gyg__body">
${t.stars ? `<span class="gyg__rate">${STAR}<b>${Number(t.stars).toFixed(1)}</b>${t.reviews ? ` <span>(${Number(t.reviews).toLocaleString('en-US')} reviews)</span>` : ''}</span>` : '<span class="gyg__rate gyg__rate--new">New on GetYourGuide</span>'}
<span class="gyg__t">${esc(t.title)}</span>
${t.text ? `<span class="gyg__x">${esc(t.text)}</span>` : ''}
<span class="gyg__foot">${t.from ? `<span class="gyg__price"><small>From${t.was ? ` <s>${esc(t.was)}</s>` : ''}${t.per && t.per !== 'per person' ? `, ${esc(t.per)}` : ''}</small><b>${esc(t.from)}</b></span>` : ''}<span class="gyg__go">See dates</span></span>
</span></a>`;
}
function render(tours, q) {
  const wide = tours.length === 1;
  const place = tours[0]?.place;
  const sameCity = place && tours.every(t => t.place?.name === place.name);
  const more = q.location_id && place?.urlPath ? `<a class="gyg__more" href="https://www.getyourguide.com${esc(place.urlPath)}?partner_id=${PARTNER}&amp;utm_medium=online_publisher&amp;cmp=${esc(q.cmp)}" target="_blank" rel="sponsored noopener">All tours${sameCity ? ` in ${esc(place.name)}` : ''}</a>` : '<span></span>';
  return `<div class="gyg${wide ? ' gyg--one' : ''}" data-n="${tours.length}">
<div class="gyg__head"><span class="gyg__k">${wide ? 'Book this one' : 'Tours worth booking'}</span><span class="gyg__by">via GetYourGuide</span></div>
<div class="gyg__row">${tours.map(t => card(t, wide)).join('\n')}</div>
${wide ? '' : `<div class="gyg__nav">${more}<span class="gyg__btns"><button type="button" class="gyg__btn" data-dir="-1" aria-label="Previous tours">‹</button><button type="button" class="gyg__btn" data-dir="1" aria-label="More tours">›</button></span></div>`}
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
