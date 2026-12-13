// /media-kit: the page for brands and partners, styled as a trip itinerary (departure board, passenger manifest,
// choose your route, arrivals). Content comes from content/media-kit.json. Same rules as every page:
// server-rendered, one h1, head() for SEO, externalLinks() on the finished HTML. public/media-kit.js only animates
// the departure board's split-flap numbers, which are already in the HTML.
const seo = require('./seo');
const { esc, safeUrl, inline, head, nav, footer, externalLinks, V } = require('./render');

const PATH = seo.PATHS.mediaKit;
const CSS = ['styles.css', 'home.css', 'post.css', 'media-kit.css'];

// A number on the departure board: one tile per character. Screen readers get the plain value.
const flaps = v => `<span class="mk-sr">${esc(v)}</span><span class="mk-flaps" aria-hidden="true" data-v="${esc(v)}">${[...String(v)].map(c => `<span class="mk-flap">${esc(c)}</span>`).join('')}</span>`;

const reel = (r, i) => `<li class="mk-reel rv"${i % 4 ? ` data-d="${i % 4}"` : ''}>
        <a href="${esc(safeUrl(r.url))}" class="mk-reel__a">
          <span class="mk-reel__img"><img src="${esc(r.src)}" alt="" loading="lazy"><span class="mk-reel__play" aria-hidden="true"></span></span>
          <h4>${esc(r.title)}</h4>
          <span class="mk-reel__cta">Watch on Instagram</span>
        </a>
      </li>`;

function renderMediaKit(ctx, d) {
  const s = ctx.settings, author = Object.values(ctx.byId.authors)[0] || {};
  const url = seo.absUrl(PATH);
  const page = {
    title: d.seo.title, description: d.seo.description, canonical: url,
    image: seo.absUrl(d.contact.photo?.src || s.seo?.defaultImage), imageAlt: d.contact.photo?.alt, type: 'profile',
    ld: { '@context': 'https://schema.org', '@graph': [
      { '@type': 'ProfilePage', '@id': `${url}#page`, url, name: d.seo.title, description: d.seo.description, mainEntity: { '@id': seo.absUrl('/#person') } },
      seo.personLd(author, s),
      seo.breadcrumbLd([['Home', seo.absUrl(seo.PATHS.home)], ['Media kit', url]])
    ] }
  };
  const mail = `mailto:${d.email}`;
  const w = d.work, a = d.audience, sv = d.services;
  const guides = w.guides.items.map(g => ({ ...g, post: ctx.posts[g.slug] })).filter(g => g.post && g.post.status === 'published');

  const main = `<section class="mk-hero" data-nav="dark">
  <div class="mk-hero__in wrap">
    <div class="mk-hero__text">
      <p class="mk-hand">Media Kit</p>
      <h1 class="display">${esc(d.name).replace(' ', '<br>')}</h1>
      <p class="mk-lead">${inline(d.lead)}</p>
      <div class="mk-go"><a class="btn" href="${esc(mail)}">Start a collaboration</a><a class="btn mk-btn--line" href="${esc(safeUrl(d.instagram.url))}">${esc(d.instagram.handle)}</a></div>
    </div>
    <div class="mk-hero__pic">
      <figure class="mk-passport">
        <span class="mk-passport__top"><span>Passport</span><span>Niv Travels</span></span>
        <img src="${esc(d.portrait.src)}" alt="${esc(d.portrait.alt)}" fetchpriority="high">
        <figcaption><span><small>Surname / Given name</small>${esc(d.name.split(' ').reverse().join(', '))}</span><span><small>Status</small>Always travelling</span></figcaption>
      </figure>
      <p class="mk-roles">${esc(d.roles)}</p>
    </div>
  </div>
</section>

<div class="mk-ticker" aria-hidden="true"><div class="mk-ticker__track">${[0, 1].map(() => d.ticker.map(t => `<span>${esc(t)}</span>`).join('')).join('')}</div></div>

<section class="mk-board-wrap" id="numbers" data-nav="dark">
  <div class="wrap mk-board__in">
    <div class="mk-sec-head">
      <p class="mk-kick">Departures</p>
      <h2 class="display">${esc(d.board.h)}</h2>
      <p>${esc(d.board.intro)}</p>
    </div>
    <div class="mk-board" role="list">
      <div class="mk-board__row mk-board__row--head" aria-hidden="true"><span>Gate</span><span>Now showing</span><span>Destination</span><span>Status</span></div>
      ${d.board.rows.map((r, i) => `<div class="mk-board__row" role="listitem">
        <span class="mk-board__gate">${esc(r.gate)} ${String(i + 1).padStart(2, '0')}</span>
        <span class="mk-board__num">${flaps(r.value)}</span>
        <span class="mk-board__what"><b>${esc(r.label)}</b><small>${esc(r.note)}</small></span>
        <span class="mk-board__status">On time</span>
      </div>`).join('\n      ')}
    </div>
  </div>
</section>

<section class="mk-meet" id="about" data-nav="light">
<div class="mk-about wrap">
  <figure class="mk-pol rv"><img src="${esc(d.about.photo.src)}" alt="${esc(d.about.photo.alt)}" loading="lazy"><figcaption>${esc(d.about.photo.caption)}</figcaption></figure>
  <div class="mk-about__text rv" data-d="1">
    <p class="mk-kick">${esc(d.about.kick)}</p>
    <h2 class="display">${esc(d.about.h)}</h2>
    ${d.about.p.map(p => `<p>${inline(p)}</p>`).join('\n    ')}
    <ul class="mk-tags">${d.about.tags.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
  </div>
</div>
<div class="mk-aud wrap" id="audience">
  <div class="mk-sec-head">
    <p class="mk-kick">${esc(a.kick)}</p>
    <h2 class="display">${esc(a.h)}</h2>
    <p>${esc(a.intro)}</p>
  </div>
  <div class="mk-manifest rv">
    <div class="mk-manifest__top"><span>Passenger manifest</span><span>Flight NIV ${esc(d.year)}</span></div>
    <div class="mk-split">
      <div class="mk-split__nums"><span><b>${a.split.women}%</b> Women</span><span><b>${a.split.men}%</b> Men</span></div>
      <div class="mk-split__bar" role="img" aria-label="${a.split.women}% women, ${a.split.men}% men"><span style="width:${Number(a.split.women)}%"></span></div>
      <small>${esc(a.split.note)}</small>
    </div>
    <dl class="mk-manifest__grid">${a.stats.map(x => `<div><dt>${esc(x.label)}</dt><dd>${esc(x.value)}</dd></div>`).join('')}</dl>
  </div>
  <ul class="mk-people">${a.people.map((p, i) => `<li class="mk-person rv"${i % 4 ? ` data-d="${i % 4}"` : ''}><span class="mk-person__seat">Seat ${i + 1}${'ABCD'[i] || ''}</span><h3>${esc(p.h)}</h3><p>${esc(p.p)}</p></li>`).join('')}</ul>
</div>
</section>

<section class="mk-work" id="work" data-nav="dark">
  <div class="wrap">
    <div class="mk-sec-head">
      <p class="mk-kick">${esc(w.kick)}</p>
      <h2 class="display">${esc(w.h)}</h2>
      <p>${esc(w.intro)}</p>
    </div>
    ${[w.collabs, w.viral].map((g, gi) => `<div class="mk-work__group">
      <h3 class="mk-h3">${esc(g.h)}</h3>
      <ul class="mk-reels mk-reels--n${g.items.length}">${g.items.map(reel).join('')}</ul>
    </div>`).join('\n    ')}
    ${guides.length ? `<div class="mk-work__group">
      <h3 class="mk-h3">${esc(w.guides.h)}</h3>
      <ul class="mk-guides">${guides.map((g, i) => `<li class="mk-guide rv"${i ? ` data-d="${i}"` : ''}>
        <a href="${esc(seo.PATHS.post(g.slug))}">
          <span class="mk-guide__img">${g.post.cardImage || g.post.hero?.src ? `<img src="${esc(g.post.cardImage || g.post.hero.src)}" alt="" loading="lazy">` : ''}</span>
          <span class="mk-guide__n">Guide ${String(i + 1).padStart(2, '0')}</span>
          <h4>${esc(g.title)}</h4>
          <span class="mk-guide__sub">${esc(g.sub)}</span>
          <span class="mk-guide__cta">Read the guide →</span>
        </a>
      </li>`).join('')}</ul>
    </div>` : ''}
  </div>
</section>

<section class="mk-svc" id="services" data-nav="light">
  <div class="wrap">
    <div class="mk-sec-head">
      <p class="mk-kick">${esc(sv.kick)}</p>
      <h2 class="display">${esc(sv.h)}</h2>
      <p>${esc(sv.intro)}</p>
    </div>
    <ol class="mk-route" aria-label="How a collaboration runs">${sv.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    <div class="mk-svc__cols">
      <div class="mk-svc__col">
        <h3 class="mk-h3">${esc(sv.content.h)}</h3>
        <ul class="mk-offers">${sv.content.items.map((x, i) => `<li class="rv"${i ? ` data-d="${Math.min(i, 3)}"` : ''}><span class="mk-offers__n">${String(i + 1).padStart(2, '0')}</span><div><h4>${esc(x.h)}</h4><p>${esc(x.p)}</p></div></li>`).join('')}</ul>
      </div>
      <div class="mk-svc__col mk-svc__col--design">
        <h3 class="mk-h3">${esc(sv.design.h)}</h3>
        <p class="mk-svc__note">${inline(sv.design.p)}</p>
        <ul class="mk-offers">${sv.design.items.map((x, i) => `<li class="rv"${i ? ` data-d="${i}"` : ''}><span class="mk-offers__n">${String(i + 1).padStart(2, '0')}</span><div><h4>${esc(x.h)}</h4><p>${esc(x.p)}</p></div></li>`).join('')}</ul>
      </div>
    </div>
  </div>
</section>

<figure class="mk-road" data-nav="dark"><img src="${esc(d.road.src)}" alt="${esc(d.road.alt)}" loading="lazy"><figcaption class="display">${esc(d.road.caption)}</figcaption></figure>

<section class="mk-contact" id="contact" data-nav="dark">
  <div class="wrap mk-contact__in">
    <div class="mk-contact__text">
      <p class="mk-kick">${esc(d.contact.kick)}</p>
      <h2 class="display">${esc(d.contact.h)}</h2>
      <p>${inline(d.contact.p)}</p>
      <a class="mk-mail" href="${esc(mail)}">${esc(d.email)}</a>
      <div class="mk-go"><a class="btn mk-btn--paper" href="${esc(mail)}">Let's make something</a><a class="btn mk-btn--line" href="${esc(safeUrl(d.instagram.url))}">DM ${esc(d.instagram.handle)}</a></div>
    </div>
    <figure class="mk-pol mk-pol--r rv"><img src="${esc(d.contact.photo.src)}" alt="${esc(d.contact.photo.alt)}" loading="lazy"><figcaption>${esc(d.contact.photo.caption)}</figcaption></figure>
  </div>
</section>`;

  return externalLinks(`${head(page, s, CSS)}
</head>
<body class="page page--mk">
${nav(s)}
${main}
${footer(s)}
<script src="/assets/site.js?v=${V}"></script>
<script src="/assets/media-kit.js?v=${V}"></script>
</body>
</html>`);
}

module.exports = { renderMediaKit, MEDIA_KIT_PATH: PATH };
