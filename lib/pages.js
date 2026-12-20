// Standalone pages: /about, /affiliates (travel resources) and /search. Content comes from content/about.json
// and content/affiliates.json; the templates follow the same rules as posts (server-rendered, one h1, SEO via head()).
const seo = require('./seo');
const { thumb } = require('./thumbs');
const { PATHS } = seo;
const { esc, safeUrl, inline, head, nav, footer, tools, externalLinks, iconLinks, latestPosts, gygCard, flightsCard, V } = require('./render');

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
</section>

${latestPosts(ctx)}`;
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
  const page = { title: `Search | ${s.siteName}`, description: 'Search every post and destination on Niv Travels.', canonical: seo.absUrl(PATHS.search), noindex: true };
  const main = `<section class="sec wrap index__head pg-search" data-nav="light">
  <div class="s-head"><div><span class="kick">Looking for something?</span><h1 class="display">Search the blog</h1></div></div>
  <form class="search__form search__form--page" action="${PATHS.search}" role="search"><input type="search" name="q" placeholder="Search places, food, tips…" aria-label="Search the blog" autocomplete="off"></form>
  <p class="search__hint">Type to search posts and destinations.</p>
  <ul class="search__results search__results--page"></ul>
</section>`;
  return shell(page, s, 'page page--search index', main);
}


// ---------- /destinations/<country> (SAMPLE: local preview only, not in the build or sitemap yet) ----------
// A "passport page" per country, built from what the Countries collection and the posts already hold:
// cover (name, photo, subheading, stories and cities) -> fun facts card (optional) -> the route (2+ cities with posts) -> start here (top picks)
// -> field notes (the write-up, when there is one) -> every story -> plan your trip (tools) -> next stop (other countries).
const { card, renderBlocks, outline, countryLabel } = require('./render');
const DEST_PATH = seo.PATHS.destination;
// A country page's "Things to do" and "Book a flight" (c.plan, set in the editor; filled on Save like post blocks).
// Things to do: the post Tours block's cards, 6 in a row on wide screens, 3 + 3 on medium, a sideways scroll on phones;
// 3 to 5 tours show as one row of 3, fewer hide the section. Book a flight: a clay band with the full-width boarding pass.
function planSections(c, theName) {
  const t = c.plan?.tours, f = c.plan?.flights;
  const tours = (t?.tours || []).filter(x => x && x.title && x.url);
  const n = tours.length >= 6 ? 6 : tours.length >= 3 ? 3 : 0;
  const cards = n ? (gygCard({ tours: tours.slice(0, n) }).match(/<div class="gyg__row">([\s\S]*)<\/div>\s*<\/div>\s*$/) || [])[1] || '' : '';
  const things = cards ? `<section class="dx-do" data-nav="light">
  <div class="dx-do__head">
    <div><span class="kick kick--lg">Things to do</span><h2 class="display">Experience ${esc(theName)}</h2></div>
    ${t.more?.href ? `<a class="gyg__more dx-do__all" href="${esc(safeUrl(t.more.href))}" target="_blank" rel="sponsored noopener">All ${esc(c.name)} tours</a>` : ''}
  </div>
  <div class="gyg gyg--grid gyg--scroll dx-do__tours" data-n="${n}"><div class="gyg__row">${cards}</div></div>
</section>` : '';
  const pass = f?.code ? flightsCard({ to: f.to || c.name, code: f.code, heading: 'Book a flight' }, 'dest') : '';
  const flight = pass ? `<section class="dx-fly" data-nav="dark">
  <div class="dx-fly__in">
    <div class="dx-fly__head"><span class="kick kick--lg">Ready for boarding</span><h2 class="display">Fly to ${esc(theName)}</h2></div>
    ${pass}
  </div>
</section>` : '';
  return things + (things && flight ? '\n' : '') + flight;
}

function renderDestination(ctx, id) {
  const s = ctx.settings, c = ctx.byId.countries[id];
  if (!c || id === 'worldwide') return null;
  const byDate = (a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt));
  const live = Object.values(ctx.posts).filter(p => p.status === 'published');
  const posts = live.filter(p => (p.countries || []).includes(id)).sort(byDate);
  const picks = (c.topPosts || []).map(slug => ctx.posts[slug]).filter(p => p && p.status === 'published');
  // Top picks: the posts starred in the CMS (up to 3). With none starred, the newest stories stand in.
  const top = (picks.length ? picks : posts).slice(0, 3);
  // The stamp on the photo: the Stamp label field, or the country name. Long names wrap onto two lines.
  const stampLines = (() => {
    const t = String(c.stampLabel || c.name).trim().toUpperCase(), w = t.split(/\s+/);
    if (w.length < 2 || t.length <= 9) return [t];
    let best = [t, ''], diff = Infinity;
    for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), d = Math.abs(a.length - b.length); if (d < diff) { diff = d; best = [a, b]; } }
    return best;
  })();
  const stampSize = Math.min(40, Math.floor(100 / (Math.max(...stampLines.map(l => l.length)) * 0.42)));
  // The route: every city of this country that a post is tagged with, in the order first written about.
  // A stop links to the post most about that place: fewest countries, then fewest cities, then newest.
  const cities = [];
  for (const p of [...posts].reverse()) for (const cid of p.cities || []) {
    const city = ctx.byId.cities?.[cid]; if (!city || !(city.countries || []).includes(id)) continue;
    let x = cities.find(y => y.id === cid); if (!x) cities.push(x = { id: cid, name: city.name, posts: [] }); x.posts.push(p);
  }
  const focus = p => [(p.countries || []).length, (p.cities || []).length, -Date.parse(p.publishedAt || 0)];
  const byFocus = (a, b) => { const x = focus(a), y = focus(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
  for (const x of cities) x.link = [...x.posts].sort(byFocus)[0];
  // Fun facts ("Know before you go"): optional, hidden when empty. code: the short country code on the card.
  const facts = (c.facts || []).filter(f => f && f.label && f.value).slice(0, 8);
  const code = c.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
  const url = seo.absUrl(DEST_PATH(id));
  // Title: the year is the build year, so it moves on with every publish. Description: the subheading, the number of
  // guides and the 3 cities with the most stories ("including Lima, Cusco and Arequipa").
  const topCities = [...cities].sort((a, b) => b.posts.length - a.posts.length).slice(0, 3).map(x => x.name);
  const andList = a => a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0] || '';
  const sub = String(c.subheading || '').trim().replace(/[.!?]$/, '');
  const theName = /^(United |Netherlands|Philippines|Czech Republic|Maldives|Bahamas)/.test(c.name) ? `the ${c.name}` : c.name;
  // Fewer cities when the line would run past ~158 characters (where Google cuts descriptions off)
  const describe = n => [sub && `${sub}.`, posts.length && `${posts.length} travel ${posts.length > 1 ? 'posts' : 'post'} featuring ${theName}${n ? `, including ${andList(topCities.slice(0, n))}` : ''}.`].filter(Boolean).join(' ');
  let fit = topCities.length; while (fit > 0 && describe(fit).length > 158) fit--;
  const title = `Explore ${theName}: Travel Guides, Facts, & Tips ${new Date().getFullYear()}`;
  const description = describe(fit) || `Travel guides, facts and tips for ${theName}.`;
  const page = {
    title, description, canonical: url, image: seo.absUrl(c.image?.src || s.seo?.defaultImage), imageAlt: c.image?.alt,
    ld: { '@context': 'https://schema.org', '@graph': [
      { '@type': 'CollectionPage', '@id': `${url}#page`, url, name: title, description, about: { '@type': 'Country', name: c.name },
        mainEntity: { '@type': 'ItemList', itemListElement: posts.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: seo.postUrl(p), name: seo.postTitle(p) })) } },
      seo.breadcrumbLd([['Home', seo.absUrl(PATHS.home)], ['Destinations', seo.absUrl('/destinations')], [c.name, url]])
    ] }
  };
  const { toc, ids } = outline(c.content || []);
  const others = Object.values(ctx.byId.countries).filter(x => x.id !== id && x.id !== 'worldwide')
    .map(x => ({ ...x, n: live.filter(p => (p.countries || []).includes(x.id)).length })).filter(x => x.n).sort((a, b) => a.name.localeCompare(b.name));
  const tilt = i => [-6, 4, -2, 7, -4, 3, -8, 5][i % 8];
  const img = p => p.cardImage || p.hero?.src;

  // The name is set as big as fits: League Gothic capitals average about 0.37em wide, so the longest word
  // (names wrap between words) is roughly 0.38em per letter. CSS caps the size at the column width divided by this.
  const nameEms = (Math.max(...c.name.split(/\s+/).map(w => w.length)) * 0.38).toFixed(2);
  const main = `<section class="dx-cover wrap" data-nav="light">
  <div class="dx-cover__grid">
    <div class="dx-cover__text">
      <nav class="dx-crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>/</span><a href="/destinations">Destinations</a><span>/</span><b>${esc(c.name)}</b></nav>
      <span class="kick">Destination guide</span>
      <h1 class="display dx-name" style="--w:${nameEms}">${esc(c.name)}</h1>
      ${c.subheading ? `<p class="dx-sub">${esc(c.subheading)}</p>` : ''}
    </div>
    ${c.image?.src ? `<figure class="dx-print"><img src="${esc(c.image.src)}" alt="${esc(c.image.alt || '')}" fetchpriority="high">
      <svg class="dx-stamp" viewBox="0 0 200 200" aria-hidden="true"><defs><path id="dx-ring" d="M100,100 m-72,0 a72,72 0 1,1 144,0 a72,72 0 1,1 -144,0"/></defs><circle cx="100" cy="100" r="94"/><circle cx="100" cy="100" r="58"/><text><textPath href="#dx-ring" startOffset="0">NIV TRAVELS · VISITED · NIV TRAVELS · VISITED ·</textPath></text><text class="dx-stamp__c" x="100" y="${100 + stampSize * 0.36 - (stampLines.length - 1) * stampSize * 0.48}" text-anchor="middle" style="font-size:${stampSize}px">${stampLines.map((l, i) => `<tspan x="100"${i ? ` dy="${stampSize * 0.96}"` : ''}>${esc(l)}</tspan>`).join('')}</text></svg>
    </figure>` : ''}
  </div>
</section>

${cities.length > 1 ? `<section class="dx-route wrap" data-nav="light" aria-label="Cities on this page">
  <span class="kick kick--lg">The route</span>
  <ol class="dx-stops dx-stops--n${Math.min(cities.length, 6)}">${cities.map((x, i) => `<li><a href="${PATHS.post(esc(x.link.slug))}"><span class="dx-dot"></span><b>${esc(x.name)}</b><small>${x.posts.length} ${x.posts.length > 1 ? 'stories' : 'story'}</small></a></li>`).join('')}</ol>
</section>` : ''}

${facts.length ? `<section class="dx-fun wrap" data-nav="light">
  <div class="dx-card">
    <div class="dx-card__head">
      <h2 class="display">Know before <em>you go</em></h2>
      <div class="dx-card__top"><span><b>Arrival card</b> · ${esc(c.name)}</span><span class="dx-card__code">${esc(code)}</span></div>
    </div>
    <ul class="dx-card__grid dx-card__grid--n${facts.length}">${facts.map((f, i) => `<li class="dx-tile" style="--i:${i}"><span class="dx-tile__k">${esc(f.label)}</span><b class="dx-tile__v">${esc(f.value)}</b></li>`).join('')}</ul>
  </div>
</section>` : ''}

${top.length ? `<section class="dx-start wrap" data-nav="light">
  <div class="s-head"><div><span class="kick kick--lg">Start here</span><h2 class="display">My top picks</h2></div></div>
  <ol class="dx-picks dx-picks--n${top.length}">${top.map((p, i) => `<li class="dx-pick"><div class="dx-pick__in">
    ${img(p) ? `<span class="dx-pick__img"><img src="${esc(img(p))}" alt="" loading="lazy"></span>` : ''}
    <span class="dx-pick__body"><h3><a class="post__link" href="${PATHS.post(esc(p.slug))}">${esc(p.header || p.title)}</a></h3>${p.intro && (top.length < 3 || i === 0) ? `<p>${esc(p.intro)}</p>` : ''}</span>
  </div></li>`).join('')}</ol>
</section>` : ''}

${(c.content || []).length ? `<section class="dx-notes wrap" data-nav="light">
  <div class="dx-notes__side">
    <span class="kick kick--lg">Field notes</span>
    ${toc.length ? `<ol>${toc.map(t => `<li><a href="#${t.id}">${esc(t.label)}</a></li>`).join('')}</ol>` : ''}
  </div>
  <article class="article dx-notes__body">${renderBlocks(c.content, ids)}</article>
</section>` : ''}

${posts.length > top.length ? `<section class="dx-all wrap" data-nav="light">
  <div class="s-head"><div><span class="kick kick--lg">Every story</span><h2 class="display">All about ${esc(c.name)}</h2></div><span class="dx-count">${posts.length}</span></div>
  <div class="posts">${posts.map((p, i) => card(p, ctx, i % 3)).join('')}</div>
</section>` : ''}

${planSections(c, theName)}

${others.length ? `<section class="dx-next wrap" data-nav="light">
  <div class="s-head"><div><span class="kick kick--lg">Next stop</span><h2 class="display">More destinations</h2></div></div>
  <ul class="dx-stamps">${others.map((x, i) => `<li style="--r:${tilt(i)}deg"><a class="dx-st${i % 3 === 1 ? ' dx-st--clay' : ''}" href="${DEST_PATH(esc(x.id))}"><small>Entry</small><b>${esc(x.name)}</b><small>${x.n} ${x.n > 1 ? 'stories' : 'story'}</small></a></li>`).join('')}</ul>
</section>` : ''}

${tools(ctx.tools, s)}`;
  return shell(page, s, 'page page--dest', main, '', [...CSS, 'destinations.css']);
}

// /destinations: every country with published stories as a postcard (photo front, written back with up to 3
// stories and an "Explore" button). Countries with the most stories come first; the jump bar is A to Z.
const DESTINATIONS_PATH = seo.PATHS.destinations;
function renderDestinations(ctx) {
  const s = ctx.settings;
  const byDate = (a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt));
  const live = Object.values(ctx.posts).filter(p => p.status === 'published').sort(byDate);
  const list = Object.values(ctx.byId.countries).filter(c => c.id !== 'worldwide').map(c => {
    const posts = live.filter(p => (p.countries || []).includes(c.id));
    const picks = (c.topPosts || []).map(slug => ctx.posts[slug]).filter(p => p && p.status === 'published');
    // starred top picks first, topped up with the newest stories
    return { c, n: posts.length, top: [...new Set([...picks, ...posts])].slice(0, 3) };
  }).filter(x => x.n).sort((a, b) => b.n - a.n || a.c.name.localeCompare(b.c.name));
  // The line above a story's title: its city in this country, else its post type.
  const where = (p, id) => (p.cities || []).map(cid => ctx.byId.cities?.[cid]).find(x => x && (x.countries || []).includes(id))?.name
    || ctx.byId.categories?.[p.category]?.name || '';
  const img = p => p.cardImage || p.hero?.src;
  const url = seo.absUrl(DESTINATIONS_PATH);
  const title = 'Destinations: Country Guides, Stories & Tips | Niv Travels';
  const description = 'Postcards from every country on Niv Travels: where to stay, what to eat, the cities worth your time, and the stories behind each trip.';
  const page = {
    title, description, canonical: url, image: seo.absUrl(s.seo?.defaultImage),
    ld: { '@context': 'https://schema.org', '@graph': [
      { '@type': 'CollectionPage', '@id': `${url}#page`, url, name: title, description,
        mainEntity: { '@type': 'ItemList', itemListElement: list.map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: seo.absUrl(DEST_PATH(x.c.id)), name: x.c.name })) } },
      seo.breadcrumbLd([['Home', seo.absUrl(seo.PATHS.home)], ['Destinations', url]])
    ] }
  };
  const total = new Set(list.flatMap(x => live.filter(p => (p.countries || []).includes(x.c.id)).map(p => p.slug))).size;
  const card = ({ c, n, top }, i) => `<li class="dl-item" id="${esc(c.id)}">
    <article class="dl-card${i % 2 ? ' dl-card--flip' : ''}" style="--r:${[-0.6, 0.5, -0.3, 0.7][i % 4]}deg">
      <a class="dl-front" href="${DEST_PATH(esc(c.id))}" tabindex="-1" aria-hidden="true">${c.image?.src ? `<img src="${esc(c.image.src)}" alt="" loading="${i < 2 ? 'eager' : 'lazy'}" decoding="async"${i === 0 ? ' fetchpriority="high"' : ''}>` : ''}<span class="display">${esc(c.name)}</span></a>
      <div class="dl-back">
        ${top[0] && img(top[0]) ? `<span class="dl-stamp"><img src="${esc(img(top[0]))}" alt="" loading="lazy"></span>` : ''}
        <span class="dl-postmark">NIV TRAVELS<br>${n} ${n > 1 ? 'STORIES' : 'STORY'}</span>
        <span class="dl-hand">Greetings from</span>
        <h2 class="display dl-name"><a href="${DEST_PATH(esc(c.id))}">${esc(c.name)}</a></h2>
        ${c.subheading ? `<p class="dl-sub">${esc(c.subheading)}</p>` : ''}
        <ul class="dl-addr">${top.map(p => `<li><div class="dl-row">${img(p) ? `<img src="${esc(img(p))}" alt="" loading="lazy">` : '<span></span>'}<span><small>${esc(where(p, c.id))}</small><b><a class="post__link" href="${PATHS.post(esc(p.slug))}">${esc(p.header || p.title)}</a></b></span><span class="dl-arr" aria-hidden="true">→</span></div></li>`).join('')}</ul>
        <a class="btn btn--ink dl-cta" href="${DEST_PATH(esc(c.id))}">Explore ${esc(c.name)}</a>
      </div>
    </article>
  </li>`;
  const main = `<section class="dl-hero wrap" data-nav="light">
  <nav class="dx-crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>/</span><b>Destinations</b></nav>
  <span class="kick">Postcards from the road</span>
  <h1 class="display dl-title">Destinations</h1>
  <p class="dl-intro">${list.length} countries, ${total} stories. Pick a postcard and start planning.</p>
  <ul class="dl-jump">${[...list].sort((a, b) => a.c.name.localeCompare(b.c.name)).map(x => `<li><a href="#${esc(x.c.id)}">${esc(x.c.name)}<small>${x.n}</small></a></li>`).join('')}</ul>
</section>

<section class="dl-wall" data-nav="dark">
  <ol class="dl-list wrap">${list.map(card).join('')}</ol>
</section>

${tools(ctx.tools, s)}`;
  return shell(page, s, 'page page--dest page--dests', main, '', [...CSS, 'destinations.css']);
}

// Every destination page with its lastmod (its newest published post): /destinations, then each country but Worldwide.
// Used by build.js (pages to write) and the sitemap, so the two always match.
function destinationPages(ctx) {
  const live = Object.values(ctx.posts).filter(p => p.status === 'published');
  const newest = list => list.map(p => p.updatedAt || p.publishedAt).sort().pop();
  return [[DESTINATIONS_PATH, newest(live), null], ...Object.values(ctx.byId.countries).filter(c => c.id !== 'worldwide')
    .map(c => [DEST_PATH(c.id), newest(live.filter(p => (p.countries || []).includes(c.id))), c.id])];
}

module.exports = { renderAbout, renderAffiliates, renderSearch, renderDestination, renderDestinations, destinationPages, DEST_PATH, DESTINATIONS_PATH };

// ---------- /linkinbio ----------
// The page behind the link in Niv's social bios: phone-first, one column, big tap targets. Not linked from the
// site, but public: indexable and in the sitemap. Featured posts show only once they are published here; the newest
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
  const page = { title: d.seo.title, description: d.seo.description, canonical: seo.absUrl(PATHS.linkinbio), image: seo.absUrl(d.avatar?.src || s.seo?.defaultImage) };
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

  <a class="lib-cta" href="${PATHS.home}">Explore the full blog</a>

  <section class="lib__sec">
    <h2 class="lib__h">Plan your trip</h2>
    <ul class="lib-trip">${d.resources.filter(r => tools[r.tool]).map(r => { const t = tools[r.tool]; return `<li><a class="trip" href="${esc(safeUrl(t.url))}" target="_blank" rel="sponsored noopener"><span class="trip__do">${esc(r.label)}</span><span class="trip__name">${esc(t.name)}</span>${t.tag ? `<span class="trip__tag">${esc(t.tag)}</span>` : ''}<span class="trip__go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"><path d="M6 18 18 6M8.5 6H18v9.5"/></svg></span></a></li>`; }).join('')}</ul>
    <p class="lib__note">Booking through these links earns me a small commission at no extra cost to you. Thank you for keeping the blog going!</p>
  </section>

  <footer class="lib__foot"><a href="/" class="logo">Niv <i>travels</i></a><a href="${PATHS.about}">About me</a><a href="${PATHS.affiliates}">All travel resources</a></footer>
</main>
</body>
</html>`);
}

module.exports.renderLinkInBio = renderLinkInBio;
