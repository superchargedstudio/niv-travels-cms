// SEO guardrails: renders every public page straight from content/ (no server needed) and checks the rules in
// CLAUDE.md. Run `npm run check:seo` after changing templates, the schema or lib/seo.js. Exits 1 on any error.
//   errors   break a rule (missing canonical, two h1s, bad JSON-LD, a noindex page in the sitemap...)
//   warnings are content to tidy in the editor (a heading that skips a level, a long description...)
const fs = require('fs');
const path = require('path');
const store = require('../lib/store');
const { COLLECTIONS } = require('../lib/schema');
const { renderPost, renderIndex } = require('../lib/render');
const { renderHome } = require('../lib/home');
const { renderMediaKit } = require('../lib/media-kit');
const { renderAbout, renderAffiliates, renderDestination, renderDestinations, destinationPages, renderLinkInBio } = require('../lib/pages');
const pageData = name => JSON.parse(fs.readFileSync(path.join(store.ROOT, `${name}.json`), 'utf8'));
const seo = require('../lib/seo');

const byId = {};
for (const name of Object.keys(COLLECTIONS)) byId[name] = Object.fromEntries(store.getCollection(name).map(i => [i.id, i]));
const all = store.listPosts();
const ctx = { byId, tools: store.getCollection('tools'), settings: store.getSettings(), posts: Object.fromEntries(all.map(p => [p.slug, p])), preview: false };
const published = all.filter(p => p.status === 'published').sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
const home = JSON.parse(fs.readFileSync(path.join(store.ROOT, 'home.json'), 'utf8'));

const pages = [
  ['/', renderHome(published, ctx, home), { type: 'home' }],
  [seo.PATHS.posts, renderIndex(published, ctx), { type: 'index' }],
  [seo.PATHS.about, renderAbout(ctx, pageData('about')), { type: 'about' }],
  [seo.PATHS.affiliates, renderAffiliates(ctx, pageData('affiliates')), { type: 'affiliates' }],
  [seo.PATHS.linkinbio, renderLinkInBio(ctx, pageData('linkinbio'), pageData('affiliates')), { type: 'linkinbio' }],
  [seo.PATHS.mediaKit, renderMediaKit(ctx, pageData('media-kit')), { type: 'mediaKit' }],
  ...destinationPages(ctx).map(([p, , id]) => [p, id ? renderDestination(ctx, id) : renderDestinations(ctx), { type: 'destination' }]),
  ...published.map(p => [seo.PATHS.post(p.slug), renderPost(p, ctx), { type: 'post', post: p }])
];

let errors = 0, warnings = 0;
const report = (url, list, kind) => list.forEach(m => { console.log(`${kind === 'error' ? '✗' : '!'} ${url}  ${m}`); kind === 'error' ? errors++ : warnings++; });
const attr = (html, re) => (html.match(re) || [])[1];
const unesc = s => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, c) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[c]));
const text = s => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

for (const [url, html, { type, post }] of pages) {
  const e = [], w = [];
  const headHtml = html.slice(0, html.indexOf('</head>')), body = html.slice(html.indexOf('<body'));

  // head
  const title = unesc(attr(headHtml, /<title>([^<]*)<\/title>/) || '');
  if (!title) e.push('no <title>');
  // Same limit as the editor's counter: the Title field itself, before " | Niv Travels" is added.
  else if (post && seo.postTitle(post).length > 70) w.push(`SEO title is ${seo.postTitle(post).length} characters (the editor's limit is 70)`);
  const desc = unesc(attr(headHtml, /<meta name="description" content="([^"]*)"/) || '');
  if (!desc) e.push('no meta description');
  else if (desc.length > 170) w.push(`meta description is ${desc.length} characters (search results show about 155)`);
  const canonical = attr(headHtml, /<link rel="canonical" href="([^"]*)"/);
  if (!canonical) e.push('no canonical');
  else {
    if (!canonical.startsWith(seo.SITE_URL + '/')) e.push(`canonical is not on ${seo.SITE_URL}: ${canonical}`);
    if (canonical !== seo.SITE_URL + '/' && canonical.endsWith('/')) e.push(`canonical has a trailing slash: ${canonical}`);
    if (!post?.seo?.canonical && canonical !== seo.absUrl(url)) e.push(`canonical ${canonical} is not this page`);
  }
  if (!/<meta name="robots" content="[^"]+">/.test(headHtml)) e.push('no robots meta');
  for (const k of ['og:title', 'og:url', 'og:image']) if (!new RegExp(`property="${k}" content="[^"]+"`).test(headHtml)) e.push(`no ${k}`);
  const ogImage = attr(headHtml, /property="og:image" content="([^"]*)"/);
  if (ogImage && !/^https:\/\//.test(ogImage)) e.push(`og:image is not an absolute https URL: ${ogImage}`);
  if (!/name="twitter:card" content="summary_large_image"/.test(headHtml)) e.push('twitter:card is not summary_large_image');

  // JSON-LD
  const types = [];
  for (const m of headHtml.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { const d = JSON.parse(m[1]); [].concat(d['@graph'] || d).forEach(x => types.push(x['@type'])); }
    catch (err) { e.push('JSON-LD does not parse: ' + err.message); }
  }
  const need = { home: ['WebSite', 'Person'], index: ['BreadcrumbList'], post: ['BlogPosting', 'BreadcrumbList'], about: ['AboutPage', 'Person', 'BreadcrumbList'], affiliates: ['CollectionPage', 'BreadcrumbList'], destination: ['CollectionPage', 'BreadcrumbList'], mediaKit: ['ProfilePage', 'Person', 'BreadcrumbList'], linkinbio: [] }[type];
  need.filter(t => !types.includes(t)).forEach(t => e.push(`JSON-LD has no ${t}`));
  if (type === 'post') {
    const ld = JSON.parse(attr(headHtml, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/))['@graph'].find(x => x['@type'] === 'BlogPosting');
    for (const k of ['headline', 'description', 'image', 'datePublished', 'dateModified', 'author', 'url']) if (!ld[k] || (Array.isArray(ld[k]) && !ld[k].length)) e.push(`BlogPosting has no ${k}`);
  }

  // headings: one h1, and going down the page never skips a level (h2 → h4)
  const hs = [...body.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map(m => ({ n: +m[1], t: text(m[2]).slice(0, 50) }));
  const h1s = hs.filter(h => h.n === 1);
  if (h1s.length !== 1) e.push(`${h1s.length} h1 elements (needs exactly 1)`);
  if (hs[0] && hs[0].n !== 1) e.push(`first heading is h${hs[0].n}, not the h1`);
  hs.forEach((h, i) => { if (i && h.n > hs[i - 1].n + 1) w.push(`heading skips a level: h${hs[i - 1].n} "${hs[i - 1].t}" → h${h.n} "${h.t}"`); });

  // images: every <img> has an alt attribute (alt="" is fine for decorative ones)
  const noAlt = [...body.matchAll(/<img\b(?![^>]*\balt=)[^>]*>/g)].length;
  if (noAlt) e.push(`${noAlt} <img> without an alt attribute`);

  report(url, e, 'error'); report(url, w, 'warning');
}

// sitemap: published, indexable posts only, no drafts, no admin
const sitemap = seo.sitemapXml(all, destinationPages(ctx));
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
const sitemapErrors = [];
for (const p of all) {
  const inMap = locs.includes(seo.postUrl(p));
  if (seo.isIndexable(p) && !inMap) sitemapErrors.push(`${p.slug} is published and indexable but missing`);
  if (!seo.isIndexable(p) && inMap) sitemapErrors.push(`${p.slug} is ${p.status !== 'published' ? 'a draft' : 'noindex or canonicalised elsewhere'} but listed`);
}
[...seo.PAGES, ...destinationPages(ctx).map(d => d[0])].filter(p => !locs.includes(seo.absUrl(p))).forEach(p => sitemapErrors.push(`${p} is missing`));
locs.filter(u => /\/(admin|api|search)\b/.test(u)).forEach(u => sitemapErrors.push(`lists ${u}`));
report('/sitemap.xml', sitemapErrors, 'error');

console.log(`\n${pages.length} pages and the sitemap checked: ${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}.`);
process.exit(errors ? 1 : 0);
