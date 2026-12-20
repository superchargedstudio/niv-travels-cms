// Everything search engines and share previews read, in one place: the <head> tags, canonical URLs,
// JSON-LD, sitemap.xml and robots.txt. Pages never write their own meta tags; they describe the page and call
// headTags(). See CLAUDE.md ("SEO rules") before changing anything here.

// The one public address of the site. Every canonical, og:url, sitemap and JSON-LD URL is built from it,
// whatever host the request came in on. SITE_URL can point a staging copy at itself.
const SITE_URL = (process.env.SITE_URL || 'https://www.niv.travel').replace(/\/+$/, '');
// Staging switch: keeps the whole site out of search engines (every page noindex, nofollow, plus an X-Robots-Tag
// header on every URL). On while the site runs on workers.dev, so the copy never competes with the live Webflow posts.
// It is "blockIndexing" in content/settings.json (committed, so Cloudflare's build sees it) or BLOCK_INDEXING=1.
// AT LAUNCH: set seo.blockIndexing to false in content/settings.json (BLOCK_INDEXING=0 also overrides it).
const BLOCK_INDEXING = process.env.BLOCK_INDEXING === '1' || (process.env.BLOCK_INDEXING !== '0' && (() => {
  try { return JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'content', 'settings.json'), 'utf8')).seo?.blockIndexing === true; }
  catch { return false; }
})());

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Markdown-ish rich text (**bold**, [link](url)) to plain text, on one line.
const plain = s => String(s ?? '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*+/g, '').replace(/\s+/g, ' ').trim();

// Absolute URL with no trailing slash (except the home page, which is the bare origin + "/").
function absUrl(u) {
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  const path = ('/' + String(u).replace(/^\/+/, '')).replace(/(.)\/+$/, '$1');
  return SITE_URL + (path === '/' ? '/' : path);
}

// Path helpers, so the URL structure lives in one place. These match Webflow's live URLs exactly.
const PATHS = { home: '/', posts: '/latest-posts', post: slug => `/posts/${slug}`, about: '/about', affiliates: '/affiliates', mediaKit: '/media-kit', search: '/search', destinations: '/destinations', destination: id => `/destinations/${id}`, linkinbio: '/linkinbio' };
// Standalone pages listed in the sitemap (the search page is noindex, so it is not here).
const PAGES = [PATHS.about, PATHS.affiliates, PATHS.mediaKit, PATHS.linkinbio];

// ---------- per-post values, with Webflow's fallbacks ----------
const seoOf = post => post.seo || {};
const postTitle = post => plain(post.title || post.header || post.name);
const postDescription = post => plain(seoOf(post).description || post.intro);
const postUrl = post => absUrl(PATHS.post(post.slug));
const postCanonical = post => seoOf(post).canonical ? absUrl(seoOf(post).canonical) : postUrl(post);
const postImage = (post, s = {}) => absUrl(seoOf(post).ogImage || post.hero?.src || s.seo?.defaultImage);

// A post is listed in the sitemap and indexable only when it is published, not set to noindex,
// and its canonical is its own URL (a post that points its canonical elsewhere is a duplicate).
const isIndexable = post => post.status === 'published' && !seoOf(post).noindex && postCanonical(post) === postUrl(post);

// "<title> | Niv Travels", like Webflow's post template, unless the title already names the site.
function fullTitle(title, s = {}) {
  const suffix = s.seo?.titleSuffix ?? ` | ${s.siteName || 'Niv Travels'}`;
  return !suffix || title.toLowerCase().includes((s.siteName || 'Niv Travels').toLowerCase()) ? title : title + suffix;
}

// The handle for twitter:site, taken from the X link in settings.
const xHandle = s => { const m = (s.socials || []).map(x => x.url).join(' ').match(/(?:x|twitter)\.com\/@?([A-Za-z0-9_]{1,15})/); return m ? '@' + m[1] : ''; };

// ---------- <head> ----------
// page: { title (final <title>), description, canonical, image, imageAlt, type ('website'|'article'),
//         noindex, private (internal page: noindex, nofollow), published, modified, section, ld (JSON-LD object or array) }
function headTags(page, s = {}) {
  const robots = BLOCK_INDEXING || page.private ? 'noindex, nofollow' : page.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large, max-snippet:-1';
  const ogTitle = page.ogTitle || page.title, ogDesc = page.ogDescription || page.description;
  const tw = xHandle(s);
  const tags = [
    `<title>${esc(page.title)}</title>`,
    page.description && `<meta name="description" content="${esc(page.description)}">`,
    `<meta name="robots" content="${robots}">`,
    s.seo?.googleSiteVerification && `<meta name="google-site-verification" content="${esc(s.seo.googleSiteVerification)}">`,
    // Icons (public/root/, served from the site root): ICO for old browsers and crawlers, SVG for the rest,
    // the 180px Apple touch icon, and the web manifest with the 192/512px and maskable Android icons.
    `<link rel="icon" href="/favicon.ico" sizes="32x32">`,
    `<link rel="icon" href="/icon.svg" type="image/svg+xml">`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`,
    `<link rel="manifest" href="/manifest.webmanifest">`,
    `<link rel="alternate" type="application/rss+xml" title="${esc(s.siteName || 'Niv Travels')}" href="${esc(absUrl(RSS_PATH))}">`,
    page.canonical && `<link rel="canonical" href="${esc(page.canonical)}">`,
    `<meta property="og:site_name" content="${esc(s.siteName || 'Niv Travels')}">`,
    `<meta property="og:type" content="${page.type || 'website'}">`,
    `<meta property="og:title" content="${esc(ogTitle)}">`,
    ogDesc && `<meta property="og:description" content="${esc(ogDesc)}">`,
    page.canonical && `<meta property="og:url" content="${esc(page.canonical)}">`,
    page.image && `<meta property="og:image" content="${esc(page.image)}">`,
    page.image && page.imageAlt && `<meta property="og:image:alt" content="${esc(page.imageAlt)}">`,
    page.type === 'article' && page.published && `<meta property="article:published_time" content="${esc(page.published)}">`,
    page.type === 'article' && page.modified && `<meta property="article:modified_time" content="${esc(page.modified)}">`,
    page.type === 'article' && page.section && `<meta property="article:section" content="${esc(page.section)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    tw && `<meta name="twitter:site" content="${esc(tw)}">`,
    `<meta name="twitter:title" content="${esc(ogTitle)}">`,
    ogDesc && `<meta name="twitter:description" content="${esc(ogDesc)}">`,
    page.image && `<meta name="twitter:image" content="${esc(page.image)}">`,
    ...[].concat(page.ld || []).map(ld => `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`)
  ];
  return tags.filter(Boolean).join('\n');
}

// ---------- JSON-LD ----------
const PERSON_ID = () => `${SITE_URL}/#person`, SITE_ID = () => `${SITE_URL}/#website`;

function personLd(author = {}, s = {}) {
  return {
    '@type': 'Person', '@id': PERSON_ID(), name: author.name || 'Niv', url: absUrl(PATHS.home),
    ...(author.avatar ? { image: absUrl(author.avatar) } : {}),
    ...((s.socials || []).length ? { sameAs: s.socials.map(x => x.url).filter(u => /^https?:/.test(u)) } : {})
  };
}

// Home page: the site and the person behind it. Niv Travels is a personal blog, so the publisher is a Person.
function homeLd(author, s = {}) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': SITE_ID(), url: absUrl(PATHS.home), name: s.siteName || 'Niv Travels', description: s.seo?.home?.description, inLanguage: 'en', publisher: { '@id': PERSON_ID() } },
      personLd(author, s)
    ]
  };
}

function breadcrumbLd(items) {
  return { '@type': 'BreadcrumbList', itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url })) };
}

// A post's FAQs (its own section on the page): FAQPage, from the same questions and answers the page shows.
function faqLd(faqs, url) {
  const qs = (faqs || []).map(f => ({ q: plain(f.q), a: plain(f.a) })).filter(f => f.q && f.a);
  return qs.length ? [{ '@type': 'FAQPage', '@id': `${url}#faqs`, mainEntity: qs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }] : [];
}

// Every post: BlogPosting + BreadcrumbList (Home › All posts › this post).
function postLd(post, { author = {}, category = '', s = {}, faqs = [] } = {}) {
  const url = postCanonical(post), image = [postImage(post, s), absUrl(post.hero?.src)].filter((x, i, a) => x && a.indexOf(x) === i);
  const posting = {
    '@type': 'BlogPosting', '@id': `${url}#article`,
    headline: plain(post.header || post.title).slice(0, 110), name: postTitle(post), description: postDescription(post),
    url, mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    ...(image.length ? { image } : {}),
    ...(post.publishedAt ? { datePublished: post.publishedAt } : {}),
    ...(post.updatedAt || post.publishedAt ? { dateModified: post.updatedAt || post.publishedAt } : {}),
    author: { '@type': 'Person', name: author.name || 'Niv', url: absUrl(PATHS.home) },
    publisher: { '@id': PERSON_ID() },
    ...(category ? { articleSection: category } : {}),
    inLanguage: 'en', isPartOf: { '@id': SITE_ID() }
  };
  return {
    '@context': 'https://schema.org',
    '@graph': [posting, ...faqLd(faqs, url), breadcrumbLd([['Home', absUrl(PATHS.home)], ['All posts', absUrl(PATHS.posts)], [plain(post.header || post.title), url]]), personLd(author, s)]
  };
}

// ---------- sitemap.xml / robots.txt ----------
const newest = list => list.map(p => p.updatedAt || p.publishedAt).filter(Boolean).sort().pop();

// extra: [path, lastmod] pairs for pages built from collections (the /destinations pages).
function sitemapXml(posts, extra = []) {
  const live = posts.filter(isIndexable).sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
  const urls = [[absUrl(PATHS.home), newest(live)], [absUrl(PATHS.posts), newest(live)], ...PAGES.map(p => [absUrl(p)]), ...extra.map(([p, mod]) => [absUrl(p), mod]), ...live.map(p => [postUrl(p), p.updatedAt || p.publishedAt])];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([loc, mod]) => `  <url><loc>${esc(loc)}</loc>${mod ? `<lastmod>${esc(new Date(mod).toISOString())}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;
}

// ---------- RSS (/posts/rss.xml, the address Webflow's feed had) ----------
// Mirrors Webflow's feed: every published post, newest first, with the full SEO title, link, guid, description,
// publish date and the card image as media:content / media:thumbnail. Built on every publish, like the sitemap.
const RSS_PATH = '/posts/rss.xml';
function rssXml(posts, s = {}) {
  const live = posts.filter(p => p.status === 'published').sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
  const date = d => new Date(d).toUTCString();
  const items = live.map(p => {
    const url = postUrl(p), img = absUrl(p.cardImage || p.hero?.src || s.seo?.defaultImage);
    return `<item><title>${esc(fullTitle(postTitle(p), s))}</title><link>${esc(url)}</link><guid>${esc(url)}</guid>` +
      `<description>${esc(postDescription(p))}</description>${p.publishedAt ? `<pubDate>${date(p.publishedAt)}</pubDate>` : ''}` +
      (img ? `<media:content url="${esc(img)}" medium="image"/><media:thumbnail url="${esc(img)}"/>` : '') + `</item>`;
  });
  return `<?xml version="1.0" encoding="utf-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/"><channel>` +
    `<title>${esc(s.siteName || 'Niv Travels')}</title><link>${esc(SITE_URL)}</link><description>${esc(s.seo?.home?.description || '')}</description>` +
    (live[0]?.publishedAt ? `<pubDate>${date(live[0].publishedAt)}</pubDate>` : '') +
    `<atom:link href="${esc(absUrl(RSS_PATH))}" rel="self" type="application/rss+xml"/>${items.join('')}</channel></rss>\n`;
}

// Staging still lets crawlers in: they must be able to fetch a page to read its noindex. Blocking them here would let
// already-found staging URLs linger in results with no snippet.
const robotsTxt = () => BLOCK_INDEXING ? `# Staging copy: every page is noindex, nofollow.
User-agent: *
Allow: /
Disallow: /admin
Disallow: /api
` : `User-agent: *
Allow: /
Disallow: /admin
Disallow: /api
Disallow: /*?preview

Sitemap: ${SITE_URL}/sitemap.xml
`;

module.exports = { SITE_URL, BLOCK_INDEXING, PATHS, PAGES, personLd, absUrl, plain, headTags, fullTitle, postTitle, postDescription, postUrl, postCanonical, postImage, isIndexable, homeLd, postLd, breadcrumbLd, sitemapXml, robotsTxt, rssXml, RSS_PATH };
