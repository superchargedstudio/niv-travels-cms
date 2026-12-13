// Keeps every image on our own disk. Webflow's image links (cdn.prod.website-files.com and older hosts) stop
// working once the site leaves Webflow, so any such link found in content is downloaded into
// content/uploads/webflow/ and the link is replaced with /uploads/webflow/<file>.
// Used on every editor save (server.js) and by `npm run localize-images` for everything already saved.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'content');
const DIR = path.join(ROOT, 'uploads', 'webflow');
const REMOTE = /https?:\/\/(?:cdn\.prod\.website-files\.com|uploads-ssl\.webflow\.com|assets\.website-files\.com|assets-global\.website-files\.com|global-uploads\.webflow\.com)\/[^\s"'<>\\&]+/g;
// File names can contain brackets ("Cover-(Compressify.io).jpg"); a ")" with no "(" belongs to CSS url(...).
const clean = m => { let u = m.replace(/[;,.]+$/, ''); while (u.endsWith(')') && (u.match(/\(/g) || []).length < (u.match(/\)/g) || []).length) u = u.slice(0, -1); return u; };
const KINDS = [
  ['jpg', b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['png', b => b.slice(0, 4).toString('hex') === '89504e47'],
  ['gif', b => b.slice(0, 3).toString() === 'GIF'],
  ['webp', b => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP'],
  ['avif', b => b.slice(4, 8).toString() === 'ftyp' && /^avi[fs]$/.test(b.slice(8, 12).toString())],
  ['svg', b => /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(b.slice(0, 300).toString())]
];

// Same Webflow link → same file name every time, so an image is only ever downloaded once.
function fileName(url) {
  let last = url.split('?')[0].split('/').pop();
  for (let i = 0; i < 3; i++) { try { const d = decodeURIComponent(last); if (d === last) break; last = d; } catch { break; } }
  const base = last.replace(/\.[a-z0-9]+$/i, '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90) || 'image';
  return base;
}

const done = new Map(); // url → local path, for this run
async function download(url) {
  if (done.has(url)) return done.get(url);
  const base = fileName(url);
  const existing = fs.existsSync(DIR) && fs.readdirSync(DIR).find(f => f.replace(/\.[^.]+$/, '') === base);
  if (existing) { done.set(url, `/uploads/webflow/${existing}`); return done.get(url); }
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const kind = KINDS.find(([, test]) => test(buf));
  if (!kind) throw new Error('not an image');
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, `${base}.${kind[0]}`), buf);
  done.set(url, `/uploads/webflow/${base}.${kind[0]}`);
  return done.get(url);
}

// Returns a copy of `value` with every Webflow image link swapped for its local copy. Links that fail to
// download are left as they are and listed in `failed`, so a save never loses anything.
async function localizeImages(value) {
  const urls = new Set();
  const collect = v => { if (typeof v === 'string') (v.match(REMOTE) || []).forEach(m => urls.add(clean(m))); else if (v && typeof v === 'object') Object.values(v).forEach(collect); };
  collect(value);
  if (!urls.size) return { value, changed: 0, failed: [] };
  const map = new Map(), failed = [];
  for (const u of urls) {
    try { map.set(u, await download(u)); } catch (e) { failed.push(`${u} (${e.message})`); }
  }
  const swap = v => typeof v === 'string' ? v.replace(REMOTE, m => { const u = clean(m); return (map.get(u) || u) + m.slice(u.length); })
    : Array.isArray(v) ? v.map(swap)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v;
  return { value: swap(value), changed: map.size, failed };
}

module.exports = { localizeImages, REMOTE };
