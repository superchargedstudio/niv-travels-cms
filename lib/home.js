// The homepage (the home-4 design), rendered on the server. Posts, tools and socials come from the CMS;
// the hand-picked sections (departures board, country postcard, cities, travel hack, Instagram) come from
// content/home.json. public/home-page.js only animates what is already here.
const seo = require('./seo');
const { PATHS } = seo;
const { esc, safeUrl, inline, head, tools, footer, socials, V } = require('./render');

const pad = n => String(n).padStart(2, '0');
// Board rows show their first destination in the HTML; the script flips through the rest.
const flaps = (word, w) => word.padEnd(w).slice(0, w).split('').map(c => `<i>${esc(c.trim())}</i>`).join('');
const STATUS = { boarding: 'Boarding', reading: 'Now reading', final: 'Final call' };

function renderHome(posts, ctx, home) {
  const s = ctx.settings, w = s.seo?.home || {};
  const author = ctx.byId.authors.niv || Object.values(ctx.byId.authors)[0] || {};
  const catOf = p => ctx.byId.categories[p.category]?.name || '';
  const placeOf = p => p.city || (p.countries || []).map(c => ctx.byId.countries[c]?.name).filter(Boolean).join(', ');
  const countryOf = p => (p.countries || []).map(c => ctx.byId.countries[c]?.name).filter(Boolean).join(', ');

  // Latest story: the post named in home.json (with its short headline) if it is published, else the newest post.
  const f = home.feature || {};
  const lead = posts.find(p => p.slug === f.slug) || posts[0];
  const short = lead && lead.slug === f.slug && f.headline;

  const page = {
    title: w.title || s.siteName, description: w.description, canonical: seo.absUrl(PATHS.home),
    image: seo.absUrl(s.seo?.defaultImage), ld: seo.homeLd(author, s)
  };
  const board = home.board || [];

  return `${head(page, s, ['styles.css', 'home.css', 'home-page.css'])}
</head>
<body>

<header class="nav">
  <a href="/" class="logo">Niv <i>travels</i></a>
  <ul class="nav__links">
    <li><a href="${PATHS.posts}">All posts</a></li>
    <li><a href="#cities">Destinations</a></li>
    <li><a href="#about">About</a></li>
    <li><a href="#tools">Travel resources</a></li>
  </ul>
  <div class="nav__right">
    <button class="icon-btn" aria-label="Search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button>
    <a href="#tools" class="btn btn--sm">Travel tools</a>
  </div>
</header>

<section class="hero" id="hero" data-nav="clear">
  <div class="hero__stage">
    <div class="hero__open" id="open"><img src="${esc(home.hero.open.src)}" alt="${esc(home.hero.open.alt)}" fetchpriority="high"></div>

    <div class="hero__word">
      <h1 class="hero__h1"><span class="serif-i hero__pre">Inspiring you to travel</span> <span class="display hero__big">A bit more</span> <span class="serif-i hero__post">than last year.</span></h1>
    </div>

    ${home.hero.flies.map(x => `<img class="fly ${x.layer}" style="${esc(x.style)}" src="${esc(x.src)}" alt="${esc(x.alt)}" loading="lazy" decoding="async">`).join('\n    ')}

    <div class="hero__final" id="final">${lead?.hero?.src ? `<img src="${esc(lead.hero.src)}" alt="${esc(lead.hero.alt || '')}" loading="lazy" decoding="async">` : ''}</div>

    ${lead ? `<div class="hero__feature${short ? '' : ' hero__feature--long'}" id="feature">
      <span class="kick">Latest story${catOf(lead) ? ` · ${esc(catOf(lead))}` : ''}</span>
      <h2 class="display">${short ? inline(short) : esc(lead.header || lead.title)}</h2>
      <div class="metabar">
        ${lead.name && short ? `<div>${esc(String(f.label || lead.name))}</div>` : ''}
        ${lead.city ? `<div><span>${esc(lead.city)}</span></div>` : ''}
        ${countryOf(lead) ? `<div><span>${esc(countryOf(lead))}</span></div>` : ''}
        <a href="${PATHS.post(esc(lead.slug))}">Read the story</a>
      </div>
    </div>` : ''}

    <p class="hero__corner hero__corner--l">${esc(home.hero.intro)}</p>
    <p class="hero__corner hero__corner--r">Scroll <i></i></p>
  </div>
</section>

<section class="sec wrap me" id="about" data-nav="light">
  <div class="me__grid">
    <figure class="me__pic rv"><img id="avatar" src="${esc(home.about.avatar)}" alt="${esc(home.about.avatarAlt)}" loading="lazy" decoding="async"></figure>
    <div class="rv" data-d="1">
      <blockquote class="me__quote">${inline(home.about.quote)}</blockquote>
      ${socials(s)}
    </div>
  </div>
</section>

<section class="gate" id="gate" data-nav="light">
  <div class="board rv">
    <div class="board__head">
      <h2 class="display">Where to <em>next?</em></h2>
      <div class="board__top"><span><b>Departures</b> · Guides from the road</span><span class="clock" id="clock"></span></div>
    </div>
    <div class="board__body">
      <div class="board__rows">
        <div class="brow head"><span>Destination</span><span>Country</span><span>Guide</span><span>Status</span></div>
        <div id="rows">${board.slice(0, 6).map((d, r) => `<a class="brow${r === 0 ? ' on' : ''}" href="${esc(safeUrl(d.url || '#'))}">
          <span class="flaps d">${flaps(d.city, 9)}</span><span class="flaps cty">${flaps(d.country, 10)}</span>
          <span class="guide">${esc(d.guide)}</span><span class="status ${esc(d.status)}">${STATUS[d.status] || ''}</span></a>`).join('')}</div>
      </div>
      <div class="gate__pic" id="pic">${board[0] ? `<img src="${esc(board[0].img)}" alt="${esc(board[0].city[0] + board[0].city.slice(1).toLowerCase())}" data-src="${esc(board[0].img)}" loading="lazy" decoding="async"><div class="gate__cap"><b>${esc(board[0].city)}</b><span>${esc(board[0].guide)} · ${esc(board[0].country[0] + board[0].country.slice(1).toLowerCase())}</span></div>` : ''}</div>
    </div>
  </div>
  <script type="application/json" id="board-data">${JSON.stringify(board).replace(/</g, '\\u003c')}</script>
</section>

<section class="sec wrap" id="fresh" data-nav="light">
  <div class="s-head">
    <h2 class="display">Fresh off the road</h2>
    <a href="${PATHS.posts}" class="link-arrow">View all blog posts</a>
  </div>
  <div class="posts">${posts.slice(0, 6).map((p, i) => `
    <a class="post${i === 0 ? ' post--lead' : ''}" href="${PATHS.post(esc(p.slug))}">
      <div class="post__img">${p.cardImage || p.hero?.src ? `<img src="${esc(p.cardImage || p.hero.src)}" alt="" loading="lazy" decoding="async">` : ''}</div>
      <div class="post__body">
        <div class="post__meta"><span>${esc(catOf(p))}</span><span>${esc(placeOf(p))}</span></div>
        <h3>${esc(p.header || p.title)}</h3>
        ${p.intro ? `<p>${esc(p.intro)}</p>` : ''}
      </div>
      <span class="post__n">${pad(i + 1)}</span>
    </a>`).join('')}</div>
</section>

${home.highlight ? (h => `<section class="card-wrap" data-nav="dark" id="vn"><span class="kick">Country highlight</span>
  <div class="postcard rv">
    <div class="postcard__img"><img src="${esc(h.hero)}" alt="${esc(h.heroAlt)}" loading="lazy" decoding="async"><h2 class="display">${esc(h.country)}</h2></div>
    <div class="postcard__back">
      ${h.guides?.[0] ? `<span class="stamp"><img src="${esc(h.guides[0].img)}" alt="" loading="lazy"></span>` : ''}
      <span class="postmark">${h.postmark}</span>
      <span class="hand">${esc(h.greeting)}</span>
      <p>${esc(h.text)}</p>
      <ul class="addr">${(h.guides || []).map(g => `<li><a href="${esc(safeUrl(g.url || '#'))}" data-img="${esc(g.img)}"><img class="addr__dot" src="${esc(g.img)}" alt="" loading="lazy"><div><b>${esc(g.city)}</b><small>${esc(g.title)}</small></div><span class="addr__arr">→</span></a></li>`).join('')}</ul>
      <a href="${esc(safeUrl(h.url || '#'))}" class="btn btn--ink" style="align-self:start">${esc(h.cta)}</a>
    </div>
  </div>
</section>`)(home.highlight) : ''}

<section class="sec wrap" id="cities" data-nav="light">
  <div class="s-head">
    <div><span class="kick">Destinations</span><h2 class="display">Cities worth the flight</h2></div>
  </div>
  <div class="cities">${(home.cities || []).map(g => `
    <div class="ccol">
      <h3>${esc(g.title)}</h3>
      <p>${esc(g.note)}</p>
      <ul>${g.list.map(c => `
        <li><a class="crow" href="${esc(safeUrl(c.url || '#'))}" data-img="${esc(c.img)}">
          <img class="crow__dot" src="${esc(c.img)}" alt="" loading="lazy">
          <span class="crow__name">${esc(c.city)}</span>
          <span class="crow__cty">${esc(c.country)}</span>
          <span class="crow__arr">→</span>
        </a></li>`).join('')}</ul>
    </div>`).join('')}</div>
  <div class="peek" aria-hidden="true"><img alt=""></div>
</section>

${home.hack ? `<section class="hack" data-nav="light" id="hack"><div class="hack__img"><img src="${esc(home.hack.img)}" alt="${esc(home.hack.imgAlt)}" loading="lazy" decoding="async"></div>
  <div class="hack__body"><span class="kick">Featured travel hack</span><h2 class="display">${esc(home.hack.title)}</h2>
  <p>${esc(home.hack.text)}</p><a href="${esc(safeUrl(home.hack.url || '#'))}" class="btn btn--ink">${esc(home.hack.cta)}</a></div></section>` : ''}

<section class="sec wrap" data-nav="light">
  <div class="s-head">
    <div><span class="kick">Photo diary</span><h2 class="display">Follow along <span class="hand">on Instagram</span></h2></div>
    <a href="https://www.instagram.com/nivtravels" class="link-arrow" target="_blank" rel="noopener">@nivtravels</a>
  </div>
  <div class="grams">${(home.gram || []).map(g => `
    <a class="g" href="https://www.instagram.com/nivtravels" target="_blank" rel="noopener">
      <img src="${esc(g.img)}" alt="${esc(g.caption)}" loading="lazy" decoding="async"><span class="g__cap">${esc(g.caption)}</span>
    </a>`).join('')}</div>
</section>

${tools(ctx.tools, s)}
${footer(s)}
<script src="/assets/home-page.js?v=${V}"></script>
<script src="/assets/site.js?v=${V}"></script>
</body>
</html>`;
}

module.exports = { renderHome };
