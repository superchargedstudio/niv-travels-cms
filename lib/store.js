// File-based content store. Every post is one JSON file in content/posts, so content
// diffs cleanly in git. Each save keeps the previous version in content/revisions/<slug>/.
// Deleting moves the file to content/trash. Swap this module for a database later;
// the rest of the CMS only talks to these functions.
const fs = require('fs');
const path = require('path');
const { SLUG_RE, POST, COLLECTIONS, validatePost, validateItem } = require('./schema');

// All content lives in content/, in Git. The editor runs on Niv's laptop; `npm run publish` pushes it live.
const ROOT = path.join(__dirname, '..', 'content');
const POSTS = path.join(ROOT, 'posts');
const REVS = path.join(ROOT, 'revisions');
const TRASH = path.join(ROOT, 'trash');
const MAX_REVISIONS = 50;

class StoreError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

const readJSON = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const writeJSON = (f, d) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2) + '\n');
  fs.renameSync(tmp, f); // atomic replace, no half-written files
};
const postFile = slug => {
  if (!SLUG_RE.test(slug || '')) throw new StoreError(400, 'Invalid slug');
  return path.join(POSTS, slug + '.json');
};

// ---------- collections ----------
function getCollection(name) {
  if (!COLLECTIONS[name]) throw new StoreError(404, `No collection "${name}"`);
  const f = path.join(ROOT, name + '.json');
  return fs.existsSync(f) ? readJSON(f) : [];
}
function saveCollection(name, items) {
  if (!COLLECTIONS[name]) throw new StoreError(404, `No collection "${name}"`);
  if (!Array.isArray(items)) throw new StoreError(400, 'Expected a list');
  const errors = [], seen = new Set();
  items.forEach((it, i) => {
    validateItem(name, it).forEach(e => errors.push(`[${i}] ${e}`));
    if (seen.has(it.id)) errors.push(`[${i}] id: duplicate "${it.id}"`);
    seen.add(it.id);
  });
  if (errors.length) throw new StoreError(422, 'Fix these fields first', errors);
  writeJSON(path.join(ROOT, name + '.json'), items);
  return items;
}
// One item at a time (used by the Countries list). Renaming an item's slug updates every post that points to it.
function saveItem(name, origId, item) {
  const items = getCollection(name);
  const at = origId ? items.findIndex(i => i.id === origId) : -1;
  if (origId && at < 0) throw new StoreError(404, `No ${name} item "${origId}"`);
  const errors = validateItem(name, item, refContext());
  if (items.some((i, n) => n !== at && i.id === item.id)) errors.push(`"${item.name || item.id}" is already in the list`);
  if (errors.length) throw new StoreError(422, 'Fix these fields first', errors);
  if (at < 0) items.push(item); else items[at] = item;
  writeJSON(path.join(ROOT, name + '.json'), items);
  if (origId && origId !== item.id) rewriteRefs(name, origId, item.id);
  return item;
}
function deleteItem(name, id) {
  const users = postsUsing(name, id);
  if (users.length) throw new StoreError(409, `Still used by ${users.length} post${users.length > 1 ? 's' : ''}`, users.map(p => p.name || p.slug));
  writeJSON(path.join(ROOT, name + '.json'), getCollection(name).filter(i => i.id !== id));
}
const refKeys = name => Object.entries(POST).filter(([, f]) => (f.type === 'ref' || f.type === 'refs') && f.collection === name).map(([k]) => k);
const postsUsing = (name, id) => listPosts().filter(p => refKeys(name).some(k => [].concat(p[k] || []).includes(id)));
function rewriteRefs(name, from, to) {
  for (const p of postsUsing(name, from)) {
    for (const k of refKeys(name)) p[k] = Array.isArray(p[k]) ? p[k].map(x => x === from ? to : x) : p[k] === from ? to : p[k];
    writeJSON(postFile(p.slug), p);
  }
}
const getSettings = () => readJSON(path.join(ROOT, 'settings.json'));
const refContext = () => ({ refs: Object.fromEntries(Object.keys(COLLECTIONS).map(n => [n, new Set(getCollection(n).map(i => i.id))])) });

// ---------- posts ----------
function listPosts() {
  if (!fs.existsSync(POSTS)) return [];
  return fs.readdirSync(POSTS).filter(f => f.endsWith('.json'))
    .map(f => readJSON(path.join(POSTS, f)))
    .sort((a, b) => String(b.publishedAt || b.updatedAt || '').localeCompare(String(a.publishedAt || a.updatedAt || '')));
}
function getPost(slug) {
  const f = postFile(slug);
  if (!fs.existsSync(f)) throw new StoreError(404, `No post "${slug}"`);
  return readJSON(f);
}

function savePost(slug, data, { create = false } = {}) {
  const errors = validatePost(data, refContext());
  if (errors.length) throw new StoreError(422, 'Fix these fields first', errors);

  const target = postFile(data.slug);
  const renamed = !create && slug !== data.slug;
  if ((create || renamed) && fs.existsSync(target)) throw new StoreError(409, `A post with slug "${data.slug}" already exists`);

  let prev = null;
  if (!create) prev = getPost(slug);
  const now = new Date().toISOString();
  // Dates feed datePublished / dateModified, so they only move for real reasons:
  // - published: set once, the first time the post goes live, and never reset by unpublishing and republishing.
  //   Imported posts keep Webflow's "Created On" (the date Webflow sorted and dated them by).
  // - modified: only when something in the post actually changed. Saving an unchanged post keeps the old date.
  const stable = v => Array.isArray(v) ? v.map(stable) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined && v[k] !== '').map(k => [k, stable(v[k])])) : v;
  const content = p => JSON.stringify(stable({ ...p, createdAt: 0, updatedAt: 0, publishedAt: 0 }));
  const changed = !prev || content(data) !== content(prev);
  if (prev && changed) keepRevision(slug, prev);
  const post = { ...data, createdAt: prev?.createdAt || now, updatedAt: changed ? now : prev.updatedAt };
  post.publishedAt = prev?.publishedAt || data.publishedAt || undefined;
  if (post.status === 'published' && !post.publishedAt) post.publishedAt = data.legacy?.webflowDates?.createdOn || now;
  if (!post.publishedAt) delete post.publishedAt;

  if (renamed) {
    // carry the history over (the old address stops working unless it is added to lib/redirects.js)
    if (fs.existsSync(path.join(REVS, slug))) fs.renameSync(path.join(REVS, slug), path.join(REVS, post.slug));
    fs.unlinkSync(postFile(slug));
  }
  writeJSON(target, post);
  if (renamed) renamePostRefs(slug, post.slug);
  return post;
}
// A renamed post stays linked: other posts' "Recommended blog posts" and countries' "Top posts" follow the new slug.
function renamePostRefs(from, to) {
  const swap = arr => Array.isArray(arr) && arr.includes(from) ? arr.map(x => x === from ? to : x) : null;
  for (const p of listPosts()) { const n = swap(p.related); if (n) writeJSON(postFile(p.slug), { ...p, related: n }); }
  for (const [name, def] of Object.entries(COLLECTIONS)) {
    const keys = Object.entries(def.fields).filter(([, f]) => f.type === 'refs' && f.collection === 'posts').map(([k]) => k);
    if (!keys.length) continue;
    let touched = false;
    const items = getCollection(name).map(it => { const c = { ...it }; for (const k of keys) { const n = swap(c[k]); if (n) { c[k] = n; touched = true; } } return c; });
    if (touched) writeJSON(path.join(ROOT, name + '.json'), items);
  }
}

function keepRevision(slug, post) {
  const dir = path.join(REVS, slug);
  writeJSON(path.join(dir, (post.updatedAt || new Date().toISOString()).replace(/[:.]/g, '-') + '.json'), post);
  const all = fs.readdirSync(dir).sort();
  all.slice(0, Math.max(0, all.length - MAX_REVISIONS)).forEach(f => fs.unlinkSync(path.join(dir, f)));
}
function listRevisions(slug) {
  postFile(slug);
  const dir = path.join(REVS, slug);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).sort().reverse().map(f => {
    const r = readJSON(path.join(dir, f));
    return { id: f.replace(/\.json$/, ''), updatedAt: r.updatedAt || fs.statSync(path.join(dir, f)).mtime.toISOString(), status: r.status, title: r.name || r.title, blocks: (r.body || []).length };
  });
}
function getRevision(slug, id) {
  if (!/^[\w-]+$/.test(id)) throw new StoreError(400, 'Invalid revision');
  const f = path.join(REVS, slug, id + '.json');
  if (!fs.existsSync(f)) throw new StoreError(404, 'No such revision');
  return readJSON(f);
}

function trashPost(slug) {
  const f = postFile(slug);
  if (!fs.existsSync(f)) throw new StoreError(404, `No post "${slug}"`);
  fs.mkdirSync(TRASH, { recursive: true });
  fs.renameSync(f, path.join(TRASH, `${slug}.${Date.now()}.json`));
}

module.exports = { ROOT, StoreError, getCollection, saveCollection, saveItem, deleteItem, getSettings, listPosts, getPost, savePost, keepRevision, listRevisions, getRevision, trashPost };
