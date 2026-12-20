// PROTOTYPE (local only): hostels and hotels in our own style. Backs /admin/stays-lab.html through /api/stays-lab.
// Nothing here is used by the site or the build. To remove: delete this file, public/admin/stays-lab.html and the
// /api/stays-lab line in server.js.
//
// Input (one box): one or more links, any mix, one card each.
// - Hostelworld: a hostel page (…/hosteldetails.php/Name/City/14514, …/hostels/p/14514/…) or our Partnerize link
//   (hostelworld.prf.hn/click/camref:…/destination:<hostel page>). Data: Hostelworld's app API
//   (api.m.hostelworld.com/2.2/properties/<id>/?currency=…): name, rating, reviews, photos, lowest price a night,
//   description, city. Links go through our Partnerize camref.
// - Agoda: our Travelpayouts short link (agoda.tpk.lv/…) or an agoda.com hotel page. Data: the endpoint Agoda's
//   hotel page calls (api/cronos/property/BelowFoldParams/GetSecondaryData?hotel_id=…): name, stars, score, reviews,
//   photos, description, city. No price without a live date search, so the card says "See prices".
// - Booking.com: its pages answer automated requests with a bot check, so there is no data without their partner API.

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const HW_CAMREF = 'https://hostelworld.prf.hn/click/camref:1011lFZH5/[p_id:1011l479488]/destination:';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const get = (url, opts = {}) => fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-GB,en;q=0.9', ...(opts.headers || {}) }, redirect: opts.redirect || 'follow', signal: AbortSignal.timeout(25000) });
const strip = html => String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const firstPara = t => (strip(t).split(/\r?\n\s*\r?\n|\r?\n/).map(x => x.trim()).filter(x => x.length > 40)[0] || strip(t).trim()).slice(0, 400);
const money = (v, cur) => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(Math.round(+v)); } catch { return `${Math.round(+v)} ${cur}`; } };

// ---------- the box → a list of links, each with an optional note ----------
// One stay per line: a link, then (optionally) your note after it, e.g. "https://… | Best rooftop in Belfast".
function parseInput(raw) {
  const lines = String(raw || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const seen = new Set(), items = [];
  for (const line of lines) {
    const u = ((line.match(/https?:\/\/[^\s"'<>]+/i) || [])[0] || '').replace(/[).,]+$/, '');
    if (!u || seen.has(u)) continue;
    seen.add(u);
    const mine = line.replace(u, '').replace(/^[\s|:–—-]+|[\s|:–—-]+$/g, '').trim().slice(0, 80);
    items.push({ ...linkKind(u), mine });
    if (items.length === 12) break;
  }
  if (!items.length) return { error: 'Paste one or more Hostelworld, Agoda or Booking.com links, one per line.' };
  return { items };
}
function linkKind(u) {
  if (/hostelworld\.prf\.hn/i.test(u)) {
    const dest = decodeURIComponent((u.match(/destination:([^\s]+)/i) || [])[1] || '');
    return { kind: 'hostelworld', id: hwId(dest), link: u };
  }
  if (/hostelworld\.com/i.test(u)) return { kind: 'hostelworld', id: hwId(u), link: HW_CAMREF + encodeURIComponent(u.split('?')[0]) };
  if (/agoda\.tpk\.lv|agoda\.com/i.test(u)) return { kind: 'agoda', url: u, link: u, affiliate: /tpk\.lv|cid=/.test(u) };
  if (/booking\.com/i.test(u)) return { kind: 'booking', url: u };
  return { kind: 'unknown', url: u };
}
function hwId(u) { return (u.match(/hosteldetails\.php\/[^/]+\/[^/]+\/(\d+)/i) || u.match(/\/hostels\/p\/(\d+)/i) || u.match(/\/(\d{3,})(?:[/?#]|$)/) || [])[1] || null; }

// ---------- Hostelworld ----------
const HW_TYPES = { HOSTEL: 'Hostel', HOTEL: 'Hotel', GUESTHOUSE: 'Guesthouse', APARTMENT: 'Apartment', CAMPSITE: 'Campsite', BNB: 'B&B' };
const hwWord = r => r >= 90 ? 'Superb' : r >= 80 ? 'Fabulous' : r >= 70 ? 'Very good' : r >= 60 ? 'Good' : '';
async function hostelworld(it, currency) {
  if (!it.id) throw new Error('No hostel number in that Hostelworld link');
  const load = async cur => { const r = await get(`https://api.m.hostelworld.com/2.2/properties/${it.id}/?currency=${cur}`, { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error(`Hostelworld answered ${r.status}`); return r.json(); };
  let d = await load(currency), note = '';
  if (d.lowestPricePerNight && d.lowestPricePerNight.currency !== currency) { d = await load('USD'); note = `Hostelworld has no ${currency} prices, so USD`; }
  const img = (d.images || [])[0];
  const overall = d.rating?.overall || 0;
  return {
    source: 'Hostelworld', link: it.link, affiliate: true, note,
    name: d.name, type: HW_TYPES[d.type] || 'Hostel', stars: d.starRating || 0,
    place: [d.city?.name, d.city?.country].filter(Boolean).join(', '),
    photo: img ? `https://${img.prefix}${img.suffix}` : '',
    score: overall ? (overall / 10).toFixed(1) : '', word: hwWord(overall), reviews: +d.totalRatings || 0,
    text: firstPara(d.description),
    price: d.lowestPricePerNight?.value ? money(d.lowestPricePerNight.value, d.lowestPricePerNight.currency) : '',
  };
}

// ---------- Agoda ----------
async function agoda(it, currency) {
  // a short link first leads to the hotel page; the hotel page names the hotel's number
  let url = it.url;
  if (/tpk\.lv/i.test(url)) { const r = await get(url, { redirect: 'manual' }); url = r.headers.get('location') || ''; if (!/agoda\.com/.test(url)) throw new Error('That Agoda short link no longer leads to a hotel'); }
  let id = (url.match(/[?&]hotel_?id=(\d+)/i) || [])[1];
  if (!id) { const page = await (await get(url.split('?')[0])).text(); id = (page.match(/hotel_id=(\d+)/) || page.match(/hotelId:(\d+)/) || [])[1]; }
  if (!id) throw new Error('Agoda didn\'t say which hotel that is');
  const r = await get(`https://www.agoda.com/api/cronos/property/BelowFoldParams/GetSecondaryData?hotel_id=${id}&currencyCode=${currency}`, { headers: { Accept: 'application/json', Referer: 'https://www.agoda.com/' } });
  if (!r.ok) throw new Error(`Agoda answered ${r.status}`);
  const d = await r.json();
  const img = (d.mosaicInitData?.images || [])[0];
  const overview = d.aboutHotel?.hotelDesc?.overview || '';
  return {
    source: 'Agoda', link: it.link, affiliate: it.affiliate,
    name: d.hotelInfo?.name || d.aboutHotel?.hotelName, type: 'Hotel', stars: +d.hotelInfo?.starRating?.value || 0,
    place: d.hotelInfo?.address?.cityName || '',
    photo: img?.location ? `https:${img.location.replace(/^https?:/, '')}` : '',
    score: d.reviews?.score && d.reviews.score !== '0' ? d.reviews.score : '', word: d.reviews?.scoreText || '', reviews: +d.reviews?.reviewsCount || 0,
    // Agoda opens with a bold headline ("Experience Tranquility at …"): skip it, keep the first real paragraph
    text: firstPara(overview.replace(/^\s*<b>[\s\S]*?<\/b>\s*(<br\s*\/?>\s*)+/i, '')),
    price: '',
  };
}

// ---------- rendering (the same markup the site would get) ----------
// The Tours card (gyg__* classes, styled by post.css) with a stay's own details: your handwritten note above the name,
// type, class and city under it, and the guest score alone. No prices (they would go stale, and Agoda has none without
// dates): the button says View stay. Layout by count is the Tours one. render() shows both versions: cards, then a list.
const esc2 = esc;
const halves = n => n < 4 ? 0 : [0, 4, 2][n % 3];
function card(s, half) {
  return `<a class="gyg__card stay${half ? ' gyg__card--half' : ''}" href="${esc2(s.link)}" target="_blank" rel="sponsored noopener">
<span class="gyg__ph">${s.photo ? `<img src="${esc2(s.photo)}" alt="" loading="lazy">` : ''}</span>
<span class="gyg__body">${s.mine ? `<span class="stay__mine">${esc2(s.mine)}</span>` : ''}<span class="stay__name">${s.score ? `<b class="stay__score">${esc2(s.score)}</b>` : '<b class="stay__score stay__score--new">New</b>'}<span class="gyg__t">${esc2(s.name)}</span></span>${s.text ? `<span class="gyg__x">${esc2(s.text)}</span>` : ''}</span></a>`;
}
// Version 2: the Content List look (the `tours` block's rows, .tours/.tour in post.css): your note handwritten on the left,
// the name in League Gothic, the score and place under it, a line of description, and the circled arrow. No photos.
function listRow(s) {
  const where = [s.type, s.stars ? `${Math.round(s.stars)}★` : '', s.place].filter(Boolean).join(' · ');
  const meta = `<span class="stay-meta">${s.score ? `<b class="stay__score">${esc2(s.score)}</b>` : '<b class="stay-new">New!</b>'}${where ? `<span>${esc2(where)}</span>` : ''}</span>`;
  return `<li><a class="tour tour--link stay-row" href="${esc2(s.link)}" target="_blank" rel="sponsored noopener"><span class="for">${esc2(s.mine || '')}</span><div><div class="tour__t"><h3>${esc2(s.name)}</h3></div>${meta}${s.text ? `<p>${esc2(s.text)}</p>` : ''}</div><span class="arr" aria-hidden="true">→</span></a></li>`;
}
function renderList(stays) {
  return `<div class="article"><div class="tours-b stays-b"><span class="gyg__k">${stays.length === 1 ? 'Where I\'d stay' : 'Places I\'d stay'}</span><ul class="tours">${stays.map(listRow).join('')}</ul></div></div>`;
}
// Version 1 (open, no cards): the photo, then your note handwritten in clay, then the clay score badge with the name and ↗,
// then two lines about the place. Nothing boxes it in: it sits on the page like the post's own photos.
// Stacked one under another, full column width, on desktop and phone alike.
function openItem(s) {
  return `<a class="so__item" href="${esc2(s.link)}" target="_blank" rel="sponsored noopener">
<span class="so__ph">${s.photo ? `<img src="${esc2(s.photo)}" alt="" loading="lazy">` : ''}</span>
${s.mine ? `<span class="so__mine">${esc2(s.mine)}</span>` : ''}
<span class="so__name">${s.score ? `<b class="so__score">${esc2(s.score)}</b>` : '<b class="so__score so__score--new">New</b>'}<span class="so__t">${esc2(s.name)}</span></span>
${s.text ? `<span class="so__x">${esc2(s.text)}</span>` : ''}</a>`;
}
function renderOpen(stays) {
  return `<div class="so" data-n="${stays.length}"><div class="so__row">${stays.map(openItem).join('\n')}</div></div>
`;
}
// Version 1 (panel): a deep green panel. Heading top left ("Where I'd stay in" + the place), View all top right,
// a sideways row of paper cards that runs off the right edge, and ← → bottom right.
// Each card: photo, your note handwritten in clay, the clay score with the name and ↗, two lines about the place.
function panelCard(s) {
  return `<a class="sb__card" href="${esc2(s.link)}" target="_blank" rel="sponsored noopener">
<span class="sb__ph">${s.photo ? `<img src="${esc2(s.photo)}" alt="" loading="lazy">` : ''}</span>
<span class="sb__body">${s.mine ? `<span class="sb__mine">${esc2(s.mine)}</span>` : ''}
<span class="sb__name">${s.score ? `<b class="sb__score">${esc2(s.score)}</b>` : '<b class="sb__score sb__score--new">New</b>'}<span class="sb__t">${esc2(s.name)}</span></span>
${s.text ? `<span class="sb__x">${esc2(s.text)}</span>` : ''}</span></a>`;
}
function renderPanel(stays, heading, more) {
  return `<section class="sb" data-n="${stays.length}">
<div class="sb__head"><span class="sb__kick">Where I'd stay in</span><span class="sb__h">${esc2(heading)}</span></div>
<a class="sb__more" href="${esc2(more || '#')}" target="_blank" rel="sponsored noopener">View all</a>
<div class="sb__row">${stays.map(panelCard).join('\n')}</div>
<span class="sb__nav"><button class="gyg__arrow" type="button" data-dir="-1" aria-label="Previous places" hidden></button><button class="gyg__arrow" type="button" data-dir="1" aria-label="More places" hidden></button></span>
</section>`;
}
// Version 1 (feature): a textured deep green block. "Where to stay" + the place top left, View all top right, one big
// photo on the left and the stays listed on the right. Hovering (or tabbing to) a stay swaps the photo and lifts that
// row; the others sit back. On a phone there's no hover, so each row carries its own photo and nothing dims.
function renderFeature(stays, heading, more) {
  const rows = stays.map((s, i) => `<li class="sf__item${i ? '' : ' is-on'}" data-i="${i}"><a href="${esc2(s.link)}" target="_blank" rel="sponsored noopener">
${s.photo ? `<span class="sf__thumb"><img src="${esc2(s.photo)}" alt="" loading="lazy"></span>` : ''}
${s.mine ? `<span class="sf__mine">${esc2(s.mine)}</span>` : ''}
<span class="sf__name">${s.score ? `<b class="sf__score">${esc2(s.score)}</b>` : '<b class="sf__score sf__score--new">New</b>'}<span class="sf__t">${esc2(s.name)}</span></span>
${s.text ? `<span class="sf__x">${esc2(s.text)}</span>` : ''}</a></li>`).join('\n');
  const pics = stays.map((s, i) => s.photo ? `<img class="${i ? '' : 'is-on'}" data-i="${i}" src="${esc2(s.photo)}" alt="${esc2(s.name)}"${i ? ' loading="lazy"' : ''}>` : '').join('');
  return `<section class="sf" data-n="${stays.length}">
<div class="sf__head"><span class="sf__kick">Where to stay</span><span class="sf__h">${esc2(heading)}</span></div>
<a class="sf__more" href="${esc2(more || '#')}" target="_blank" rel="sponsored noopener">View all</a>
<div class="sf__stage" aria-hidden="true">${pics}</div>
<ol class="sf__list">${rows}</ol>
</section>`;
}
// Version 1 (rows): "Where to stay" handwritten + the place in big capitals, then one row per stay between hairlines:
// photo left, note / name / text in the middle, a round clay arrow on the right. The whole row is the link.
// Type sizes and the arrow match the Content list (.tour in post.css). Hover: a soft sand wash fades in behind the row,
// the photo zooms a little, the name turns clay and nudges right, the arrow fills clay and turns ↗.
function renderRows(stays, heading, kicker) {
  const head = `<p class="sw__kick">${esc2(kicker || 'Where to stay')}</p>\n<h3 class="sw__h">${esc2(heading)}</h3>`;
  const ph = s => s.photo ? `<img src="${esc2(s.photo)}" alt="" loading="lazy">` : `<b>${esc2((s.name || '?')[0])}</b>`;
  const name = s => `<span class="sw__name">${s.score ? `<b class="sw__score">${esc2(s.score)}</b>` : ''}<span class="sw__t">${esc2(s.name)}</span></span>`;
  // One stay: a white card, clay line on the left, the photo filling the left 45%, and on the right (centred top to
  // bottom) your note, the rating box + name, the whole description and the clay "View stay ↗" button under it.
  if (stays.length === 1) {
    const s = stays[0];
    return `<section class="sw sw--one">${head}
<a class="gyg__card sw__card" href="${esc2(s.link)}" target="_blank" rel="sponsored noopener">
<span class="gyg__ph sw__ph">${ph(s)}</span>
<span class="gyg__body sw__body">${s.mine ? `<span class="sw__mine">${esc2(s.mine)}</span>` : ''}${name(s)}${s.text ? `<span class="sw__x">${esc2(s.text)}</span>` : ''}
<span class="gyg__go sw__btn">View stay</span></span></a>
</section>`;
  }
  return `<section class="sw">${head}
<ul class="sw__list">${stays.map(s => `<li><a class="sw__row" href="${esc2(s.link)}" target="_blank" rel="sponsored noopener">
<span class="sw__ph">${ph(s)}</span>
<span class="sw__body">${s.mine ? `<span class="sw__mine">${esc2(s.mine)}</span>` : ''}${name(s)}${s.text ? `<span class="sw__x">${esc2(s.text)}</span>` : ''}</span>
<span class="sw__go" aria-hidden="true">→</span></a></li>`).join('\n')}</ul>
</section>`;
}
function render(stays, heading, kicker) {
  const place = heading || (stays[0].place || '').split(',')[0] || 'Worldwide';
  const ctx = inner => `<article class="article">
<h2>Where to stay in ${esc2(place)}</h2>
<p>Most of the city is walkable, so pick a base by mood more than by map. The Cathedral Quarter is loud and fun until late; the Queen's Quarter is leafy, cheaper and full of students, with good coffee on every corner.</p>
<p>I've stayed in a few of these myself. The rest come from friends I trust, and I've noted which is which.</p>
${inner}
<p>Book early if you're coming in summer or around a big match weekend. Prices can double, and the hostels with private rooms go first.</p>
<h3>Getting around</h3>
<p>Buses run from the airport to the city centre every 15 minutes, and the ride takes about half an hour. After that you can do almost everything on foot.</p>
</article>`;
  return `<p class="lab-v">New: rows (hover a row), inside an article</p>${ctx(renderRows(stays, place, kicker))}${stays.length > 1 ? `<p class="lab-v">New: rows, one stay (gets a button)</p>${ctx(renderRows(stays.slice(0, 1), place, kicker))}` : ''}<p class="lab-v">Version 1: feature (hover a stay), inside an article</p>${ctx(renderFeature(stays, place))}<p class="lab-v">Version 2: green cards, inside an article</p>${ctx(renderCards(stays))}<p class="lab-v">Version 3: green panel, inside an article</p>${ctx(renderPanel(stays, place))}<p class="lab-v">Version 4: open</p>${renderOpen(stays)}<p class="lab-v">Version 5: list</p>${renderList(stays)}`;
}
function renderCards(stays) {
  const n = stays.length, h = halves(n);
  const cls = ['gyg', 'stays', n >= 4 && 'gyg--grid', n >= 3 && 'gyg--scroll'].filter(Boolean).join(' ');
  return `<div class="${cls}" data-n="${n}">
<span class="gyg__k">${n === 1 ? 'Where I\'d stay' : 'Places I\'d stay'}</span>
${n >= 3 ? '<span class="gyg__nav"><button class="gyg__arrow" type="button" data-dir="-1" aria-label="Previous places" hidden></button><button class="gyg__arrow" type="button" data-dir="1" aria-label="More places" hidden></button></span>' : ''}
<div class="gyg__row">${stays.map((s, i) => card(s, i < h)).join('\n')}</div>
</div>`;
}

// GET /api/stays-lab?input=…&currency=INR → { count, html, notes } or { error }
async function handle(url) {
  const currency = 'USD'; // prices aren't shown, so the currency doesn't matter
  const parsed = parseInput(url.searchParams.get('input'));
  if (parsed.error) return parsed;
  const notes = [];
  const got = await Promise.all(parsed.items.map(async it => {
    try {
      if (it.kind === 'hostelworld') return { ...await hostelworld(it, currency), mine: it.mine };
      if (it.kind === 'agoda') return { ...await agoda(it, currency), mine: it.mine };
      if (it.kind === 'booking') notes.push('Booking.com: skipped. Its pages block automated requests, so there is no data without their partner API.');
      else notes.push(`Not a Hostelworld, Agoda or Booking.com link: ${it.url.slice(0, 60)}`);
    } catch (e) { notes.push(`${it.kind === 'agoda' ? 'Agoda' : 'Hostelworld'}: ${e.message}`); }
    return null;
  }));
  const stays = got.filter(Boolean);
  for (const s of stays) { if (!s.affiliate) notes.push(`${s.name}: plain ${s.source} link, not an affiliate link (paste your tracking link instead)`); }
  if (!stays.length) return { error: notes.join(' · ') || 'Nothing to show.' };
  return { count: stays.length, currency, notes: [...new Set(notes)], html: render(stays, (url.searchParams.get('heading') || '').trim().slice(0, 40), (url.searchParams.get('kicker') || '').trim().slice(0, 40)) };
}

module.exports = { handle, parseInput, renderRows };
