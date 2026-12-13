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

// Every piece of text in a post, for reading time and search.
function textOf(v) {
  if (typeof v === 'string') return v + ' ';
  if (Array.isArray(v)) return v.map(textOf).join('');
  if (v && typeof v === 'object') return Object.entries(v).filter(([k]) => !['src', 'url', 'href', 'link', 'html', 'type', 'level', 'label'].includes(k)).map(([, x]) => textOf(x)).join('');
  return '';
}
const readingTime = post => Math.max(1, Math.round(textOf([post.intro, post.body, post.signoff]).split(/\s+/).filter(Boolean).length / 220));

// Headings get stable ids; h2s make the contents list.
function outline(body = []) {
  const used = new Set(), toc = [], ids = new Map();
  body.forEach((b, i) => {
    if (b.type !== 'heading' || !b.text) return;
    let id = slugify(b.text) || 'section', n = 2;
    while (used.has(id)) id = `${slugify(b.text)}-${n++}`;
    used.add(id); ids.set(i, id);
    if ((b.level || 'h2') === 'h2') toc.push({ id, label: b.tocLabel || plain(b.text) });
  });
  return { toc, ids };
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

// GetYourGuide widgets in embeds need GetYourGuide's loader script, which Webflow added to every page.
// Load it once, only on pages that have a widget, with the partner ID taken from the widget code.
function gygScript(body = []) {
  const html = body.filter(b => b.type === 'embed' && b.html).map(b => b.html).join('\n');
  if (!/data-gyg-(widget|href)/.test(html) || /widget\.getyourguide\.com\/dist\//.test(html)) return '';
  const id = (html.match(/data-gyg-partner-id="([A-Z0-9]+)"/i) || [])[1];
  return `<script async defer src="https://widget.getyourguide.com/dist/pa.umd.production.min.js"${id ? ` data-gyg-partner-id="${id}"` : ''}></script>`;
}

// Heading level of the nearest heading above each block (2 when there is none), so blocks with their own
// headers (price tiers, bookable links) can sit one level below it, like numbered items do.
function headingAbove(body = []) {
  const out = []; let last = 1;
  body.forEach((b, i) => { out[i] = last; if (b.type === 'heading' && b.text) last = +String(b.level || 'h2').slice(1) || 2; });
  return out;
}

function renderBlocks(body = [], ids) {
  const items = numberItems(body), above = headingAbove(body);
  const lv = n => `h${Math.min(Math.max(n, 2), 6)}`;
  // Price tiers and bookable links share one format (the original bookable-links rows): an optional header, then rows. The header sits one heading
  // level below the heading above, card names one below that. With links on, a card with a URL links out with the arrow.
  const cards = (b, i, list, links, extra) => {
    list = list.filter(t => t.title || t.text); if (!b.name && !extra && !list.length) return '';
    const head = lv(above[i] + 1), nameTag = lv(above[i] + (b.name ? 2 : 1));
    const card = t => {
      const name = `<div class="tour__t">${t.title ? `<${nameTag}>${esc(t.title)}</${nameTag}>` : ''}${t.pick ? '<span class="fav">NIV\'S PICK</span>' : ''}</div>`, why = t.text ? `<p>${inline(t.text)}</p>` : '';
      // Linked rows: "best for" on the left, orange name, circled arrow. Plain rows: the "best for" line sits between the name and the text.
      return links && t.url
        ? `<li><a class="tour tour--link" href="${esc(safeUrl(t.url))}" target="_blank" rel="sponsored noopener"><span class="for">${esc(t.sub || '')}</span><div>${name}${why}</div><span class="arr" aria-hidden="true">→</span></a></li>`
        : `<li><div class="tour tour--plain"><div>${name}${t.sub ? `<span class="for">${esc(t.sub)}</span>` : ''}${why}</div></div></li>`;
    };
    const hasHead = b.name || extra;
    return `<div class="tours-b">${hasHead ? `<div class="tours__head">${b.name ? `<${head}>${esc(b.name)}</${head}>` : '<span></span>'}${extra}</div>` : ''}${list.length ? `<ul class="tours">${list.map(card).join('')}</ul>` : ''}</div>`;
  };
  const fig = (im, wide) => im && im.src ? `<figure class="fig${wide ? ' fig--wide' : ''} rv">${im.link ? `<a href="${esc(safeUrl(im.link))}"${/^https?:/i.test(im.link) ? ' target="_blank" rel="noopener"' : ''}>` : ''}<img src="${esc(im.src)}" alt="${esc(im.alt)}" loading="lazy">${im.link ? '</a>' : ''}${im.caption ? `<figcaption>${esc(im.caption)}</figcaption>` : ''}</figure>` : '';
  return body.map((b, i) => {
    switch (b.type) {
      case 'heading': { if (!b.text) return ''; const l = /^h[2-6]$/.test(b.level) ? b.level : 'h2'; return `<${l} id="${ids.get(i)}">${inline(b.text)}</${l}>`; }
      case 'paragraph': return b.text ? `<p>${inline(b.text)}</p>` : '';
      case 'quote': return b.text ? `<blockquote class="quote"><p>${inline(b.text)}</p></blockquote>` : '';
      case 'list': { const t = b.ordered ? 'ol' : 'ul', items = (b.items || []).filter(x => x.text); return items.length ? `<${t}>${items.map(x => `<li>${inline(x.text)}</li>`).join('')}</${t}>` : ''; }
      case 'image': return fig(b, true);
      case 'imagePair': { const l = fig(b.left), r = fig(b.right); return l && r ? `<div class="fig-pair">${l}${r.replace('class="fig rv"', 'class="fig rv" data-d="1"')}</div>` : l + r; }
      case 'video': { const src = videoSrc(b.url); return src ? `<figure class="fig video rv"><div class="video__frame"><iframe src="${esc(src)}" title="${esc(b.caption || 'Video')}" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>` : ''; }
      // Custom code is output as written, the same way Webflow's HTML embed works. Only editors can add it.
      // GetYourGuide and Skyscanner widgets sit in a Pro-tip-style card
      case 'embed': return b.html && b.html.trim() ? `<div class="embed${/data-gyg-|data-skyscanner-widget/.test(b.html) ? ' embed--card' : ''}${/data-gyg-/.test(b.html) ? ' embed--gyg' : ''}">${b.html}</div>` : '';
      case 'tip': return b.text ? `<p class="tip">${b.label ? `<b>${esc(b.label)}</b>` : ''}${inline(b.text)}</p>` : '';
      case 'tours': return cards({ ...b, name: '' }, i, (b.items || []).map(x => ({ title: x.title, sub: x.for, text: x.text, url: x.url, pick: x.pick })), b.links !== false, '');
      case 'dish': { const it = items.get(i); if (!it) return ''; const t = `h${it.level}`; return `<div class="dish"><span class="n">${pad(it.n)}</span>${b.name ? `<${t}>${esc(b.name)}</${t}>` : ''}${b.text ? `<p>${inline(b.text)}</p>` : ''}</div>`; }
      case 'tier': return cards({ ...b, name: '' }, i, (b.spots || []).map(x => ({ title: x.name, sub: x.area, text: x.text, url: x.url, pick: x.pick })), b.links === true, '');
      case 'faq': { const qs = (b.items || []).filter(q => q.q); return qs.length ? `<div class="faq">${qs.map((q, n) => `<details${n === 0 ? ' open' : ''}><summary>${esc(q.q)}</summary>${q.a ? `<p>${inline(q.a)}</p>` : ''}</details>`).join('')}</div>` : ''; }
      default: return '';
    }
  }).join('\n');
}

// ---------- shared chrome ----------
const nav = () => `<header class="nav">
  <a href="/" class="logo">Niv <i>travels</i></a>
  <ul class="nav__links"><li><a href="${PATHS.posts}">All posts</a></li><li><a href="${PATHS.posts}">Destinations</a></li><li><a href="${PATHS.posts}">About</a></li><li><a href="#tools">Travel resources</a></li></ul>
  <div class="nav__right"><button class="icon-btn" aria-label="Search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button><a href="#tools" class="btn btn--sm">Travel tools</a></div>
</header>`;

const socials = s => `<ul class="socials">${(s.socials || []).map(x => `<li><a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${esc(x.name)}</a></li>`).join('')}</ul>`;

const tools = (list, s) => `<section class="sec wrap tl" id="tools" data-nav="dark">
  <div class="s-head"><div><span class="kick">Plan your next trip</span><h2 class="display">The tools I actually use</h2></div><p>${esc(s.toolsNote)}</p></div>
  <div class="tools">${list.map((t, i) => `<a class="tool" href="${esc(safeUrl(t.url))}" target="_blank" rel="sponsored noopener"><span class="tool__k">${esc(t.kind)}</span><h3>${esc(t.name)}</h3><p>${esc(t.text)}</p><span class="tool__c">${esc(t.cta)}</span></a>`).join('')}</div>
</section>`;

const footer = s => `<footer class="foot" data-nav="dark">
  <div class="foot__cols">
    <p class="foot__blurb">Inspiring you to travel a bit more than last year.</p>
    <div><p class="label">Read</p><ul><li><a href="${PATHS.posts}">All posts</a></li><li><a href="${PATHS.posts}">Destinations</a></li><li><a href="${PATHS.posts}">Travel hacks</a></li><li><a href="#tools">Travel resources</a></li></ul></div>
    <div><p class="label">Niv</p><ul><li><a href="/">About me</a></li><li><a href="https://www.nomadwildheart.com/">Nomad Wildheart</a></li></ul></div>
    <div><p class="label">Follow</p><ul>${(s.socials || []).map(x => `<li><a href="${esc(safeUrl(x.url))}">${esc(x.name)}</a></li>`).join('')}</ul></div>
  </div>
  <div class="foot__mark">Niv travels</div>
  <div class="foot__base"><span>© ${new Date().getFullYear()} ${esc(s.siteName)}</span><span>Some links are affiliate links. They keep the blog running.</span></div>
</footer>`;

// Every page's <head> goes through here, and every SEO tag comes from seo.headTags (lib/seo.js).
const head = (page, s, css = ['styles.css', 'home.css', 'post.css']) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${seo.headTags(page, s)}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=League+Gothic&family=Shadows+Into+Light&family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@500;600&display=swap" rel="stylesheet">
${css.map(f => `<link rel="stylesheet" href="/assets/${f}?v=${V}">`).join('\n')}`;

const card = (p, ctx, i = 0, hl = 'h3') => {
  const cat = ctx.byId.categories[p.category]?.name || '';
  const place = p.city || (p.countries || []).map(c => ctx.byId.countries[c]?.name).filter(Boolean).join(', ');
  const img = p.cardImage || p.hero?.src;
  return `<a class="post rv"${i ? ` data-d="${i}"` : ''} href="/posts/${esc(p.slug)}"><div class="post__img">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ''}</div>
      <div class="post__meta"><span>${esc(cat)}</span><span>${esc(place)}</span></div><${hl}>${esc(p.header || p.title)}</${hl}>${p.intro ? `<p>${esc(p.intro)}</p>` : ''}</a>`;
};

// ---------- the post page ----------
function renderPost(post, ctx) {
  const { settings: s } = ctx;
  const author = ctx.byId.authors[post.author] || {};
  const cat = ctx.byId.categories[post.category]?.name || '';
  const countries = (post.countries || []).map(c => ctx.byId.countries[c]?.name).filter(Boolean);
  const country = countries.join(', ');
  const where = post.city || country;
  const { toc, ids } = outline(post.body);
  const related = (post.related || []).map(slug => ctx.posts[slug]).filter(p => p && p.slug !== post.slug && (ctx.preview || p.status === 'published'));
  const draft = post.status !== 'published';
  const sx = post.seo || {};
  const title = seo.fullTitle(seo.postTitle(post), s);
  const page = {
    title, description: seo.postDescription(post), canonical: seo.postCanonical(post), type: 'article',
    ogTitle: sx.ogTitle ? seo.plain(sx.ogTitle) : '', ogDescription: sx.ogDescription ? seo.plain(sx.ogDescription) : '',
    image: seo.postImage(post, s), imageAlt: sx.ogImage ? '' : post.hero?.alt,
    published: post.publishedAt, modified: post.updatedAt, section: cat,
    // Drafts and previews are never indexed, whatever the post's own setting.
    noindex: !!sx.noindex || draft || ctx.preview,
    ld: seo.postLd(post, { author, category: cat, s })
  };

  return `${head(page, s)}
</head>
<body>
${draft || ctx.preview ? `<div class="preview-flag">${draft ? 'Draft preview' : 'Preview'}</div>` : ''}
<div class="progress" id="progress"></div>
${nav()}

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
    ${toc.length ? `<span class="kick">In this guide</span><ol>${toc.map(t => `<li><a href="#${t.id}">${esc(t.label)}</a></li>`).join('')}</ol>` : ''}
  </nav>

  <article class="article">
    ${post.intro ? `<p class="deck rv">${esc(post.intro)}</p>` : ''}
    ${typeof post.disclosure === 'string' && post.disclosure.trim() ? `<p class="disclosure">${inline(post.disclosure)}</p>` : ''}
    ${renderBlocks(post.body, ids)}
    ${typeof post.signoff === 'string' && post.signoff.trim() ? `<p class="signoff">${esc(post.signoff.trim()).replace(/\n/g, '<br>')}</p>` : ''}
    ${author.name ? `<div class="bio">${author.avatar ? `<img src="${esc(author.avatar)}" alt="${esc(author.name)}">` : ''}<div><blockquote>${inline(author.bio)}</blockquote>${socials(s)}</div></div>` : ''}
  </article>

</div>

${related.length ? `<section class="more" data-nav="dark">
  <div class="s-head"><div><span class="kick">Keep reading</span><h2 class="display">Still hungry?</h2></div><a href="${PATHS.posts}" class="link-arrow">View all blog posts</a></div>
  <div class="posts">${related.map((p, i) => card(p, ctx, i)).join('')}</div>
</section>` : ''}

${tools(ctx.tools, s)}
${footer(s)}
<script src="/assets/site.js?v=${V}"></script>
<script src="/assets/post.js?v=${V}"></script>
${gygScript(post.body)}
</body>
</html>`;
}

// ---------- the listing page ----------
function renderIndex(posts, ctx) {
  const s = ctx.settings, w = s.seo?.posts || {};
  const page = {
    title: w.title || `All posts | ${s.siteName}`, description: w.description, canonical: seo.absUrl(PATHS.posts),
    image: seo.absUrl(s.seo?.defaultImage),
    ld: { '@context': 'https://schema.org', ...seo.breadcrumbLd([['Home', seo.absUrl(PATHS.home)], ['All posts', seo.absUrl(PATHS.posts)]]) }
  };
  return `${head(page, s)}
</head>
<body class="index">
${nav()}
<section class="sec wrap index__head" data-nav="light">
  <div class="s-head"><div><span class="kick">The journal</span><h1 class="display">Fresh off the road</h1></div><p>${posts.length} ${posts.length === 1 ? 'story' : 'stories'}</p></div>
  <div class="posts">${posts.map((p, i) => card(p, ctx, i % 3, 'h2')).join('') || '<p>Nothing published yet.</p>'}</div>
</section>
${tools(ctx.tools, s)}
${footer(s)}
<script src="/assets/site.js?v=${V}"></script>
</body>
</html>`;
}

// ---------- not found ----------
function renderNotFound(ctx) {
  const s = ctx.settings;
  return `${head({ title: `Page not found | ${s.siteName}`, noindex: true }, s)}
</head>
<body class="index">
${nav()}
<section class="sec wrap index__head" data-nav="light">
  <div class="s-head"><div><span class="kick">Lost in transit</span><h1 class="display">Page not found</h1></div></div>
  <p>This page has moved or never existed. Try <a class="inl" href="/">the homepage</a> or <a class="inl" href="${PATHS.posts}">all posts</a>.</p>
</section>
${footer(s)}
<script src="/assets/site.js?v=${V}"></script>
</body>
</html>`;
}

module.exports = { numberItems, renderPost, renderIndex, renderNotFound, inline, slugify, readingTime, outline, esc, safeUrl, head, nav, tools, footer, socials, V };
