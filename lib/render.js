// Turns post data into the finished page (the post-4 design). Pure functions: data in, HTML out.

const seo = require('./seo');
const { PATHS } = seo;

// Changes on every server start, so browsers always fetch the latest CSS and JS.
const V = Date.now().toString(36);

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => /^(https?:\/\/|\/|#|mailto:)/i.test(u || '') ? u : '#';

// Inline rich text: **bold**, *italic*, [text](url). Everything else is escaped.
function inline(src) {
  return esc(src)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => {
      const href = safeUrl(u.replace(/&amp;/g, '&'));
      const ext = /^https?:/i.test(href);
      return `<a class="inl" href="${esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\n/g, '<br>');
}
const plain = s => String(s ?? '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*+/g, '');
const slugify = s => plain(s).replace(/['’]/g, '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pad = n => String(n).padStart(2, '0');
// Link UI line (the `link` block, and a Card Highlight paragraph that is only a link). externalLinks() adds the new tab.
const LONE_LINK = /^\[([^\]]+)\]\(([^)\s]+)\)$/;
const linkLine = (text, url) => `<p class="post-link"><a class="link-arrow" href="${esc(safeUrl(url))}"${/^https?:/i.test(url) ? ' target="_blank" rel="sponsored noopener"' : ''}>${esc(plain(text))}</a></p>`;

// Every piece of text in a post, for reading time and search.
function textOf(v) {
  if (typeof v === 'string') return v + ' ';
  if (Array.isArray(v)) return v.map(textOf).join('');
  if (v && typeof v === 'object') return Object.entries(v).filter(([k]) => !['src', 'url', 'href', 'link', 'html', 'type', 'level', 'label'].includes(k)).map(([, x]) => textOf(x)).join('');
  return '';
}
const readingTime = post => Math.max(1, Math.round(textOf([post.intro, post.body, post.signoff, post.faqs]).split(/\s+/).filter(Boolean).length / 220));

// Numbered headings (a heading with numbered: true) count 01, 02, 03… among numbered headings of the same level.
// A plain heading of that level or higher starts the count again, and any heading restarts the counts below its
// own level (numbered H3s start at 01 under each H2). Returns index → number.
function numberHeadings(body = []) {
  const out = new Map(), count = {};
  body.forEach((b, i) => {
    if (b.type !== 'heading' || !b.text) return;
    const l = +String(b.level || 'h2').slice(1) || 2;
    for (const k of Object.keys(count)) if (+k > l) delete count[k];
    if (b.numbered) out.set(i, count[l] = (count[l] || 0) + 1);
    else delete count[l];
  });
  return out;
}

// Headings get stable ids; h2s make the contents list. A numbered heading's id includes its number ("1-peru"),
// the same address it had when the number was typed into the text.
function outline(body = []) {
  const used = new Set(), toc = [], ids = new Map(), nums = numberHeadings(body);
  body.forEach((b, i) => {
    if (b.type !== 'heading' || !b.text) return;
    const num = nums.get(i), base = slugify(num ? `${num} ${b.text}` : b.text) || 'section';
    let id = base, n = 2;
    while (used.has(id)) id = `${base}-${n++}`;
    used.add(id); ids.set(i, id);
    if ((b.level || 'h2') === 'h2') toc.push({ id, label: (num ? pad(num) + ' ' : '') + (b.tocLabel || plain(b.text)) });
  });
  return { toc, ids };
}

// What a Video block's link points to. YouTube and Vimeo play on the page (privacy-friendly players, loaded only
// when clicked); Instagram can't, so its card opens the reel on Instagram. Shorts and reels are tall (9:16).
function videoInfo(b = {}) {
  const u = String(b.url || '');
  let m = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);
  if (m) { const tall = b.tall ?? /\/shorts\//.test(u); return { kind: 'youtube', id: m[1], tall, label: tall ? 'YouTube Short' : 'YouTube',
    href: tall ? `https://www.youtube.com/shorts/${m[1]}` : `https://www.youtube.com/watch?v=${m[1]}`,
    embed: `https://www.youtube-nocookie.com/embed/${m[1]}?autoplay=1&rel=0`, thumb: `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` }; }
  m = u.match(/instagram\.com\/(?:[\w.]+\/)?(reel|reels|p|tv)\/([\w-]+)/);
  if (m) return { kind: 'instagram', id: m[2], tall: b.tall ?? true, label: 'Watch on Instagram', href: `https://www.instagram.com/${m[1] === 'p' ? 'p' : 'reel'}/${m[2]}/` };
  m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (m) return { kind: 'vimeo', id: m[1], tall: !!b.tall, label: 'Vimeo', href: `https://vimeo.com/${m[1]}`, embed: `https://player.vimeo.com/video/${m[1]}?autoplay=1` };
  return null;
}
const VID_ICON = { youtube: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2 31 31 0 0 0 .5 12a31 31 0 0 0 .5 4.8 3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.8 31 31 0 0 0-.5-4.8zM9.8 15.1V8.9l5.4 3.1z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none"/></svg>', vimeo: '' };
// The card: a cover in a photo-style frame with a clay play button and a small label, plus the handwritten caption.
// It's a real link (to YouTube or Instagram), so it works without scripts; post.js swaps in the player on click.
function videoCard(b, extra = '') {
  const v = videoInfo(b); if (!v) return '';
  const cover = b.cover || v.thumb || '', name = b.title || b.caption || (v.kind === 'instagram' ? 'reel' : 'video');
  // The headline over the cover: the title without a channel suffix ("… | Travel With Niv").
  const headline = String(b.title || '').split(/\s+\|\s+/)[0].trim();
  return `<figure class="fig vid vid--${v.tall ? 'tall' : 'wide'} vid--${v.kind} rv"${extra}><a class="vid__frame" href="${esc(v.href)}"${v.embed ? ` data-embed="${esc(v.embed)}"` : ''} aria-label="${esc((v.kind === 'instagram' ? 'Watch on Instagram: ' : 'Play video: ') + name)}">`
    + (cover ? `<img src="${esc(cover)}" alt="" loading="lazy">` : '') + (headline ? `<span class="vid__title" aria-hidden="true">${esc(headline)}</span>` : '') + `<span class="vid__play" aria-hidden="true"></span><span class="vid__tag">${VID_ICON[v.kind]}${esc(v.label)}</span></a>`
    + (b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : '') + '</figure>';
}

// YouTube and Vimeo links become privacy-friendly embed URLs. Anything else is ignored.
function videoSrc(u = '') {
  let m = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
  m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  return m ? `https://player.vimeo.com/video/${m[1]}` : '';
}

// Numbered items take their place in the heading outline: items under an Hx get Hx+1 titles (H2 when no heading
// comes first, under the page H1). Any heading ends the list, so the next items start again at 01 beneath it.
function numberItems(body = []) {
  const out = new Map();
  let last = 1, parent = null, n = 0;
  body.forEach((b, i) => {
    if (b.type === 'heading' && b.text) {
      last = +String(b.level || 'h2').slice(1) || 2;
      parent = null;
    } else if (b.type === 'dish' && (b.name || b.text)) {
      if (parent === null) { parent = last; n = 0; }
      out.set(i, { n: ++n, level: Math.min(parent + 1, 6) });
    }
  });
  return out;
}

// Heading level of the nearest heading above each block (2 when there is none), so blocks with their own
// headers (content lists) can sit one level below it, like numbered items do.
function headingAbove(body = []) {
  const out = []; let last = 1;
  body.forEach((b, i) => { out[i] = last; if (b.type === 'heading' && b.text) last = +String(b.level || 'h2').slice(1) || 2; });
  return out;
}

// Tours block (GetYourGuide): the tours are stored in the block on Save (lib/gyg.js), so this only draws them. No prices.
// Layout by count, all in post.css from the classes set here:
//   full cards (photo, title, description, rating and duration, Book): 1–2 tours on a desktop or a phone, stacked.
//   compact cards (no description): 3+ on a desktop in rows of 3, the leftover row on top (4: 2/2, 5: 2/3, 7: 2/2/3), with
//   Book as a clay "Book ↗" link instead of the button;
//   3+ on a phone in a sideways row that snaps card by card, with ← → buttons (site.js shows and runs them).
// Stays (`stays` block, data filled on Save by lib/stays.js): hostels and hotels in our own style. Words typed in the
// editor win over what was read from Hostelworld or Agoda (`item.auto`). No title of its own: the post's heading above
// introduces it.
//   one stay: the full card (as Tours: off-white, clay line, photo left), the note, a clay rating box, the name, the
//   whole description and a button ("Book Now" unless the editor typed another label);
//   two or more: rows between hairlines (as the Content list): photo, note, rating + name, description, round arrow.
function staysBlock(b) {
  const list = (b.items || []).map(it => {
    const a = it.auto || {};
    return { url: safeUrl(a.link || it.url || ''), name: it.name || a.name, note: it.note, score: it.score || a.score, text: it.text || a.text, button: it.button, photo: it.photo || a.photo, alt: it.alt || '', city: a.city };
  }).filter(s => s.url && s.name);
  if (!list.length) return '';
  const ph = s => s.photo ? `<img src="${esc(safeUrl(s.photo))}" alt="${esc(s.alt)}" loading="lazy">` : `<b aria-hidden="true">${esc(s.name[0])}</b>`;
  const name = s => `<span class="sw__name">${s.score ? `<b class="sw__score" title="Guest rating">${esc(s.score)}</b>` : ''}<span class="sw__t">${esc(s.name)}</span></span>`;
  const note = s => s.note ? `<span class="sw__mine">${esc(s.note)}</span>` : '';
  const text = s => s.text ? `<span class="sw__x">${esc(s.text)}</span>` : '';
  // Optional link to more stays (b.more: url, label, note, text, photo, alt), e.g. a Booking.com search for the city. With two or
  // more stays it is a "Not your style?" last row with a general photo of the city; on a single card, a "More stays" link at the top
  // right above the card, with the card's handwritten note moved out beside it as the kicker (as the Tours block's header).
  // Nothing shows without a link.
  const m = b.more?.url ? { url: safeUrl(b.more.url), note: b.more.note || 'Not your style?', name: b.more.label || 'More stays', text: b.more.text, photo: b.more.photo, alt: b.more.alt || '' } : null;
  if (list.length === 1) {
    const s = list[0];
    if (m) return `<section class="sw sw--one"><div class="sw__head">${s.note ? `<span class="gyg__k">${esc(s.note)}</span>` : '<span></span>'}<a class="gyg__more" href="${esc(m.url)}" target="_blank" rel="sponsored noopener">${esc(m.name)}</a></div><a class="gyg__card sw__card" href="${esc(s.url)}" target="_blank" rel="sponsored noopener"><span class="gyg__ph sw__ph">${ph(s)}</span><span class="gyg__body sw__body">${name(s)}${text(s)}<span class="gyg__go sw__btn">${esc(s.button || 'Book Now')}</span></span></a></section>`;
    return `<section class="sw sw--one"><a class="gyg__card sw__card" href="${esc(s.url)}" target="_blank" rel="sponsored noopener"><span class="gyg__ph sw__ph">${ph(s)}</span><span class="gyg__body sw__body">${note(s)}${name(s)}${text(s)}<span class="gyg__go sw__btn">${esc(s.button || 'Book Now')}</span></span></a></section>`;
  }
  const more = m && list.length > 1 ? `<li><a class="sw__row sw__row--more" href="${esc(m.url)}" target="_blank" rel="sponsored noopener"><span class="sw__ph">${m.photo ? `<img src="${esc(safeUrl(m.photo))}" alt="${esc(m.alt)}" loading="lazy">` : '<b aria-hidden="true">+</b>'}</span><span class="sw__body">${note(m)}<span class="sw__name"><span class="sw__t">${esc(m.name)}</span></span>${text(m)}</span><span class="sw__go" aria-hidden="true">→</span></a></li>` : '';
  return `<section class="sw"><ul class="sw__list">${list.map(s => `<li><a class="sw__row" href="${esc(s.url)}" target="_blank" rel="sponsored noopener"><span class="sw__ph">${ph(s)}</span><span class="sw__body">${note(s)}${name(s)}${text(s)}</span><span class="sw__go" aria-hidden="true">→</span></a></li>`).join('')}${more}</ul></section>`;
}

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.6 2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17.2l-5.9 3.2 1.3-6.5-4.9-4.5 6.6-.8z"/></svg>';
const CLOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const gygHalves = n => n < 4 ? 0 : [0, 4, 2][n % 3]; // how many cards sit two to a row at the top
// Review counts: the full number on horizontal (full) cards; on vertical cards (photo on top: rows of 3, phones, destination
// pages) 1,000 and up shortens to one decimal, 7,950 → (7.9K). Both are in the HTML; post.css shows the one that fits.
function reviewCount(n) {
  n = Number(n);
  const full = `<span class="gyg__n gyg__n--full">(${n.toLocaleString('en-US')})</span>`;
  return n < 1000 ? `<span class="gyg__n">(${n.toLocaleString('en-US')})</span>` : `${full}<span class="gyg__n gyg__n--k">(${(Math.floor(n / 100) / 10).toFixed(1)}K)</span>`;
}
function gygCard(b) {
  const tours = (b.tours || []).filter(t => t && t.title && t.url);
  const n = tours.length;
  if (!n) return '';
  const h = gygHalves(n);
  const card = (t, half) => `<a class="gyg__card${half ? ' gyg__card--half' : ''}" href="${esc(safeUrl(t.url))}" target="_blank" rel="sponsored noopener">
<span class="gyg__ph">${t.photo ? `<img src="${esc(safeUrl(t.photo))}" alt="" loading="lazy">` : ''}</span>
<span class="gyg__body"><span class="gyg__t">${esc(t.title)}</span>${t.text ? `<span class="gyg__x">${esc(t.text)}</span>` : ''}
<span class="gyg__foot"><span class="gyg__meta">${t.stars ? `<span class="gyg__rate">${STAR}<b>${Number(t.stars).toFixed(1)}</b>${t.reviews ? reviewCount(t.reviews) : ''}</span>` : '<span class="gyg__rate gyg__rate--new">New!</span>'}${t.duration ? `<span class="gyg__dur">${CLOCK}${esc(t.duration)}</span>` : ''}</span><span class="gyg__go">Book</span></span></span></a>`;
  const cls = ['gyg', n >= 3 && 'gyg--grid', n >= 3 && 'gyg--scroll'].filter(Boolean).join(' ');
  return `<div class="${cls}" data-n="${n}">
<span class="gyg__k">${esc(b.heading || (n === 1 ? 'Book this one' : 'Tours worth booking'))}</span>
${n >= 3 ? '<span class="gyg__nav"><button class="gyg__arrow" type="button" data-dir="-1" aria-label="Previous tours" hidden></button><button class="gyg__arrow" type="button" data-dir="1" aria-label="More tours" hidden></button></span>' : ''}
${b.more?.href ? `<a class="gyg__more" href="${esc(safeUrl(b.more.href))}" target="_blank" rel="sponsored noopener">All tours</a>` : ''}
<div class="gyg__row">${tours.map((t, i) => card(t, i < h)).join('\n')}</div>
</div>`;
}

// Flights block: a "how much would it cost?" card for Skyscanner. It isn't a booking form: readers who aren't ready to buy
// see their airport, the post's destination, One week and Next month already picked, and Peek at prices opens Skyscanner's
// month of prices with a sample return trip selected. From and To can both be changed (Skyscanner's place suggestions). For a
// country (2-letter code) it opens Skyscanner's country page, every city with its cheapest fare, so the trip menu hides
// (data-country). Between From and To runs a plain flight path (not a control: there's no swapping). Every word is in the HTML; public/site.js guesses the visitor's airport, runs the suggestions, puts the
// months in order and builds the link. Without the script the button opens Skyscanner's flights-to page through our partner
// link. Month options are names only (no years) so a built page never goes stale.
// n keeps each card's ids apart when a page has more than one.
const PLANE = '<svg viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function flightsCard(b, n) {
  if (!b.to || !b.code) return '';
  const id = `fly${n}`, code = String(b.code).toUpperCase();
  const fallback = `https://www.skyscanner.net/transport/flights-to/${code.toLowerCase()}/`;
  const place = (end, label, value, c) => `<div class="flight__end flight__end--${end}"><label class="flight__l" for="${id}-${end}">${label}</label><input class="flight__place" id="${id}-${end}" name="${end}"${value ? ` value="${esc(value)}"` : ''} placeholder="${end === 'from' ? 'Your city' : 'Where to?'}" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-${end}-sugg"><span class="flight__meta"><span class="flight__code">${esc(c || '···')}</span></span><ul class="flight__sugg" id="${id}-${end}-sugg" role="listbox" hidden></ul></div>`;
  const sel = (name, label, opts) => `<label class="flight__sel flight__sel--${name}"><span class="flight__l">${label}</span><select name="${name}">${opts.map(([v, t, on]) => `<option value="${v}"${on ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
  return `<div class="flight" data-dest="${esc(code)}" data-dest-name="${esc(b.to)}"${code.length === 2 ? ' data-country' : ''}>
<form class="flight__card" action="https://skyscanner.pxf.io/c/4650230/1103262/13416" target="_blank"><input type="hidden" name="u" value="${esc(fallback)}">
<div class="pass__head"><span class="pass__title">${PLANE}${esc(b.heading || 'How much do flights cost?')}</span><span class="pass__brand" aria-hidden="true">Niv Travels</span></div>
<div class="flight__route">
${place('from', 'From', '', '')}
<span class="flight__path" aria-hidden="true">${PLANE}</span>
${place('to', 'To', b.to, code)}
</div>
<div class="flight__opts">${sel('trip', 'Trip', [['weekend', 'A weekend'], ['week', 'One week', true], ['2weeks', 'Two weeks'], ['month', 'A month'], ['oneway', 'One way']])}<span class="flight__in">in</span>${sel('month', 'Month', [['next', 'Next month', true], ...MONTHS.map((m, k) => [String(k + 1), m])])}<button class="flight__go" type="submit">Peek at prices</button></div>
<span class="pass__tear" aria-hidden="true"></span><span class="pass__bar" aria-hidden="true"></span>
</form>
</div>`;
}

// Recommended post (`recommended` block: `post` slug, optional `kicker`, `button`): a deep green card with the picked post's
// title, its meta description (seo.description, else intro) and photo, filled at render time so it never goes stale.
// The whole card is one internal link. A post that is missing or not published shows nothing.
function recommendedCard(b, ctx) {
  const p = ctx?.posts?.[b.post]; if (!p || p.status !== 'published') return '';
  const img = p.cardImage || p.hero?.src, desc = p.seo?.description || p.intro;
  return `<a class="rp${img ? '' : ' rp--noimg'}" href="${PATHS.post(esc(p.slug))}"><span class="rp__body"><span class="rp__k">${esc(b.kicker || 'Recommended read')}</span><span class="rp__t">${esc(p.header || p.title)}</span>${desc ? `<span class="rp__d">${esc(desc)}</span>` : ''}<span class="btn rp__btn">${esc(b.button || 'Read the guide')}</span></span>${img ? `<span class="rp__img"><img src="${esc(img)}" alt="" loading="lazy"></span>` : ''}</a>`;
}

function renderBlocks(body = [], ids, extras = {}) {
  const items = numberItems(body), above = headingAbove(body), nums = numberHeadings(body);
  const lv = n => `h${Math.min(Math.max(n, 2), 6)}`;
  // Content lists use the original bookable-links rows: an optional header, then rows. The header sits one heading
  // level below the heading above, card names one below that. With links on, a card with a URL links out with the arrow.
  const cards = (b, i, list, links, extra) => {
    list = list.filter(t => t.title || t.text); if (!b.name && !extra && !list.length) return '';
    const head = lv(above[i] + 1), nameTag = lv(above[i] + (b.name ? 2 : 1));
    const card = (t, k) => {
      const name = `<div class="tour__t">${t.title ? `<${nameTag}>${esc(t.title)}</${nameTag}>` : ''}${t.pick ? '<span class="fav">NIV\'S PICK</span>' : ''}</div>`, why = t.text ? `<p>${inline(t.text)}</p>` : '';
      // Numbered (bookable links): the old numbered-item look. A big clay 01, 02… takes the left column in place of the
      // handwritten "best for", which moves under the name.
      if (b.numbered) {
        const body = `<div>${name}${t.sub ? `<span class="for">${esc(t.sub)}</span>` : ''}${why}</div>`, no = `<span class="tour__n">${pad(k + 1)}</span>`;
        return links && t.url
          ? `<li><a class="tour tour--num tour--link" href="${esc(safeUrl(t.url))}" target="_blank" rel="sponsored noopener">${no}${body}<span class="arr" aria-hidden="true">→</span></a></li>`
          : `<li><div class="tour tour--num">${no}${body}</div></li>`;
      }
      // Linked rows: "best for" on the left, orange name, circled arrow. Plain rows: the "best for" line sits between the name and the text.
      return links && t.url
        ? `<li><a class="tour tour--link" href="${esc(safeUrl(t.url))}" target="_blank" rel="sponsored noopener"><span class="for">${esc(t.sub || '')}</span><div>${name}${why}</div><span class="arr" aria-hidden="true">→</span></a></li>`
        : `<li><div class="tour tour--plain"><div>${name}${t.sub ? `<span class="for">${esc(t.sub)}</span>` : ''}${why}</div></div></li>`;
    };
    const hasHead = b.name || extra;
    return `<div class="tours-b">${hasHead ? `<div class="tours__head">${b.name ? `<${head}>${esc(b.name)}</${head}>` : '<span></span>'}${extra}</div>` : ''}${list.length ? `<ul class="tours">${list.map(card).join('')}</ul>` : ''}</div>`;
  };
  const fig = (im, wide) => im && im.src ? `<figure class="fig${wide ? ' fig--wide' : ''} rv">${im.link ? `<a href="${esc(safeUrl(im.link))}"${/^https?:/i.test(im.link) ? ' target="_blank" rel="noopener"' : ''}>` : ''}<img src="${esc(im.src)}" alt="${esc(im.alt)}" loading="lazy">${im.link ? '</a>' : ''}${im.caption ? `<figcaption>${esc(im.caption)}</figcaption>` : ''}</figure>` : '';
  const isTall = b => b?.type === 'video' && videoInfo(b)?.tall;
  const vidPairs = new Map(); // -start-1 → partner index, partner index → true
  body.forEach((b, i) => {
    if (!isTall(b) || vidPairs.has(i)) return;
    let j = i + 1; while (body[j]?.type === 'paragraph' && !String(body[j].text || '').trim()) j++;
    if (isTall(body[j])) { vidPairs.set(-i - 1, j); vidPairs.set(j, true); }
  });
  return body.map((b, i) => {
    switch (b.type) {
      case 'heading': {
        if (!b.text) return ''; const l = /^h[2-6]$/.test(b.level) ? b.level : 'h2', num = nums.get(i);
        // Numbered: the number is real text in the heading (read by search engines and screen readers), same size as the words.
        return num ? `<${l} id="${ids.get(i)}" class="hn"><span class="hn__n">${pad(num)}</span> <span class="hn__t">${inline(b.text)}</span></${l}>` : `<${l} id="${ids.get(i)}">${inline(b.text)}</${l}>`;
      }
      case 'paragraph': return b.text ? `<p>${inline(b.text)}</p>` : '';
      case 'quote': return b.text ? `<blockquote class="quote"><p>${inline(b.text)}</p></blockquote>` : '';
      case 'list': { const t = b.ordered ? 'ol' : 'ul', items = (b.items || []).filter(x => x.text); return items.length ? `<${t}>${items.map(x => `<li>${inline(x.text)}</li>`).join('')}</${t}>` : ''; }
      case 'image': return fig(b, true);
      case 'imagePair': { const l = fig(b.left), r = fig(b.right); return l && r ? `<div class="fig-pair">${l}${r.replace('class="fig rv"', 'class="fig rv" data-d="1"')}</div>` : l + r; }
      // Two tall videos in a row (Shorts, reels) sit side by side, like a photo pair.
      case 'video': {
        if (vidPairs.has(i)) return '';
        const j = vidPairs.get(-i - 1);
        return j !== undefined ? `<div class="vid-pair">${videoCard(b)}${videoCard(body[j], ' data-d="1"')}</div>` : videoCard(b);
      }
      // Custom code is output as written, the same way Webflow's HTML embed works. Only editors can add it.
      // GetYourGuide widgets (and any old Skyscanner widget) sit in a Pro-tip-style card
      // Code pasted from a web page often carries non-breaking spaces (U+00A0) as indentation. HTML and CSS don't treat
      // them as whitespace, so ` data-x="…"` becomes an attribute literally named " data-x" and the widget
      // never finds its element. Turn them into plain spaces inside tags, <style> and <script>; visible text keeps them.
      case 'embed': {
        if (!b.html || !b.html.trim()) return '';
        const html = b.html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>|<[^>]*>/gi, m => m.replace(/ /g, ' '));
        return `<div class="embed${/data-gyg-|data-skyscanner-widget/.test(html) ? ' embed--card' : ''}${/data-gyg-/.test(html) ? ' embed--gyg' : ''}">${html}</div>`;
      }
      // Card Highlight (pro tips, hotels, tours): a side note inside a section, so the handwritten title and the subtitle
      // are styled text, not headings. Subtitle and button are optional; a link with no label says "Book this spot".
      // Its text keeps paragraphs (a blank line between them); a paragraph that is only a link shows as a Link UI line.
      case 'highlight': {
        if (!b.title && !b.text) return '';
        const btn = b.url;
        const text = String(b.text || '').split(/\n{2,}/).filter(p => p.trim()).map(p => { const m = p.trim().match(LONE_LINK); return m ? linkLine(m[1], m[2]) : `<p>${inline(p.trim())}</p>`; }).join('');
        return `<div class="linkhighlight lh">${b.title ? `<p class="lh__t">${esc(b.title)}</p>` : ''}${b.subtitle ? `<p class="lh__s">${esc(b.subtitle)}</p>` : ''}${text}${btn ? `<a class="rich-text-button" href="${esc(safeUrl(b.url))}" target="_blank" rel="sponsored noopener">${esc(b.button || 'Book this spot')}</a>` : ''}</div>`;
      }
      // Link UI: a line that is only a link, in the site's link style (headline font, clay, ↗ drawn by .link-arrow).
      case 'link': return b.text && b.url ? linkLine(b.text, b.url) : '';
      case 'recommended': return recommendedCard(b, extras.ctx);
      case 'tours': return cards({ ...b, name: '', numbered: b.numbered === true }, i, (b.items || []).map(x => ({ title: x.title, sub: x.for, text: x.text, url: x.url, pick: x.pick })), b.links !== false, '');
      case 'dish': { const it = items.get(i); if (!it) return ''; const t = `h${it.level}`; return `<div class="dish"><span class="n">${pad(it.n)}</span>${b.name ? `<${t}>${esc(b.name)}</${t}>` : ''}${b.text ? `<p>${inline(b.text)}</p>` : ''}</div>`; }
      case 'flights': return flightsCard(b, i);
      case 'gyg': return gygCard(b);
      case 'stays': return staysBlock(b);
      case 'faq': { const qs = (b.items || []).filter(q => q.q); return qs.length ? `<div class="faq">${qs.map((q, n) => `<details${n === 0 ? ' open' : ''}><summary>${esc(q.q)}</summary>${q.a ? `<p>${inline(q.a)}</p>` : ''}</details>`).join('')}</div>` : ''; }
      case 'signoff': return extras.signoff || ''; // the post's sign-off, wherever its block sits
      default: return '';
    }
  }).join('\n');
}

// ---------- shared chrome ----------
// Social icons (filled circles in the nav). A social in settings with no icon here is left out of the nav.
const ICONS = {
  instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none"/></svg>',
  threads: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17.6 8.4C16.7 5.5 14.6 4 12 4 7.6 4 5 7.2 5 12s2.6 8 7 8c3.5 0 6-1.9 6-4.6 0-2.4-2-3.9-5.2-3.9-2.2 0-3.6 1-3.6 2.4 0 1.3 1.2 2.2 2.8 2.2 2.6 0 3.8-2 3.8-5.6"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>',
  youtube: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8zM9.6 15.6V8.4l6.2 3.6-6.2 3.6z"/></svg>',
};
const iconLinks = s => (s.socials || []).filter(x => ICONS[x.name.toLowerCase()])
  .map(x => `<a class="soc" href="${esc(safeUrl(x.url))}" aria-label="${esc(x.name)}">${ICONS[x.name.toLowerCase()]}</a>`).join('');

// One nav for every page. On the homepage, Destinations jumps to the cities section.
const nav = (s = {}, { home = false } = {}) => `<header class="nav">
  <a href="/" class="logo">Niv <i>travels</i></a>
  <ul class="nav__links" id="nav-links"><li><a href="${PATHS.posts}">All posts</a></li><li><a href="${PATHS.destinations}">Destinations</a></li><li><a href="${PATHS.about}">About</a></li><li><a href="${PATHS.affiliates}">Travel resources</a></li><li><a href="${PATHS.mediaKit}">Media kit</a></li></ul>
  <div class="nav__right"><a class="icon-btn" href="${PATHS.search}" aria-label="Search" aria-keyshortcuts="Meta+K Control+K /" data-search><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></a><span class="socs">${iconLinks(s)}</span><button class="nav__burger icon-btn" type="button" aria-label="Menu" aria-expanded="false" aria-controls="nav-links"><span></span><span></span></button></div>
</header>
<div class="search" id="search" hidden>
  <div class="search__box" role="dialog" aria-modal="true" aria-label="Search the blog">
    <form class="search__form" action="${PATHS.search}" role="search"><input type="search" name="q" placeholder="Search places, food, tips…" aria-label="Search the blog" autocomplete="off"><button type="button" class="search__x" aria-label="Close search">Close</button></form>
    <p class="search__hint">Type to search posts and destinations.</p>
    <ul class="search__results"></ul>
  </div>
</div>`;

// Every link to another site opens in a new tab. Runs over the finished page, so it also covers links inside
// post text and pasted embeds. Links to niv.travel itself (and the current SITE_URL) stay in the same tab.
const OWN = new Set(['niv.travel', 'www.niv.travel', (() => { try { return new URL(seo.SITE_URL).host; } catch { return ''; } })()]);
function externalLinks(html) {
  return html.replace(/<a\b([^>]*)>/gi, (tag, attrs) => {
    const m = attrs.match(/\shref\s*=\s*(["'])(.*?)\1/i);
    if (!m || !/^(https?:)?\/\//i.test(m[2].trim())) return tag;
    let host = ''; try { host = new URL(m[2].trim().replace(/^\/\//, 'https://')).host.toLowerCase(); } catch { return tag; }
    if (OWN.has(host)) return tag;
    let a = /\starget\s*=/i.test(attrs) ? attrs.replace(/\starget\s*=\s*(["']).*?\1/i, ' target="_blank"') : attrs + ' target="_blank"';
    a = /\srel\s*=/i.test(a) ? a.replace(/\srel\s*=\s*(["'])(.*?)\1/i, (x, q, v) => ` rel="${[...new Set((v + ' noopener').split(/\s+/).filter(Boolean))].join(' ')}"`) : a + ' rel="noopener"';
    return `<a${a}>`;
  });
}

// Search: a small index of published posts, served at /search.json and read by site.js when someone searches.
function searchIndex(posts, ctx) {
  const items = posts.filter(p => p.status === 'published').sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt))).map(p => ({
    u: PATHS.post(p.slug), t: plain(p.header || p.title), d: plain(p.intro || ''), i: p.cardImage || p.hero?.src || '',
    c: ctx.byId.categories[p.category]?.name || '',
    w: locationLabel(p, ctx),
    x: textOf([p.name, locationLabel(p, ctx), (p.cities || []).map(c => ctx.byId.cities?.[c]?.name || '').join(' '), p.body, p.faqs]).replace(/\s+/g, ' ').slice(0, 6000)
  }));
  // Country pages (every country but Worldwide has one): k: 'd' marks them, so site.js ranks a country-name match first.
  const cities = id => Object.values(ctx.byId.cities || {}).filter(c => (c.countries || []).includes(id)).map(c => c.name).join(' ');
  const dests = Object.values(ctx.byId.countries || {}).filter(c => c.id !== 'worldwide').map(c => ({
    u: PATHS.destination(c.id), t: plain(c.name), d: plain(c.subheading || ''), i: c.image?.src || '', c: 'Destination', w: '', k: 'd',
    x: textOf([cities(c.id), c.content]).replace(/\s+/g, ' ').slice(0, 3000)
  }));
  return [...items, ...dests]; // after the posts: a country that only mentions the words ranks below posts that match equally
}

const socials = s => `<ul class="socials">${(s.socials || []).map(x => `<li><a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${esc(x.name)}</a></li>`).join('')}</ul>`;

const tools = (list, s) => `<section class="sec wrap tl" id="tools" data-nav="dark">
  <div class="s-head"><div><span class="kick">Plan your next trip</span><h2 class="display">The tools I use</h2></div><div class="tl__aside"><p>${esc(s.toolsNote)}</p></div></div>
  <div class="tools">${list.map((t, i) => `<a class="tool" href="${esc(safeUrl(t.url))}" target="_blank" rel="sponsored noopener"><span class="tool__k">${esc(t.kind)}</span><h3>${esc(t.name)}</h3><p>${esc(t.text)}</p><span class="tool__c">${esc(t.cta)}</span></a>`).join('')}</div>
</section>`;

const footer = s => `<footer class="foot" data-nav="dark">
  <div class="foot__cols">
    <p class="foot__blurb">Inspiring you to travel a bit more than last year.</p>
    <div><p class="label">Read</p><ul><li><a href="${PATHS.posts}">All posts</a></li><li><a href="${PATHS.destinations}">Destinations</a></li><li><a href="${PATHS.search}">Search</a></li><li><a href="${PATHS.affiliates}">Travel resources</a></li></ul></div>
    <div><p class="label">Niv</p><ul><li><a href="${PATHS.about}">About me</a></li><li><a href="https://www.nomadwildheart.com/">Nomad Wildheart</a></li></ul></div>
    <div><p class="label">Follow</p><ul>${(s.socials || []).map(x => `<li><a href="${esc(safeUrl(x.url))}">${esc(x.name)}</a></li>`).join('')}</ul></div>
  </div>
  <p class="foot__say" aria-hidden="true">Every letter is a trip</p>
  <div class="foot__mark">${(s.footerLetters || []).map(l => `<a href="${esc(safeUrl(l.url))}" aria-label="${esc(l.name)}" data-name="${esc(l.name)}"><span aria-hidden="true">${esc(l.letter)}</span><img src="${esc(l.img)}" alt="" loading="lazy" decoding="async" style="object-position:${esc(l.focus || '50% 50%')}"></a>`).join('')}</div>
  <div class="foot__base"><span>© ${new Date().getFullYear()} ${esc(s.siteName)}</span><span>Some links are affiliate links. They keep the blog running.</span><span>Designed by <a href="https://www.supercharged.studio">Supercharged Studio</a></span></div>
</footer>`;

// GetYourGuide's widget loader, on every page (as Webflow had it), last thing before </head>.
const GYG = '<script async defer src="https://widget.getyourguide.com/dist/pa.umd.production.min.js" data-gyg-partner-id="S2DTQS4"></script>';

// Google Analytics (settings.json → seo.googleAnalyticsId), on every page. The tag is always in the HTML, but it only
// loads and counts visits on the canonical host (www.niv.travel), so the staging copy and the local preview don't
// pollute the numbers.
const analytics = s => {
  const id = s?.seo?.googleAnalyticsId; if (!/^G-[A-Z0-9]+$/.test(id || '')) return '';
  const host = new URL(seo.SITE_URL).hostname;
  return `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${id}');
if(location.hostname==='${host}'){var g=document.createElement('script');g.async=true;g.src='https://www.googletagmanager.com/gtag/js?id=${id}';document.head.appendChild(g);}</script>`;
};

// Every page's <head> goes through here, and every SEO tag comes from seo.headTags (lib/seo.js).
const head = (page, s, css = ['styles.css', 'home.css', 'post.css']) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${seo.headTags(page, s)}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=League+Gothic&family=Shadows+Into+Light&family=Geist:ital,wght@0,400;0,500;0,600;0,700;1,400;1,600;1,700&family=Geist+Mono:wght@500;600&display=swap" rel="stylesheet">
${css.map(f => `<link rel="stylesheet" href="/assets/${f}?v=${V}">`).join('\n')}
${analytics(s)}
${GYG}`;

// A post's country tags as shown on the site. More than 3 countries read as "Worldwide" to save space.
// The location tag on cards, the post page, the homepage, search and link-in-bio. The post's Location tag field
// (stored as "city") overrides it; otherwise: 1 city -> the city; else 1 country -> the country;
// more than 1 country (or several cities and no country) -> Worldwide. The editor shows these rules as a tooltip.
function locationLabel(p, ctx) {
  if (p.city && String(p.city).trim()) return String(p.city).trim();
  const cities = (p.cities || []).map(c => ctx.byId.cities?.[c]?.name).filter(Boolean);
  const countries = (p.countries || []).map(c => ctx.byId.countries[c]?.name).filter(Boolean);
  const worldwide = ctx.byId.countries.worldwide?.name || 'Worldwide';
  if (cities.length === 1) return cities[0];
  if (countries.length === 1) return countries[0];
  return worldwide; // several places, or none at all
}

function countryLabel(p, ctx) {
  const names = (p.countries || []).map(c => ctx.byId.countries[c]?.name).filter(Boolean);
  return names.length > 3 ? (ctx.byId.countries.worldwide?.name || 'Worldwide') : names.join(', ');
}

const card = (p, ctx, i = 0, hl = 'h3') => {
  const cat = ctx.byId.categories[p.category]?.name || '';
  const place = locationLabel(p, ctx);
  const img = p.cardImage || p.hero?.src;
  // Only the title is a link (short anchor text for search engines); .post__link::after makes the whole card clickable.
  return `<article class="post rv"${i ? ` data-d="${i}"` : ''}><div class="post__img">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ''}</div>
      <div class="post__meta"><span>${esc(cat)}</span><span>${esc(place)}</span></div><${hl}><a class="post__link" href="/posts/${esc(p.slug)}">${esc(p.header || p.title)}</a></${hl}>${p.intro ? `<p>${esc(p.intro)}</p>` : ''}</article>`;
};

// "Fresh off the road": the three newest published posts, leaving out any in `skip` (the post itself and its
// recommendations on a post page). Shared by the post page and /about (lib/pages.js).
function latestPosts(ctx, skip = []) {
  const latest = Object.values(ctx.posts).filter(p => p.status === 'published' && !skip.some(x => x.slug === p.slug))
    .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt))).slice(0, 3);
  return latest.length ? `<section class="more more--latest" data-nav="dark">
  <div class="s-head"><div><span class="kick">Fresh off the road</span><h2 class="display">Latest posts</h2></div><a href="${PATHS.posts}" class="link-arrow">View all blog posts</a></div>
  <div class="posts">${latest.map((p, i) => card(p, ctx, i)).join('')}</div>
</section>` : '';
}

// ---------- FAQs: the post's own section after the article ----------
// "{Place}, answered" from the location tag (Worldwide: "Your questions, answered"), or the post's FAQ heading.
// Numbered questions (01, 02…) in the left column's place; never in the contents list (it is outside the body).
const faqList = post => (post.faqs || []).filter(q => q && plainText(q.q));
const plainText = v => String(v || '').replace(/<[^>]+>/g, '').trim();
function faqHeading(post, ctx) {
  if (plainText(post.faqHeading)) return plainText(post.faqHeading);
  const where = locationLabel(post, ctx);
  return where && where !== 'Worldwide' ? `${where}, answered` : 'Your questions, answered';
}
// "Things to do" and "Fly to": full-width sections for a place (a country, or a city) with plan data (c.plan: a gyg block and a
// flights block, filled on Save and by `npm run tours`). Country pages show them after "Posts about"; posts with a city or country
// location tag show them after the FAQs unless switched off (planTrip: false). Things to do: the Tours block's cards, 6 in a row on wide screens,
// 3 + 3 on medium, a sideways scroll on phones; 3 to 5 tours show one row of 3, fewer hide it. Tours already in the post come last,
// so the section shows different ones where it can. Fly to: a clay band with the full-width boarding pass.
function planSections(c, theName, { skip = [], paper = false } = {}) {
  const t = c.plan?.tours, f = c.plan?.flights;
  const all = (t?.tours || []).filter(x => x && x.title && x.url);
  const tours = [...all.filter(x => !skip.includes(x.id)), ...all.filter(x => skip.includes(x.id))];
  const n = tours.length >= 6 ? 6 : tours.length >= 3 ? 3 : 0;
  const cards = n ? (gygCard({ tours: tours.slice(0, n) }).match(/<div class="gyg__row">([\s\S]*)<\/div>\s*<\/div>\s*$/) || [])[1] || '' : '';
  const things = cards ? `<section class="dx-do${paper ? ' dx-do--paper' : ''}" data-nav="light">
  <div class="dx-do__head">
    <div><span class="kick kick--lg">Things to do</span><h2 class="display">Experience ${esc(theName)}</h2></div>
    ${t.more?.href ? `<a class="gyg__more dx-do__all" href="${esc(safeUrl(t.more.href))}" target="_blank" rel="sponsored noopener">All ${esc(c.name)} tours</a>` : ''}
  </div>
  <div class="gyg gyg--grid gyg--scroll dx-do__tours" data-n="${n}"><div class="gyg__row">${cards}</div></div>
</section>` : '';
  const pass = f?.code ? flightsCard({ to: f.to || c.name, code: f.code, heading: 'Book a flight' }, 'plan') : '';
  const flight = pass ? `<section class="dx-fly" data-nav="dark">
  <div class="dx-fly__in">
    <div class="dx-fly__head"><span class="kick kick--lg">Ready for boarding</span><h2 class="display">Fly to ${esc(theName)}</h2></div>
    ${pass}
  </div>
</section>` : '';
  return things + (things && flight ? '\n' : '') + flight;
}

// The place a post's sections are for: its location tag, as a city (cities collection) or a country. Worldwide: none.
function planPlace(post, ctx) {
  const label = locationLabel(post, ctx), low = label.toLowerCase();
  const byName = list => Object.values(list || {}).find(x => String(x.name || '').toLowerCase() === low && x.id !== 'worldwide');
  return byName(ctx.byId.cities) || byName(ctx.byId.countries) || null;
}

function faqSection(post, ctx) {
  const qs = faqList(post);
  if (!qs.length) return '';
  return `<section class="pfaq" id="faqs" data-nav="light">
  <div class="pfaq__in">
    <header class="pfaq__head">
      <span class="pfaq__hand">Before you ask</span>
      <h2 class="display">${esc(faqHeading(post, ctx))}</h2>
      <p>${qs.length === 1 ? 'The question travellers ask me most.' : `${qs.length} questions travellers ask me most.`}<br>Tap one to open it.</p>
    </header>
    <div class="faq pfaq__list">${qs.map((q, n) => `<details${n === 0 ? ' open' : ''}><summary><span class="pfaq__n">${String(n + 1).padStart(2, '0')}</span>${esc(plainText(q.q))}</summary>${q.a ? `<p>${inline(q.a)}</p>` : ''}</details>`).join('')}</div>
  </div>
</section>`;
}

// ---------- the post page ----------
function renderPost(post, ctx) {
  const { settings: s } = ctx;
  const author = ctx.byId.authors[post.author] || {};
  const cat = ctx.byId.categories[post.category]?.name || '';
  const country = countryLabel(post, ctx);
  const where = locationLabel(post, ctx);
  const { toc, ids } = outline(post.body);
  // The sign-off sits where its block is in the body (moved with ↑/↓ in the editor), or at the end if there's none.
  const signoff = typeof post.signoff === 'string' && post.signoff.trim() ? `<p class="signoff">${esc(post.signoff.trim()).replace(/\n/g, '<br>')}</p>` : '';
  // Recommended posts: up to 4; the section's layout adapts to how many there are (more--n1 to more--n4 in post.css).
  const related = (post.related || []).map(slug => ctx.posts[slug]).filter(p => p && p.slug !== post.slug && (ctx.preview || p.status === 'published')).slice(0, 4);
  const draft = post.status !== 'published';
  const sx = post.seo || {};
  // Posts use their SEO title as is: no " | Niv Travels" (search results show the site name on their own).
  const title = seo.postTitle(post);
  const page = {
    title, description: seo.postDescription(post), canonical: seo.postCanonical(post), type: 'article',
    ogTitle: sx.ogTitle ? seo.plain(sx.ogTitle) : '', ogDescription: sx.ogDescription ? seo.plain(sx.ogDescription) : '',
    image: seo.postImage(post, s), imageAlt: sx.ogImage ? '' : post.hero?.alt,
    published: post.publishedAt, modified: post.updatedAt, section: cat,
    // Drafts and previews are never indexed, whatever the post's own setting.
    noindex: !!sx.noindex || draft || ctx.preview,
    ld: seo.postLd(post, { author, category: cat, s, faqs: faqList(post) })
  };

  return externalLinks(`${head(page, s)}
</head>
<body>
${draft || ctx.preview ? `<div class="preview-flag">${draft ? 'Draft preview' : 'Preview'}</div>` : ''}
<div class="progress" id="progress"></div>
${nav(s)}

<section class="p-hero" id="hero" data-nav="clear">
  <div class="p-stage">
    <div class="p-photo" id="photo">${post.hero?.src ? `<img src="${esc(post.hero.src)}" alt="${esc(post.hero.alt || '')}" fetchpriority="high" decoding="async">` : ''}</div>
    ${post.hero?.caption ? `<p class="p-cap" id="cap">${esc(post.hero.caption)}</p>` : ''}
    <div class="p-title">
      <span class="kick"><a href="${PATHS.posts}">Journal</a>${country ? ` · ${esc(country)}` : ''}${cat ? ` · ${esc(cat)}` : ''}</span>
      <h1 class="display">${esc(post.header || post.title)}</h1>
    </div>
    <div class="p-meta metabar" id="meta">
      ${where ? `<div><span>Where</span><b>${esc(where)}</b></div>` : ''}
      ${cat ? `<div><span>Type</span><b>${esc(cat)}</b></div>` : ''}
      <div><span>Reading time</span><b>${readingTime(post)} min</b></div>
      ${author.name ? `<div><span>Written by</span><b>${esc(author.name)}</b></div>` : ''}
    </div>
  </div>
</section>


<div class="layout" data-nav="light">
  <nav class="toc" aria-label="In this guide">
    ${toc.length ? `<div class="toc__head"><span class="kick">In this guide</span></div><ol>${toc.map(t => `<li><a href="#${t.id}">${esc(t.label)}</a></li>`).join('')}</ol>` : ''}
  </nav>

  ${post.intro || (typeof post.disclosure === 'string' && post.disclosure.trim()) ? `<div class="article-top">
    ${post.intro ? `<p class="deck rv">${esc(post.intro)}</p>` : ''}
    ${typeof post.disclosure === 'string' && post.disclosure.trim() ? `<p class="disclosure">${inline(post.disclosure)}</p>` : ''}
  </div>` : ''}
  <article class="article">
    ${renderBlocks(post.body, ids, { signoff, ctx })}
    ${(post.body || []).some(b => b.type === 'signoff') ? '' : signoff}
    ${author.name ? `<div class="bio">${author.avatar ? `<img src="${esc(author.avatar)}" alt="${esc(author.name)}">` : ''}<div><blockquote>${inline(author.bio)}</blockquote>${socials(s)}</div></div>` : ''}
  </article>

</div>

${faqSection(post, ctx)}
${(() => { // Things to do and Fly to, after the FAQs, for every post with a city or country tag (unless switched off)
  const place = post.planTrip !== false ? planPlace(post, ctx) : null; // on unless switched off in the editor
  if (!place) return '';
  const skip = []; const walk = v => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (v.type === 'gyg') (v.tours || []).forEach(t => skip.push(t.id)); else Object.values(v).forEach(walk); } };
  walk(post.body);
  const theName = /^(United |Netherlands|Philippines|Czech Republic|Maldives|Bahamas)/.test(place.name) ? `the ${place.name}` : place.name;
  return planSections(place, theName, { skip, paper: !!faqList(post).length });
})()}

${related.length ? `<section class="more more--n${related.length}" data-nav="dark">
  <div class="s-head"><div><span class="kick">Keep reading</span><h2 class="display">Recommended for you</h2></div></div>
  <div class="posts">${related.map((p, i) => card(p, ctx, i)).join('')}</div>
</section>` : ''}

${latestPosts(ctx, [post, ...related])}

${tools(ctx.tools, s)}
${footer(s)}
<script src="/assets/site.js?v=${V}"></script>
<script src="/assets/post.js?v=${V}"></script>
</body>
</html>`);
}

// ---------- the listing page ----------
function renderIndex(posts, ctx) {
  const s = ctx.settings, w = s.seo?.posts || {};
  const page = {
    title: w.title || `All posts | ${s.siteName}`, description: w.description, canonical: seo.absUrl(PATHS.posts),
    image: seo.absUrl(s.seo?.defaultImage),
    ld: { '@context': 'https://schema.org', ...seo.breadcrumbLd([['Home', seo.absUrl(PATHS.home)], ['All posts', seo.absUrl(PATHS.posts)]]) }
  };
  return externalLinks(`${head(page, s)}
</head>
<body class="index">
${nav(s)}
<section class="sec wrap index__head" data-nav="light">
  <div class="s-head"><div><span class="kick">The journal</span><h1 class="display">Fresh off the road</h1></div><p>${posts.length} ${posts.length === 1 ? 'story' : 'stories'}</p></div>
  <div class="posts">${posts.map((p, i) => card(p, ctx, i % 3, 'h2')).join('') || '<p>Nothing published yet.</p>'}</div>
</section>
${tools(ctx.tools, s)}
${footer(s)}
<script src="/assets/site.js?v=${V}"></script>
</body>
</html>`);
}

// ---------- not found ----------
function renderNotFound(ctx) {
  const s = ctx.settings;
  return externalLinks(`${head({ title: `Page not found | ${s.siteName}`, noindex: true }, s)}
</head>
<body class="index">
${nav(s)}
<section class="sec wrap index__head" data-nav="light">
  <div class="s-head"><div><span class="kick">Lost in transit</span><h1 class="display">Page not found</h1></div></div>
  <p>This page has moved or never existed. Try <a class="inl" href="/">the homepage</a> or <a class="inl" href="${PATHS.posts}">all posts</a>.</p>
</section>
${footer(s)}
<script src="/assets/site.js?v=${V}"></script>
</body>
</html>`);
}

module.exports = { faqSection, planSections, planPlace, numberHeadings, videoInfo, videoCard, flightsCard, gygCard, staysBlock, latestPosts, renderBlocks, countryLabel, locationLabel, externalLinks, searchIndex, card, plain, ICONS, iconLinks, numberItems, renderPost, renderIndex, renderNotFound, inline, slugify, readingTime, outline, esc, safeUrl, head, nav, tools, footer, socials, V };
