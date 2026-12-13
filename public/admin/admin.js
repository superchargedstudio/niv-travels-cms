// Niv Travels CMS editor. Plain JS, no build step.
// Settings forms come from the schema (/api/schema). The post body is edited inline on a canvas
// that looks like the published page, with photos and special blocks embedded in the text.
(() => {
  const app = document.getElementById('app');
  let SCHEMA, COLS = {}, POSTS = [], SETTINGS = {};
  let dirty = false, skipHash = false, cleanup = () => {};

  // ---------- helpers ----------
  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    kids.flat(Infinity).forEach(c => c !== null && c !== undefined && c !== false && el.append(c.nodeType ? c : String(c)));
    return el;
  }
  const slugify = s => String(s || '').replace(/['’]/g, '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  // Like replaceChildren, but skips null/false and flattens arrays (same rules as h()).
  const fill = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false).map(c => c.nodeType ? c : String(c)));
  const clone = o => JSON.parse(JSON.stringify(o));
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const fmt = d => d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const fmtDay = d => d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  async function api(method, url, body) {
    const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : await res.text();
    if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { status: res.status, details: data.details });
    if (method !== 'GET' && !url.startsWith('/api/publish') && !url.startsWith('/api/preview')) refreshPublish();
    return data;
  }
  const toastEl = document.getElementById('toast');
  function toast(msg, err) {
    toastEl.textContent = msg; toastEl.className = 'toast on' + (err ? ' err' : '');
    clearTimeout(toast.t); toast.t = setTimeout(() => toastEl.className = 'toast', 2600);
  }
  function modal(title, body, actions) {
    const close = () => m.remove();
    const m = h('div', { class: 'modal', onclick: e => e.target === m && close() },
      h('div', { class: 'modal__box', role: 'dialog', 'aria-label': title }, h('h2', {}, title), body, actions ? h('div', { class: 'modal__actions' }, actions(close)) : null));
    document.body.append(m);
    m.querySelector('input,select,button')?.focus();
    return close;
  }
  // ----- Publish button (sidebar): runs `npm run publish` on this laptop and shows what is waiting -----
  const pubBtn = document.getElementById('publish');
  async function refreshPublish() {
    try {
      const st = await api('GET', '/api/publish');
      const n = st.ready ? st.changes.length + (st.changes.length ? 0 : Math.min(st.unpushedCommits, 1)) : 0;
      pubBtn.dataset.count = n ? String(n) : '';
      pubBtn.title = !st.ready ? st.error : n ? `${n} change${n === 1 ? '' : 's'} waiting to go live` : 'Everything is live';
    } catch { /* the button still works; it reports any problem when clicked */ }
  }
  async function openPublish() {
    if (dirty) return toast('Save your changes first, then publish.', true);
    let st;
    try { st = await api('GET', '/api/publish'); } catch (e) { return toast(e.message, true); }
    if (!st.ready) return modal('Cannot publish', h('p', {}, st.error), close => [h('button', { class: 'btn', type: 'button', onclick: close }, 'OK')]);
    const note = h('input', { type: 'text', placeholder: 'Optional note, e.g. New Lima post', maxlength: 120 });
    const body = h('div', { class: 'pub' },
      st.changes.length
        ? [h('p', {}, 'These saved changes will go live:'), h('ul', { class: 'pub__list' }, st.changes.map(c => h('li', {}, c))), h('div', { class: 'f' }, h('label', {}, 'Note (optional)'), note)]
        : h('p', {}, st.unpushedCommits ? 'Earlier changes are saved but not live yet. Publish sends them.' : 'Nothing new to publish: the site already has everything you saved.'),
      h('p', { class: 'hint' }, 'Publishing checks the SEO rules, builds the site and sends it to GitHub. Cloudflare updates the website a minute or two later.'));
    modal('Publish site', body, close => {
      const go = h('button', { class: 'btn', type: 'button', disabled: !st.changes.length && !st.unpushedCommits, onclick: async () => {
        go.disabled = true; go.textContent = 'Publishing…';
        try {
          const r = await api('POST', '/api/publish', { message: note.value });
          if (r.ok) { close(); toast(r.nothing ? 'Nothing new to publish' : 'Published. The site updates in a minute or two.'); }
          else fill(body, h('p', { class: 'pub__err' }, 'Not published. Fix the problem below, save, and try again. Nothing was sent.'), h('pre', { class: 'pub__log' }, r.log.split('\n').filter(l => /✗|error|Error|fatal|rejected|denied/.test(l)).join('\n') || r.log));
        } catch (e) { fill(body, h('p', { class: 'pub__err' }, e.message)); }
        go.textContent = 'Publish'; refreshPublish();
      } }, 'Publish');
      return [h('button', { class: 'btn btn--ghost', type: 'button', onclick: close }, 'Cancel'), go];
    });
  }
  pubBtn.addEventListener('click', openPublish);
  refreshPublish();

  const setDirty = v => { dirty = v; document.querySelector('.bar__state')?.replaceWith(stateEl()); };
  const stateEl = () => h('span', { class: 'bar__state' + (dirty ? ' dirty' : '') }, dirty ? 'Unsaved changes' : 'All changes saved');
  addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- photos ----------
  const IMAGE_TYPES = 'image/jpeg,image/png,image/webp,image/gif,image/avif';
  async function uploadFile(f) {
    if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(f.type)) throw new Error(`${f.name}: upload a JPG, PNG, WebP, GIF or AVIF photo`);
    if (f.size > 15 * 1024 * 1024) throw new Error(`${f.name}: photos can be up to 15 MB`);
    const res = await fetch('/api/uploads', { method: 'POST', headers: { 'Content-Type': f.type, 'X-Filename': encodeURIComponent(f.name) }, body: f });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || 'Upload failed');
    return d.url;
  }
  const filesOf = e => [...(e.dataTransfer?.files || e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
  const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');

  // A photo slot: shows the image, uploads on click or drop, or takes a URL.
  // opts: { ratio, cover, onChange, autoOpen }
  function photo(obj, key, changed, opts = {}) {
    const wrap = h('div', { class: 'ph' + (opts.cover ? ' ph--cover' : ''), style: opts.ratio ? `aspect-ratio:${opts.ratio}` : null });
    const file = h('input', { type: 'file', accept: IMAGE_TYPES, hidden: true, onchange: e => { if (e.target.files[0]) go(e.target.files[0]); e.target.value = ''; } });
    const set = v => { if (v) obj[key] = v; else delete obj[key]; opts.onChange?.(v); changed(); };
    function draw(busySrc) {
      const src = busySrc || obj[key];
      wrap.classList.toggle('ph--empty', !src);
      fill(wrap, file,
        src ? h('img', { src, alt: '' }) : h('div', { class: 'ph__empty' }, h('b', {}, 'Drop a photo here'), h('span', {}, 'JPG, PNG or WebP, up to 15 MB')),
        busySrc ? h('div', { class: 'ph__busy' }, 'Uploading…') : null,
        h('div', { class: 'ph__acts' },
          h('button', { type: 'button', class: 'ph__btn', onclick: () => file.click() }, src ? 'Replace photo' : 'Upload photo'),
          h('button', { type: 'button', class: 'ph__btn ph__btn--ghost', onclick: askUrl }, 'Use a URL')));
    }
    function askUrl() {
      const inp = h('input', { type: 'url', class: 'ph__url', placeholder: 'https://… then Enter', value: obj[key] || '' });
      let done = false;
      const commit = ok => { if (done) return; done = true; if (ok && inp.value.trim() !== (obj[key] || '')) set(inp.value.trim()); draw(); };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commit(true); } if (e.key === 'Escape') commit(false); });
      inp.addEventListener('blur', () => commit(true));
      wrap.querySelector('.ph__acts').replaceWith(inp);
      inp.focus(); inp.select();
    }
    async function go(f) {
      const local = URL.createObjectURL(f);
      draw(local);
      try { set(await uploadFile(f)); toast('Photo uploaded'); }
      catch (e) { toast(e.message, true); }
      URL.revokeObjectURL(local); draw();
    }
    wrap.addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); wrap.classList.add('ph--over'); });
    wrap.addEventListener('dragleave', () => wrap.classList.remove('ph--over'));
    wrap.addEventListener('drop', e => { const f = filesOf(e)[0]; if (!f) return; e.preventDefault(); e.stopPropagation(); wrap.classList.remove('ph--over'); go(f); });
    wrap.pick = () => file.click();
    draw();
    return wrap;
  }

  // ---------- form fields (settings panel, shared collections) ----------
  const defaults = fields => Object.fromEntries(Object.entries(fields).filter(([, f]) => f.default !== undefined).map(([k, f]) => [k, f.default]));
  const labelEl = (def, id) => h('label', { for: id }, def.label, def.required ? h('em', {}, ' *') : null);
  const summaryOf = v => {
    if (!v || typeof v !== 'object') return '';
    const t = v.text || v.title || v.name || v.label || v.q || v.slug || v.path || '';
    return String(t).replace(/\*+/g, '').slice(0, 90);
  };
  let uid = 0;

  function field(def, obj, key, ctx) {
    const id = 'f' + (++uid);
    const set = v => { if (v === '' || v === undefined) delete obj[key]; else obj[key] = v; ctx.changed(); };
    const hint = def.hint ? h('span', { class: 'hint' }, def.hint) : null;

    switch (def.type) {
      case 'boolean':
        return h('div', { class: 'f f--check' }, h('input', { id, type: 'checkbox', checked: !!obj[key], onchange: e => set(e.target.checked) }), h('label', { for: id }, def.label), hint);
      case 'select':
        return h('div', { class: 'f' }, labelEl(def, id), h('select', { id, onchange: e => set(e.target.value) },
          def.default === undefined ? h('option', { value: '' }, '·') : null,
          def.options.map(o => h('option', { value: o, selected: obj[key] === o }, o))), hint);
      case 'ref': {
        const opts = def.collection === 'posts' ? POSTS.filter(p => p.slug !== ctx.self).map(p => [p.slug, (p.name || p.title) + (p.status !== 'published' ? ' (draft)' : '')]) : (COLS[def.collection] || []).map(i => [i.id, i.name]);
        return h('div', { class: 'f' }, labelEl(def, id), h('select', { id, onchange: e => { set(e.target.value); ctx.onInput?.(key, e.target.value); } },
          h('option', { value: '' }, '·'), opts.map(([v, t]) => h('option', { value: v, selected: obj[key] === v }, t))), hint);
      }
      case 'textarea': case 'rich':
        return h('div', { class: 'f' }, labelEl(def, id), h('textarea', { id, rows: 3, value: obj[key] || '', oninput: e => { set(e.target.value); ctx.onInput?.(key, e.target.value); } }),
          def.type === 'rich' ? h('span', { class: 'hint' }, '**bold**  *italic*  [link](https://...)') : hint);
      case 'image':
        return h('div', { class: 'f' }, h('span', { class: 'lab' }, def.label, def.required ? h('em', {}, ' *') : null), photo(obj, key, ctx.changed, { ratio: '3 / 2' }), hint);
      case 'object': {
        // Only create the nested object once something is filled in, so empty optional groups stay absent.
        const child = obj[key] ? obj[key] : {};
        const sync = () => { if (Object.keys(child).length) obj[key] = child; else delete obj[key]; };
        const sub = { ...ctx, changed: () => { sync(); ctx.changed(); } };
        const kids = Object.entries(def.fields).map(([k, f]) => field(f, child, k, sub));
        return def.flat ? kids : h('div', { class: 'group' }, h('span', { class: 'lab' }, def.label), pairUp(kids));
      }
      case 'list': return listField(def, obj, key, ctx);
      case 'refs': return refsField(def, obj, key, ctx);
      case 'blocks': return blocksField(def, obj, key, ctx);
      case 'code':
        return h('div', { class: 'f' }, labelEl(def, id), h('textarea', { id, class: 'code', rows: 6, spellcheck: 'false', value: obj[key] || '', oninput: e => set(e.target.value) }), hint);
      default: // text, slug, url, date, number
        return h('div', { class: 'f', 'data-key': key }, labelEl(def, id), h('input', {
          id, type: def.type === 'date' ? 'date' : def.type === 'url' ? 'url' : 'text', value: obj[key] || '',
          spellcheck: def.type === 'slug' ? 'false' : undefined,
          oninput: e => { let v = e.target.value; if (def.type === 'slug') v = v.toLowerCase(); set(v); ctx.onInput?.(key, v); }
        }), hint);
    }
  }
  // Many references (Webflow multi-reference): chosen items as removable, reorderable chips plus an "Add" picker.
  function refsField(def, obj, key, ctx) {
    const wrap = h('div', { class: 'f' }, h('span', { class: 'lab' }, def.label));
    const opts = () => def.collection === 'posts'
      ? POSTS.filter(p => p.slug !== ctx.self).map(p => [p.slug, (p.name || p.title) + (p.status !== 'published' ? ' (draft)' : '')])
      : (COLS[def.collection] || []).map(i => [i.id, i.name]);
    const box = h('div', { class: 'chips' });
    const draw = () => {
      const arr = obj[key] || [], all = opts(), name = id => all.find(o => o[0] === id)?.[1] || id;
      const commit = next => { if (next.length) obj[key] = next; else delete obj[key]; ctx.changed(); draw(); };
      fill(box, arr.map((id, i) => h('span', { class: 'chip' }, name(id),
          i > 0 ? h('button', { type: 'button', title: 'Move earlier', onclick: () => { const n = [...arr]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; commit(n); } }, '←') : null,
          h('button', { type: 'button', title: 'Remove', onclick: () => commit(arr.filter(x => x !== id)) }, '✕'))),
        h('select', { class: 'chips__add', onchange: e => { if (e.target.value) commit([...arr, e.target.value]); } },
          h('option', { value: '' }, '+ Add'), all.filter(([v]) => !arr.includes(v)).map(([v, t]) => h('option', { value: v }, t))));
    };
    draw();
    wrap.append(box);
    return wrap;
  }

  // Content blocks outside the post canvas (a country's write-up): one form per block, reorderable, with a type picker.
  function blocksField(def, obj, key, ctx) {
    if (!Array.isArray(obj[key])) obj[key] = [];
    const arr = obj[key], BL = SCHEMA.blocks, types = def.blocks || Object.keys(BL);
    const wrap = h('div', { class: 'f' }, h('span', { class: 'lab' }, def.label), def.hint ? h('span', { class: 'hint' }, def.hint) : null);
    const box = h('div', { class: 'list' });
    const sync = () => { if (!arr.length) delete obj[key]; else obj[key] = arr; };
    const changed = () => { sync(); ctx.changed(); };
    const redraw = () => {
      fill(box, ...arr.map((b, i) => h('div', { class: 'item' },
        h('div', { class: 'item__head' }, h('span', {}, h('b', {}, BL[b.type]?.label || b.type), ' ', summaryOf(b)), itemControls(arr, i, redraw, changed)),
        h('div', { class: 'item__body' }, BL[b.type] ? pairUp(Object.entries(BL[b.type].fields).map(([k, f]) => field(f, b, k, { ...ctx, changed }))) : h('p', { class: 'hint' }, 'Unknown block')))),
        h('select', { class: 'add', onchange: e => { const t = e.target.value; if (!t) return; arr.push({ type: t, ...defaults(BL[t].fields) }); changed(); redraw(); } },
          h('option', { value: '' }, '+ Add a block'), types.map(t => h('option', { value: t }, BL[t].label))));
    };
    redraw();
    wrap.append(box);
    return wrap;
  }

  // Short single-line fields sit two to a row.
  function pairUp(els) {
    const out = []; let buf = [];
    const short = el => el.classList?.contains('f') && el.querySelector('input:not([type=checkbox]),select') && !el.querySelector('.ph');
    els.forEach(el => {
      if (short(el)) { buf.push(el); if (buf.length === 2) { out.push(h('div', { class: 'grid2' }, buf)); buf = []; } }
      else { if (buf.length) out.push(...buf); buf = []; out.push(el); }
    });
    return [...out, ...buf];
  }

  function itemControls(arr, i, redraw, changed) {
    const move = d => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; changed(); redraw(); };
    return [
      h('button', { class: 'icon', title: 'Move up', type: 'button', onclick: () => move(-1), disabled: i === 0 }, '↑'),
      h('button', { class: 'icon', title: 'Move down', type: 'button', onclick: () => move(1), disabled: i === arr.length - 1 }, '↓'),
      h('button', { class: 'icon danger', title: 'Remove', type: 'button', onclick: () => { arr.splice(i, 1); changed(); redraw(); } }, '✕')];
  }

  function listField(def, obj, key, ctx) {
    if (!Array.isArray(obj[key])) obj[key] = [];
    const arr = obj[key];
    const wrap = h('div', { class: 'f' }, h('span', { class: 'lab' }, def.label, def.max ? h('span', { class: 'hint' }, `  up to ${def.max}`) : null));
    const box = h('div', { class: 'list' });
    const redraw = () => {
      fill(box, ...arr.map((item, i) => h('div', { class: 'item' },
        h('div', { class: 'item__head' }, h('span', {}, h('b', {}, String(i + 1).padStart(2, '0')), summaryOf(item)), itemControls(arr, i, redraw, ctx.changed)),
        h('div', { class: 'item__body' }, pairUp(Object.entries(def.of).map(([k, f]) => field(f, item, k, ctx)))))),
        (!def.max || arr.length < def.max) ? h('button', { class: 'add', type: 'button', onclick: () => { arr.push(defaults(def.of)); ctx.changed(); redraw(); } }, '+ Add ' + def.label.toLowerCase().replace(/s$/, '')) : null);
    };
    redraw();
    wrap.append(box);
    return wrap;
  }

  // A small popup menu of choices, placed under an anchor element.
  function popMenu(anchor, items) {
    document.querySelector('.menu')?.remove();
    const m = h('div', { class: 'menu' }, items.map(([label, hint, fn]) => h('button', { type: 'button', onmousedown: e => e.preventDefault(), onclick: () => { m.remove(); fn(); } }, label, hint ? h('small', {}, hint) : null)));
    const r = anchor.getBoundingClientRect();
    Object.assign(m.style, { position: 'fixed', left: Math.min(r.left, innerWidth - 340) + 'px', top: Math.min(r.bottom + 6, innerHeight - 360) + 'px' });
    document.body.append(m);
    setTimeout(() => addEventListener('mousedown', function off(e) { if (!m.contains(e.target)) { m.remove(); removeEventListener('mousedown', off); } }), 0);
    return m;
  }
  // ---------- views ----------
  function markNav(name) { document.querySelectorAll('.side__nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === name)); }

  async function listView() {
    markNav('posts');
    POSTS = await api('GET', '/api/posts');
    let tab = 'all', q = '';
    const rows = h('div', { class: 'rows' });
    const cat = id => COLS.categories.find(c => c.id === id)?.name || '';
    const draw = () => {
      const shown = POSTS.filter(p => (tab === 'all' || p.status === tab) && (!q || ([p.name, p.title, p.header, p.slug, p.city].join(' ')).toLowerCase().includes(q)));
      fill(rows, ...(shown.length ? shown.map(p => h('a', { class: 'row', href: '#/posts/' + p.slug },
        p.image ? h('img', { src: p.image, alt: '', loading: 'lazy' }) : h('span', { class: 'noimg' }),
        h('div', {}, h('b', {}, p.name || p.title), h('small', {}, `/posts/${p.slug}`)),
        h('span', { class: 'meta' }, cat(p.category), h('br'), p.city || ''),
        h('span', {}, h('span', { class: 'pill ' + p.status }, p.status)),
        h('span', { class: 'meta' }, `${p.blocks} blocks · ${p.readingTime} min`, h('br'), 'Edited ' + fmtDay(p.updatedAt))))
        : [h('div', { class: 'empty' }, 'No posts here yet.')]));
    };
    const count = s => POSTS.filter(p => s === 'all' || p.status === s).length;
    const tabs = h('div', { class: 'tabs' }, ['all', 'published', 'draft'].map(s => h('button', { type: 'button', class: s === tab ? 'on' : '', onclick: e => { tab = s; tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.currentTarget)); draw(); } }, `${s[0].toUpperCase() + s.slice(1)} (${count(s)})`)));
    fill(app, h('div', { class: 'page' },
      h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'Posts'), h('p', {}, 'Everything on the blog. Drafts are only visible here and in preview.')), h('button', { class: 'btn', type: 'button', onclick: newPost }, 'New post')),
      h('div', { class: 'filters' }, tabs, h('input', { type: 'search', placeholder: 'Search posts', oninput: e => { q = e.target.value.toLowerCase(); draw(); } })),
      rows));
    draw();
  }

  // Like Webflow: a new post opens straight in the editor and is only created on the first save.
  const newPost = () => { location.hash = '#/posts/new'; };

  function errorsBox(e) {
    return h('div', { class: 'errors' }, h('b', {}, e.message), e.details ? h('ul', {}, e.details.map(d => h('li', {}, d))) : null);
  }


  // ---------- rich text ----------
  // Posts store a tiny syntax: **bold**, *italic*, [text](url). The editor shows it as real formatting.
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const safeHref = u => /^(https?:|mailto:|\/|#)/i.test(u) ? u : '';
  const mdToHtml = s => esc(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => `<a href="${esc(safeHref(u.replace(/&amp;/g, '&')))}">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\*([^*]+)\*/g, '<i>$1</i>')
    .replace(/\n/g, '<br>');
  const wrapMd = (s, m) => { const [, a, core, b] = s.match(/^(\s*)([\s\S]*?)(\s*)$/); return a + m + core + m + b; };
  function htmlToMd(node) {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { out += n.nodeValue; continue; }
      if (n.nodeType !== 1) continue;
      const t = n.tagName, inner = htmlToMd(n);
      if (t === 'BR') out += '\n';
      else if (!inner.trim()) out += inner;
      else if (t === 'A' && n.getAttribute('href')) out += `[${inner.trim()}](${n.getAttribute('href')})`;
      else if (t === 'B' || t === 'STRONG') out += wrapMd(inner, '**');
      else if (t === 'I' || t === 'EM') out += wrapMd(inner, '*');
      else out += inner;
    }
    return out;
  }
  const clean = s => s.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  // Body text keeps line breaks (Shift+Enter), like Webflow.
  const cleanML = s => s.replace(/\u00a0/g, ' ').replace(/[ \t\r\f\v]+/g, ' ').replace(/ *\n */g, '\n').replace(/^\n+|\n+$/g, '').trim();

  // Pasted HTML (Google Docs, Word, web pages) keeps only headings, paragraphs, lists, bold, italic and links.
  function cleanPaste(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const walk = node => [...node.childNodes].map(n => {
      if (n.nodeType === 3) return esc(n.nodeValue.replace(/\s+/g, ' '));
      if (n.nodeType !== 1) return '';
      const t = n.tagName, st = n.getAttribute('style') || '';
      if (/^(SCRIPT|STYLE|META|TITLE|IMG|SVG|IFRAME|OBJECT|TEMPLATE)$/i.test(t)) return '';
      const inner = walk(n);
      if (t === 'BR') return '<br>';
      if (/^H[12]$/.test(t)) return `<h2>${inner}</h2>`;
      if (/^H[3-6]$/.test(t)) return `<${t.toLowerCase()}>${inner}</${t.toLowerCase()}>`;
      if (t === 'BLOCKQUOTE') return `<blockquote>${inner}</blockquote>`;
      if (t === 'P') return `<p>${inner}</p>`;
      if (t === 'UL' || t === 'OL' || t === 'LI') { const l = t.toLowerCase(); return `<${l}>${inner}</${l}>`; }
      if (t === 'A') { const u = safeHref(n.getAttribute('href') || ''); return u ? `<a href="${esc(u)}">${inner}</a>` : inner; }
      let s = inner;
      if (t === 'STRONG' || (t === 'B' && !/font-weight:\s*(normal|400)/.test(st)) || /font-weight:\s*(bold|[6-9]00)/.test(st)) s = `<b>${s}</b>`;
      if (t === 'EM' || t === 'I' || /font-style:\s*italic/.test(st)) s = `<i>${s}</i>`;
      return s;
    }).join('');
    return walk(doc.body);
  }

  // ---------- post editor ----------
  async function editorView(slug) {
    const K = { P: SCHEMA.post, slugKey: 'slug', bodyKey: 'body', bodyLabel: 'Post content', back: '#/posts', backLabel: '← Posts', fresh: 'New post' };
    markNav('posts');
    let post, orig = slug === 'new' ? null : slug;
    try {
      [post, POSTS] = await Promise.all([orig ? api('GET', '/api/posts/' + orig) : { status: 'draft', author: COLS.authors[0]?.id, disclosure: SETTINGS.disclosure, body: [] }, api('GET', '/api/posts')]);
    }
    catch (e) { fill(app, h('div', { class: 'page' }, errorsBox(e), h('a', { href: K.back }, 'Back'))); return; }

    const P = K.P, BL = SCHEMA.blocks;
    let mode = 'edit', device = localStorage.getItem('cms.device') || 'desktop', errors = null;
    let flow, islands = new Map(), bodyEls = [], plusAt = null, syncT, tocSig = '';
    const hooks = [], sideHooks = []; // small things that refresh on every change (SEO preview, header crumbs)

    // ----- shell -----
    const bar = h('div', { class: 'bar' });
    const errHost = h('div', { class: 'errhost' });
    const cvwrap = h('div', { class: 'cvwrap' });
    // Settings live in the main column: details and SEO above the canvas, everything else below it.
    const sideTop = h('div', { class: 'meta meta--top' }), sideBottom = h('div', { class: 'meta meta--bottom' }), canvasHost = h('div');
    const side = { querySelector: q => sideTop.querySelector(q) || sideBottom.querySelector(q), contains: n => sideTop.contains(n) || sideBottom.contains(n) };
    cvwrap.append(sideTop, canvasHost, sideBottom);
    const frame = h('iframe', { title: 'Preview' });
    const stage = h('div', { class: 'pv__stage' }, frame);
    const pv = h('div', { class: 'pv' }, stage);
    const work = h('div', { class: 'work' }, h('div', { class: 'col' }, errHost, cvwrap, pv));

    const changed = () => { if (!dirty) setDirty(true); hooks.forEach(f => f()); sideHooks.forEach(f => f()); drawBarTitle(); if (mode === 'preview') refresh(); };
    const ctx = { self: orig, changed, onInput: () => {} };
    let slugAuto = !orig; // the slug follows the name until it's edited, like Webflow

    // ----- inline editable text -----
    const noEnter = e => { if (e.key === 'Enter') e.preventDefault(); };
    const pastePlain = e => { e.preventDefault(); e.stopPropagation(); document.execCommand('insertText', false, clean(e.clipboardData.getData('text/plain'))); };
    function plainEdit(tag, cls, obj, key, ph, after) {
      const el = h(tag, { class: 'ed-t ' + (cls || ''), contenteditable: 'plaintext-only', 'data-ph': ph, onkeydown: noEnter, onpaste: pastePlain });
      el.textContent = obj[key] || '';
      el.addEventListener('input', () => {
        const v = clean(el.textContent);
        if (!v && el.textContent) el.textContent = '';
        if (v) obj[key] = v; else delete obj[key];
        after?.(v); changed();
      });
      return el;
    }
    function richEdit(tag, cls, obj, key, ph) {
      const el = h(tag, { class: 'ed-t ' + (cls || ''), contenteditable: 'true', 'data-rich': 'inline', 'data-ph': ph, onkeydown: noEnter, onpaste: pastePlain });
      el.innerHTML = mdToHtml(obj[key] || '');
      el.addEventListener('input', () => {
        const v = clean(htmlToMd(el));
        if (!v && el.innerHTML) el.innerHTML = '';
        if (v) obj[key] = v; else delete obj[key];
        changed();
      });
      return el;
    }

    // The intro text is both the handwritten intro under the header and the meta description.
    function introEl() {
      const count = h('span', { class: 'count' });
      const upd = () => { const n = (post.intro || '').length; count.textContent = `${n} / 160 · also the meta description`; count.classList.toggle('over', n > 160); };
      upd(); hooks.push(upd);
      return h('div', { class: 'cv-intro' }, plainEdit('p', 'cv-deck', post, 'intro', 'Intro text (required). The handwritten intro, also used as the meta description.'), count);
    }

    // ----- header -----
    function header() {
      const hero = post.hero || {};
      const heroSync = () => { if (Object.values(hero).some(Boolean)) post.hero = hero; else delete post.hero; };
      const crumbs = h('div', { class: 'cv-hero__crumbs' });
      const drawCrumbs = () => crumbs.textContent = ['Journal', (post.countries || []).map(id => COLS.countries.find(c => c.id === id)?.name).filter(Boolean).join(', '), COLS.categories.find(c => c.id === post.category)?.name].filter(Boolean).join('   ·   ');
      drawCrumbs(); hooks.push(drawCrumbs);
      const title = plainEdit('h1', 'cv-hero__title', post, 'header', 'Header (H1)');
      const alt = h('input', { type: 'text', value: hero.alt || '', placeholder: 'Optional: describe the photo', oninput: e => { hero.alt = e.target.value.trim(); if (!hero.alt) delete hero.alt; heroSync(); changed(); } });
      return [
        h('div', { class: 'cv-hero' },
          photo(hero, 'src', () => { heroSync(); changed(); }, { cover: true }),
          h('div', { class: 'cv-hero__text' }, crumbs, title)),
        h('div', { class: 'cv-herometa' },
          h('label', {}, h('span', {}, 'Header photo alt text'), alt),
          h('label', {}, h('span', {}, 'Photo caption'), h('input', { type: 'text', value: hero.caption || '', placeholder: 'Optional handwritten caption', oninput: e => { hero.caption = e.target.value.trim(); if (!hero.caption) delete hero.caption; heroSync(); changed(); } }))),
        h('div', { class: 'cv-col' },
          introEl(),
          richEdit('p', 'cv-disc', post, 'disclosure', 'Optional affiliate disclosure. Leave empty to hide it.'))];
    }

    // ----- body: one rich text flow with blocks embedded, like Webflow's rich text -----
    // Same rule as the site (gygScript in lib/render.js): GetYourGuide widgets need GetYourGuide's loader script.
    function gygLoader(html = '') {
      if (!/data-gyg-(widget|href)/.test(html) || /widget\.getyourguide\.com\/dist\//.test(html)) return '';
      const id = (html.match(/data-gyg-partner-id="([A-Z0-9]+)"/i) || [])[1];
      return `<script async defer src="https://widget.getyourguide.com/dist/pa.umd.production.min.js"${id ? ` data-gyg-partner-id="${id}"` : ''}><\/script>`;
    }
    function videoSrc(u = '') {
      let m = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
      if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
      m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/);
      return m ? `https://player.vimeo.com/video/${m[1]}` : '';
    }
    const isIsl = n => n?.nodeType === 1 && islands.has(n);
    const emptyP = () => h('p', {}, h('br'));
    const isEmptyP = n => (n?.tagName === 'P' || n?.tagName === 'DIV') && !isIsl(n) && !n.textContent.trim();
    const topBlock = n => { while (n && n.parentNode !== flow) { if (n === flow) return null; n = n.parentNode; } return n?.nodeType === 1 ? n : null; };
    const editHost = n => (n?.nodeType === 1 ? n : n?.parentElement)?.closest('[contenteditable]');
    const pad = n => String(n).padStart(2, '0');

    const TEXT_TYPES = ['heading', 'paragraph', 'quote', 'list'];
    function textEl(b) {
      if (b.type === 'heading') { const el = h(/^h[2-6]$/.test(b.level) ? b.level : 'h2'); el.textContent = b.text || ''; if (b.tocLabel) el.dataset.toc = b.tocLabel; return el; }
      if (b.type === 'paragraph') { const el = h('p'); el.innerHTML = mdToHtml(b.text); return el; }
      if (b.type === 'quote') { const el = h('blockquote'); el.innerHTML = mdToHtml(b.text); return el; }
      const el = h(b.ordered ? 'ol' : 'ul');
      (b.items || []).forEach(it => { const li = h('li'); li.innerHTML = mdToHtml(it.text); el.append(li); });
      return el;
    }

    function island(b) {
      const el = h('div', { class: 'isl', contenteditable: 'false', 'data-type': b.type });
      islands.set(el, b);
      drawIsland(el, b);
      return el;
    }
    function moveIsland(el, dir) {
      const step = n => dir < 0 ? n.previousElementSibling : n.nextElementSibling;
      let t = step(el); while (t && isEmptyP(t)) t = step(t);
      if (!t) return;
      dir < 0 ? t.before(el) : t.after(el);
      ensureSpots(); sync(); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    function rows(arr, make, addLabel, redraw) {
      return [...arr.map((it, i) => h('div', { class: 'cv-row' }, make(it, i), h('div', { class: 'cv-row__ctl' }, itemControls(arr, i, redraw, changed)))),
        h('button', { class: 'cv-add', type: 'button', onclick: () => { arr.push({}); redraw(); } }, addLabel)];
    }
    function fig(obj, ratio, withLink) {
      const inp = (k, ph, type = 'text') => h('input', { type, class: 'cv-alt', value: obj[k] || '', placeholder: ph, oninput: e => { const v = e.target.value.trim(); if (v) obj[k] = v; else delete obj[k]; changed(); } });
      return h('figure', { class: 'cv-fig' }, photo(obj, 'src', changed, { ratio }), plainEdit('figcaption', '', obj, 'caption', 'Add a handwritten caption'),
        h('div', { class: 'cv-meta' }, inp('alt', 'Alt text (optional)'), withLink ? inp('link', 'Link when clicked (optional)  https://', 'url') : null));
    }
    function drawIsland(el, b) {
      const redraw = () => { drawIsland(el, b); sync(); };
      // Price tiers and bookable links share one editor: header bar (with an "Includes links" switch), then cards.
      function cardsIsland(b, list, keys, links, extra, ph) {
        const sub = t => plainEdit('span', 'for', t, keys.sub, ph.sub);
        return h('div', { class: 'cv-tours' + (links ? ' cv-tours--links' : ' cv-tours--plain') },
          h('div', { class: 'cv-tours__head' }, ph.name ? h('span', { class: 'lvl', 'data-lvl': 'head' }) : null, ph.name ? plainEdit('h3', '', b, 'name', ph.name) : h('span', { class: 'cv-tours__sp' }), extra,
            h('label', { class: 'cv-switch', title: 'Turn on to give each row a link with the arrow' },
              h('input', { type: 'checkbox', checked: links, onchange: e => { b.links = e.target.checked; redraw(); } }),
              h('span', { class: 'cv-switch__ui' }), 'Includes links')),
          rows(list, t => h('div', { class: 'cv-tour' },
            links ? sub(t) : null,
            h('div', {},
              h('div', { class: 'cv-tour__t' }, h('span', { class: 'lvl', 'data-lvl': 'name' }), plainEdit('h5', '', t, keys.title, ph.title),
                h('button', { type: 'button', class: 'pick' + (t.pick ? ' on' : ''), title: "Mark as Niv's pick", onclick: () => { t.pick = !t.pick; if (!t.pick) delete t.pick; redraw(); } }, "Niv's pick")),
              links ? null : sub(t),
              richEdit('p', '', t, 'text', ph.text),
              links ? h('input', { type: 'url', class: 'cv-url', value: t.url || '', placeholder: 'Link  https://', oninput: e => { const v = e.target.value.trim(); if (v) t.url = v; else delete t.url; changed(); } }) : null),
            links ? h('span', { class: 'arr' }, '→') : null), ph.add, redraw));
      }
      const kill = () => { el.remove(); ensureSpots(); sync(); };
      let body;
      switch (b.type) {
        case 'image': body = fig(b, '3 / 2', true); break;
        case 'video': {
          const frameBox = h('div', { class: 'cv-video' });
          const drawVid = () => { const src = videoSrc(b.url); fill(frameBox, src ? h('iframe', { src, title: 'Video', allowfullscreen: true }) : h('div', { class: 'cv-video__empty' }, 'Paste a YouTube or Vimeo link below')); };
          drawVid();
          body = h('figure', { class: 'cv-fig' }, frameBox, plainEdit('figcaption', '', b, 'caption', 'Optional caption'),
            h('input', { type: 'url', class: 'cv-url', value: b.url || '', placeholder: 'https://www.youtube.com/watch?v=...', oninput: e => { const v = e.target.value.trim(); if (v) b.url = v; else delete b.url; drawVid(); changed(); } }));
          break;
        }
        case 'embed': {
          // Shown in a sandbox here so widgets (GetYourGuide etc.) can be checked without touching the editor.
          const pv = h('iframe', { class: 'cv-embed__pv', sandbox: 'allow-scripts allow-popups', title: 'Embed preview' });
          const drawPv = debounce(() => { pv.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=League+Gothic&family=Shadows+Into+Light&family=Geist:wght@400;600&display=swap"><style>body{margin:0;padding:14px;font:15px/1.5 Geist,system-ui,sans-serif;color:#0e1615} .linkhighlight:has(> h3, > p) { position: relative; background: #fbf8f2; padding: 24px 26px 24px; font-size: 17px; line-height: 1.6; box-shadow: 0 20px 40px -26px rgba(11,42,46,.45); rotate: -.6deg; border-left: 4px solid #e5562e; } .linkhighlight h3 { margin: 0 0 6px; font-family: "Shadows Into Light",cursive; font-weight: 400; font-size: 30px; line-height: 1.05; text-transform: none; letter-spacing: 0; color: #e5562e; } .linkhighlight h4 { margin: 0 0 10px !important; font-family: Geist,system-ui,sans-serif; font-size: 15px; font-weight: 600; color: rgba(14,22,21,.62); } .linkhighlight h4 i { font-style: normal; } .linkhighlight p { margin: 0 0 10px; } .linkhighlight p:last-child { margin-bottom: 0; } .linkhighlight a:not(.rich-text-button) { color: #e5562e; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; } .linkhighlight .rich-text-button { display: inline-flex; margin-top: 8px; padding: 12px 22px 10px; font-family: "League Gothic",sans-serif; font-size: 20px; line-height: 1; letter-spacing: .05em; text-transform: uppercase; background: #e5562e; color: #f2ece2; border: 2px solid #e5562e; transition: background .25s, color .25s; } .linkhighlight .rich-text-button:hover { background: transparent; color: #e5562e; } </style></head><body>${/data-gyg-|data-skyscanner-widget/.test(b.html || '') ? `<div style="background:${/data-gyg-/.test(b.html || '') ? '#fff' : '#fbf8f2'};padding:22px 24px 20px;box-shadow:0 20px 40px -26px rgba(11,42,46,.45);rotate:-.6deg;border-left:4px solid #e5562e;margin:6px">${b.html}</div>` : (b.html || '<p style="color:#999;padding:16px">The preview of your code shows here.</p>')}${gygLoader(b.html)}</body></html>`; }, 500);
          drawPv();
          body = h('div', { class: 'cv-embed' },
            h('input', { type: 'text', class: 'cv-alt', value: b.label || '', placeholder: 'Name it so you can find it, e.g. GetYourGuide: Lima food tours', oninput: e => { const v = e.target.value.trim(); if (v) b.label = v; else delete b.label; changed(); } }),
            h('textarea', { class: 'code', rows: 6, spellcheck: 'false', placeholder: 'Paste the embed code (HTML, script tags allowed)', value: b.html || '', oninput: e => { if (e.target.value.trim()) b.html = e.target.value; else delete b.html; drawPv(); changed(); } }),
            pv);
          break;
        }
        case 'imagePair': b.left ||= {}; b.right ||= {}; body = h('div', { class: 'cv-pair' }, fig(b.left, '4 / 5'), fig(b.right, '4 / 5')); break;
        case 'highlight': body = h('div', { class: 'cv-tip cv-hl' },
          plainEdit('b', '', b, 'title', 'Title, e.g. Studio Santorini'),
          plainEdit('span', 'cv-hl__s', b, 'subtitle', 'Subtitle, e.g. Canggu rental recommendation'),
          richEdit('p', '', b, 'text', 'Why you recommend it'),
          h('div', { class: 'cv-hl__btn' }, plainEdit('span', 'cv-hl__b', b, 'button', 'Button label'),
            h('input', { type: 'url', class: 'cv-url', value: b.url || '', placeholder: 'Button link  https://', oninput: e => { const v = e.target.value.trim(); if (v) b.url = v; else delete b.url; changed(); } })));
          break;
        case 'tip': body = h('div', { class: 'cv-tip' }, plainEdit('b', '', b, 'label', 'Pro tip'), richEdit('p', '', b, 'text', 'The tip itself')); break;
        case 'dish': body = h('div', { class: 'cv-dish' }, h('span', { class: 'n' }, '00'), h('span', { class: 'lvl', title: 'Heading level of the title, set by the heading above this list' }), plainEdit('h3', '', b, 'name', 'Name'), richEdit('p', '', b, 'text', 'What it is and where to get it')); break;
        case 'tours': b.items ||= []; body = cardsIsland(b, b.items, { title: 'title', sub: 'for' }, b.links !== false, null, { name: null, title: 'Name (optional)', sub: 'Best for…', text: 'One or two lines on why', add: '+ Add row' }); break;
        case 'tier': b.spots ||= []; body = cardsIsland(b, b.spots, { title: 'name', sub: 'area' }, b.links === true, null, { name: null, title: 'Place', sub: 'Area…', text: 'What to order and why', add: '+ Add place' }); break;
        case 'faq': b.items ||= [];
          body = h('div', { class: 'cv-faq' }, rows(b.items, q => h('div', { class: 'cv-q' }, plainEdit('div', 'cv-q__q', q, 'q', 'Question'), richEdit('p', '', q, 'a', 'Answer')), '+ Add question', redraw));
          break;
        default: body = h('p', { class: 'hint' }, `Unknown block "${b.type}"`);
      }
      fill(el, 
        h('div', { class: 'isl__bar' }, h('span', { class: 'isl__tag' }, BL[b.type]?.label || b.type), h('span', { class: 'isl__sp' }),
          h('button', { class: 'icon', type: 'button', title: 'Move up', onclick: () => moveIsland(el, -1) }, '↑'),
          h('button', { class: 'icon', type: 'button', title: 'Move down', onclick: () => moveIsland(el, 1) }, '↓'),
          h('button', { class: 'icon danger', type: 'button', title: 'Remove block', onclick: kill }, '✕')),
        body);
    }

    // There must always be a line to type on before, between and after blocks.
    function ensureSpots() {
      if (!flow.firstElementChild || isIsl(flow.firstElementChild)) flow.prepend(emptyP());
      [...flow.children].forEach(n => { if (isIsl(n) && (!n.nextElementSibling || isIsl(n.nextElementSibling))) n.after(emptyP()); });
    }
    function readFlow() {
      const out = []; bodyEls = [];
      const push = (b, n) => { out.push(b); bodyEls.push(n); };
      for (const n of flow.childNodes) {
        if (n.nodeType === 3) { const t = clean(n.nodeValue); if (t) push({ type: 'paragraph', text: t }, n); continue; }
        if (n.nodeType !== 1) continue;
        if (islands.has(n)) { push(islands.get(n), n); continue; }
        const t = n.tagName;
        if (/^H[1-6]$/.test(t)) {
          const text = clean(n.textContent);
          // The page's only H1 is the Header field, so an H1 in the body becomes an H2.
          if (text) push({ type: 'heading', level: t === 'H1' ? 'h2' : t.toLowerCase(), text, ...((t === 'H1' || t === 'H2') && n.dataset.toc ? { tocLabel: n.dataset.toc } : {}) }, n);
        } else if (t === 'BLOCKQUOTE') {
          const text = cleanML(htmlToMd(n));
          if (text) push({ type: 'quote', text }, n);
        } else if (t === 'UL' || t === 'OL') {
          const items = [...n.querySelectorAll('li')].map(li => cleanML(htmlToMd(li))).filter(Boolean).map(text => ({ text }));
          if (items.length) push({ type: 'list', ...(t === 'OL' ? { ordered: true } : {}), items }, n);
        } else {
          const text = cleanML(htmlToMd(n));
          if (text) push({ type: 'paragraph', text }, n);
        }
      }
      return out;
    }
    function sync() {
      clearTimeout(syncT);
      flow.querySelectorAll('[style]').forEach(n => { if (!n.closest('.isl')) n.removeAttribute('style'); });
      post[K.bodyKey] = readFlow();
      numberDishes();
      const sig = [...flow.children].filter(n => n.tagName === 'H2').map(n => n.textContent).join('|');
      if (sig !== tocSig) { tocSig = sig; drawToc?.(); }
      changed();
    }
    // Same rule as the site (numberItems in lib/render.js): titles sit one level below the heading above them,
    // and every heading starts the count again at 01.
    function numberDishes() {
      let last = 1, parent = null, n = 0;
      for (const el of flow.children) {
        if (/^H[1-6]$/.test(el.tagName) && el.textContent.trim()) {
          last = el.tagName === 'H1' ? 2 : +el.tagName[1];
          parent = null;
        } else if (islands.get(el)?.type === 'dish') {
          if (parent === null) { parent = last; n = 0; }
          el.querySelector('.n').textContent = pad(++n);
          el.querySelector('.lvl').textContent = 'H' + Math.min(parent + 1, 6);
        } else if (['tier', 'tours'].includes(islands.get(el)?.type)) {
          // Same rule as the site: the header is one level below the heading above; card names one below that.
          const b = islands.get(el), head = Math.min(last + 1, 6), name = Math.min(last + 1, 6);
          el.querySelectorAll('.lvl[data-lvl=head]').forEach(x => x.textContent = 'H' + head);
          el.querySelectorAll('.lvl[data-lvl=name]').forEach(x => x.textContent = 'H' + name);
        }
      }
    }
    const flush = () => { if (flow) { clearTimeout(syncT); post[K.bodyKey] = readFlow(); } };

    function insertBlock(type, at) {
      // `at` is an empty line: headings and lists format it, anything else replaces it.
      if (TEXT_TYPES.includes(type)) {
        flow.focus();
        const r = document.createRange(); r.selectNodeContents(at); r.collapse(true);
        getSelection().removeAllRanges(); getSelection().addRange(r);
        if (type === 'list') document.execCommand('insertUnorderedList');
        else document.execCommand('formatBlock', false, type === 'quote' ? '<blockquote>' : '<h2>');
        return;
      }
      const b = { type, ...defaults(BL[type].fields) };
      if (type === 'tours' || type === 'faq') b.items = [{}];
      if (type === 'tier') b.spots = [{}];
      const el = island(b);
      at.replaceWith(el);
      ensureSpots(); sync(); hidePlus();
      if (type === 'image') el.querySelector('.ph').pick();
      else ([...el.querySelectorAll('.ed-t, textarea, input[type=url]')].find(n => !(n.value ?? n.textContent)) || el.querySelector('.ed-t'))?.focus();
    }
    const MENU = () => [['Heading', 'H2, shows in the contents list', 'heading'], ['Bulleted list', '', 'list'], ['Quote', '', 'quote'], ...Object.entries(BL).filter(([t]) => !TEXT_TYPES.includes(t)).map(([t, s]) => [s.label, s.hint || '', t])];
    const openInsert = (anchor, at) => popMenu(anchor, MENU().map(([l, hnt, t]) => [l, hnt, () => insertBlock(t, at)]));

    async function dropPhotos(files, after) {
      for (const f of files) {
        const b = { type: 'image' }, el = island(b);
        after ? after.after(el) : flow.append(el);
        after = el;
        const local = URL.createObjectURL(f);
        el.querySelector('img, .ph__empty')?.replaceWith(h('img', { src: local, alt: '' }));
        ensureSpots(); sync();
        try { b.src = await uploadFile(f); } catch (e) { toast(e.message, true); }
        URL.revokeObjectURL(local); drawIsland(el, b); sync();
      }
    }

    function buildFlow() {
      islands = new Map();
      flow = h('div', { class: 'cv-flow', contenteditable: 'true', 'data-rich': 'flow', spellcheck: 'true' });
      (post[K.bodyKey] || []).forEach(b => flow.append(TEXT_TYPES.includes(b.type) ? textEl(b) : island(b)));
      ensureSpots();
      flow.addEventListener('input', e => { if (e.target !== flow) return; changed(); clearTimeout(syncT); syncT = setTimeout(() => { ensureSpots(); sync(); }, 250); });
      flow.addEventListener('keydown', e => {
        if (e.target !== flow) return;
        // Enter at the end of a quote starts a normal paragraph, not another quote.
        if (e.key === 'Enter' && !e.shiftKey) {
          const s = getSelection(), blk = s.isCollapsed && topBlock(s.anchorNode);
          if (blk?.tagName === 'BLOCKQUOTE') {
            const r = document.createRange(); r.selectNodeContents(blk); r.setStart(s.anchorNode, s.anchorOffset);
            if (r.toString() === '') {
              e.preventDefault();
              const p = emptyP(); blk.after(p);
              if (!blk.textContent.trim()) blk.remove();
              const c = document.createRange(); c.setStart(p, 0); c.collapse(true); s.removeAllRanges(); s.addRange(c);
              sync();
            }
          }
          return;
        }
        if (e.key !== 'Backspace' && e.key !== 'Delete') return;
        // Don't let Backspace/Delete at the edge of a line swallow the photo or block next to it.
        const s = getSelection(); if (!s.isCollapsed || !s.rangeCount) return;
        const blk = topBlock(s.anchorNode); if (!blk) return;
        const r = document.createRange(); r.selectNodeContents(blk);
        e.key === 'Backspace' ? r.setEnd(s.anchorNode, s.anchorOffset) : r.setStart(s.anchorNode, s.anchorOffset);
        const nb = e.key === 'Backspace' ? blk.previousElementSibling : blk.nextElementSibling;
        if (r.toString() === '' && isIsl(nb)) {
          e.preventDefault();
          if (isEmptyP(blk) && blk.previousElementSibling && blk.nextElementSibling && !isIsl(e.key === 'Backspace' ? blk.nextElementSibling : blk.previousElementSibling)) { blk.remove(); ensureSpots(); sync(); }
          nb.classList.remove('pulse'); void nb.offsetWidth; nb.classList.add('pulse');
        }
      });
      flow.addEventListener('paste', e => {
        if (editHost(e.target) !== flow) return;
        e.preventDefault();
        const files = filesOf(e);
        if (files.length) return dropPhotos(files, topBlock(getSelection().anchorNode));
        const html = e.clipboardData.getData('text/html');
        if (html) document.execCommand('insertHTML', false, cleanPaste(html));
        else {
          const parts = e.clipboardData.getData('text/plain').split(/\n\s*\n|\r\n\s*\r\n/).map(clean).filter(Boolean);
          if (parts.length > 1) document.execCommand('insertHTML', false, parts.map(p => `<p>${esc(p)}</p>`).join(''));
          else document.execCommand('insertText', false, parts[0] || '');
        }
      });
      flow.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
      flow.addEventListener('drop', e => {
        const files = filesOf(e); if (!files.length) return;
        e.preventDefault();
        const pos = document.caretRangeFromPoint?.(e.clientX, e.clientY);
        dropPhotos(files, pos ? topBlock(pos.startContainer) : null);
      });
      return flow;
    }

    // ----- floating format toolbar and the "+" for empty lines -----
    const TB = h('div', { class: 'tb', role: 'toolbar' });
    const PLUS = h('button', { class: 'plus', type: 'button', title: 'Add a photo or block', onmousedown: e => e.preventDefault(), onclick: e => plusAt && openInsert(e.currentTarget, plusAt) }, '+');
    document.body.append(TB);
    let linkRange = null;
    const hideTB = () => { TB.className = 'tb'; };
    const hidePlus = () => { PLUS.classList.remove('on'); plusAt = null; };
    const linkAt = n => (n?.nodeType === 1 ? n : n?.parentElement)?.closest('a');
    const cmd = (c, v = null) => { document.execCommand(c, false, v); drawTB(); };
    function place(rect) {
      const w = TB.offsetWidth, x = Math.max(8, Math.min(innerWidth - w - 8, rect.left + rect.width / 2 - w / 2));
      TB.style.left = x + 'px'; TB.style.top = Math.max(8, rect.top - TB.offsetHeight - 10) + 'px';
    }
    function blockFmt(tag) {
      const blk = topBlock(getSelection().anchorNode); const cur = blk?.tagName.toLowerCase();
      if (tag === 'ul' || tag === 'ol') return cmd(tag === 'ul' ? 'insertUnorderedList' : 'insertOrderedList');
      if (cur === 'ul' || cur === 'ol') document.execCommand(cur === 'ul' ? 'insertUnorderedList' : 'insertOrderedList');
      cmd('formatBlock', `<${cur === tag ? 'p' : tag}>`);
    }
    function drawTB() {
      if (TB.classList.contains('link')) return;
      const s = getSelection();
      const host = s.rangeCount ? editHost(s.anchorNode) : null;
      if (!host?.dataset.rich || s.isCollapsed || editHost(s.focusNode) !== host) return hideTB();
      const inFlow = host === flow, blk = inFlow ? topBlock(s.anchorNode) : null, tag = blk?.tagName;
      const b = (label, title, on, fn, cls = '') => h('button', { type: 'button', title, class: (on ? 'on ' : '') + cls, onmousedown: e => { e.preventDefault(); fn(); } }, label);
      fill(TB, 
        b('B', 'Bold  ⌘B', document.queryCommandState('bold'), () => cmd('bold'), 'tb-b'),
        b('I', 'Italic  ⌘I', document.queryCommandState('italic'), () => cmd('italic'), 'tb-i'),
        b('Link', 'Link  ⌘K', !!linkAt(s.anchorNode), openLink),
        inFlow ? [h('span', { class: 'sep' }),
          b('H2', 'Big heading (in contents list)', tag === 'H2', () => blockFmt('h2')),
          b('H3', 'Small heading', tag === 'H3', () => blockFmt('h3')),
          b('H4', 'Smaller heading', tag === 'H4', () => blockFmt('h4')),
          b('“ ”', 'Quote', tag === 'BLOCKQUOTE', () => blockFmt('blockquote')),
          b('¶', 'Paragraph', tag === 'P', () => blockFmt('p')),
          b('• List', 'Bulleted list', tag === 'UL', () => blockFmt('ul')),
          b('1. List', 'Numbered list', tag === 'OL', () => blockFmt('ol'))] : null);
      TB.className = 'tb on';
      place(s.getRangeAt(0).getBoundingClientRect());
    }
    function openLink() {
      const s = getSelection(); if (!s.rangeCount) return;
      const host = editHost(s.anchorNode); if (!host?.dataset.rich) return;
      const a = linkAt(s.anchorNode);
      linkRange = s.getRangeAt(0).cloneRange();
      if (a) linkRange.selectNodeContents(a);
      if (linkRange.collapsed) return toast('Select some text to link first');
      const rect = linkRange.getBoundingClientRect();
      const inp = h('input', { type: 'url', placeholder: 'Paste a link and press Enter', value: a?.getAttribute('href') || '' });
      const done = url => {
        TB.classList.remove('link'); host.focus();
        s.removeAllRanges(); s.addRange(linkRange);
        if (url === '') document.execCommand('unlink');
        else if (url) { if (!safeHref(url)) return toast('Links must start with https://, / or #', true); document.execCommand('createLink', false, url); }
        hideTB();
      };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done(inp.value.trim()); } if (e.key === 'Escape') { e.preventDefault(); done(null); } });
      fill(TB, inp, h('button', { type: 'button', onmousedown: e => e.preventDefault(), onclick: () => done(inp.value.trim()) }, 'Apply'), a ? h('button', { type: 'button', onmousedown: e => e.preventDefault(), onclick: () => done('') }, 'Remove') : null);
      TB.className = 'tb on link';
      place(rect); inp.focus(); inp.select();
    }
    function drawPlus() {
      const s = getSelection();
      const blk = s.rangeCount && s.isCollapsed && editHost(s.anchorNode) === flow ? topBlock(s.anchorNode) : null;
      if (blk && isEmptyP(blk)) {
        plusAt = blk; PLUS.classList.add('on');
        PLUS.style.top = (blk.offsetTop + blk.offsetHeight / 2 - 15) + 'px';
      } else if (!document.querySelector('.menu')) hidePlus();
    }
    const onSel = () => requestAnimationFrame(() => { drawTB(); if (flow?.isConnected) drawPlus(); });
    const onKey = e => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); save(); }
      if ((e.metaKey || e.ctrlKey) && e.key === 'k' && editHost(getSelection().anchorNode)?.dataset.rich) { e.preventDefault(); openLink(); }
    };
    document.addEventListener('selectionchange', onSel);
    addEventListener('keydown', onKey);
    cvwrap.addEventListener('scroll', () => { if (TB.classList.contains('link')) return; drawTB(); });
    cleanup = () => { document.removeEventListener('selectionchange', onSel); removeEventListener('keydown', onKey); TB.remove(); document.querySelector('.menu')?.remove(); };

    function drawCanvas() {
      hooks.length = 0; tocSig = '';
      const flowEl = buildFlow();
      const addEnd = h('button', { class: 'cv-addblock', type: 'button', onclick: e => { const p = emptyP(); flow.append(p); openInsert(e.currentTarget, p); } }, '+ Add a block');
      fill(canvasHost, h('article', { class: 'cv' },
        ...header(),
        h('div', { class: 'cv-col cv-body' }, flowEl, PLUS, addEnd,
          h('div', { class: 'cv-end' }, h('span', { class: 'cv-end__lab' }, 'Sign-off'), plainEdit('p', 'cv-signoff', post, 'signoff', 'Optional handwritten sign-off. Leave empty to hide it.'))),
        h('p', { class: 'cv-help' }, 'Select text to format it. Shift+Enter adds a line break. On an empty line, press + to add a photo, video, HTML embed or any other block. Drop or paste photos anywhere in the body.')));
      tocSig = [...flow.children].filter(n => n.tagName === 'H2').map(n => n.textContent).join('|');
      numberDishes();
    }

    // ----- settings panel (always open) -----
    const panel = (title, note, ...kids) => h('section', { class: 'pn' }, h('h3', {}, title, note ? h('small', {}, note) : null), h('div', { class: 'pn__body' }, kids));
    let drawToc = null;

    function seoPanel() {
      const count = (n, max) => h('span', { class: 'count' + (n > max ? ' over' : '') }, `${n} / ${max}`);
      const t = h('input', { id: 'seo-t', type: 'text', value: post.title || '', oninput: e => { const v = e.target.value; if (v.trim()) post.title = v; else delete post.title; changed(); } });
      const tl = h('label', { for: 'seo-t' });
      const upd = () => { const title = post.title || ''; fill(tl, 'Title (SEO title)', h('em', {}, ' *'), count(title.length, 70)); };
      upd(); sideHooks.push(upd);
      return panel('SEO', 'Search and sharing',
        h('div', { class: 'f' }, tl, t, h('span', { class: 'hint' }, 'Shown in search results as "<title> | Niv Travels", like Webflow.')));
    }
    // Everything in post.seo is optional and falls back like Webflow's post template (lib/seo.js), so it sits below the post.
    const seoExtraPanel = () => panel('More SEO', 'Optional. Meta description, canonical, sharing and indexing', field({ ...P.seo, flat: true }, post, 'seo', ctx));
    function tocPanel() {
      const box = h('div', { class: 'pn__body' });
      drawToc = () => {
        if (box.contains(document.activeElement)) return;
        const hs = [...flow.children].filter(n => n.tagName === 'H2');
        fill(box, ...(hs.length ? hs.map(el => h('div', { class: 'f' }, h('label', {}, clean(el.textContent) || 'Empty heading'),
          h('input', { type: 'text', value: el.dataset.toc || '', placeholder: 'Same as the heading', oninput: e => { const v = e.target.value.trim(); if (v) el.dataset.toc = v; else delete el.dataset.toc; sync(); } })))
          : [h('p', { class: 'hint' }, 'Make a line an H2 in the body and it shows up here.')]));
      };
      drawToc();
      return h('section', { class: 'pn' }, h('h3', {}, 'Contents list', h('small', {}, 'Short labels for "In this guide"')), box);
    }
    function drawSettings() {
      uid = 0; sideHooks.length = 0;
      const f = k => field(P[k], post, k, ctx);
      const flat = k => pairUp(field({ ...P[k], flat: true }, post, k, ctx));
      fill(sideBottom, seoExtraPanel(), panel('Recommended blog posts', 'The "Keep reading" cards', f('related')), tocPanel(), panel('Card image', 'Optional', f('cardImage')), panel('Migration', 'Webflow ID and old URLs', flat('legacy')));
      fill(sideTop, 
        panel('Post', null, pairUp(['name', 'slug', 'category', 'author', 'city'].map(f)), f('countries'),
          // read-only: set by the CMS (or carried over from Webflow)
          h('p', { class: 'dates' }, [['Created', post.createdAt], ['Published', post.publishedAt], ['Modified', post.updatedAt]].map(([k, v]) => h('span', {}, h('b', {}, k), ' ', v ? fmtDay(v) : 'not yet')))),
        seoPanel());
    }
    ctx.onInput = (k, v) => {
      if (k === K.slugKey) slugAuto = false;
      if (k === 'name' && slugAuto) {
        post[K.slugKey] = slugify(v); if (!post[K.slugKey]) delete post[K.slugKey];
        const inp = side.querySelector(`.f[data-key=${K.slugKey}] input`); if (inp) inp.value = post[K.slugKey] || '';
      }
    };

    // ----- preview -----
    const fit = () => {
      const w = stage.clientWidth, ht = stage.clientHeight;
      if (device === 'mobile') { Object.assign(frame.style, { width: '390px', height: ht + 'px', transform: 'none', left: Math.max(0, (w - 390) / 2) + 'px' }); return; }
      const s = Math.min(1, w / 1280);
      Object.assign(frame.style, { width: '1280px', height: ht / s + 'px', transform: `scale(${s})`, left: '0' });
    };
    new ResizeObserver(fit).observe(stage);
    const refresh = debounce(async () => {
      if (mode !== 'preview') return;
      flush();
      try {
        const html = await api('POST', '/api/preview', post);
        const y = frame.contentWindow?.scrollY || 0;
        frame.onload = () => { try { frame.contentWindow.scrollTo(0, y); } catch {} };
        frame.srcdoc = html;
      } catch {}
    }, 400);
    const setMode = m => { mode = m; work.classList.toggle('previewing', m === 'preview'); hideTB(); hidePlus(); drawBar(); if (m === 'preview') { fit(); refresh(); } };

    // ----- saving, history, trash -----
    function showErrors() {
      bodyEls.forEach(n => n.classList?.remove('isl--bad'));
      if (!errors) return fill(errHost);
      (errors.details || []).forEach(d => { const m = d.match(new RegExp(`^${K.bodyLabel}, block (\\d+)`)); if (m) bodyEls[+m[1] - 1]?.classList?.add('isl--bad'); });
      fill(errHost, errorsBox(errors));
    }
    async function save(status) {
      flush();
      const prevStatus = post.status;
      if (status) post.status = status;
      try {
        const saved = orig ? await api('PUT', '/api/posts/' + orig, post) : await api('POST', '/api/posts', post);
        const { [K.bodyKey]: _body, ...rest } = saved;
        Object.keys(post).forEach(k => { if (k !== K.bodyKey && !(k in rest)) delete post[k]; });
        Object.assign(post, rest);
        errors = null; showErrors();
        if (saved[K.slugKey] !== orig) { orig = saved[K.slugKey]; ctx.self = orig; slugAuto = false; skipHash = true; location.hash = `${K.back}/${orig}`; }
        setDirty(false);
        POSTS = await api('GET', '/api/posts');
        const active = side.contains(document.activeElement) ? document.activeElement.id : null;
        drawSettings();
        if (active) document.getElementById(active)?.focus();
        drawBar(); refresh();
        toast(status === 'published' ? 'Published' : status === 'draft' && prevStatus === 'published' ? 'Moved back to drafts' : 'Saved');
      } catch (e) {
        post.status = prevStatus; errors = e; showErrors();
        toast(e.status === 422 ? 'Some fields need fixing' : e.message, true);
      }
    }
    async function history() {
      const revs = await api('GET', `/api/posts/${orig}/revisions`);
      modal('History', revs.length ? h('div', {}, revs.map(r => h('div', { class: 'rev' },
        h('div', {}, h('b', {}, fmt(r.updatedAt)), h('br'), h('small', {}, `${r.status} · ${r.blocks} blocks · ${r.title}`)),
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: async () => {
          const old = await api('GET', `/api/posts/${orig}/revisions/${r.id}`);
          post = { ...old, slug: orig, status: post.status };
          document.querySelector('.modal')?.remove();
          drawCanvas(); drawSettings(); drawBar(); setDirty(true); refresh();
          toast('Older version loaded. Save to keep it.');
        } }, 'Load')))) : h('p', {}, 'No earlier versions yet. Every save keeps the previous version here.'),
      close => [h('button', { class: 'btn btn--ghost', type: 'button', onclick: close }, 'Close')]);
    }
    // Uses the CMS's own dialog: some browsers (like the one built into the Claude app) block native pop-ups.
    function remove() {
      modal(`Delete "${post.name || post.title}"?`,
        h('p', {}, 'It leaves the site and the posts list. The file is kept in content/trash, so it can be restored.'),
        close => [
          h('button', { class: 'btn btn--ghost', type: 'button', onclick: close }, 'Cancel'),
          h('button', { class: 'btn', type: 'button', onclick: async () => {
            try { await api('DELETE', '/api/posts/' + orig); close(); setDirty(false); toast('Moved to trash'); location.hash = '#/posts'; }
            catch (e) { close(); toast(e.message || 'Could not delete this post'); }
          } }, 'Delete')]);
    }

    const barTitle = h('b');
    const drawBarTitle = () => barTitle.textContent = post.name || (orig ? 'Untitled' : K.fresh);
    function drawBar() {
      const pub = post.status === 'published';
      const tabs = (opts, cur, fn) => h('div', { class: 'tabs' }, opts.map(([v, l]) => h('button', { type: 'button', class: v === cur ? 'on' : '', onclick: () => fn(v) }, l)));
      drawBarTitle();
      fill(bar, 
        h('a', { class: 'bar__back', href: '#/posts' }, '← Posts'),
        h('div', { class: 'bar__title' }, barTitle, h('span', { class: 'pill ' + post.status }, post.status), stateEl()),
        tabs([['edit', 'Edit'], ['preview', 'Preview']], mode, setMode),
        mode === 'preview' ? tabs([['desktop', 'Desktop'], ['mobile', 'Mobile']], device, d => { device = d; localStorage.setItem('cms.device', d); drawBar(); fit(); }) : null,
        orig ? [h('button', { class: 'btn btn--ghost', type: 'button', onclick: history }, 'History'),
          h('a', { class: 'btn btn--ghost', href: `/posts/${orig}${pub ? '' : '?preview'}`, target: '_blank', rel: 'noopener' }, pub ? 'View live' : 'Open draft'),
          h('button', { class: 'icon danger', type: 'button', title: 'Move to trash', onclick: remove }, '🗑')] : null,
        h('button', { class: 'btn btn--ink', type: 'button', onclick: () => save() }, 'Save'),
        h('button', { class: 'btn', type: 'button', onclick: () => save(pub ? 'draft' : 'published') }, pub ? 'Unpublish' : 'Publish'));
    }

    fill(app, h('div', { class: 'ed' }, bar, work));
    drawCanvas(); drawSettings(); drawBar();
  }
  // Countries are just names for now. Add and delete straight from the list; changes save at once.
  async function countriesView() {
    markNav('countries');
    [COLS.countries, POSTS] = await Promise.all([api('GET', '/api/collections/countries'), api('GET', '/api/posts')]);
    const rows = h('div', { class: 'rows rows--plain' });
    const used = id => POSTS.filter(p => (p.countries || []).includes(id)).length;
    const input = h('input', { type: 'text', placeholder: 'Add a country, e.g. Mexico', onkeydown: e => { if (e.key === 'Enter') add(); } });
    // A new country needs a subheading and an image (as in Webflow), so adding opens its page with the name filled in.
    function add() {
      const name = input.value.trim(); if (!name) return input.focus();
      location.hash = '#/countries/new?name=' + encodeURIComponent(name);
    }
    // Only countries with no posts can be deleted (the server checks too), and only after confirming.
    function confirmRemove(c) {
      if (used(c.id)) return toast(`${c.name} is still tagged on ${used(c.id)} post${used(c.id) === 1 ? '' : 's'}. Remove it from those first.`, true);
      modal(`Delete ${c.name}?`, h('p', {}, `${c.name} will be removed from the list of countries. It isn't tagged on any posts. This can't be undone, but you can add it again later.`),
        close => [h('button', { class: 'btn btn--ghost', type: 'button', onclick: close }, 'Cancel'),
          h('button', { class: 'btn', type: 'button', onclick: () => { close(); remove(c); } }, 'Delete')]);
    }
    async function remove(c) {
      try { await api('DELETE', '/api/collections/countries/' + c.id); COLS.countries = await api('GET', '/api/collections/countries'); draw(); toast(`Deleted ${c.name}`); }
      catch (e) { toast(e.details ? `${c.name} is still tagged on: ${e.details.join(', ')}` : e.message, true); }
    }
    const draw = () => fill(rows, ...(COLS.countries.length ? [...COLS.countries].sort((a, b) => a.name.localeCompare(b.name)).map(c => {
      const n = used(c.id);
      return h('div', { class: 'row row--country' },
        h('a', { href: '#/countries/' + encodeURIComponent(c.id) }, c.image?.src ? h('img', { src: c.image.src, alt: '', loading: 'lazy', class: 'row__thumb' }) : null, h('b', {}, c.name)),
        h('span', { class: 'meta' }, n ? `${n} post${n === 1 ? '' : 's'}` : 'Not used yet'),
        h('button', { class: 'icon danger', type: 'button', title: n ? 'Remove it from its posts first' : `Delete ${c.name}`, disabled: !!n, onclick: () => confirmRemove(c) }, '✕'));
    }) : [h('div', { class: 'empty' }, 'No countries yet.')]));
    fill(app, h('div', { class: 'page', style: 'max-width:720px' },
      h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'Countries'), h('p', {}, "The countries posts can be tagged with (Webflow's Destinations). Click one to edit it."))),
      h('div', { class: 'addrow' }, input, h('button', { class: 'btn btn--ink', type: 'button', onclick: add }, 'Add')),
      rows));
    draw();
  }

  // One country: every field from the schema, saved on its own.
  async function countryView(param) {
    markNav('countries');
    const [rawId, query] = param.split('?');
    const orig = rawId === 'new' ? null : decodeURIComponent(rawId);
    [COLS.countries, POSTS] = await Promise.all([api('GET', '/api/collections/countries'), api('GET', '/api/posts')]);
    const found = orig && COLS.countries.find(c => c.id === orig);
    if (orig && !found) { fill(app, h('div', { class: 'page' }, 'No country "' + orig + '". ', h('a', { href: '#/countries' }, 'Back'))); return; }
    const item = found ? JSON.parse(JSON.stringify(found)) : { name: new URLSearchParams(query || '').get('name') || '' };
    if (!orig) item.id = slugify(item.name);
    const def = SCHEMA.collections.countries;
    let idTouched = false, errors = null;
    const errHost = h('div');
    const ctx = { changed: () => { if (!dirty) setDirty(true); } };
    const idIn = h('input', { type: 'text', value: item.id || '', spellcheck: 'false', oninput: e => { item.id = e.target.value.toLowerCase(); idTouched = true; ctx.changed(); } });
    const sub = { ...ctx, onInput: (k, v) => { if (k === 'name' && !orig && !idTouched) { item.id = slugify(v); idIn.value = item.id; } } };
    uid = 0;
    const form = h('div', { class: 'item__body' }, pairUp([...Object.entries(def.fields).map(([k, f]) => field(f, item, k, sub)),
      h('div', { class: 'f' }, h('label', {}, 'ID (used in URLs and references)'), idIn, orig ? h('span', { class: 'hint' }, 'Changing it updates every post tagged with this country.') : null)]));
    const save = async () => {
      try {
        const saved = orig ? await api('PUT', '/api/collections/countries/' + encodeURIComponent(orig), item) : await api('POST', '/api/collections/countries', item);
        setDirty(false); toast('Saved');
        if (saved.id !== orig) location.hash = '#/countries/' + encodeURIComponent(saved.id);
      } catch (e) { fill(errHost, errorsBox(e)); toast('Some fields need fixing', true); }
    };
    fill(app, h('div', { class: 'page', style: 'max-width:820px' },
      h('div', { class: 'head' }, h('div', {}, h('a', { href: '#/countries' }, '← Countries'), h('h1', {}, orig ? item.name || orig : 'New country')),
        h('div', { style: 'display:flex;gap:10px;align-items:center' }, stateEl(), h('button', { class: 'btn btn--ink', type: 'button', onclick: save }, 'Save'))),
      errHost, h('div', { class: 'item' }, form)));
  }

  async function collectionView(name) {
    markNav(name);
    const def = SCHEMA.collections[name];
    if (!def) { fill(app, h('div', { class: 'page' }, 'Unknown collection')); return; }
    let items = await api('GET', '/api/collections/' + name), errors = null;
    const box = h('div', { class: 'list' });
    const ctx = { changed: () => { if (!dirty) setDirty(true); } };
    const draw = () => {
      uid = 0;
      fill(box, errors ? errorsBox(errors) : '', ...items.map((it, i) => {
        const idIn = h('input', { type: 'text', value: it.id || '', spellcheck: 'false', oninput: e => { it.id = e.target.value; it._idTouched = true; ctx.changed(); } });
        const sub = { ...ctx, onInput: (k, v) => { if (k === 'name' && !it._idTouched && !it._saved) { it.id = slugify(v); idIn.value = it.id; } } };
        return h('div', { class: 'item' },
          h('div', { class: 'item__head' }, h('span', {}, h('b', {}, String(i + 1).padStart(2, '0')), it.name || 'New item'), itemControls(items, i, draw, ctx.changed)),
          h('div', { class: 'item__body' }, pairUp([...Object.entries(def.fields).map(([k, f]) => field(f, it, k, sub)), h('div', { class: 'f' }, h('label', {}, 'ID (used in URLs and references)'), idIn)])));
      }), h('button', { class: 'add', type: 'button', onclick: () => { items.push({}); ctx.changed(); draw(); } }, '+ Add'));
    };
    items.forEach(i => i._saved = true);
    const save = async () => {
      try {
        const clean = items.map(({ _idTouched, _saved, ...rest }) => rest);
        items = await api('PUT', '/api/collections/' + name, clean); items.forEach(i => i._saved = true);
        COLS[name] = items; errors = null; setDirty(false); draw(); toast('Saved');
      } catch (e) { errors = e; draw(); toast('Some fields need fixing', true); }
    };
    fill(app, h('div', { class: 'page', style: 'max-width:820px' },
      h('div', { class: 'head' }, h('div', {}, h('h1', {}, def.label), h('p', {}, 'Shared across every post.')), h('div', { style: 'display:flex;gap:10px;align-items:center' }, stateEl(), h('button', { class: 'btn btn--ink', type: 'button', onclick: save }, 'Save'))),
      box));
    draw();
  }

  // ---------- routing ----------
  let current = location.hash;
  async function route() {
    if (skipHash) { skipHash = false; current = location.hash; return; }
    if (dirty) {
      const to = location.hash; skipHash = true; location.hash = current;
      modal('Leave without saving?', h('p', {}, 'You have unsaved changes on this post.'), close => [
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: close }, 'Stay'),
        h('button', { class: 'btn', type: 'button', onclick: () => { close(); setDirty(false); location.hash = to; } }, 'Leave')]);
      return;
    }
    current = location.hash; cleanup(); cleanup = () => {}; setDirty(false);
    document.querySelector('.menu')?.remove();
    const [, view, id] = (location.hash.replace(/^#\/?/, '') || 'posts').split('/').reduce((a, x) => (a.push(x), a), ['']);
    try {
      if (view === 'posts' && id) await editorView(decodeURIComponent(id)); // 'new' opens a blank post
      else if (view === 'countries' && id) await countryView(id);
      else if (view === 'countries' || (view === 'collections' && id === 'countries')) await countriesView();
      else if (view === 'collections' && id) await collectionView(id);
      else await listView();
    } catch (e) { fill(app, h('div', { class: 'page' }, errorsBox(e))); }
  }
  addEventListener('hashchange', route);

  // New lines in editable text are <p>, and bold/italic are <b>/<i> rather than inline styles.
  document.execCommand('defaultParagraphSeparator', false, 'p');
  document.execCommand('styleWithCSS', false, false);

  (async () => {
    [SCHEMA, COLS, SETTINGS] = await Promise.all([api('GET', '/api/schema'), api('GET', '/api/collections'), api('GET', '/api/settings')]);
    route();
  })().catch(e => fill(app, h('div', { class: 'page' }, errorsBox(e))));
})();
