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
const { renderAbout, renderAffiliates, renderSearch, renderLinkInBio, renderDestination, renderDestinations, destinationPages } = require('../lib/pages');
const { renderDesignSystem, DESIGN_PATH } = require('../lib/design');
const pageData = name => JSON.parse(fs.readFileSync(path.join(store.ROOT, `${name}.json`), 'utf8'));
const { renderHome } = require('../lib/home');
const { renderMediaKit } = require('../lib/media-kit');
const seo = require('../lib/seo');
const { redirectsFile } = require('../lib/redirects');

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
write(seo.PATHS.mediaKit.slice(1) + '.html', renderMediaKit(ctx, pageData('media-kit')));
write(seo.PATHS.search.slice(1) + '.html', renderSearch(ctx));
const dests = destinationPages(ctx);
for (const [p, , id] of dests) write(p.slice(1) + '.html', id ? renderDestination(ctx, id) : renderDestinations(ctx));
write(DESIGN_PATH.slice(1) + '.html', renderDesignSystem(ctx));
write(seo.PATHS.linkinbio.slice(1) + '.html', renderLinkInBio(ctx, pageData('linkinbio'), pageData('affiliates')));
write('search.json', JSON.stringify(searchIndex(published, ctx)));
write('sitemap.xml', seo.sitemapXml(all, dests));
write(seo.RSS_PATH.slice(1), seo.rssXml(all, ctx.settings));
write('robots.txt', seo.robotsTxt());

// ---------- files ----------
// Site CSS and JS (never the editor) and uploaded photos.
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
for (const f of fs.readdirSync(PUBLIC)) if (/\.(css|js)$/.test(f)) fs.copyFileSync(path.join(PUBLIC, f), path.join(OUT, 'assets', f));
const uploads = path.join(store.ROOT, 'uploads');
if (fs.existsSync(uploads)) fs.cpSync(uploads, path.join(OUT, 'uploads'), { recursive: true });
// Files that live at the site root: favicon.ico, icon.svg, apple-touch-icon.png, the Android icons and manifest.
const ROOT_FILES = path.join(PUBLIC, 'root');
if (fs.existsSync(ROOT_FILES)) for (const f of fs.readdirSync(ROOT_FILES)) fs.copyFileSync(path.join(ROOT_FILES, f), path.join(OUT, f));

// ---------- _headers ----------
write('_headers', [
  // Staging: keep every URL out of search engines, files included.
  seo.BLOCK_INDEXING ? '/*\n  X-Robots-Tag: noindex, nofollow' : '',
  // CSS and JS URLs carry a ?v= stamp that changes on every build, so they can be cached for a long time.
  '/assets/*\n  Cache-Control: public, max-age=31536000, immutable',
  // the search page and its data are for visitors, not search engines (same as server.js)
  '/search\n  X-Robots-Tag: noindex, follow',
  '/search.json\n  X-Robots-Tag: noindex',
  `${seo.RSS_PATH}\n  Content-Type: application/rss+xml; charset=utf-8\n  Cache-Control: no-cache`,
  '/manifest.webmanifest\n  Content-Type: application/manifest+json',
  // internal reference page (lib/design.js)
  `${DESIGN_PATH}\n  X-Robots-Tag: noindex, nofollow`,
  '/*\n  X-Content-Type-Options: nosniff'
].filter(Boolean).join('\n') + '\n');

// ---------- _redirects (lib/redirects.js) ----------
const hasPage = p => [p.slice(1), p.slice(1) + '.html'].some(f => fs.statSync(path.join(OUT, f), { throwIfNoEntry: false })?.isFile());
const redirects = redirectsFile(hasPage);
write('_redirects', redirects.text);
if (redirects.skipped.length) console.warn('Redirects left out:', redirects.skipped.join(', '));

// ---------- self-check: every URL in the sitemap has a page ----------
const missing = [...seo.sitemapXml(all, dests).matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(m => m[1].slice(seo.SITE_URL.length) || '/')
  .filter(u => !fs.existsSync(path.join(OUT, u === '/' ? 'index.html' : u.slice(1) + '.html')));
if (missing.length) { console.error('Sitemap URLs with no page:', missing.join(', ')); process.exit(1); }

console.log(`Built ${published.length} posts, ${dests.length} destination pages, the homepage, /latest-posts, 404 and ${redirects.count} redirects into dist/ for ${seo.SITE_URL}` +
  `${seo.BLOCK_INDEXING ? ' (BLOCK_INDEXING: hidden from search engines)' : ''}.`);
