// Standalone pages: /about, /affiliates (travel resources) and /search. Content comes from content/about.json
// and content/affiliates.json; the templates follow the same rules as posts (server-rendered, one h1, SEO via head()).
const seo = require('./seo');
const { thumb } = require('./thumbs');
const { PATHS } = seo;
const { esc, safeUrl, inline, head, nav, footer, tools, externalLinks, iconLinks, V } = require('./render');

const CSS = ['styles.css', 'home.css', 'post.css', 'pages.css'];
const crumbs = (name, path) => seo.breadcrumbLd([['Home', seo.absUrl(PATHS.home)], [name, seo.absUrl(path)]]);
const shell = (page, s, bodyClass, main, extraScripts = '', css = CSS) => externalLinks(`${head(page, s, css)}
</head>
<body class="${bodyClass}">
${nav(s)}
${main}
${footer(s)}
<script src="/assets/site.js?v=${V}"></script>${extraScripts}
</body>
</html>`);
const figure = (im, cls = '') => im && im.src ? `<figure class="pg-fig ${cls}"><img src="${esc(im.src)}" alt="${esc(im.alt || '')}" loading="lazy">${im.caption ? `<figcaption>${esc(im.caption)}</figcaption>` : ''}</figure>` : '';

// ---------- /about ----------
function renderAbout(ctx, a) {
  const s = ctx.settings, author = Object.values(ctx.byId.authors)[0] || {};
  const url = seo.absUrl(PATHS.about);
  const page = {
    title: a.seo.title, description: a.seo.description, canonical: url, image: seo.absUrl(a.photo?.src || s.seo?.defaultImage), imageAlt: a.photo?.alt,
    type: 'profile',
    ld: { '@context': 'https://schema.org', '@graph': [
      { '@type': 'AboutPage', '@id': `${url}#page`, url, name: a.seo.title, description: a.seo.description, mainEntity: { '@id': seo.absUrl('/#person') } },
      seo.personLd({ ...author, avatar: a.photo?.src || author.avatar }, s),
      crumbs('About', PATHS.about)
    ] }
  };
  const pol = (im, cls) => im?.src ? `<figure class="pol ${cls}"><img src="${esc(im.src)}" alt="${esc(im.alt || '')}"${cls.includes('pol--main') ? ' fetchpriority="high"' : ' loading="lazy"'}>${im.caption ? `<figcaption>${esc(im.caption)}</figcaption>` : ''}</figure>` : '';
  const ps = a.pass || {};
  const main = `<section class="ab-hero" data-nav="dark">
  <div class="ab-hero__in wrap">
    <div class="ab-hero__text">
      <h1 class="display"><span class="ab-hello">${esc(a.hello)}</span> ${esc(a.h1rest)}</h1>
      <p class="ab-tagline">${esc(a.tagline)}</p>
      ${a.intro.map(p => `<p class="ab-lead">${inline(p)}</p>`).join('')}
    </div>
    <div class="ab-hero__pics">
      ${pol(a.photoBack, 'pol--back')}
      ${pol(a.photo, 'pol--main')}
      <svg class="ab-stamp" viewBox="0 0 200 200" aria-hidden="true"><defs><path id="ab-ring" d="M100,100 m-74,0 a74,74 0 1,1 148,0 a74,74 0 1,1 -148,0"/></defs><circle cx="100" cy="100" r="96" /><circle cx="100" cy="100" r="54" /><text><textPath href="#ab-ring">${esc((a.stamp || '').repeat(2))}</textPath></text><text class="ab-stamp__c" x="100" y="112" text-anchor="middle">✈</text></svg>
    </div>
  </div>
</section>

<section class="ab-pass-wrap wrap" data-nav="light">
  <div class="ab-pass" role="group" aria-label="Quick facts">
    <div class="ab-pass__main">
      <div class="ab-pass__top"><span>Boarding pass</span><span>${esc(ps.flight || '')}</span></div>
      <div class="ab-pass__route"><div><small>From</small><b>${esc(ps.from || '')}</b></div><span class="ab-pass__plane" aria-hidden="true">✈</span><div><small>To</small><b>${esc(ps.to || '')}</b></div></div>
      <dl class="ab-pass__grid"><div><dt>Passenger</dt><dd>${esc(ps.passenger || '')}</dd></div>${a.facts.filter(f => f.k !== 'Born in').map(f => `<div><dt>${esc(f.k)}</dt><dd>${esc(f.v)}</dd></div>`).join('')}<div><dt>Seat</dt><dd>${esc(ps.seat || '')}</dd></div></dl>
    </div>
    <div class="ab-pass__stub"><small>Gate</small><b>${esc(ps.gate || '')}</b><span class="ab-pass__code" aria-hidden="true"></span></div>
  </div>
</section>

${a.sections.map((x, i) => `<section class="ab-ch wrap${i % 2 ? ' ab-ch--flip' : ''}" data-nav="light">
  ${pol(x.photo, `pol--ch rv${i % 2 ? ' pol--r' : ''}`)}
  <div class="ab-ch__text rv" data-d="1">
    <h2 class="display">${esc(x.h)}</h2>
    ${x.p.map(p => `<p>${inline(p)}</p>`).join('')}
  </div>
</section>`).join('\n')}

<section class="ab-rules" data-nav="dark">
  ${a.rules.bg?.src ? `<img class="ab-rules__bg" src="${esc(a.rules.bg.src)}" alt="" loading="lazy">` : ''}
  <div class="wrap ab-rules__in">
    <h2 class="display">${esc(a.rules.h)}</h2>
    <div class="ab-notes">${a.rules.items.map((r, i) => `<blockquote class="ab-note rv"${i ? ' data-d="1"' : ''}><span class="ab-note__n">Rule ${i + 1}</span><p>${esc(r)}</p></blockquote>`).join('')}</div>
  </div>
</section>

<section class="ab-rapid wrap" data-nav="light">
  <div class="ab-rapid__head">
    <span class="kick">No overthinking allowed</span>
    <h2 class="display">${esc(a.rapid.h)}</h2>
    ${pol(a.rapid.photo, 'pol--food')}
  </div>
  <dl class="ab-tags">${a.rapid.items.map((r, i) => `<div class="ab-tag rv"${i % 3 ? ` data-d="${i % 3}"` : ''}><dt>${esc(r.q)}</dt><dd>${inline(r.a)}</dd></div>`).join('')}</dl>
</section>

<section class="ab-hi" data-nav="dark">
  <div class="wrap ab-hi__in">
    <span class="kick">Slide into the DMs</span>
    <h2 class="display">${esc(a.contact.h)}</h2>
    <p>${inline(a.contact.p)}</p>
    <div class="ab-hi__socs">${iconLinks(s)}</div>
    <div class="ab-hi__go"><a href="${PATHS.posts}" class="btn btn--light">Read the blog</a><a href="${PATHS.affiliates}" class="btn btn--line">My travel resources</a></div>
  </div>
</section>`;
  return shell(page, s, 'page page--about', main, '', [...CSS, 'about.css']);
}

// ---------- /affiliates ----------
function renderAffiliates(ctx, d) {
  const s = ctx.settings, url = seo.absUrl(PATHS.affiliates);
  const page = {
    title: d.seo.title, description: d.seo.description, canonical: url, image: seo.absUrl(d.hero?.src || s.seo?.defaultImage), imageAlt: d.hero?.alt,
    ld: { '@context': 'https://schema.org', '@graph': [
      { '@type': 'CollectionPage', '@id': `${url}#page`, url, name: d.seo.title, description: d.seo.description,
        mainEntity: { '@type': 'ItemList', itemListElement: d.sections.flatMap(x => x.items).map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name })) } },
      crumbs('Travel resources', PATHS.affiliates)
    ] }
  };
  const item = it => `<li><a class="aff" href="${esc(safeUrl(it.url))}" target="_blank" rel="sponsored noopener">
      <span class="aff__for">${esc(it.for)}</span>
      <span class="aff__body"><span class="aff__t"><h3>${esc(it.name)}</h3>${it.tag ? `<span class="fav">${esc(it.tag)}</span>` : ''}</span><span class="aff__p">${esc(it.text)}</span></span>
      <span class="aff__cta">${esc(it.cta)}</span></a></li>`;
  const main = `<section class="pg-hero pg-hero--aff wrap" data-nav="light">
  <div class="pg-hero__text">
    <h1 class="display">${esc(d.h1).replace(/^(\S+)/, '<em>$1</em>')}</h1>
    <p class="pg-lead">${inline(d.intro)}</p>
    <p class="pg-note">${esc(d.note)}</p>
    <nav class="pg-jump" aria-label="Jump to">${d.sections.map(x => `<a href="#${esc(x.id)}">${esc(x.h)}</a>`).join('')}</nav>
  </div>
  ${d.hero?.src ? `<figure class="pg-portrait pg-portrait--land"><img src="${esc(d.hero.src)}" alt="${esc(d.hero.alt || '')}" fetchpriority="high">${d.hero.caption ? `<figcaption>${esc(d.hero.caption)}</figcaption>` : ''}</figure>` : ''}
</section>

${d.sections.map(x => `<section class="aff-sec aff-sec--n${Math.min(x.items.length, 4)} wrap" id="${esc(x.id)}" data-nav="light">
  <div class="aff-sec__head">
    <div class="aff-sec__txt"><h2 class="display">${esc(x.h)}</h2><p>${esc(x.intro)}</p>${x.items.length ? `<span class="aff-sec__picks">${esc(x.items.map(it => it.name).join(x.items.length === 2 ? ' & ' : ', ').replace(/, ([^,]+)$/, ' & $1'))}</span>` : ''}</div>
    ${figure(x.image)}
  </div>
  <ul class="aff-list">${x.items.map(item).join('')}</ul>
</section>`).join('\n')}

<section class="aff-thanks wrap" data-nav="light">
  <span class="kick">${esc(d.thanks.kick)}</span>
  <h2 class="display">${esc(d.thanks.h)}</h2>
  <p>${esc(d.thanks.p)}</p>
</section>`;
  return shell(page, s, 'page page--aff', main);
}

// ---------- /search ----------
// The results are filled in by site.js from /search.json. The page itself is noindex: search results are not content.
function renderSearch(ctx) {
  const s = ctx.settings;
  const page = { title: `Search | ${s.siteName}`, description: 'Search every post on Niv Travels.', canonical: seo.absUrl(PATHS.search), noindex: true };
  const main = `<section class="sec wrap index__head pg-search" data-nav="light">
  <div class="s-head"><div><span class="kick">Looking for something?</span><h1 class="display">Search the blog</h1></div></div>
  <form class="search__form search__form--page" action="${PATHS.search}" role="search"><input type="search" name="q" placeholder="Search places, food, tips…" aria-label="Search the blog" autocomplete="off"></form>
  <p class="search__hint">Type to search every post.</p>
  <ul class="search__results search__results--page"></ul>
</section>`;
  return shell(page, s, 'page page--search index', main);
}

module.exports = { renderAbout, renderAffiliates, renderSearch };

// ---------- /linkinbio ----------
// The page behind the link in Niv's social bios: phone-first, one column, big tap targets. Not linked from the
// site and kept out of search (noindex, follow). Featured posts show only once they are published here; the newest
// post is always on top. Resource links come from content/affiliates.json, so each affiliate link lives in one place.
function renderLinkInBio(ctx, d, aff) {
  const s = ctx.settings;
  const tools = Object.fromEntries(aff.sections.flatMap(x => x.items).map(t => [t.name, t]));
  const live = Object.values(ctx.posts).filter(p => p.status === 'published').sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
  const newest = live[0];
  const picked = d.featured.map(slug => ctx.posts[slug]).filter(p => p && p.status === 'published' && p !== newest);
  const featured = [...picked, ...live.filter(p => p !== newest && !picked.includes(p))].slice(0, d.favourites || 5);
  const img = p => thumb(p.cardImage || p.hero?.src || '');
  const cat = p => ctx.byId.categories[p.category]?.name || '';
  const page = { title: d.seo.title, description: d.seo.description, canonical: seo.absUrl('/linkinbio'), noindex: true, image: seo.absUrl(d.avatar?.src || s.seo?.defaultImage) };
  return externalLinks(`${head(page, s, ['styles.css', 'linkinbio.css'])}
</head>
<body class="lib">
<header class="lib-hero">
  ${d.cover?.src ? `<img class="lib-hero__bg" src="${esc(d.cover.src)}" alt="" fetchpriority="high">` : ''}
  <div class="lib-hero__in">
    <div class="lib-hero__me">
      <svg class="lib-hero__ring" viewBox="0 0 200 200" aria-hidden="true"><defs><path id="lib-ring" d="M100,100 m-84,0 a84,84 0 1,1 168,0 a84,84 0 1,1 -168,0"/></defs><text><textPath href="#lib-ring" textLength="524" lengthAdjust="spacing">${esc(d.tagline || '')}</textPath></text></svg>
      ${d.avatar?.src ? `<img class="lib-hero__avatar" src="${esc(d.avatar.src)}" alt="${esc(d.avatar.alt || '')}">` : ''}
    </div>
    <p class="lib-hero__hey">${esc(d.hey || '')}</p>
    <h1 class="display"><span>Niv</span> <span>Travels</span></h1>
    <p class="lib-hero__bio">${esc(d.bio)}</p>
    <div class="lib__socs">${iconLinks(s)}</div>
  </div>
</header>
<main class="lib__in">

  ${newest ? `<section class="lib__sec">
    <h2 class="lib__h">Newest on the blog</h2>
    <a class="lib-new" href="${PATHS.post(esc(newest.slug))}">
      <span class="lib-new__img">${img(newest) ? `<img src="${esc(img(newest))}" alt="" loading="lazy">` : ''}<span class="lib-new__badge">New</span></span>
      <span class="lib-new__meta">${esc(cat(newest))}</span>
      <span class="lib-new__t">${esc(newest.header || newest.title)}</span>
    </a>
  </section>` : ''}

  ${featured.length ? `<section class="lib__sec">
    <div class="lib__hrow"><h2 class="lib__h">Reader favourites</h2><span class="lib__swipe" aria-hidden="true">Swipe →</span></div>
    <ul class="lib-favs">${featured.map(p => `<li><a class="fav-card" href="${PATHS.post(esc(p.slug))}">${img(p) ? `<img src="${esc(img(p))}" alt="" loading="lazy">` : ''}<span class="fav-card__txt"><span class="fav-card__k">${esc(cat(p))}</span><span class="fav-card__t">${esc(p.header || p.title)}</span></span></a></li>`).join('')}</ul>
  </section>` : ''}

  <a class="lib-cta" href="${PATHS.posts}">Explore the full blog</a>

  <section class="lib__sec">
    <h2 class="lib__h">Plan your trip</h2>
    <ul class="lib-trip">${d.resources.filter(r => tools[r.tool]).map(r => { const t = tools[r.tool]; return `<li><a class="trip" href="${esc(safeUrl(t.url))}" target="_blank" rel="sponsored noopener"><span class="trip__do">${esc(r.label)}</span><span class="trip__name">${esc(t.name)}</span>${t.tag ? `<span class="trip__tag">${esc(t.tag)}</span>` : ''}<span class="trip__go" aria-hidden="true">↗</span></a></li>`; }).join('')}</ul>
    <p class="lib__note">Booking through these links earns me a small commission at no extra cost to you. Thank you for keeping the blog going!</p>
  </section>

  <footer class="lib__foot"><a href="/" class="logo">Niv <i>travels</i></a><a href="${PATHS.about}">About me</a><a href="${PATHS.affiliates}">All travel resources</a></footer>
</main>
</body>
</html>`);
}

module.exports.renderLinkInBio = renderLinkInBio;
