// Niv Travels CMS: the editor and a local preview of the site. Zero dependencies: `node server.js`.
// The live site is static files built by scripts/build.js from the same templates; keep the two in step.
//   /, /latest-posts, /posts/<slug>   public site, rendered on the server from content/ (Webflow's exact URLs)
//   /sitemap.xml, /robots.txt         built from the published posts (lib/seo.js)
//   /posts/rss.xml                    RSS feed of published posts, at Webflow's old feed address (lib/seo.js)
//   /about, /affiliates, /search      standalone pages (lib/pages.js); /media-kit (lib/media-kit.js); /search.json feeds the search box
//   /admin                the editor
//   /api/...              JSON API the editor uses
// Set ADMIN_PASSWORD to put the editor, API and draft previews behind a login.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
// Private settings for this laptop (e.g. ANTHROPIC_API_KEY for the editor's Generate buttons) can live in .env,
// one KEY=value per line. .env is git-ignored, so it is never published. Real environment variables win.
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch { /* no .env: fine */ }
const { execFile } = require('child_process');
const { localizeImages } = require('./lib/localize');
const { fillVideos } = require('./lib/videos');
const { fillFlights } = require('./lib/flights');
const { fillTours } = require('./lib/gyg');
const { fillStays } = require('./lib/stays');
const { partnerLinks } = require('./lib/travelpayouts');
const store = require('./lib/store');
const { POST, BLOCKS, COLLECTIONS } = require('./lib/schema');
const { renderPost, renderIndex, renderNotFound, readingTime, searchIndex } = require('./lib/render');
const { renderAbout, renderAffiliates, renderSearch, renderLinkInBio, renderDestination, renderDestinations, destinationPages } = require('./lib/pages');
const { generate } = require('./lib/generate');
const { renderDesignSystem, DESIGN_PATH } = require('./lib/design');
const pageData = name => JSON.parse(fs.readFileSync(path.join(store.ROOT, `${name}.json`), 'utf8'));
const { renderHome } = require('./lib/home');
const { renderMediaKit } = require('./lib/media-kit');
const seo = require('./lib/seo');

const PORT = +process.env.PORT || 4400;
const HOST = process.env.HOST || '127.0.0.1';
const PASSWORD = process.env.ADMIN_PASSWORD || '';
// The editor only runs on the laptop (the live site is static files), but REQUIRE_ADMIN_PASSWORD=1 locks it
// until ADMIN_PASSWORD is set, for running it anywhere else.
const NEEDS_PASSWORD = !PASSWORD && process.env.REQUIRE_ADMIN_PASSWORD === '1';
const PUBLIC = path.join(__dirname, 'public');
const UPLOADS = path.join(store.ROOT, 'uploads');
const MAX_UPLOAD = 15 * 1024 * 1024;
// Only real raster images. Checked by their first bytes, not just the name or header. No SVG (it can carry scripts).
const IMAGE_KINDS = {
  'image/jpeg': ['jpg', b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  'image/png': ['png', b => b.slice(0, 4).toString('hex') === '89504e47'],
  'image/gif': ['gif', b => b.slice(0, 3).toString() === 'GIF'],
  'image/webp': ['webp', b => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP'],
  'image/avif': ['avif', b => b.slice(4, 8).toString() === 'ftyp' && /^avi[fs]$/.test(b.slice(8, 12).toString())]
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon' };

const send = (res, status, body, type = 'text/html; charset=utf-8', extra = {}) => {
  res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(body);
};
const json = (res, status, data) => send(res, status, JSON.stringify(data), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
const redirect = (res, to, status = 301) => send(res, status, '', 'text/plain', { Location: to });

// One hop to the canonical URL: the apex domain and plain http go to https://www.niv.travel, and a trailing
// slash is dropped (Webflow's URLs have none). Other hosts (localhost, a staging copy) only get the slash rule.
const CANON = new URL(seo.SITE_URL);
function canonicalRedirect(req, url) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase().replace(/:\d+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  let path = url.pathname;
  const slash = path.length > 1 && path.endsWith('/');
  if (slash) path = path.replace(/\/+$/, '') || '/';
  const apex = CANON.hostname.startsWith('www.') && host === CANON.hostname.slice(4);
  const insecure = host === CANON.hostname && proto === 'http';
  if (apex || insecure) return CANON.origin + path + url.search;
  return slash ? path + url.search : null;
}
const publishedPosts = ctx => Object.values(ctx.posts).filter(x => x.status === 'published').sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
const HOME_DATA = path.join(store.ROOT, 'home.json');

function authorized(req) {
  if (!PASSWORD) return !NEEDS_PASSWORD;
  const m = /^Basic (.+)$/.exec(req.headers.authorization || '');
  if (!m) return false;
  const pass = Buffer.from(m[1], 'base64').toString().split(':').slice(1).join(':');
  const a = crypto.createHash('sha256').update(pass).digest(), b = crypto.createHash('sha256').update(PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}
const askLogin = res => NEEDS_PASSWORD
  ? send(res, 503, 'The editor is locked: set ADMIN_PASSWORD in the host settings and restart.', 'text/plain')
  : send(res, 401, 'Login required', 'text/plain', { 'WWW-Authenticate': 'Basic realm="Niv Travels CMS"' });

function readBody(req, limit = 5e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new store.StoreError(413, 'Too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks)) : {}); } catch { reject(new store.StoreError(400, 'Body is not valid JSON')); } });
    req.on('error', reject);
  });
}

function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new store.StoreError(413, `Photos can be up to ${limit / 1048576} MB`)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function upload(req) {
  const type = (req.headers['content-type'] || '').split(';')[0].trim();
  const kind = IMAGE_KINDS[type];
  if (!kind) throw new store.StoreError(415, 'Upload a JPG, PNG, WebP, GIF or AVIF photo');
  const buf = await readRaw(req, MAX_UPLOAD);
  if (!buf.length || !kind[1](buf)) throw new store.StoreError(415, 'That file is not a valid image');
  const name = decodeURIComponent(req.headers['x-filename'] || 'photo').replace(/\.[^.]*$/, '');
  const base = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'photo';
  const d = new Date(), dir = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  const file = `${base}-${crypto.randomBytes(3).toString('hex')}.${kind[0]}`;
  fs.mkdirSync(path.join(UPLOADS, dir), { recursive: true });
  fs.writeFileSync(path.join(UPLOADS, dir, file), buf);
  return { url: `/uploads/${dir}/${file}`, size: buf.length };
}

function serveFile(res, root, rel) {
  const f = path.normalize(path.join(root, rel));
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return send(res, 404, 'Not found', 'text/plain');
  send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'application/octet-stream', { 'Cache-Control': 'no-cache' });
}

// Every save: Webflow image links are downloaded into content/uploads/webflow/ and swapped for the local copy,
// so nothing on the site depends on Webflow. A link that fails to download is kept and logged.
async function savedBody(req) {
  const r = await localizeImages(await readBody(req));
  if (r.changed) console.log(`Saved ${r.changed} Webflow image(s) locally`);
  r.failed.forEach(f => console.warn(`Could not download ${f}`));
  const v = await fillVideos(r.value);
  if (v) console.log(`Saved cover/title for ${v} video(s)`);
  const fl = await fillFlights(r.value);
  if (fl) console.log(`Found the Skyscanner code for ${fl} flights block(s)`);
  const tr = await fillTours(r.value);
  if (tr) console.log(`Fetched GetYourGuide tours for ${tr} tours block(s)`);
  const tp = await partnerLinks(r.value);
  if (tp) console.log(`Made ${tp} Travelpayouts partner link(s)`);
  const st = await fillStays(r.value);
  if (st) console.log(`Read ${st} stay link(s) (Hostelworld, Agoda)`);
  return r.value;
}

// ---------- publishing from the editor ----------
let publishing = false;
const git = args => new Promise(resolve => execFile('git', args, { cwd: __dirname }, (err, stdout) => resolve(err ? null : stdout)));
// Unsaved-to-GitHub changes, in words: "Post: epic-museum", "Photo: 2026/12/x.jpg", "Site code"...
async function pendingChanges() {
  const status = await git(['status', '--porcelain', '--untracked-files=all']);
  if (status === null) return { ready: false, error: 'This folder is not connected to Git, so it cannot publish.' };
  const ahead = +(await git(['rev-list', '--count', '@{u}..HEAD']) || 0);
  const label = f => {
    let m;
    if ((m = f.match(/^content\/posts\/(.+)\.json$/))) return `Post: ${m[1]}`;
    if ((m = f.match(/^content\/uploads\/(.+)$/))) return `Photo: ${m[1]}`;
    if (/^content\/(revisions|trash)\//.test(f)) return 'Post history';
    if ((m = f.match(/^content\/(.+)\.json$/))) return ({ tools: 'Travel tools', countries: 'Countries', categories: 'Post types', authors: 'Authors', settings: 'Site settings', home: 'Homepage sections' })[m[1]] || m[1];
    return 'Site code';
  };
  const changes = [...new Set(status.split('\n').filter(Boolean).map(l => label(l.slice(3).replace(/^"|"$/g, '').split(' -> ').pop())))];
  return { ready: true, changes, unpushedCommits: ahead };
}
function runPublish(message) {
  const args = ['scripts/publish.js', ...(message && String(message).trim() ? [String(message).trim().slice(0, 120)] : [])];
  return new Promise(resolve => execFile(process.execPath, args, { cwd: __dirname, timeout: 180000 }, (err, stdout, stderr) => {
    const log = (stdout + stderr).trim();
    resolve({ ok: !err, nothing: /Nothing new to publish/.test(log), log });
  }));
}

// Everything a page needs to render: shared collections indexed by id, and all posts by slug.
function context(preview = false) {
  const byId = {};
  for (const name of Object.keys(COLLECTIONS)) byId[name] = Object.fromEntries(store.getCollection(name).map(i => [i.id, i]));
  return { byId, tools: store.getCollection('tools'), settings: store.getSettings(), posts: Object.fromEntries(store.listPosts().map(p => [p.slug, p])), preview };
}

const summary = p => ({ slug: p.slug, name: p.name, title: p.title, header: p.header, status: p.status, category: p.category, countries: p.countries, cities: p.cities, city: p.city, publishedAt: p.publishedAt, updatedAt: p.updatedAt, image: p.cardImage || p.hero?.src, blocks: (p.body || []).length, readingTime: readingTime(p) });

async function api(req, res, parts) {
  const [, , resource, id, sub, subId] = parts; // ['', 'api', resource, id, sub, subId]
  const m = req.method;

  if (resource === 'schema' && m === 'GET') return json(res, 200, { post: POST, blocks: BLOCKS, collections: COLLECTIONS });
  if (resource === 'settings' && m === 'GET') return json(res, 200, store.getSettings());

  // Link a post to a country, or unlink it (the post's Countries field). Unlinking also drops it from the country's top picks.
  if (resource === 'collections' && id === 'countries' && sub && subId === 'posts' && m === 'POST') {
    const { slug, linked } = await readBody(req);
    const country = store.getCollection('countries').find(c => c.id === sub);
    if (!country) throw new store.StoreError(404, `No country "${sub}"`);
    const post = store.getPost(slug);
    const has = (post.countries || []).includes(sub);
    if (linked && !has) store.savePost(slug, { ...post, countries: [...(post.countries || []), sub] });
    if (!linked && has) {
      const countries = post.countries.filter(x => x !== sub), next = { ...post, countries };
      if (!countries.length) delete next.countries;
      store.savePost(slug, next);
      if ((country.topPosts || []).includes(slug)) {
        const topPosts = country.topPosts.filter(x => x !== slug), c = { ...country, topPosts };
        if (!topPosts.length) delete c.topPosts;
        store.saveItem('countries', sub, c);
      }
    }
    return json(res, 200, { ok: true });
  }

  if (resource === 'collections') {
    if (m === 'GET') return json(res, 200, id ? store.getCollection(id) : Object.fromEntries(Object.keys(COLLECTIONS).map(n => [n, store.getCollection(n)])));
    if (m === 'PUT' && id && !sub) return json(res, 200, store.saveCollection(id, await savedBody(req)));
    if (m === 'POST' && id && !sub) return json(res, 201, store.saveItem(id, null, await savedBody(req)));
    if (m === 'PUT' && id && sub) return json(res, 200, store.saveItem(id, sub, await savedBody(req)));
    if (m === 'DELETE' && id && sub) { store.deleteItem(id, sub); return json(res, 200, { ok: true }); }
  }

  if (resource === 'uploads' && m === 'POST') return json(res, 201, await upload(req));

  // The editor's Publish button: what is waiting to go live, and running `npm run publish` (scripts/publish.js).
  if (resource === 'publish' && m === 'GET') return json(res, 200, await pendingChanges());
  if (resource === 'publish' && m === 'POST') {
    if (publishing) throw new store.StoreError(409, 'Already publishing. Give it a moment.');
    const { message } = await readBody(req);
    publishing = true;
    try { return json(res, 200, await runPublish(message)); } finally { publishing = false; }
  }

  // Country editor "Generate" buttons: Claude drafts the write-up or the fun facts from the country's published posts (lib/generate.js).
  if (resource === 'generate' && m === 'POST') {
    const { kind, country } = await readBody(req);
    const posts = store.listPosts().filter(p => p.status === 'published' && (p.countries || []).includes(country?.id))
      .sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    try { return json(res, 200, await generate(kind, country || {}, posts)); }
    catch (e) { return json(res, e.status || 500, { error: e.message }); }
  }
  // Live preview of a destination page from the country editor (unsaved changes included).
  if (resource === 'preview' && id === 'country' && m === 'POST') {
    const c = await readBody(req), ctx = context(true);
    ctx.byId.countries[c.id || '_new'] = { ...c, id: c.id || '_new' };
    return send(res, 200, renderDestination(ctx, c.id || '_new') || 'Nothing to preview', 'text/html; charset=utf-8', { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  }
  if (resource === 'preview' && m === 'POST') {
    const post = await readBody(req);
    return send(res, 200, renderPost({ status: 'draft', body: [], ...post }, context(true)), 'text/html; charset=utf-8', { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  }

  if (resource === 'posts') {
    if (!id) {
      if (m === 'GET') return json(res, 200, store.listPosts().map(summary));
      if (m === 'POST') { const body = await savedBody(req); return json(res, 201, store.savePost(body.slug, body, { create: true })); }
    } else if (sub === 'revisions') {
      if (m === 'GET') return json(res, 200, subId ? store.getRevision(id, subId) : store.listRevisions(id));
    } else {
      if (m === 'GET') return json(res, 200, store.getPost(id));
      if (m === 'PUT') return json(res, 200, store.savePost(id, await savedBody(req)));
      if (m === 'DELETE') { store.trashPost(id); return json(res, 200, { ok: true }); }
    }
  }
  return json(res, 404, { error: 'Unknown API route' });
}

const server = http.createServer(async (req, res) => {
  if (seo.BLOCK_INDEXING) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const url = new URL(req.url, 'http://x');
  const to = canonicalRedirect(req, url);
  if (to) return redirect(res, to);
  let p = '/', parts = ['', ''];
  try {
    p = decodeURIComponent(url.pathname) || '/';
    parts = p.split('/');
    if (p === '/') { const ctx = context(); return send(res, 200, renderHome(publishedPosts(ctx), ctx, JSON.parse(fs.readFileSync(HOME_DATA, 'utf8')))); }
    if (p === '/sitemap.xml') return send(res, 200, seo.sitemapXml(store.listPosts(), destinationPages(context())), 'application/xml; charset=utf-8', { 'Cache-Control': 'no-cache' });
    if (p === seo.RSS_PATH) return send(res, 200, seo.rssXml(store.listPosts(), store.getSettings()), 'application/rss+xml; charset=utf-8', { 'Cache-Control': 'no-cache' });
    // site-root files (icons, web manifest): public/root/, copied to the root of dist/ by the build
    if (/^\/[\w.-]+\.(ico|svg|png|webmanifest)$/.test(p) && fs.existsSync(path.join(__dirname, 'public', 'root', p.slice(1)))) {
      const type = { ico: 'image/x-icon', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json' }[p.split('.').pop()];
      return send(res, 200, fs.readFileSync(path.join(__dirname, 'public', 'root', p.slice(1))), type);
    }
    if (p === '/robots.txt') return send(res, 200, seo.robotsTxt(), 'text/plain; charset=utf-8', { 'Cache-Control': 'no-cache' });
    if (parts[1] === 'assets') return serveFile(res, PUBLIC, parts.slice(2).join('/'));
    if (parts[1] === 'uploads') return serveFile(res, UPLOADS, parts.slice(2).join('/'));

    if (parts[1] === 'admin') {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      if (!authorized(req)) return askLogin(res);
      return serveFile(res, path.join(PUBLIC, 'admin'), parts.slice(2).join('/') || 'index.html');
    }
    if (parts[1] === 'api') {
      if (!authorized(req)) return askLogin(res);
      if (parts[2] === 'gyg-lab') return json(res, 200, await require('./lib/gyg-lab').handle(url)); // PROTOTYPE, local only
      // LAB (local only): the real Flights card (flightsCard in lib/render.js) for /admin/flights-lab.html
      if (parts[2] === 'flights-lab') {
        const to = (url.searchParams.get('to') || '').trim().slice(0, 80), code = (url.searchParams.get('code') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
        if (!to) return json(res, 200, { error: 'Type a destination.' });
        let c = code; if (!c) { try { c = (await require('./lib/flights').resolve(to)).code; } catch (e) { return json(res, 200, { error: e.message }); } }
        return json(res, 200, { to, code: c, html: require('./lib/render').flightsCard({ to, code: c, heading: url.searchParams.get('heading') || '' }, 0) });
      }
      if (parts[2] === 'cards-lab') return json(res, 200, require('./lib/cards-lab').handle()); // LAB, local only
      if (parts[2] === 'stays-lab') return json(res, 200, await require('./lib/stays-lab').handle(url)); // PROTOTYPE, local only
      return await api(req, res, parts);
    }

    if (p === seo.PATHS.posts) { const ctx = context(); return send(res, 200, renderIndex(publishedPosts(ctx), ctx)); }
    if (p === seo.PATHS.about) return send(res, 200, renderAbout(context(), pageData('about')));
    // destination pages (also built by scripts/build.js and listed in the sitemap)
    if (p === seo.PATHS.destinations) return send(res, 200, renderDestinations(context()));
    if (/^\/destinations\/[a-z0-9-]+$/.test(p)) { const html = renderDestination(context(), p.split('/')[2]); if (html) return send(res, 200, html); }
    if (p === seo.PATHS.affiliates) return send(res, 200, renderAffiliates(context(), pageData('affiliates')));
    if (p === seo.PATHS.mediaKit) return send(res, 200, renderMediaKit(context(), pageData('media-kit')));
    // internal reference page: never indexed or followed
    if (p === DESIGN_PATH) return send(res, 200, renderDesignSystem(context()), 'text/html; charset=utf-8', { 'X-Robots-Tag': 'noindex, nofollow' });
    if (p === seo.PATHS.linkinbio) return send(res, 200, renderLinkInBio(context(), pageData('linkinbio'), pageData('affiliates')));
    if (p === seo.PATHS.search) return send(res, 200, renderSearch(context()), 'text/html; charset=utf-8', { 'X-Robots-Tag': 'noindex, follow' });
    if (p === '/search.json') { const ctx = context(); return send(res, 200, JSON.stringify(searchIndex(Object.values(ctx.posts), ctx)), 'application/json; charset=utf-8', { 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex' }); }
    if (parts[1] === 'posts' && parts.length === 3) {
      const preview = url.searchParams.has('preview');
      if (preview && !authorized(req)) return askLogin(res);
      let post = null;
      try { post = store.getPost(parts[2]); } catch (e) { if (e.status !== 404 && e.status !== 400) throw e; }
      if (post && (post.status === 'published' || preview)) return send(res, 200, renderPost(post, context(preview)), 'text/html; charset=utf-8', preview ? { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' } : {});
      return send(res, 404, renderNotFound(context()));
    }

    send(res, 404, renderNotFound(context()));
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    if (parts[1] === 'api') return json(res, status, { error: e.message, details: e.details });
    send(res, status, status === 500 ? 'Something went wrong' : e.message, 'text/plain');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Niv Travels CMS on http://${HOST}:${PORT}  (site: /, editor: /admin, canonical: ${seo.SITE_URL})${seo.BLOCK_INDEXING ? '\nBLOCK_INDEXING is on: search engines are told to stay away.' : ''}${PASSWORD ? '' : NEEDS_PASSWORD ? '\nNo ADMIN_PASSWORD set: the editor is locked until one is set.' : '\nNo ADMIN_PASSWORD set: the editor is open to anyone who can reach this address.'}\nContent: ${store.ROOT}`);
});
