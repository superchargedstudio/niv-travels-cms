// Builds the public site as plain files in dist/, for a static host (Cloudflare Pages).
// The pages come from the same render functions the local server uses, so they are identical.
//   npm run build        (runs the SEO check first; any error stops the build)
// Env: SITE_URL (canonical origin, default https://www.niv.travel), BLOCK_INDEXING=1 on staging.
//
// Cloudflare Pages serves dist/posts/epic-museum.html at /posts/epic-museum, sends /posts/epic-museum/ and
// /posts/epic-museum.html to /posts/epic-museum, reads _redirects and _headers, and serves 404.html for
// anything missing. That matches Webflow's URLs exactly.
const fs = require('fs');
const path = require('path');
const store = require('../lib/store');
const { COLLECTIONS } = require('../lib/schema');
const { renderPost, renderIndex, renderNotFound, searchIndex } = require('../lib/render');
const { renderAbout, renderAffiliates, renderSearch, renderLinkInBio } = require('../lib/pages');
const pageData = name => JSON.parse(fs.readFileSync(path.join(store.ROOT, `${name}.json`), 'utf8'));
const { renderHome } = require('../lib/home');
const seo = require('../lib/seo');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'dist');
const PUBLIC = path.join(ROOT, 'public');

function write(rel, body) {
  const f = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, body);
}

// ---------- data (the same context the server builds per request) ----------
const byId = {};
for (const name of Object.keys(COLLECTIONS)) byId[name] = Object.fromEntries(store.getCollection(name).map(i => [i.id, i]));
const all = store.listPosts();
const ctx = { byId, tools: store.getCollection('tools'), settings: store.getSettings(), posts: Object.fromEntries(all.map(p => [p.slug, p])), preview: false };
const published = all.filter(p => p.status === 'published').sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
const home = JSON.parse(fs.readFileSync(path.join(store.ROOT, 'home.json'), 'utf8'));

fs.rmSync(OUT, { recursive: true, force: true });

// ---------- pages ----------
write('index.html', renderHome(published, ctx, home));
write(seo.PATHS.posts.slice(1) + '.html', renderIndex(published, ctx));
for (const p of published) write(seo.PATHS.post(p.slug).slice(1) + '.html', renderPost(p, ctx));
write('404.html', renderNotFound(ctx));
write(seo.PATHS.about.slice(1) + '.html', renderAbout(ctx, pageData('about')));
write(seo.PATHS.affiliates.slice(1) + '.html', renderAffiliates(ctx, pageData('affiliates')));
write(seo.PATHS.search.slice(1) + '.html', renderSearch(ctx));
write('linkinbio.html', renderLinkInBio(ctx, pageData('linkinbio'), pageData('affiliates')));
write('search.json', JSON.stringify(searchIndex(published, ctx)));
write('sitemap.xml', seo.sitemapXml(all));
write('robots.txt', seo.robotsTxt());

// ---------- files ----------
// Site CSS and JS (never the editor) and uploaded photos.
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
for (const f of fs.readdirSync(PUBLIC)) if (/\.(css|js)$/.test(f)) fs.copyFileSync(path.join(PUBLIC, f), path.join(OUT, 'assets', f));
const uploads = path.join(store.ROOT, 'uploads');
if (fs.existsSync(uploads)) fs.cpSync(uploads, path.join(OUT, 'uploads'), { recursive: true });

// ---------- _redirects (all 301s, the same as server.js) ----------
const redirects = [
  ['/posts', seo.PATHS.posts],
  ['/blog', seo.PATHS.posts],
  ['/plan-your-trip', seo.PATHS.affiliates],
  // old addresses saved on each post (renamed slugs, old Webflow URLs)
  ...all.filter(p => p.status === 'published').flatMap(p => (p.legacy?.oldUrls || []).map(u => [u.path, seo.PATHS.post(p.slug)])),
  // permanent (301) trailing-slash and .html redirects for every page; Cloudflare's own ones are temporary (307)
  ...[seo.PATHS.posts, ...seo.PAGES, seo.PATHS.search, '/linkinbio', ...all.filter(p => p.status === 'published').map(p => seo.PATHS.post(p.slug))]
    .flatMap(u => [[`${u}/`, u], [`${u}.html`, u]]),
  // Wildcard rules go last: Cloudflare counts every rule from the first wildcard onward as "dynamic" and allows only
  // 100 of those (plus 2,000 plain ones). A wildcard near the top made the deploy fail once there were 60+ posts.
  ['/blog/*', '/posts/:splat']
].filter(([from], i, a) => a.findIndex(x => x[0] === from) === i);
{
  const firstDynamic = redirects.findIndex(([from, to]) => /[*:]/.test(from + to));
  const dynamic = firstDynamic < 0 ? 0 : redirects.length - firstDynamic, plain = redirects.length - dynamic;
  if (dynamic > 100 || plain > 2000) { console.error(`_redirects is over Cloudflare's limits: ${plain} plain (max 2,000), ${dynamic} dynamic (max 100).`); process.exit(1); }
}
write('_redirects', redirects.map(([from, to]) => `${from} ${to} 301`).join('\n') + '\n');

// ---------- _headers ----------
write('_headers', [
  // Staging: keep every URL out of search engines, files included.
  seo.BLOCK_INDEXING ? '/*\n  X-Robots-Tag: noindex, nofollow' : '',
  // CSS and JS URLs carry a ?v= stamp that changes on every build, so they can be cached for a long time.
  '/assets/*\n  Cache-Control: public, max-age=31536000, immutable',
  // the search page and its data are for visitors, not search engines (same as server.js)
  '/search\n  X-Robots-Tag: noindex, follow',
  '/search.json\n  X-Robots-Tag: noindex',
  '/linkinbio\n  X-Robots-Tag: noindex, follow',
  '/*\n  X-Content-Type-Options: nosniff'
].filter(Boolean).join('\n') + '\n');

// ---------- self-check: every URL in the sitemap has a page ----------
const missing = [...seo.sitemapXml(all).matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(m => m[1].slice(seo.SITE_URL.length) || '/')
  .filter(u => !fs.existsSync(path.join(OUT, u === '/' ? 'index.html' : u.slice(1) + '.html')));
if (missing.length) { console.error('Sitemap URLs with no page:', missing.join(', ')); process.exit(1); }

console.log(`Built ${published.length} posts, the homepage, /latest-posts and 404 into dist/ for ${seo.SITE_URL}` +
  `${seo.BLOCK_INDEXING ? ' (BLOCK_INDEXING: hidden from search engines)' : ''}. ${redirects.length} redirects.`);
