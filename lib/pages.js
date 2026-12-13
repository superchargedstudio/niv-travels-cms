// Standalone pages: /about, /affiliates (travel resources) and /search. Content comes from content/about.json
// and content/affiliates.json; the templates follow the same rules as posts (server-rendered, one h1, SEO via head()).
const seo = require('./seo');
const { PATHS } = seo;
const { esc, safeUrl, inline, head, nav, footer, tools, externalLinks, iconLinks, V } = require('./render');

const CSS = ['styles.css', 'home.css', 'post.css', 'pages.css'];
const crumbs = (name, path) => seo.breadcrumbLd([['Home', seo.absUrl(PATHS.home)], [name, seo.absUrl(path)]]);
const shell = (page, s, bodyClass, main, extraScripts = '') => externalLinks(`${head(page, s, CSS)}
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
  const main = `<section class="pg-hero wrap" data-nav="light">
  <div class="pg-hero__text">
    <span class="kick">${esc(a.kick)}</span>
    <h1 class="display">${esc(a.h1)}</h1>
    <p class="pg-tagline">${esc(a.tagline)}</p>
    ${a.intro.map(p => `<p class="pg-lead">${inline(p)}</p>`).join('')}
  </div>
  ${a.photo?.src ? `<figure class="pg-portrait"><img src="${esc(a.photo.src)}" alt="${esc(a.photo.alt || '')}" fetchpriority="high"></figure>` : ''}
</section>

<section class="wrap" data-nav="light">
  <dl class="pg-facts">${a.facts.map(f => `<div><dt>${esc(f.k)}</dt><dd>${esc(f.v)}</dd></div>`).join('')}</dl>
</section>

<div class="wrap pg-body" data-nav="light">
  <article class="article pg-article">
    ${a.sections.map(x => `<h2>${esc(x.h)}</h2>${x.p.map(p => `<p>${inline(p)}</p>`).join('')}`).join('\n')}
    <h2>${esc(a.rules.h)}</h2>
    ${a.rules.items.map(r => `<blockquote class="quote"><p>${esc(r)}</p></blockquote>`).join('')}
    ${figure(a.photo2, 'pg-fig--wide')}
    <h2>${esc(a.rapid.h)}</h2>
    <dl class="pg-rapid">${a.rapid.items.map(r => `<div><dt>${esc(r.q)}</dt><dd>${inline(r.a)}</dd></div>`).join('')}</dl>
    <h2>${esc(a.contact.h)}</h2>
    <p>${inline(a.contact.p)}</p>
    <div class="pg-say">${iconLinks(s)}<a href="${PATHS.posts}" class="btn">Read the blog</a><a href="${PATHS.affiliates}" class="link-arrow">My travel resources</a></div>
  </article>
</div>`;
  return shell(page, s, 'page page--about', main);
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
    <span class="kick">${esc(d.kick)}</span>
    <h1 class="display">${esc(d.h1)}</h1>
    <p class="pg-lead">${inline(d.intro)}</p>
    <p class="pg-note">${esc(d.note)}</p>
    <nav class="pg-jump" aria-label="Jump to">${d.sections.map(x => `<a href="#${esc(x.id)}">${esc(x.h)}</a>`).join('')}</nav>
  </div>
  ${d.hero?.src ? `<figure class="pg-portrait pg-portrait--land"><img src="${esc(d.hero.src)}" alt="${esc(d.hero.alt || '')}" fetchpriority="high">${d.hero.caption ? `<figcaption>${esc(d.hero.caption)}</figcaption>` : ''}</figure>` : ''}
</section>

${d.sections.map((x, i) => `<section class="aff-sec wrap" id="${esc(x.id)}" data-nav="light">
  <div class="aff-sec__head">
    <span class="aff-sec__n">${String(i + 1).padStart(2, '0')}</span>
    <h2 class="display">${esc(x.h)}</h2>
    <p>${esc(x.intro)}</p>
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
