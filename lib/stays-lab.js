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

// ---------- the box → a list of links ----------
function parseInput(raw) {
  const urls = String(raw || '').match(/https?:\/\/[^\s"'<>]+/gi) || [];
  if (!urls.length) return { error: 'Paste one or more Hostelworld, Agoda or Booking.com links.' };
  return { items: [...new Set(urls.map(u => u.replace(/[).,]+$/, '')))].slice(0, 12).map(u => {
    if (/hostelworld\.prf\.hn/i.test(u)) {
      const dest = decodeURIComponent((u.match(/destination:([^\s]+)/i) || [])[1] || '');
      return { kind: 'hostelworld', id: hwId(dest), link: u };
    }
    if (/hostelworld\.com/i.test(u)) return { kind: 'hostelworld', id: hwId(u), link: HW_CAMREF + encodeURIComponent(u.split('?')[0]) };
    if (/agoda\.tpk\.lv|agoda\.com/i.test(u)) return { kind: 'agoda', url: u, link: u, affiliate: /tpk\.lv|cid=/.test(u) };
    if (/booking\.com/i.test(u)) return { kind: 'booking', url: u };
    return { kind: 'unknown', url: u };
  }) };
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
const STAR = '★';
function card(s, wide) {
  const kind = `${s.type}${s.stars ? ` ${STAR.repeat(Math.min(5, Math.round(s.stars)))}` : ''}`;
  return `<a class="st__card${wide ? ' st__card--wide' : ''}" href="${esc(s.link)}" target="_blank" rel="sponsored noopener">
<span class="st__ph">${s.photo ? `<img src="${esc(s.photo)}" alt="" loading="lazy">` : ''}<span class="st__tag">${esc(kind)}</span></span>
<span class="st__body">
${s.score ? `<span class="st__rate"><b class="st__score">${esc(s.score)}</b><span><b>${esc(s.word)}</b>${s.reviews ? `<small>${s.reviews.toLocaleString('en-US')} reviews</small>` : ''}</span></span>` : '<span class="st__rate st__rate--new">New!</span>'}
<span class="st__t">${esc(s.name)}</span>
${s.place ? `<span class="st__where">${esc(s.place)}</span>` : ''}
${s.text ? `<span class="st__x">${esc(s.text)}</span>` : ''}
<span class="st__foot">${s.price ? `<span class="st__price"><small>From</small><b>${esc(s.price)}</b><small>a night</small></span>` : '<span class="st__price st__price--none">Prices for your dates</span>'}<span class="st__go">${s.price ? 'See rooms' : 'See prices'}<small>on ${esc(s.source)}</small></span></span>
</span></a>`;
}
function render(stays) {
  const wide = stays.length === 1;
  return `<div class="st${wide ? ' st--one' : ''}" data-n="${stays.length}">
<div class="st__head"><span class="st__k">${wide ? 'Where I\'d stay' : 'Places I\'d stay'}</span></div>
<div class="st__row">${stays.map(s => card(s, wide)).join('\n')}</div>
</div>`;
}

// GET /api/stays-lab?input=…&currency=INR → { count, html, notes } or { error }
async function handle(url) {
  const currency = /^[A-Z]{3}$/.test(url.searchParams.get('currency') || '') ? url.searchParams.get('currency') : 'USD';
  const parsed = parseInput(url.searchParams.get('input'));
  if (parsed.error) return parsed;
  const notes = [];
  const got = await Promise.all(parsed.items.map(async it => {
    try {
      if (it.kind === 'hostelworld') return await hostelworld(it, currency);
      if (it.kind === 'agoda') return await agoda(it, currency);
      if (it.kind === 'booking') notes.push('Booking.com: skipped. Its pages block automated requests, so there is no data without their partner API.');
      else notes.push(`Not a Hostelworld, Agoda or Booking.com link: ${it.url.slice(0, 60)}`);
    } catch (e) { notes.push(`${it.kind === 'agoda' ? 'Agoda' : 'Hostelworld'}: ${e.message}`); }
    return null;
  }));
  const stays = got.filter(Boolean);
  for (const s of stays) { if (s.note) notes.push(s.note); if (!s.affiliate) notes.push(`${s.name}: plain ${s.source} link, not an affiliate link (paste your tracking link instead)`); }
  if (!stays.length) return { error: notes.join(' · ') || 'Nothing to show.' };
  return { count: stays.length, currency, notes: [...new Set(notes)], html: render(stays) };
}

module.exports = { handle, parseInput };
