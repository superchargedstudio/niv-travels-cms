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
  const labelEl = (def, id) => h('label', { for: id }, def.label, def.required ? h('em', {}, ' *') : null,
    def.tip ? h('span', { class: 'tip', tabindex: '0', role: 'note', 'aria-label': def.tip, 'data-tip': def.tip, onclick: e => e.preventDefault() }, '?') : null);
  // Mirrors locationLabel() in lib/render.js: the tag a post shows when its Location tag field is empty.
  const autoLocation = p => {
    const cities = (p.cities || []).map(c => (COLS.cities || []).find(x => x.id === c)?.name).filter(Boolean);
    const countries = (p.countries || []).map(c => (COLS.countries || []).find(x => x.id === c)?.name).filter(Boolean);
    if (cities.length === 1) return cities[0];
    if (countries.length === 1) return countries[0];
    return 'Worldwide'; // several places, or none at all
  };
  // Mirrors countryLabel() in lib/render.js: more than 3 countries show as Worldwide.
  const countryLine = p => { const n = (p.countries || []).map(c => (COLS.countries || []).find(x => x.id === c)?.name).filter(Boolean); return n.length > 3 ? ((COLS.countries || []).find(x => x.id === 'worldwide')?.name || 'Worldwide') : n.join(', '); };
  // Mirrors textOf() / readingTime() in lib/render.js.
  const textOf = v => typeof v === 'string' ? v + ' ' : Array.isArray(v) ? v.map(textOf).join('') : v && typeof v === 'object' ? Object.entries(v).filter(([k]) => !['src', 'url', 'href', 'link', 'html', 'type', 'level', 'label'].includes(k)).map(([, x]) => textOf(x)).join('') : '';
  const readMins = p => Math.max(1, Math.round(textOf([p.intro, p.body, p.signoff, p.faqs]).split(/\s+/).filter(Boolean).length / 220));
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
        return h('div', { class: 'f f--check' }, h('input', { id, type: 'checkbox', checked: !!(obj[key] ?? def.default), onchange: e => set(e.target.checked) }), h('label', { for: id }, def.label), hint);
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
          placeholder: typeof def.placeholder === 'function' ? def.placeholder(obj) : def.placeholder,
          spellcheck: def.type === 'slug' ? 'false' : undefined,
          oninput: e => { let v = e.target.value; if (def.type === 'slug') v = v.toLowerCase(); set(v); ctx.onInput?.(key, v); }
        }), hint);
    }
  }
  // Many references (Webflow multi-reference): chosen items as removable, reorderable chips plus an "Add" picker.
  // "+ New city…" / "+ New country…" in a picker: a popup that creates the item, saves it straight away and returns it
  // (or null if cancelled). A new country only needs what the country page can't do without: name, subheading, photo.
  // Facts, write-up and top picks are added later in Countries.
  const NEW_LABEL = { cities: '+ New city…', countries: '+ New country…' };
  function createItem(collection, preset = {}) {
    return new Promise(resolve => {
      const isCity = collection === 'cities', item = {};
      if (isCity && preset.countries?.length) item.countries = [...preset.countries];
      if (preset.name) item.name = preset.name;
      const errBox = h('div');
      const sub = { changed: () => {} };
      const nameIn = h('input', { type: 'text', placeholder: isCity ? 'e.g. Chiang Mai' : 'e.g. Japan', value: preset.name || '', oninput: e => { item.name = e.target.value; } });
      const body = h('div', { class: 'newitem' }, errBox,
        h('div', { class: 'f' }, h('label', {}, 'Name', h('em', {}, ' *')), nameIn),
        isCity
          ? refsField({ ...SCHEMA.collections.cities.fields.countries, label: 'Country' }, item, 'countries', sub)
          : [field(SCHEMA.collections.countries.fields.subheading, item, 'subheading', sub),
             h('div', { class: 'f' }, h('span', { class: 'lab' }, 'Photo', h('em', {}, ' *')), photo(item.image = {}, 'src', () => {}, { ratio: '3 / 2' }))],
        h('p', { class: 'hint' }, isCity ? 'Saved to Cities straight away. Its countries decide which country pages show it on the route.'
          : 'Saved to Countries straight away, with its page at /destinations/<name>. Add fun facts, a write-up and top picks there later.'));
      let done = false;
      const finish = (v, close) => { if (done) return; done = true; close?.(); obs.disconnect(); resolve(v); };
      const close = modal(isCity ? 'New city' : 'New country', body, close => [
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => finish(null, close) }, 'Cancel'),
        h('button', { class: 'btn btn--ink', type: 'button', onclick: async e => {
          const out = { ...item, name: (item.name || '').trim(), id: slugify(item.name) };
          if (!isCity && !out.image?.src) delete out.image;
          if (!out.name) { fill(errBox, errorsBox({ message: 'Give it a name first' })); return; }
          if (!isCity && !out.subheading) { fill(errBox, errorsBox({ message: 'Add a subheading first' })); return; }
          if (!isCity && !out.image) { fill(errBox, errorsBox({ message: 'Add a photo first: it goes on the country page' })); return; }
          const clash = (COLS[collection] || []).find(x => x.id === out.id || x.name.toLowerCase() === out.name.toLowerCase());
          if (clash) { fill(errBox, errorsBox({ message: `"${clash.name}" is already in the list. Pick it from the menu instead.` })); return; }
          e.target.disabled = true;
          try {
            const saved = await api('POST', '/api/collections/' + collection, out);
            COLS[collection] = await api('GET', '/api/collections/' + collection);
            toast(`Added ${saved.name}`); finish(saved, close);
          } catch (err) { e.target.disabled = false; fill(errBox, errorsBox(err)); }
        } }, isCity ? 'Add city' : 'Add country')]);
      // closing by clicking outside the box counts as cancel
      const box = document.querySelector('.modal:last-of-type');
      const obs = new MutationObserver(() => { if (!box.isConnected) finish(null); });
      obs.observe(document.body, { childList: true });
    });
  }

  // A searchable picker: type to filter, arrows to move, Enter to pick, Esc to close.
  // options(): [{ value, label, hint, img }]. onNew(query) adds an "+ New …" row at the end, prefilled with what was typed.
  const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function searchPick({ placeholder = '+ Add', options, onPick, newLabel, onNew, cls = '' }) {
    const input = h('input', { type: 'search', class: 'pick__in', placeholder, autocomplete: 'off', spellcheck: 'false', 'aria-label': placeholder });
    const list = h('div', { class: 'pick__list', role: 'listbox' });
    const wrap = h('div', { class: 'pick ' + cls }, input);
    let at = 0, rows = [];
    const close = () => { list.remove(); input.value = ''; };
    const choose = r => { close(); input.blur(); r.fn(); };
    const draw = () => {
      const q = fold(input.value.trim());
      rows = options().filter(o => !q || fold(o.label + ' ' + (o.hint || '')).includes(q)).slice(0, 60)
        .map(o => ({ ...o, fn: () => onPick(o.value) }));
      if (onNew) rows.push({ label: input.value.trim() ? `${newLabel.replace('…', '')} "${input.value.trim()}"` : newLabel, isNew: true, fn: () => onNew(input.value.trim()) });
      at = Math.min(at, Math.max(rows.length - 1, 0));
      fill(list, rows.length ? rows.map((r, i) => h('button', { type: 'button', role: 'option', class: (r.isNew ? 'pick__new' : '') + (i === at ? ' on' : ''),
          onmousedown: e => e.preventDefault(), onmousemove: () => { if (at !== i) { at = i; mark(); } }, onclick: () => choose(r) },
        r.img !== undefined ? (r.img ? h('img', { src: r.img, alt: '', loading: 'lazy' }) : h('span', { class: 'noimg' })) : null,
        h('span', {}, r.label, r.hint ? h('small', {}, r.hint) : null))) : h('div', { class: 'pick__none' }, 'Nothing matches'));
      if (!list.isConnected) wrap.append(list);
    };
    const mark = () => [...list.children].forEach((b, i) => { b.classList.toggle('on', i === at); if (i === at) b.scrollIntoView({ block: 'nearest' }); });
    input.addEventListener('focus', () => { at = 0; draw(); });
    input.addEventListener('input', () => { at = 0; draw(); });
    input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) list.remove(); }, 120));
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!rows.length) return; at = (at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; mark(); }
      else if (e.key === 'Enter') { if (rows[at]) choose(rows[at]); }
      else if (e.key === 'Escape') { close(); input.blur(); }
      else return;
      e.preventDefault(); e.stopPropagation();
    });
    return wrap;
  }

  // Recommended posts: one compact row each, dragged (or moved with the arrow) into order. The page shows the first 4 published ones.
  const REC_MAX = 4;
  let dragRow = null; // { box, i } while a row is being dragged
  function postRow(slug, i, arr, box, commit, controls) {
    const p = POSTS.find(x => x.slug === slug), live = x => POSTS.find(y => y.slug === x)?.status === 'published';
    const note = !p ? 'This post no longer exists' : p.status !== 'published' ? "Draft: hidden until it's published"
      : arr.slice(0, i).filter(live).length >= REC_MAX ? `Not shown: the page fits ${REC_MAX}` : '';
    const cat = p && COLS.categories?.find(c => c.id === p.category)?.name;
    const off = () => el.classList.remove('is-over');
    const el = h('div', { class: 'rr' + (note ? ' rr--off' : ''), draggable: 'true',
      ondragstart: e => { dragRow = { box, i }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', slug); el.classList.add('is-drag'); },
      ondragend: () => { dragRow = null; el.classList.remove('is-drag'); },
      ondragover: e => { if (dragRow?.box !== box) return; e.preventDefault(); if (dragRow.i !== i) el.classList.add('is-over'); },
      ondragleave: off,
      ondrop: e => {
        off(); if (dragRow?.box !== box) return;
        e.preventDefault(); e.stopPropagation();
        const from = dragRow.i; dragRow = null;
        if (from !== i) { const n = [...arr]; n.splice(i, 0, ...n.splice(from, 1)); commit(n); }
      } },
      h('span', { class: 'rr__grip', title: 'Drag to reorder', 'aria-hidden': 'true' }, '⠿'),
      p?.image ? h('img', { class: 'rr__img', src: p.image, alt: '', loading: 'lazy', draggable: 'false' }) : h('span', { class: 'rr__img' }),
      h('div', { class: 'rr__txt' },
        p ? h('a', { href: '#/posts/' + encodeURIComponent(slug), title: 'Open this post', draggable: 'false' }, p.title || p.name || slug) : h('b', {}, slug),
        h('small', {}, note || [p.city || autoLocation(p), cat].filter(Boolean).join(' · '))),
      h('div', { class: 'rr__ctl' }, controls));
    return el;
  }

  function refsField(def, obj, key, ctx) {
    const wrap = h('div', { class: 'f' }, def.label ? h('span', { class: 'lab' }, def.label) : null);
    const opts = () => def.collection === 'posts'
      ? POSTS.filter(p => p.slug !== ctx.self).map(p => [p.slug, (p.name || p.title) + (p.status !== 'published' ? ' (draft)' : '')])
      : (COLS[def.collection] || []).map(i => [i.id, i.name])
        .sort((x, y) => def.collection === 'cities' || def.collection === 'countries' ? x[1].localeCompare(y[1]) : 0);
    const box = h('div', { class: def.collection === 'posts' ? 'chips chips--posts' : 'chips' });
    const draw = () => {
      const arr = obj[key] || [], all = opts(), name = id => all.find(o => o[0] === id)?.[1] || id;
      const commit = next => {
        // Picking a city also tags the post with the city's countries.
        if (def.collection === 'cities') for (const c of next.filter(x => !arr.includes(x))) {
          const add = ((COLS.cities || []).find(x => x.id === c)?.countries || []).filter(k => !(obj.countries || []).includes(k));
          if (add.length) obj.countries = [...(obj.countries || []), ...add];
        }
        if (next.length) obj[key] = next; else delete obj[key]; ctx.changed(); draw(); ctx.onRefs?.(key);
      };
      const isPosts = def.collection === 'posts';
      const ctl = (id, i) => [
        i > 0 ? h('button', { type: 'button', class: isPosts ? 'icon' : null, title: 'Move earlier', 'aria-label': 'Move earlier', onclick: () => { const n = [...arr]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; commit(n); } }, '←') : null,
        h('button', { type: 'button', class: isPosts ? 'icon danger' : null, title: 'Remove', onclick: () => commit(arr.filter(x => x !== id)) }, '✕')];
      const cityHint = id => (COLS.cities || []).find(x => x.id === id)?.countries?.map(c => COLS.countries.find(x => x.id === c)?.name || c).join(', ');
      const picker = searchPick({
        placeholder: isPosts ? '+ Add a post' : arr.length ? '+ Add' : `+ Add ${def.collection === 'cities' ? 'a city' : def.collection === 'countries' ? 'a country' : ''}`.trim(),
        cls: isPosts ? 'pick--wide' : '',
        options: () => isPosts
          ? POSTS.filter(p => p.slug !== ctx.self && !arr.includes(p.slug)).map(p => ({ value: p.slug, label: p.name || p.title, hint: [p.status !== 'published' ? 'Draft' : null, p.city || autoLocation(p)].filter(Boolean).join(' · '), img: p.image || '' }))
          : all.filter(([v]) => !arr.includes(v)).map(([v, t]) => ({ value: v, label: t, hint: def.collection === 'cities' ? cityHint(v) : '' })),
        onPick: v => commit([...(obj[key] || []), v]),
        newLabel: NEW_LABEL[def.collection],
        onNew: NEW_LABEL[def.collection] ? q => createItem(def.collection, { name: q, countries: def.collection === 'cities' ? obj.countries : undefined }).then(item => item && commit([...(obj[key] || []), item.id])) : null
      });
      if (isPosts) fill(box, arr.map((slug, i) => postRow(slug, i, arr, box, commit, ctl(slug, i))), picker);
      else fill(box, arr.map((id, i) => h('span', { class: 'chip' }, name(id), ctl(id, i))), picker);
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
  // opts.keys: arrow keys move, Enter picks, Esc closes (the caret stays where it is). m.filter(q) narrows the list.
  function popMenu(anchor, items, opts = {}) {
    document.querySelector('.menu')?.remove();
    const m = h('div', { class: 'menu' + (opts.keys ? ' menu--list' : '') }, items.map(([label, hint, fn]) => h('button', { type: 'button', 'data-q': label.toLowerCase(), onmousedown: e => e.preventDefault(), onclick: () => { m.remove(); fn(); } }, label, hint ? h('small', {}, hint) : null)));
    if (opts.keys) {
      let at = 0;
      const shown = () => [...m.children].filter(b => !b.hidden);
      const mark = () => { shown().forEach((b, i) => b.classList.toggle('on', i === at)); shown()[at]?.scrollIntoView({ block: 'nearest' }); };
      const key = e => {
        if (!m.isConnected) return removeEventListener('keydown', key, true);
        const list = shown();
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { at = (at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length; mark(); }
        else if (e.key === 'Enter' && !e.shiftKey) list[at]?.click();
        else if (e.key === 'Escape') { m.remove(); opts.onClose?.(); }
        else return;
        e.preventDefault(); e.stopImmediatePropagation();
      };
      addEventListener('keydown', key, true);
      // Words in a label are matched from their start: "vid" finds Social Video, "faq" finds FAQ.
      m.filter = q => {
        q = q.trim().toLowerCase();
        [...m.children].forEach(b => b.hidden = !!q && !b.dataset.q.split(/[\s/]+/).some(w => w.startsWith(q)) && !b.dataset.q.startsWith(q));
        at = 0; mark(); return shown().length;
      };
      mark();
    }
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
      const shown = POSTS.filter(p => (tab === 'all' || p.status === tab) && (!q || ([p.name, p.title, p.header, p.slug, p.city || autoLocation(p)].join(' ')).toLowerCase().includes(q)));
      fill(rows, ...(shown.length ? shown.map(p => h('a', { class: 'row', href: '#/posts/' + p.slug },
        p.image ? h('img', { src: p.image, alt: '', loading: 'lazy' }) : h('span', { class: 'noimg' }),
        h('div', {}, h('b', {}, p.name || p.title), h('small', {}, `/posts/${p.slug}`)),
        h('span', { class: 'meta' }, cat(p.category), h('br'), p.city || autoLocation(p)),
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
  // The same editor edits posts and countries (kind 'country': a destination page's photo, subheading, write-up and posts).
  async function editorView(slug, kind = 'post') {
    const isC = kind === 'country';
    const K = isC
      ? { P: SCHEMA.collections.countries.fields, slugKey: 'id', bodyKey: 'content', bodyLabel: 'Content', back: '#/countries', backLabel: '← Countries', fresh: 'New country' }
      : { P: SCHEMA.post, slugKey: 'slug', bodyKey: 'body', bodyLabel: 'Post content', back: '#/posts', backLabel: '← Posts', fresh: 'New post' };
    markNav(isC ? 'countries' : 'posts');
    let post, orig = slug === 'new' ? null : slug;
    try {
      if (isC) {
        const [rawId, query] = slug.split('?');
        orig = rawId === 'new' ? null : decodeURIComponent(rawId);
        [COLS.countries, POSTS] = await Promise.all([api('GET', '/api/collections/countries'), api('GET', '/api/posts')]);
        const found = orig && COLS.countries.find(c => c.id === orig);
        if (orig && !found) throw new Error(`No country "${orig}"`);
        post = found ? clone(found) : { name: new URLSearchParams(query || '').get('name') || '' };
        if (!orig) post.id = slugify(post.name);
      } else [post, POSTS] = await Promise.all([orig ? api('GET', '/api/posts/' + orig) : { status: 'draft', author: COLS.authors[0]?.id, disclosure: SETTINGS.disclosure, body: [] }, api('GET', '/api/posts')]);
    }
    catch (e) { fill(app, h('div', { class: 'page' }, errorsBox(e), h('a', { href: K.back }, 'Back'))); return; }

    const P = K.P, BL = SCHEMA.blocks;
    let mode = 'edit', device = localStorage.getItem('cms.device') || 'desktop', errors = null;
    let flow, islands = new Map(), bodyEls = [], plusAt = null, syncT;
    // Undo/redo (Cmd+Z, Cmd+Shift+Z) for the body: snapshots taken before every block change and at the start of each burst of typing.
    let undoStack = [], redoStack = [], lastType = 0;
    // The selected photo: a single photo island, one side of a pair, or a whole pair (side null).
    let sel = null;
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
    // Text boxes inside blocks hold one paragraph with links, bold and italic: pasted HTML keeps those, and
    // paragraphs, headings and list items join into one line.
    const pasteRich = e => {
      e.preventDefault(); e.stopPropagation();
      const html = e.clipboardData.getData('text/html');
      if (!html) return document.execCommand('insertText', false, clean(e.clipboardData.getData('text/plain')));
      const doc = new DOMParser().parseFromString(cleanPaste(html), 'text/html');
      const walk = node => [...node.childNodes].map(n => {
        if (n.nodeType === 3) return esc(n.nodeValue);
        if (n.nodeType !== 1) return '';
        const t = n.tagName, inner = walk(n);
        if (t === 'A') return `<a href="${esc(n.getAttribute('href'))}">${inner}</a>`;
        if (t === 'B' || t === 'I') return `<${t.toLowerCase()}>${inner}</${t.toLowerCase()}>`;
        if (t === 'BR') return ' ';
        return /^(P|H[1-6]|LI|BLOCKQUOTE|UL|OL)$/.test(t) ? ` ${inner} ` : inner;
      }).join('');
      const out = walk(doc.body).replace(/\s+/g, ' ').trim();
      if (out) document.execCommand('insertHTML', false, out);
    };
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
    // Rich text that keeps line breaks: Enter adds one, two make a new paragraph (Card Highlight text).
    function richEditML(tag, cls, obj, key, ph) {
      const el = h(tag, { class: 'ed-t ' + (cls || ''), contenteditable: 'true', 'data-rich': 'inline', 'data-ph': ph, onpaste: pasteRich,
        onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); document.execCommand('insertLineBreak'); } } });
      el.innerHTML = mdToHtml(obj[key] || '');
      el.addEventListener('input', () => {
        const v = cleanML(htmlToMd(el));
        if (!v && el.innerHTML) el.innerHTML = '';
        if (v) obj[key] = v; else delete obj[key];
        changed();
      });
      return el;
    }
    function richEdit(tag, cls, obj, key, ph) {
      const el = h(tag, { class: 'ed-t ' + (cls || ''), contenteditable: 'true', 'data-rich': 'inline', 'data-ph': ph, onkeydown: noEnter, onpaste: pasteRich });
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
      // Same line and bar as the page (renderPost): Journal · countries · type, then Where / Type / Reading time / Written by.
      const meta = h('div', { class: 'cv-hero__meta' });
      const drawCrumbs = () => {
        const cat = COLS.categories.find(c => c.id === post.category)?.name, where = post.city || autoLocation(post), author = COLS.authors.find(a => a.id === post.author)?.name;
        crumbs.textContent = ['Journal', countryLine(post), cat].filter(Boolean).join(' · ');
        fill(meta, ...[['Where', where], ['Type', cat], ['Reading time', readMins(post) + ' min'], ['Written by', author]].filter(([, v]) => v).map(([k, v]) => h('div', {}, h('span', {}, k), h('b', {}, v))));
      };
      drawCrumbs(); hooks.push(drawCrumbs);
      const title = plainEdit('h1', 'cv-hero__title', post, 'header', 'Header (H1)');
      const alt = h('input', { type: 'text', value: hero.alt || '', placeholder: 'Optional: describe the photo', oninput: e => { hero.alt = e.target.value.trim(); if (!hero.alt) delete hero.alt; heroSync(); changed(); } });
      return [
        h('div', { class: 'cv-hero' },
          photo(hero, 'src', () => { heroSync(); changed(); }, { cover: true }),
          h('div', { class: 'cv-hero__text' }, crumbs, title), meta),
        h('div', { class: 'cv-herometa' },
          h('label', {}, h('span', {}, 'Header photo alt text'), alt),
          h('label', {}, h('span', {}, 'Photo caption'), h('input', { type: 'text', value: hero.caption || '', placeholder: 'Optional handwritten caption', oninput: e => { hero.caption = e.target.value.trim(); if (!hero.caption) delete hero.caption; heroSync(); changed(); } }))),
        h('div', { class: 'cv-col' },
          introEl(),
          richEdit('p', 'cv-disc', post, 'disclosure', 'Optional affiliate disclosure. Leave empty to hide it.'))];
    }

    // ----- FAQs: the post's own section after the article (post.faqs; faqSection() in lib/render.js) -----
    function faqBox() {
      // Kept off the post until a question is added, so opening a post without FAQs never changes it.
      const arr = post.faqs || [];
      const keep = () => { if (arr.length) post.faqs = arr; else delete post.faqs; };
      const autoHead = () => { const w = post.city || autoLocation(post); return w && w !== 'Worldwide' ? `${w}, answered` : 'Your questions, answered'; };
      const head = plainEdit('h2', 'cv-pfaq__h', post, 'faqHeading', autoHead());
      hooks.push(() => head.dataset.ph = autoHead());
      const list = h('div', { class: 'cv-faq cv-pfaq__list' });
      const draw = () => fill(list, ...rows(arr, (q, i) => h('div', { class: 'cv-q' },
        h('span', { class: 'cv-pfaq__n' }, String(i + 1).padStart(2, '0')),
        h('div', {}, plainEdit('div', 'cv-q__q', q, 'q', 'Question'), richEdit('p', '', q, 'a', 'Answer'))), '+ Add question', () => { keep(); draw(); changed(); }));
      draw();
      return h('section', { class: 'cv-pfaq' },
        h('div', { class: 'cv-pfaq__head' },
          h('span', { class: 'cv-end__lab' }, 'FAQs · their own section after the post (optional)'),
          h('span', { class: 'cv-pfaq__hand' }, 'Before you ask'), head,
          h('p', { class: 'cv-pfaq__note' }, 'The heading is automatic from the location tag. Type to replace it. FAQs stay out of the contents list.')),
        list);
    }

    // ----- country header: photo, name (the page's H1), alt text, stamp label, subheading -----
    function countryHeader() {
      const im = post.image || {};
      const imSync = () => { if (Object.values(im).some(Boolean)) post.image = im; else delete post.image; };
      const inp = (obj, k, ph, after) => h('input', { type: 'text', value: obj[k] || '', placeholder: ph, oninput: e => { const v = e.target.value.trim(); if (v) obj[k] = v; else delete obj[k]; after?.(); changed(); } });
      const stampHint = h('span');
      const drawStamp = () => stampHint.textContent = 'Stamp label' + (post.stampLabel ? '' : ` · now "${(post.name || 'country name').toUpperCase()}"`);
      drawStamp(); hooks.push(drawStamp);
      return [
        h('div', { class: 'cv-hero cv-hero--dest' },
          photo(im, 'src', () => { imSync(); changed(); }, { cover: true }),
          h('div', { class: 'cv-hero__text' }, h('div', { class: 'cv-hero__crumbs' }, 'Destinations'),
            plainEdit('h1', 'cv-hero__title', post, 'name', 'Country name', v => ctx.onInput('name', v)))),
        h('div', { class: 'cv-herometa' },
          h('label', {}, h('span', {}, 'Photo alt text'), inp(im, 'alt', 'Optional: describe the photo', imSync)),
          h('label', {}, stampHint, inp(post, 'stampLabel', 'Optional. Leave empty to use the country name'))),
        h('div', { class: 'cv-col' },
          h('div', { class: 'cv-intro' }, plainEdit('p', 'cv-deck', post, 'subheading', 'Subheading (required). The handwritten line under the country name.'))),
        factsEditor()];
    }

    // ----- AI drafts (lib/generate.js): Claude writes from this country's published posts. Nothing is saved until Save. -----
    const linkedCount = () => POSTS.filter(p => p.status === 'published' && (p.countries || []).includes(orig)).length;
    async function draft(kind, btn, apply) {
      if (!orig) return toast('Save the country and link some posts first.', true);
      if (!linkedCount()) return toast(`No published posts are linked to ${post.name} yet, so there's nothing to write from.`, true);
      const label = btn.textContent;
      btn.disabled = true; btn.textContent = 'Writing…';
      toast(`Claude is reading your ${linkedCount()} ${post.name} posts. This takes up to a minute.`);
      try { apply(await api('POST', '/api/generate', { kind, country: { id: orig, name: post.name, subheading: post.subheading } })); }
      catch (e) { toast(e.message, true); }
      btn.disabled = false; btn.textContent = label;
    }
    const confirmReplace = (what, go) => modal(`Replace the ${what}?`, h('p', {}, `The new draft replaces what's there now. Nothing is saved until you press Save, so you can still leave without saving to get the old one back.`),
      close => [h('button', { class: 'btn btn--ghost', type: 'button', onclick: close }, 'Cancel'), h('button', { class: 'btn', type: 'button', onclick: () => { close(); go(); } }, 'Replace')]);

    // Fun facts: the "Know before you go" card. Label + short answer, up to 8. Hidden on the page when empty.
    function factsEditor() {
      const box = h('div', { class: 'cv-facts__rows' });
      const sync = () => { if (!(post.facts || []).length) delete post.facts; };
      const draw = () => {
        const arr = post.facts || [];
        const inp = (f, k, ph) => h('input', { type: 'text', class: 'cv-facts__' + k, value: f[k] || '', placeholder: ph, maxlength: k === 'label' ? 30 : 40,
          oninput: e => { const v = e.target.value.trim(); if (v) f[k] = v; else delete f[k]; changed(); } });
        fill(box, arr.map((f, i) => h('div', { class: 'cv-facts__row' }, inp(f, 'label', 'Label, e.g. Say hello'), inp(f, 'value', 'Answer, e.g. Xin chào'),
            h('button', { class: 'icon', type: 'button', title: 'Move up', disabled: i === 0, onclick: () => { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; changed(); draw(); } }, '↑'),
            h('button', { class: 'icon danger', type: 'button', title: 'Remove', onclick: () => { arr.splice(i, 1); sync(); changed(); draw(); } }, '✕'))),
          arr.length < 8 ? h('button', { class: 'cv-facts__add', type: 'button', onclick: () => { post.facts = [...arr, {}]; changed(); draw(); box.querySelector('.cv-facts__row:last-of-type input')?.focus(); } }, '+ Add a fact') : null);
      };
      draw();
      const gen = h('button', { class: 'cv-gen', type: 'button', onclick: () => {
        const go = () => draft('facts', gen, r => { post.facts = r.facts; changed(); draw(); toast(`${r.facts.length} fun facts drafted. Check them, then Save.`); });
        (post.facts || []).length ? confirmReplace('fun facts', go) : go();
      } }, '✦ Generate with AI');
      return h('section', { class: 'cv-facts' },
        h('div', { class: 'cv-facts__head' }, h('div', {}, h('h3', {}, 'Know before you go'), h('p', {}, 'Optional fun facts card: a label and a 1 to 3 word answer (capital, how to say hello, currency, must eat…). Up to 8. Hidden on the page when empty.')), gen),
        box);
    }

    // ----- body: one rich text flow with blocks embedded, like Webflow's rich text -----
    // Same rule as the site (gygScript in lib/render.js): GetYourGuide widgets need GetYourGuide's loader script.
    function gygLoader(html = '') {
      if (!/data-gyg-(widget|href)/.test(html) || /widget\.getyourguide\.com\/dist\//.test(html)) return '';
      const id = (html.match(/data-gyg-partner-id="([A-Z0-9]+)"/i) || [])[1];
      return `<script async defer src="https://widget.getyourguide.com/dist/pa.umd.production.min.js"${id ? ` data-gyg-partner-id="${id}"` : ''}><\/script>`;
    }
    // Mirrors videoInfo() in lib/render.js.
    function vidInfo(b = {}) {
      const u = String(b.url || '');
      let m = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);
      if (m) { const tall = b.tall ?? /\/shorts\//.test(u); return { kind: 'youtube', tall, label: tall ? 'YouTube Short' : 'YouTube', thumb: `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` }; }
      if (/instagram\.com\/(?:[\w.]+\/)?(reel|reels|p|tv)\/[\w-]+/.test(u)) return { kind: 'instagram', tall: b.tall ?? true, label: 'Watch on Instagram' };
      if (/vimeo\.com\/(?:video\/)?\d+/.test(u)) return { kind: 'vimeo', tall: !!b.tall, label: 'Vimeo' };
      return null;
    }
    const isVideoLink = t => /^https?:\/\/\S+$/.test(t) && !!vidInfo({ url: t });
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
      if (b.type === 'heading') { const el = h(/^h[2-6]$/.test(b.level) ? b.level : 'h2'); el.textContent = b.text || ''; if (b.tocLabel) el.dataset.toc = b.tocLabel; if (b.numbered) el.dataset.num = ''; return el; }
      if (b.type === 'paragraph') { const el = h('p'); el.innerHTML = mdToHtml(b.text); return el; }
      if (b.type === 'quote') { const el = h('blockquote'); el.innerHTML = mdToHtml(b.text); return el; }
      const el = h(b.ordered ? 'ol' : 'ul');
      (b.items || []).forEach(it => { const li = h('li'); li.innerHTML = mdToHtml(it.text); el.append(li); });
      return el;
    }

    function island(b) {
      const el = h('div', { class: 'isl', contenteditable: 'false', 'data-type': b.type, tabindex: b.type === 'image' || b.type === 'imagePair' ? '-1' : null });
      islands.set(el, b);
      drawIsland(el, b);
      return el;
    }
    const sideOf = b => { const { type, ...rest } = b; return rest; };
    const flash = el => { el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
    // A photo moved onto the photo next to it becomes a pair with it (page order kept: the upper one on the left).
    // Anything else, including a photo meeting a pair, just swaps places, so a pair never holds more than two.
    function moveIsland(el, dir) {
      const step = n => dir < 0 ? n.previousElementSibling : n.nextElementSibling;
      let t = step(el); while (t && isEmptyP(t)) t = step(t);
      if (!t) return;
      remember();
      const b = islands.get(el), tb = islands.get(t);
      if (b?.type === 'image' && tb?.type === 'image') {
        const [top, bottom] = dir < 0 ? [tb, b] : [b, tb];
        const pair = island({ type: 'imagePair', left: sideOf(top), right: sideOf(bottom) });
        t.replaceWith(pair); el.remove(); tidySpots(); ensureSpots(); sync(); flash(pair);
        return;
      }
      dir < 0 ? t.before(el) : t.after(el);
      ensureSpots(); sync(); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    // One photo out of a pair: up/down puts it above/below as a single photo, the other stays as a single photo too.
    function photoOut(el, side, dir) {
      remember(); clearSel();
      const b = islands.get(el), other = side === 'left' ? 'right' : 'left';
      const stay = island({ type: 'image', ...b[other] });
      el.replaceWith(stay);
      if (dir) { const out = island({ type: 'image', ...b[side] }); dir < 0 ? stay.before(out) : stay.after(out); ensureSpots(); sync(); flash(out); }
      else { ensureSpots(); sync(); flash(stay); }
    }
    // Two empty lines in a row left behind by a merge: keep one.
    function tidySpots() { [...flow.children].forEach(n => { if (isEmptyP(n) && isEmptyP(n.nextElementSibling) && n.nextElementSibling !== flow.lastElementChild) n.remove(); }); }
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
      // Content lists use one editor: header bar (with an "Includes links" switch), then cards.
      function cardsIsland(b, list, keys, links, extra, ph) {
        const sub = t => plainEdit('span', 'for', t, keys.sub, ph.sub);
        const numbered = ph.numbered && b.numbered === true;
        return h('div', { class: 'cv-tours' + (links ? ' cv-tours--links' : ' cv-tours--plain') },
          h('div', { class: 'cv-tours__head' }, ph.name ? h('span', { class: 'lvl', 'data-lvl': 'head' }) : null, ph.name ? plainEdit('h3', '', b, 'name', ph.name) : h('span', { class: 'cv-tours__sp' }), extra,
            h('label', { class: 'cv-switch', title: 'Turn on to give each row a link with the arrow' },
              h('input', { type: 'checkbox', checked: links, onchange: e => { b.links = e.target.checked; redraw(); } }),
              h('span', { class: 'cv-switch__ui' }), 'Includes links'),
            ph.numbered ? h('label', { class: 'cv-switch', title: 'Turn on to show a big 01, 02, 03… above each name' },
              h('input', { type: 'checkbox', checked: numbered, onchange: e => { remember(); if (e.target.checked) b.numbered = true; else delete b.numbered; redraw(); } }),
              h('span', { class: 'cv-switch__ui' }), 'Numbered') : null),
          rows(list, (t, k) => h('div', { class: 'cv-tour' + (numbered ? ' cv-tour--num' : '') },
            // Numbered: the number takes the left column in place of "best for", which moves under the name.
            numbered ? h('span', { class: 'cv-tour__n' }, pad(k + 1)) : links ? sub(t) : null,
            h('div', {},
              h('div', { class: 'cv-tour__t' }, h('span', { class: 'lvl', 'data-lvl': 'name' }), plainEdit('h5', '', t, keys.title, ph.title),
                h('button', { type: 'button', class: 'pick' + (t.pick ? ' on' : ''), title: "Mark as Niv's pick", onclick: () => { t.pick = !t.pick; if (!t.pick) delete t.pick; redraw(); } }, "Niv's pick")),
              links && !numbered ? null : sub(t),
              richEdit('p', '', t, 'text', ph.text),
              links ? h('input', { type: 'url', class: 'cv-url', value: t.url || '', placeholder: 'Link  https://', oninput: e => { const v = e.target.value.trim(); if (v) t.url = v; else delete t.url; changed(); } }) : null),
            links ? h('span', { class: 'arr' }, '→') : null), ph.add, redraw));
      }
      const kill = () => { remember(); if (sel?.el === el) clearSel(); el.remove(); ensureSpots(); sync(); };
      const swap = () => { remember(); [b.left, b.right] = [b.right, b.left]; redraw(); };
      let body;
      switch (b.type) {
        case 'image': body = fig(b, '3 / 2', true); break;
        case 'video': {
          // Same card as the site (videoCard in lib/render.js): cover, play button, label. Covers and titles for YouTube
          // (and Instagram when it allows) are saved automatically on Save (lib/videos.js); a cover set here wins.
          const box = h('div', { class: 'cv-vidbox' });
          const drawVid = () => {
            const v = vidInfo(b), tall = v ? v.tall : !!b.tall;
            const ph = photo(b, 'cover', () => { drawVid(); changed(); }, { ratio: tall ? '9 / 16' : '16 / 9' });
            if (!b.cover && v?.thumb) { ph.style.backgroundImage = `url("${v.thumb}")`; ph.classList.add('ph--auto'); }
            fill(box, h('div', { class: 'cv-vid' + (tall ? ' cv-vid--tall' : '') }, ph,
              b.title ? h('span', { class: 'cv-vid__title' }, String(b.title).split(/\s+\|\s+/)[0]) : null,
              h('span', { class: 'cv-vid__play', 'aria-hidden': 'true' }),
              h('span', { class: 'cv-vid__tag' }, v ? v.label : 'Paste a YouTube, Instagram or Vimeo link below')),
              v && !b.cover ? h('p', { class: 'hint' }, v.kind === 'youtube' ? "YouTube's cover is used and saved with the post. Upload a photo to use your own." : v.kind === 'instagram' ? 'The reel\'s cover is saved on Save when Instagram allows it. Otherwise upload a cover (a screenshot of the first frame works).' : 'Upload a cover photo.') : null);
          };
          drawVid();
          body = h('figure', { class: 'cv-fig' }, box, plainEdit('figcaption', '', b, 'caption', 'Optional handwritten caption'),
            h('div', { class: 'cv-meta' },
              h('input', { type: 'url', class: 'cv-url', value: b.url || '', placeholder: 'https://www.youtube.com/shorts/…  or an Instagram reel link', oninput: e => {
                const v = e.target.value.trim(); if (v) b.url = v; else delete b.url;
                delete b.tall; if (!vidInfo(b)) { delete b.title; } drawVid(); changed(); } }),
              h('label', { class: 'cv-switch', title: 'Shorts and reels are tall. Set automatically from the link.' },
                h('input', { type: 'checkbox', checked: !!vidInfo(b)?.tall, onchange: e => { b.tall = e.target.checked; drawVid(); changed(); } }),
                h('span', { class: 'cv-switch__ui' }), 'Vertical'),
              h('input', { type: 'text', class: 'cv-alt', value: b.title || '', placeholder: 'Video title (filled from YouTube, read out by screen readers)', oninput: e => { const v = e.target.value.trim(); if (v) b.title = v; else delete b.title; changed(); } })));
          break;
        }
        case 'flights': {
          // Same card as the site (flightsCard in lib/render.js), in short. The destination box asks Skyscanner's place search
          // (cities, airports and countries); picking one sets the code. A name typed without picking gets its code on Save
          // (lib/flights.js), for cities and airports.
          const status = h('span', { class: 'cv-fly__code' }), to = h('b', { class: 'cv-fly__to' }), list = h('ul', { class: 'cv-fly__sugg', hidden: true });
          const heading = h('input', { type: 'text', class: 'cv-alt', value: b.heading || '', oninput: e => { const v = e.target.value.trim(); if (v) b.heading = v; else delete b.heading; changed(); } });
          const draw = () => {
            to.textContent = b.to || 'Destination';
            status.textContent = b.code ? b.code : b.to ? 'code found on Save' : '';
            status.classList.toggle('is-wait', !b.code);
            heading.placeholder = 'Pass title (optional): How much do flights cost?';
          };
          let items = [], timer = 0, ctl = null;
          const pickPlace = p => { b.to = p.name; b.code = p.id; dest.value = p.name; list.hidden = true; draw(); changed(); };
          const dest = h('input', { type: 'text', class: 'cv-url', value: b.to || '', placeholder: 'Destination: a city, airport or country, e.g. Tirana', autocomplete: 'off', spellcheck: 'false',
            oninput: e => {
              const v = e.target.value.trim(); if (v) b.to = v; else delete b.to; delete b.code; draw(); changed();
              clearTimeout(timer); if (ctl) ctl.abort(); if (v.length < 2) { list.hidden = true; return; }
              timer = setTimeout(async () => {
                ctl = new AbortController();
                try {
                  const r = await fetch(`https://www.skyscanner.net/g/autosuggest-search/api/v1/search-flight/UK/en-GB/${encodeURIComponent(v)}`, { signal: ctl.signal });
                  items = r.ok ? (await r.json()).slice(0, 8).map(p => ({ id: p.PlaceId, name: p.PlaceName, sub: !p.CityId ? 'Country' : p.CityId === p.PlaceId ? `${p.CountryName} · all airports` : p.CityName && p.CityName !== p.PlaceName ? `${p.CityName}, ${p.CountryName}` : p.CountryName })) : [];
                } catch (err) { if (err.name === 'AbortError') return; items = []; }
                list.replaceChildren(...items.map(p => h('li', { onmousedown: ev => { ev.preventDefault(); pickPlace(p); } }, p.name, h('code', {}, p.id), h('small', {}, p.sub))));
                list.hidden = !items.length;
              }, 200);
            },
            onkeydown: e => { if (e.key === 'Enter' && items.length && !list.hidden) { e.preventDefault(); pickPlace(items[0]); } else if (e.key === 'Escape') list.hidden = true; },
            onblur: () => setTimeout(() => { list.hidden = true; }, 150) });
          draw();
          body = h('div', { class: 'cv-fly' },
            h('div', { class: 'cv-fly__pass' }, h('span', { class: 'cv-fly__from' }, 'From: the visitor\'s city'), h('span', { class: 'cv-fly__plane' }, '✈'), to, status),
            h('div', { class: 'cv-fly__find' }, dest, list), heading,
            h('p', { class: 'cv-fly__help' }, 'Visitors see their own airport, this destination, One week and Next month already picked, and can change any of them. Peek at prices opens that month\'s prices on Skyscanner (a country: every city\'s cheapest fare), credited to our partner account.'));
          break;
        }
        case 'gyg': {
          // GetYourGuide tours, fetched on Save (lib/gyg.js) and stored in the block; the site draws them (gygCard in lib/render.js).
          // Here: the source box, how many, an optional heading, and the tours last fetched.
          const list = h('div', { class: 'cv-gyg__list' });
          const drawList = () => {
            const t = b.tours || [];
            fill(list, t.length ? t.map(x => h('a', { class: 'cv-gyg__tour', href: x.url, target: '_blank', rel: 'noopener' },
                x.photo ? h('img', { src: x.photo, alt: '', loading: 'lazy' }) : h('span', { class: 'cv-gyg__ph' }),
                h('span', {}, h('b', {}, x.title), h('small', {}, [x.stars ? `★ ${Number(x.stars).toFixed(1)} (${Number(x.reviews || 0).toLocaleString('en-US')})` : 'New', x.duration].filter(Boolean).join(' · ')))))
              : [h('p', { class: 'cv-gyg__wait' }, b.src ? 'The tours are fetched from GetYourGuide when you save.' : 'Paste a GetYourGuide link, widget code or a search below.')]);
            if (t.length && !b.key) list.append(h('p', { class: 'cv-gyg__wait' }, 'Changed: the tours are fetched again when you save.'));
          };
          const stale = () => { delete b.key; drawList(); changed(); };
          drawList();
          body = h('div', { class: 'cv-gyg' },
            h('div', { class: 'cv-gyg__head' }, h('span', { class: 'cv-gyg__k' }, b.heading || 'Tours worth booking'), h('span', { class: 'cv-gyg__from' }, 'GetYourGuide')),
            list,
            h('textarea', { class: 'cv-url cv-gyg__src', rows: 2, spellcheck: 'false', placeholder: 'GetYourGuide link (city page, tour links, search), widget code, or words to search', oninput: e => { const v = e.target.value.trim(); if (v) b.src = v; else delete b.src; stale(); } }, b.src || ''),
            h('div', { class: 'cv-gyg__row' },
              h('label', {}, 'Tours ', h('input', { type: 'number', min: 1, max: 12, value: b.count || 4, oninput: e => { const v = Math.min(Math.max(+e.target.value || 0, 0), 12); if (v) b.count = v; else delete b.count; stale(); } })),
              h('input', { type: 'text', class: 'cv-alt', value: b.heading || '', placeholder: 'Handwritten heading (optional): Tours worth booking', oninput: e => { const v = e.target.value.trim(); if (v) b.heading = v; else delete b.heading; changed(); } })),
            h('p', { class: 'cv-fly__help' }, 'Visitors see these tours in our own style, with rating, duration and a Book button (no prices). 4 or more show in rows of 3 on a desktop; 3 or more scroll sideways on a phone. Links carry our partner ID. Tours older than a week are fetched again when you publish.'));
          break;
        }
        case 'stays': {
          // Hostels and hotels (staysBlock in lib/render.js). Hostelworld and Agoda links are read on Save (lib/stays.js,
          // into item.auto): their name, rating, photo and description show here greyed as placeholders and on the site.
          // Anything typed wins. Other sites (Booking.com, Expedia, Airbnb) can't be read: type the details, upload a photo.
          b.items ||= [];
          const SITES = /hostelworld\.|agoda\.(com|tpk\.lv|tp\.st)/i;
          const status = it => {
            const a = it.auto || {};
            if (!it.url) return 'Paste the link first.';
            if (a.for !== it.url) return SITES.test(it.url) ? 'New link: the name, rating, photo and description are read when you save.' : 'Type the name, rating and description, and upload a photo (this site can\'t be read).';
            if (a.name) return `From ${a.source}: anything you type replaces it. The rating and photo are refreshed every 30 days when you publish.`;
            return `${a.source || 'This site'} can't be read: type the name, rating and description, and upload a photo.`;
          };
          const item = it => {
            const a = it.url && it.auto?.for === it.url ? it.auto : {};
            const ph = photo(it, 'photo', changed, { ratio: '4 / 3' });
            if (!it.photo && a.photo) { ph.style.backgroundImage = `url("${a.photo}")`; ph.classList.add('ph--auto'); }
            const note = h('p', { class: 'cv-sw__st' }, status(it));
            return h('div', { class: 'cv-sw__it' }, ph,
              h('div', { class: 'cv-sw__body' },
                plainEdit('span', 'cv-sw__mine', it, 'note', 'Handwritten note, e.g. Best for nomads'),
                h('div', { class: 'cv-sw__name' },
                  h('input', { type: 'text', class: 'cv-sw__score', value: it.score || '', placeholder: a.score || '9.0', title: 'Rating out of 10', oninput: e => { const v = e.target.value.trim(); if (v) it.score = v; else delete it.score; changed(); } }),
                  plainEdit('b', 'cv-sw__t', it, 'name', a.name || 'Name')),
                plainEdit('p', 'cv-sw__x', it, 'text', a.text || 'One or two lines on why'),
                h('input', { type: 'url', class: 'cv-url', value: it.url || '', placeholder: 'Link: Hostelworld, Agoda, Booking.com, Expedia, Airbnb…  https://', oninput: e => { const v = e.target.value.trim(); if (v) it.url = v; else delete it.url; note.textContent = status(it); changed(); } }),
                note,
                h('input', { type: 'text', class: 'cv-alt', value: it.button || '', placeholder: 'Button label (shown when there is one stay): Book Now', oninput: e => { const v = e.target.value.trim(); if (v) it.button = v; else delete it.button; changed(); } }),
                it.photo || a.photo ? h('input', { type: 'text', class: 'cv-alt', value: it.alt || '', placeholder: 'Photo alt text (optional)', oninput: e => { const v = e.target.value.trim(); if (v) it.alt = v; else delete it.alt; changed(); } }) : null));
          };
          // Optional link to more stays (b.more), off unless switched on, e.g. a Booking.com search for the city: with two or
          // more stays a "Not your style?" last row with a general photo of the city; with one, a link at the top right above the card.
          const more = (key, ph) => h('input', { type: key === 'url' ? 'url' : 'text', class: key === 'url' ? 'cv-url' : 'cv-alt', value: b.more?.[key] || '', placeholder: ph,
            oninput: e => { const v = e.target.value.trim(); if (v) b.more[key] = v; else delete b.more[key]; changed(); } });
          const one = b.items.length < 2;
          const moreBox = h('div', { class: 'cv-sw__more' },
            h('label', { class: 'cv-sw__sw' }, h('input', { type: 'checkbox', checked: !!b.more, onchange: e => { if (e.target.checked) b.more = {}; else delete b.more; changed(); redraw(); } }),
              one ? ' Add a “More stays” link at the top right (the handwritten note moves above the card)' : ' Add a “Not your style?” row (a link to more stays, with a photo of the city)'),
            ...(!b.more ? [] : one ? [
              more('url', 'Link, e.g. a Booking.com search for the city  https://'),
              more('label', 'Link words: More stays')] : [
              h('div', { class: 'cv-sw__it' }, photo(b.more, 'photo', changed, { ratio: '4 / 3' }),
                h('div', { class: 'cv-sw__body' },
                  more('url', 'Link, e.g. a Booking.com search for the city  https://'),
                  more('label', 'Link words: More stays'),
                  more('note', 'Handwritten note: Not your style?'),
                  more('text', 'Description (optional)'),
                  more('alt', 'Photo alt text (optional)')))]));
          body = h('div', { class: 'cv-sw' },
            rows(b.items, item, '+ Add stay', redraw),
            moreBox,
            h('p', { class: 'cv-fly__help' }, 'One stay shows as a card with a button (Book Now unless you type another label); two or more as rows with an arrow. Hostelworld and Agoda links fill themselves in on Save; for other sites, type the details and upload a photo.'));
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
        case 'imagePair': b.left ||= {}; b.right ||= {};
          body = h('div', { class: 'cv-pair' }, ['left', 'right'].map(sd => h('div', { class: 'cv-pair__side', 'data-side': sd },
            h('div', { class: 'cv-pair__ctl' },
              h('button', { class: 'icon', type: 'button', title: 'Move this photo out of the pair, above it', onclick: () => photoOut(el, sd, -1) }, '↑'),
              h('button', { class: 'icon', type: 'button', title: 'Move this photo out of the pair, below it', onclick: () => photoOut(el, sd, 1) }, '↓'),
              h('button', { class: 'icon danger', type: 'button', title: 'Remove this photo (the other one stays)', onclick: () => photoOut(el, sd, 0) }, '✕')),
            fig(b[sd], '4 / 5', true))));
          break;
        case 'highlight': body = h('div', { class: 'cv-tip cv-hl' },
          plainEdit('b', '', b, 'title', 'Title, e.g. Pro tip or Studio Santorini'),
          plainEdit('span', 'cv-hl__s', b, 'subtitle', 'Subtitle (optional), e.g. Canggu rental recommendation'),
          richEditML('p', '', b, 'text', 'The tip, or why you recommend it. Enter twice for a new paragraph; a line that is only a link shows as a Link UI line.'),
          h('div', { class: 'cv-hl__btn' }, plainEdit('span', 'cv-hl__b', b, 'button', 'Book this spot'),
            h('input', { type: 'url', class: 'cv-url', value: b.url || '', placeholder: 'Button link  https://', oninput: e => { const v = e.target.value.trim(); if (v) b.url = v; else delete b.url; changed(); } })));
          break;
        // Recommended post: pick a post; its title, meta description and photo fill the card (as on the site).
        case 'recommended': {
          const card = h('div', { class: 'cv-rp' });
          const fillCard = () => {
            const p = POSTS.find(x => x.slug === b.post);
            fill(card, h('div', { class: 'cv-rp__body' },
              plainEdit('span', 'cv-rp__k', b, 'kicker', 'Recommended read'),
              h('span', { class: 'cv-rp__t' }, p ? (p.header || p.title) : 'Pick a post above'),
              p?.desc ? h('span', { class: 'cv-rp__d' }, p.desc) : null,
              plainEdit('span', 'cv-rp__btn', b, 'button', 'Read the guide'),
              p && p.status !== 'published' ? h('span', { class: 'cv-rp__warn' }, 'Draft: hidden on the site until it is published') : null),
              p?.image ? h('div', { class: 'cv-rp__img' }, h('img', { src: p.image, alt: '' })) : null);
          };
          const opts = POSTS.filter(p => p.slug !== ctx.self).map(p => [p.slug, (p.name || p.title) + (p.status !== 'published' ? ' (draft)' : '')]);
          const pick = h('select', { class: 'cv-rp__pick', onchange: e => { if (e.target.value) b.post = e.target.value; else delete b.post; fillCard(); changed(); } },
            h('option', { value: '' }, 'Choose a post…'), opts.map(([v, t]) => h('option', { value: v, selected: b.post === v }, t)));
          fillCard();
          body = h('div', {}, pick, card);
          break;
        }
        case 'link': body = h('div', { class: 'cv-link' }, plainEdit('span', 'cv-link__t', b, 'text', 'Link words'),
          h('input', { type: 'url', class: 'cv-url', value: b.url || '', placeholder: 'Link  https://', oninput: e => { const v = e.target.value.trim(); if (v) b.url = v; else delete b.url; changed(); } }));
          break;
        case 'dish': body = h('div', { class: 'cv-dish' }, h('span', { class: 'n' }, '00'), h('span', { class: 'lvl', title: 'Heading level of the title, set by the heading above this list' }), plainEdit('h3', '', b, 'name', 'Name'), richEdit('p', '', b, 'text', 'What it is and where to get it')); break;
        case 'tours': b.items ||= []; body = cardsIsland(b, b.items, { title: 'title', sub: 'for' }, b.links !== false, null, { name: null, title: 'Name (optional)', sub: 'Best for…', text: 'One or two lines on why', add: '+ Add row', numbered: true }); break;
        case 'faq': b.items ||= [];
          body = h('div', { class: 'cv-faq' }, rows(b.items, q => h('div', { class: 'cv-q' }, plainEdit('div', 'cv-q__q', q, 'q', 'Question'), richEdit('p', '', q, 'a', 'Answer')), '+ Add question', redraw));
          break;
        // The sign-off's words are the post's Sign-off field; this block only says where it sits.
        case 'signoff': body = plainEdit('p', 'cv-signoff', post, 'signoff', 'Optional handwritten sign-off. Leave empty to hide it.'); break;
        default: body = h('p', { class: 'hint' }, `Unknown block "${b.type}"`);
      }
      fill(el, 
        h('div', { class: 'isl__bar' }, h('span', { class: 'isl__tag' }, BL[b.type]?.label || b.type), h('span', { class: 'isl__sp' }),
          b.type === 'imagePair' ? h('button', { class: 'icon', type: 'button', title: 'Swap left and right', onclick: swap }, '⇄') : null,
          h('button', { class: 'icon', type: 'button', title: b.type === 'imagePair' ? 'Move the pair up' : b.type === 'image' ? 'Move up (onto a photo: makes a pair)' : 'Move up', onclick: () => moveIsland(el, -1) }, '↑'),
          h('button', { class: 'icon', type: 'button', title: b.type === 'imagePair' ? 'Move the pair down' : b.type === 'image' ? 'Move down (onto a photo: makes a pair)' : 'Move down', onclick: () => moveIsland(el, 1) }, '↓'),
          b.type === 'imagePair' || b.type === 'signoff' ? null : h('button', { class: 'icon danger', type: 'button', title: 'Remove block', onclick: kill }, '✕')),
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
          if (text) push({ type: 'heading', level: t === 'H1' ? 'h2' : t.toLowerCase(), text, ...(n.hasAttribute('data-num') ? { numbered: true } : {}), ...((t === 'H1' || t === 'H2') && n.dataset.toc ? { tocLabel: n.dataset.toc } : {}) }, n);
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
      drawToc();
      changed();
    }
    // Same rule as the site (numberItems in lib/render.js): titles sit one level below the heading above them,
    // and every heading starts the count again at 01.
    function numberDishes() {
      let last = 1, parent = null, n = 0;
      // Numbered headings: same rule as numberHeadings() in lib/render.js. The number shows through data-n.
      const count = {};
      for (const el of flow.children) {
        if (!/^H[1-6]$/.test(el.tagName) || !el.textContent.trim()) { if (/^H[1-6]$/.test(el.tagName)) el.removeAttribute('data-n'); continue; }
        const l = el.tagName === 'H1' ? 2 : +el.tagName[1];
        for (const k of Object.keys(count)) if (+k > l) delete count[k];
        if (el.hasAttribute('data-num')) el.dataset.n = pad(count[l] = (count[l] || 0) + 1);
        else { delete count[l]; el.removeAttribute('data-n'); }
      }
      for (const el of flow.children) {
        if (/^H[1-6]$/.test(el.tagName) && el.textContent.trim()) {
          last = el.tagName === 'H1' ? 2 : +el.tagName[1];
          parent = null;
        } else if (islands.get(el)?.type === 'dish') {
          if (parent === null) { parent = last; n = 0; }
          el.querySelector('.n').textContent = pad(++n);
          el.querySelector('.lvl').textContent = 'H' + Math.min(parent + 1, 6);
        } else if (islands.get(el)?.type === 'tours') {
          // Same rule as the site: the header is one level below the heading above; card names one below that.
          const b = islands.get(el), head = Math.min(last + 1, 6), name = Math.min(last + 1, 6);
          el.querySelectorAll('.lvl[data-lvl=head]').forEach(x => x.textContent = 'H' + head);
          el.querySelectorAll('.lvl[data-lvl=name]').forEach(x => x.textContent = 'H' + name);
        }
      }
    }
    const flush = () => { if (flow) { clearTimeout(syncT); post[K.bodyKey] = readFlow(); } };

    function insertBlock(type, at) {
      remember();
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
      const el = island(b);
      at.replaceWith(el);
      ensureSpots(); sync(); hidePlus();
      if (type === 'image') el.querySelector('.ph').pick();
      else ([...el.querySelectorAll('.ed-t, textarea, input[type=url]')].find(n => !(n.value ?? n.textContent)) || el.querySelector('.ed-t'))?.focus();
    }
    const MENU = () => [['Heading', '', 'heading'], ['Bulleted list', '', 'list'], ['Quote', '', 'quote'], ...Object.entries(BL).filter(([t]) => !TEXT_TYPES.includes(t) && t !== 'imagePair' && t !== 'dish' && t !== 'signoff' && t !== 'faq').map(([t, s]) => [s.label, ['video', 'embed'].includes(t) ? '' : s.hint || '', t])];
    // "/" typed on an empty line opens the block menu; letters after it filter the list. Esc closes it and leaves the text.
    // A line that is "/" plus a word (no spaces) shows the menu; after Esc it stays shut until the "/" is gone.
    let slash = null, slashOff = null;
    const isSlash = el => /^\/\S*$/.test(el.textContent);
    function slashCheck() {
      const s = getSelection(), blk = s.isCollapsed ? topBlock(s.anchorNode) : null;
      if (slashOff && (!slashOff.isConnected || !isSlash(slashOff))) slashOff = null;
      if (slash) {
        if (!slash.blk.isConnected || blk !== slash.blk || !isSlash(blk) || !slash.menu.isConnected || !slash.menu.filter(blk.textContent.slice(1))) { slash.menu.remove(); slash = null; }
        return;
      }
      if (!blk || blk.tagName !== 'P' || isIsl(blk) || blk === slashOff || !isSlash(blk)) return;
      const at = blk;
      const menu = popMenu(at, MENU().map(([l, hnt, t]) => [l, hnt, () => { slash = null; at.innerHTML = '<br>'; insertBlock(t, at); }]), { keys: true, onClose: () => { slash = null; slashOff = at; } });
      slash = { blk: at, menu };
      if (!menu.filter(at.textContent.slice(1))) { menu.remove(); slash = null; }
    }
    const openInsert = (anchor, at) => popMenu(anchor, MENU().map(([l, hnt, t]) => [l, hnt, () => insertBlock(t, at)]));

    async function dropPhotos(files, after) {
      remember();
      if (files.length === 2) {
        // Two photos dropped or pasted together make a pair.
        const b = { type: 'imagePair', left: {}, right: {} }, el = island(b);
        after ? after.after(el) : flow.append(el);
        const locals = files.map(f => URL.createObjectURL(f));
        el.querySelectorAll('.cv-pair__side .ph').forEach((ph, i) => ph.querySelector('img, .ph__empty')?.replaceWith(h('img', { src: locals[i], alt: '' })));
        ensureSpots(); sync();
        await Promise.all(files.map(async (f, i) => { try { b[i ? 'right' : 'left'].src = await uploadFile(f); } catch (e) { toast(e.message, true); } }));
        locals.forEach(u => URL.revokeObjectURL(u)); drawIsland(el, b); sync();
        return;
      }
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

    // ----- undo / redo -----
    function remember() {
      if (!flow) return;
      const s = JSON.stringify(readFlow());
      if (undoStack.at(-1) !== s) undoStack.push(s);
      if (undoStack.length > 200) undoStack.shift();
      redoStack = [];
    }
    function restore(from, to) {
      const cur = JSON.stringify(readFlow());
      let s = from.pop(); while (s === cur && from.length) s = from.pop();
      if (s === undefined || s === cur) return toast(from === undoStack ? 'Nothing to undo' : 'Nothing to redo');
      to.push(cur); clearSel();
      const y = cvwrap.scrollTop;
      post[K.bodyKey] = JSON.parse(s); drawCanvas(); changed(); cvwrap.scrollTop = y;
      lastType = 0;
    }
    const undo = () => restore(undoStack, redoStack), redo = () => restore(redoStack, undoStack);

    // ----- selecting, copying, cutting and pasting photos -----
    function clearSel() { document.querySelectorAll('.cv .is-sel').forEach(n => n.classList.remove('is-sel')); sel = null; }
    function selectPhoto(el, side) {
      clearSel();
      sel = { el, side };
      (side ? el.querySelector(`[data-side=${side}]`) : el).classList.add('is-sel');
      getSelection().removeAllRanges(); hideTB(); hidePlus();
      el.focus({ preventScroll: true });
    }
    // What the selected photo puts on the clipboard: its photo(s) with caption, alt text and link.
    function selData() {
      const b = islands.get(sel.el);
      if (b.type === 'image') return { kind: 'image', photos: [sideOf(b)] };
      return sel.side ? { kind: 'image', photos: [b[sel.side]] } : { kind: 'pair', photos: [b.left, b.right] };
    }
    // Kept in the browser (so it works across posts). The system clipboard gets the photo address,
    // which is also what lands if it's pasted into a text field or another app.
    function copySel() {
      const d = selData(), marker = d.photos.map(p => p.src || '').join(' ').trim() || 'photo';
      localStorage.setItem('cms.clip', JSON.stringify({ ...d, marker }));
      navigator.clipboard?.writeText(marker).catch(() => {});
      return d;
    }
    function removeSel() {
      const { el, side } = sel;
      if (side) return photoOut(el, side, 0);
      remember(); clearSel(); el.remove(); ensureSpots(); sync();
    }
    function pastePhotos(e, after) {
      let clip; try { clip = JSON.parse(localStorage.getItem('cms.clip') || 'null'); } catch { clip = null; }
      if (!clip || (e.clipboardData.getData('text/plain') || '').trim() !== clip.marker) return false;
      e.preventDefault(); remember();
      const [a, b] = clip.photos.map(p => ({ ...p }));
      const el = island(clip.kind === 'pair' ? { type: 'imagePair', left: a, right: b } : { type: 'image', ...a });
      after ? after.after(el) : flow.append(el);
      ensureSpots(); sync(); selectPhoto(el, null); flash(el);
      return true;
    }

    function buildFlow() {
      islands = new Map();
      flow = h('div', { class: 'cv-flow', contenteditable: 'true', 'data-rich': 'flow', spellcheck: 'true' });
      (post[K.bodyKey] || []).forEach(b => flow.append(TEXT_TYPES.includes(b.type) ? textEl(b) : island(b)));
      if (!isC && !(post[K.bodyKey] || []).some(b => b.type === 'signoff')) flow.append(island({ type: 'signoff' }));
      ensureSpots();
      flow.addEventListener('beforeinput', () => { if (Date.now() - lastType > 1500) remember(); lastType = Date.now(); });
      flow.addEventListener('mousedown', e => {
        const isl = e.target.closest?.('.isl'), b = isl && islands.get(isl);
        if (!b || (b.type !== 'image' && b.type !== 'imagePair')) return;
        const own = e.target.closest('button, input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]');
        if (own && isl.contains(own)) return;
        e.preventDefault();
        selectPhoto(isl, b.type === 'imagePair' ? e.target.closest('[data-side]')?.dataset.side || null : null);
      });
      flow.addEventListener('input', e => { if (e.target !== flow) return; slashCheck(); changed(); clearTimeout(syncT); syncT = setTimeout(() => { ensureSpots(); sync(); }, 250); });
      flow.addEventListener('keydown', e => {
        if (e.target !== flow) return;
        // ⌘⌥2…⌘⌥6 make the line a heading of that level, ⌘⌥0 makes it body text (as in Google Docs and Notion).
        // e.code, because Option changes the character e.key reports on a Mac.
        const lvl = (e.metaKey || e.ctrlKey) && e.altKey && !e.shiftKey && /^(Digit|Numpad)[02-6]$/.test(e.code) ? e.code.slice(-1) : null;
        if (lvl) {
          e.preventDefault();
          const tag = lvl === '0' ? 'p' : 'h' + lvl, cur = topBlock(getSelection().anchorNode)?.tagName.toLowerCase();
          if (cur && cur !== tag) { remember(); blockFmt(tag); sync(); }
          return;
        }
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
          if (isEmptyP(blk) && blk.previousElementSibling && blk.nextElementSibling && !isIsl(e.key === 'Backspace' ? blk.nextElementSibling : blk.previousElementSibling)) { remember(); blk.remove(); ensureSpots(); sync(); }
          nb.classList.remove('pulse'); void nb.offsetWidth; nb.classList.add('pulse');
        }
      });
      flow.addEventListener('paste', e => {
        if (editHost(e.target) !== flow) return;
        e.preventDefault();
        if (pastePhotos(e, topBlock(getSelection().anchorNode))) return;
        const files = filesOf(e);
        if (files.length) return dropPhotos(files, topBlock(getSelection().anchorNode));
        const html = e.clipboardData.getData('text/html');
        if (html) document.execCommand('insertHTML', false, cleanPaste(html));
        else {
          const txt = e.clipboardData.getData('text/plain').trim(), at = topBlock(getSelection().anchorNode);
          // A YouTube, Instagram or Vimeo link pasted on an empty line becomes a Video block.
          // Skyscanner widget code pasted on an empty line becomes a Flights block (its code is found on Save).
          const flyTo = /data-skyscanner-widget/.test(txt) && (txt.match(/data-destination-name\s*=\s*["']([^"']+)["']/) || [])[1];
          // GetYourGuide widget code pasted on an empty line becomes a Tours block (its tours are fetched on Save).
          if (/<div[^>]*data-gyg-widget/i.test(txt) && at && isEmptyP(at)) { remember(); const div = txt.match(/<div[^>]*data-gyg-[^>]*>/i)[0], n = +(txt.match(/data-gyg-number-of-items\s*=\s*["'](\d+)/) || [])[1] || 4; const el = island({ type: 'gyg', src: div, count: /data-gyg-widget\s*=\s*["']availability/.test(txt) ? 1 : Math.min(n === 7 ? 6 : n, 12) }); at.replaceWith(el); ensureSpots(); sync(); flash(el); return; }
          if (flyTo && at && isEmptyP(at)) { remember(); const el = island({ type: 'flights', to: flyTo }); at.replaceWith(el); ensureSpots(); sync(); flash(el); return; }
          if (isVideoLink(txt) && at && isEmptyP(at)) { remember(); const el = island({ type: 'video', url: txt }); at.replaceWith(el); ensureSpots(); sync(); flash(el); return; }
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
      const blk = topBlock(getSelection().anchorNode); const cur = blk?.tagName.toLowerCase(), num = blk?.hasAttribute('data-num');
      if (tag === 'ul' || tag === 'ol') return cmd(tag === 'ul' ? 'insertUnorderedList' : 'insertOrderedList');
      if (cur === 'ul' || cur === 'ol') document.execCommand(cur === 'ul' ? 'insertUnorderedList' : 'insertOrderedList');
      cmd('formatBlock', `<${cur === tag ? 'p' : tag}>`);
      // A numbered heading stays numbered when its level changes.
      const now = topBlock(getSelection().anchorNode);
      if (num && now && /^H[2-6]$/.test(now.tagName)) { now.dataset.num = ''; sync(); drawTB(); }
    }
    // # on the toolbar: number this heading (01, 02, 03… among numbered headings of its level).
    function toggleNum() {
      const blk = topBlock(getSelection().anchorNode); if (!blk || !/^H[1-6]$/.test(blk.tagName)) return;
      remember();
      if (blk.hasAttribute('data-num')) blk.removeAttribute('data-num'); else blk.dataset.num = '';
      sync(); drawTB();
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
          /^H[1-6]$/.test(tag || '') ? b('#', 'Numbered heading (01, 02, 03…)', blk.hasAttribute('data-num'), toggleNum, 'tb-num') : null,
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
      const mod = e.metaKey || e.ctrlKey, a = document.activeElement;
      if (mod && e.key.toLowerCase() === 'z' && flow?.isConnected && !/^(INPUT|TEXTAREA|SELECT)$/.test(a?.tagName) && (flow.contains(a) || a === document.body || !a)) {
        e.preventDefault(); return e.shiftKey ? redo() : undo();
      }
      if (sel && a === sel.el) {
        const k = e.key.toLowerCase();
        if (mod && k === 'c') { copySel(); toast(sel.side || islands.get(sel.el).type === 'image' ? 'Photo copied' : 'Pair copied'); return e.preventDefault(); }
        if (mod && k === 'x') { const d = copySel(); removeSel(); toast(d.kind === 'pair' ? 'Pair cut. Paste it anywhere with ⌘V' : 'Photo cut. Paste it anywhere with ⌘V'); return e.preventDefault(); }
        if (!mod && (e.key === 'Backspace' || e.key === 'Delete')) { removeSel(); return e.preventDefault(); }
        if (e.key === 'Escape') { clearSel(); return; }
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); save(); }
      if ((e.metaKey || e.ctrlKey) && e.key === 'k' && !e.defaultPrevented && editHost(getSelection().anchorNode)?.dataset.rich) { e.preventDefault(); openLink(); }
    };
    const onPaste = e => { if (!e.defaultPrevented && sel && document.activeElement === sel.el) pastePhotos(e, sel.el); };
    const onDown = e => { if (sel && !sel.el.contains(e.target)) clearSel(); };
    document.addEventListener('selectionchange', onSel);
    document.addEventListener('paste', onPaste);
    document.addEventListener('mousedown', onDown, true);
    addEventListener('keydown', onKey);
    cvwrap.addEventListener('scroll', () => { if (TB.classList.contains('link')) return; drawTB(); });
    cleanup = () => { document.removeEventListener('selectionchange', onSel); document.removeEventListener('paste', onPaste); document.removeEventListener('mousedown', onDown, true); removeEventListener('keydown', onKey); tocRO.disconnect(); TB.remove(); document.querySelector('.menu')?.remove(); };

    // Short label for "In this guide", edited right under each H2. The fields sit in a layer over the text, never inside it, so
    // they can't end up in the post; each H2 leaves room for its field (padding in admin.css). Redrawn on every sync and resize.
    const tocLayer = h('div', { class: 'cv-tocs' }), tocRows = new Map();
    const tocRO = new ResizeObserver(() => drawToc());
    function drawToc() {
      if (!flow?.isConnected) return;
      const hs = [...flow.children].filter(n => n.tagName === 'H2' && n.textContent.trim());
      for (const [el, row] of tocRows) if (!hs.includes(el)) { row.remove(); tocRows.delete(el); }
      hs.forEach(el => {
        let row = tocRows.get(el);
        if (!row) {
          let noted = false;
          const input = h('input', { type: 'text', 'aria-label': 'Short label for In this guide', placeholder: 'Same as the heading', onfocus: () => { noted = false; },
            onkeydown: e => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.target.blur(); } },
            oninput: e => { if (!noted) { remember(); noted = true; } const v = e.target.value.trim(); if (v) el.dataset.toc = v; else delete el.dataset.toc; sync(); } });
          row = h('label', { class: 'cv-toc' }, h('span', {}, 'In this guide'), input);
          tocRows.set(el, row);
        }
        const input = row.querySelector('input');
        if (document.activeElement !== input && input.value !== (el.dataset.toc || '')) input.value = el.dataset.toc || '';
        row.style.top = (el.offsetTop + el.offsetHeight - 30) + 'px';
      });
      // keep the Tab order the same as the page, without taking the cursor out of a field being typed in
      const rows = hs.map(el => tocRows.get(el));
      if (rows.some((row, i) => tocLayer.children[i] !== row) && !tocLayer.contains(document.activeElement)) tocLayer.replaceChildren(...rows);
      else rows.forEach(row => { if (!row.isConnected) tocLayer.append(row); });
    }
    function drawCanvas() {
      hooks.length = 0;
      const flowEl = buildFlow();
      const addEnd = h('button', { class: 'cv-addblock', type: 'button', onclick: e => { const p = emptyP(); flow.append(p); openInsert(e.currentTarget, p); } }, '+ Add a block');
      fill(canvasHost, h('article', { class: 'cv' },
        ...(isC ? countryHeader() : header()),
        h('div', { class: 'cv-col cv-body' }, isC ? h('div', { class: 'cv-body__lab' }, h('span', { class: 'cv-end__lab' }, 'Field notes · optional write-up about the country'),
          h('button', { class: 'cv-gen cv-gen--light', type: 'button', onclick: e => {
            const btn = e.currentTarget;
            const go = () => draft('content', btn, r => { flush(); post.content = r.content; drawCanvas(); changed(); toast(`Write-up drafted (${r.content.length} blocks). Read it through, edit, then Save.`); });
            (flush(), (post.content || []).length) ? confirmReplace('write-up', go) : go();
          } }, '✦ Generate from my posts')) : null, flowEl, tocLayer, PLUS, addEnd),
        isC ? null : faqBox(),
        h('p', { class: 'cv-help' }, 'Select text to format it. Shift+Enter adds a line break. On an empty line, press + to add a photo, video, HTML embed or any other block. Drop or paste photos anywhere in the body (two at once make a pair). Paste a YouTube or Instagram link on an empty line to add a video, or Skyscanner widget code to add a Flights card, or GetYourGuide widget code to add Tours. Move a photo onto the one next to it to pair them. Click a photo to select it: ⌘C, ⌘X, ⌘V and Delete work on it. ⌘Z undoes, ⌘⇧Z redoes.')));
      tocRows.clear(); tocLayer.replaceChildren(); tocRO.disconnect(); tocRO.observe(flow); drawToc();
      numberDishes();
    }

    // ----- settings panel (always open) -----
    const panel = (title, note, ...kids) => h('section', { class: 'pn' }, h('h3', {}, title, note ? h('small', {}, note) : null), h('div', { class: 'pn__body' }, kids));

    // The label is the heading: one field, one line.
    function seoPanel() {
      const count = h('span', { class: 'count' });
      const t = h('input', { id: 'seo-t', type: 'text', value: post.title || '', placeholder: 'The title people see on Google', oninput: e => { const v = e.target.value; if (v.trim()) post.title = v; else delete post.title; changed(); } });
      const upd = () => { const n = (post.title || '').length; count.textContent = `${n} / 70`; count.classList.toggle('over', n > 70); };
      upd(); sideHooks.push(upd);
      return h('section', { class: 'pn' }, h('h3', {}, h('label', { for: 'seo-t' }, 'SEO title', h('em', {}, ' *')), count), h('div', { class: 'f' }, t));
    }
    // Things to do and Fly to: one switch. On is the default, so only "off" is stored.
    function planTripPanel() {
      const note = h('small', {});
      const known = tag => [...(COLS.cities || []), ...(COLS.countries || [])].some(x => String(x.name || '').toLowerCase() === tag.toLowerCase()); // same as planPlace() in lib/render.js
      const upd = () => {
        const tag = post.city || autoLocation(post);
        note.textContent = post.planTrip === false ? 'Hidden on this post' : tag === 'Worldwide' ? 'Not shown on Worldwide posts' : !known(tag) ? `Not shown: "${tag}" isn't in Cities or Countries` : `Things to do and flights for ${tag}, after the FAQs`;
      };
      upd(); sideHooks.push(upd);
      return h('section', { class: 'pn pn--row' }, h('h3', {}, 'Plan your trip', note),
        h('label', { class: 'cv-switch' }, h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Show Plan your trip', checked: post.planTrip !== false,
          onchange: e => { if (e.target.checked) delete post.planTrip; else post.planTrip = false; changed(); } }), h('span', { class: 'cv-switch__ui' })));
    }
    // Everything in post.seo is optional and falls back like Webflow's post template (lib/seo.js), so it sits below the post.
    // Country pages: "Things to do" (GetYourGuide, fetched on Save; transfers and airport services left out) and "Book a flight"
    // (the boarding pass). Each switch adds or removes its block in post.plan; planSections() in lib/pages.js draws them.
    function planPanel() {
      const box = h('div', { class: 'pl' });
      const input = (obj, k, ph, after) => h('input', { type: 'text', value: obj[k] || '', placeholder: ph, oninput: e => { const v = e.target.value.trim(); if (v) obj[k] = v; else delete obj[k]; if (after) after(); changed(); } });
      const toggle = (key, label, make) => h('label', { class: 'pl__sw' }, h('input', { type: 'checkbox', checked: !!post.plan?.[key], onchange: e => {
        post.plan ||= {};
        if (e.target.checked) post.plan[key] = make(); else delete post.plan[key];
        if (!Object.keys(post.plan).length) delete post.plan;
        changed(); draw();
      } }), h('span', {}, label));
      function draw() {
        const t = post.plan?.tours, f = post.plan?.flights;
        const list = (t?.tours || []);
        fill(box,
          toggle('tours', 'Things to do (GetYourGuide)', () => ({ type: 'gyg', src: post.name || '', count: 6 })),
          t ? h('div', { class: 'pl__body' },
            h('label', {}, h('span', {}, 'Search, link or tour links'), input(t, 'src', post.name || 'Country name', () => { delete t.fetchedAt; })),
            h('small', {}, t.fetchedAt && list.length ? `${list.length} tours, fetched ${new Date(t.fetchedAt).toLocaleDateString()}. Shows 6 (3 when there are 3 to 5; hidden under 3). Transfers and airport services are left out. Save to fetch again.` : 'Save to fetch the tours.'),
            list.length ? h('ol', { class: 'pl__tours' }, list.slice(0, 6).map(x => h('li', {}, x.title))) : null) : null,
          toggle('flights', 'Book a flight (boarding pass)', () => ({ type: 'flights', to: post.name || '', code: '' })),
          f ? h('div', { class: 'pl__body pl__two' },
            h('label', {}, h('span', {}, 'To'), input(f, 'to', post.name || 'Country')),
            h('label', {}, h('span', {}, 'Skyscanner code'), input(f, 'code', 'JP, LOND or EDI')),
            h('small', {}, 'A country (JP) opens Skyscanner\'s list of every city\'s cheapest fare. Without a code the section hides.')) : null);
      }
      draw();
      return panel('Plan your trip', 'Things to do and Book a flight, after the stories', box);
    }

    // Two columns: the text fields on the left, the share image and the indexing switch on the right
    const seoExtraPanel = () => {
      const els = [field({ ...P.seo, flat: true }, post, 'seo', ctx)].flat(Infinity).filter(Boolean);
      const right = els.filter(el => el.querySelector('.ph') || el.classList.contains('f--check'));
      return panel('More SEO', 'Optional. Meta description, canonical, sharing and indexing',
        h('div', { class: 'seo2' }, h('div', {}, els.filter(el => !right.includes(el))), h('div', {}, right)));
    };
    // ----- country: every post tagged with it. Link, unlink (after confirming) and star up to 3 as top picks -----
    function postsPanel() {
      const box = h('div', { class: 'pn__body' });
      const catName = id => COLS.categories.find(c => c.id === id)?.name || '';
      const byDate = (a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
      async function setLink(slug, linked) {
        try {
          await api('POST', `/api/collections/countries/${encodeURIComponent(orig)}/posts`, { slug, linked });
          if (!linked && (post.topPosts || []).includes(slug)) { post.topPosts = post.topPosts.filter(x => x !== slug); if (!post.topPosts.length) delete post.topPosts; }
          POSTS = await api('GET', '/api/posts');
          const p = POSTS.find(x => x.slug === slug);
          toast(`${linked ? 'Linked' : 'Unlinked'} "${p?.name || slug}"`);
          draw(); refresh();
        } catch (e) { toast(e.details ? e.details.join(' · ') : e.message, true); }
      }
      function confirmUnlink(p) {
        const starred = (post.topPosts || []).includes(p.slug);
        modal(`Unlink this post from ${post.name}?`, h('div', {},
          h('p', {}, h('b', {}, p.name || p.title)),
          h('p', {}, `It stays on the site, but it will no longer be tagged with ${post.name} or listed on its destination page${starred ? ', and it leaves your top picks' : ''}. You can link it again any time.`)),
          close => [h('button', { class: 'btn btn--ghost', type: 'button', onclick: close }, 'Cancel'),
            h('button', { class: 'btn', type: 'button', onclick: () => { close(); setLink(p.slug, false); } }, 'Unlink')]);
      }
      function star(slug) {
        const s = post.topPosts || [];
        if (s.includes(slug)) post.topPosts = s.filter(x => x !== slug);
        else if (s.length >= 3) return toast('You can star up to 3 posts. Unstar one first.', true);
        else post.topPosts = [...s, slug];
        if (!post.topPosts.length) delete post.topPosts;
        changed(); draw();
      }
      function moveStar(i) { const s = [...post.topPosts]; [s[i - 1], s[i]] = [s[i], s[i - 1]]; post.topPosts = s; changed(); draw(); }
      const draw = () => {
        if (!orig) return fill(box, h('p', { class: 'hint' }, 'Save the country first, then link posts to it here.'));
        const stars = post.topPosts || [];
        const linked = POSTS.filter(p => (p.countries || []).includes(orig));
        const ordered = [...stars.map(sl => linked.find(p => p.slug === sl)).filter(Boolean), ...linked.filter(p => !stars.includes(p.slug)).sort(byDate)];
        const row = p => {
          const i = stars.indexOf(p.slug), on = i >= 0;
          return h('div', { class: 'lp' + (on ? ' lp--on' : '') },
            h('button', { class: 'lp__star', type: 'button', title: on ? 'Unstar (remove from top picks)' : stars.length >= 3 ? 'Already 3 stars: unstar one first' : 'Star as a top pick', 'aria-pressed': String(on), onclick: () => star(p.slug) }, on ? '★' : '☆'),
            p.image ? h('img', { src: p.image, alt: '', loading: 'lazy' }) : h('span', { class: 'noimg' }),
            h('div', { class: 'lp__t' },
              h('a', { href: '#/posts/' + encodeURIComponent(p.slug) }, p.name || p.title),
              h('small', {}, [on ? `Top pick ${i + 1}` : null, catName(p.category), p.city || autoLocation(p), p.publishedAt ? fmtDay(p.publishedAt) : null].filter(Boolean).join('  ·  '))),
            p.status !== 'published' ? h('span', { class: 'pill draft', title: on ? "Drafts don't show on the page until they're published" : null }, 'draft') : h('span'),
            on && i > 0 ? h('button', { class: 'icon', type: 'button', title: 'Move earlier in top picks', onclick: () => moveStar(i) }, '↑') : h('span'),
            h('button', { class: 'icon danger', type: 'button', title: 'Unlink from ' + post.name, onclick: () => confirmUnlink(p) }, '✕'));
        };
        const others = POSTS.filter(p => !(p.countries || []).includes(orig)).sort((a, b) => (a.name || a.title || '').localeCompare(b.name || b.title || ''));
        fill(box,
          h('p', { class: 'hint' }, `Star up to 3 posts to show them as "My top picks" (${stars.length} of 3 starred). With none starred, the newest posts show. Linking or unlinking saves that post straight away; stars save with the country.`),
          ordered.length ? h('div', { class: 'lp-list' }, ordered.map(row)) : h('div', { class: 'empty' }, `No posts are tagged with ${post.name || 'this country'} yet.`),
          searchPick({ placeholder: '+ Link a post to ' + (post.name || 'this country'), cls: 'pick--wide',
            options: () => others.map(p => ({ value: p.slug, label: p.name || p.title, hint: [p.status !== 'published' ? 'Draft' : null, p.city || autoLocation(p)].filter(Boolean).join(' · '), img: p.image || '' })),
            onPick: v => setLink(v, true) }));
      };
      draw();
      const count = h('small');
      const upd = () => { const n = orig ? POSTS.filter(p => (p.countries || []).includes(orig)).length : 0; count.textContent = `${n} linked · ★ up to 3 top picks`; };
      upd(); sideHooks.push(upd);
      return h('section', { class: 'pn pn--posts' }, h('h3', {}, 'Posts', count), box);
    }
    // Cities of this country: the stops its route can show. Linking or unlinking saves the city straight away.
    function citiesPanel() {
      const box = h('div', { class: 'pn__body' }), count = h('small');
      const mine = () => (COLS.cities || []).filter(c => (c.countries || []).includes(orig)).sort((a, b) => a.name.localeCompare(b.name));
      const uses = id => POSTS.filter(p => (p.cities || []).includes(id));
      async function saveCity(city, countries) {
        await api('PUT', '/api/collections/cities/' + encodeURIComponent(city.id), { ...city, countries });
        COLS.cities = await api('GET', '/api/collections/cities');
      }
      async function link(id) {
        const c = COLS.cities.find(x => x.id === id);
        try { await saveCity(c, [...(c.countries || []), orig]); toast(`Linked ${c.name}`); draw(); }
        catch (e) { toast(e.details ? e.details.join(' · ') : e.message, true); }
      }
      function unlink(c) {
        const others = (c.countries || []).filter(x => x !== orig), n = uses(c.id).length;
        const name = id => COLS.countries.find(x => x.id === id)?.name || id;
        if (!others.length) {
          // A city needs at least one country: offer to delete it instead, if no post uses it.
          if (n) return modal(`${c.name} can't be unlinked`, h('p', {}, `${post.name} is its only country, and ${n} post${n > 1 ? 's use' : ' uses'} it. Link it to another country first, or remove it from ${n > 1 ? 'those posts' : 'that post'}.`),
            close => [h('button', { class: 'btn', type: 'button', onclick: close }, 'OK')]);
          return modal(`Delete ${c.name}?`, h('p', {}, `${post.name} is its only country and no post uses it, so it would be deleted from Cities. This can't be undone, but you can add it again any time.`),
            close => [h('button', { class: 'btn btn--ghost', type: 'button', onclick: close }, 'Cancel'),
              h('button', { class: 'btn', type: 'button', onclick: async () => { close();
                try { await api('DELETE', '/api/collections/cities/' + encodeURIComponent(c.id)); COLS.cities = await api('GET', '/api/collections/cities'); toast(`Deleted ${c.name}`); draw(); }
                catch (e) { toast(e.details ? e.details.join(' · ') : e.message, true); } } }, 'Delete')]);
        }
        modal(`Unlink ${c.name} from ${post.name}?`, h('p', {}, `It stays in Cities under ${others.map(name).join(' and ')}, but leaves ${post.name}'s route.${n ? ` Its ${n} post${n > 1 ? 's keep' : ' keeps'} the city tag.` : ''}`),
          close => [h('button', { class: 'btn btn--ghost', type: 'button', onclick: close }, 'Cancel'),
            h('button', { class: 'btn', type: 'button', onclick: async () => { close();
              try { await saveCity(c, others); toast(`Unlinked ${c.name}`); draw(); } catch (e) { toast(e.details ? e.details.join(' · ') : e.message, true); } } }, 'Unlink')]);
      }
      const draw = () => {
        if (!orig) { count.textContent = ''; return fill(box, h('p', { class: 'hint' }, 'Save the country first, then add its cities here.')); }
        const list = mine(), rest = (COLS.cities || []).filter(c => !(c.countries || []).includes(orig)).sort((a, b) => a.name.localeCompare(b.name));
        count.textContent = `${list.length} ${list.length === 1 ? 'city' : 'cities'}`;
        fill(box,
          h('p', { class: 'hint' }, 'The places its route can show. A stop appears once a post is tagged with that city. Changes save straight away.'),
          list.length ? h('div', { class: 'cl' }, list.map(c => { const n = uses(c.id).length;
            return h('span', { class: 'cl__city' }, h('b', {}, c.name), h('small', {}, n ? `${n} ${n > 1 ? 'stories' : 'story'}` : 'no stories'),
              h('button', { class: 'icon danger', type: 'button', title: `Unlink ${c.name}`, onclick: () => unlink(c) }, '✕')); }))
            : h('div', { class: 'empty' }, `No cities in ${post.name || 'this country'} yet.`),
          searchPick({ placeholder: '+ Add a city to ' + (post.name || 'this country'), cls: 'pick--wide',
            options: () => rest.map(c => ({ value: c.id, label: c.name, hint: (c.countries || []).map(id => COLS.countries.find(x => x.id === id)?.name || id).join(', ') })),
            onPick: v => link(v),
            newLabel: '+ New city…', onNew: q => createItem('cities', { name: q, countries: [orig] }).then(c => c && draw()) }));
      };
      draw();
      return h('section', { class: 'pn pn--cities' }, h('h3', {}, 'Cities', count), box);
    }
    function drawCountrySettings() {
      const idDef = { type: 'slug', label: 'ID', hint: orig ? 'The page address: /destinations/<id>. Changing it updates every post tagged with this country.' : 'The page address: /destinations/<id>. Fills in from the name.' };
      fill(sideTop, panel('Country', 'Search title and description are made from the name', pairUp([field(idDef, post, 'id', ctx)])), postsPanel(), citiesPanel(), planPanel());
      fill(sideBottom, panel('Migration', 'Webflow ID', pairUp(field({ ...K.P.legacy, flat: true }, post, 'legacy', ctx))));
    }
    function drawSettings() {
      uid = 0; sideHooks.length = 0;
      if (isC) return drawCountrySettings();
      const f = k => field(P[k], post, k, ctx);
      const flat = k => pairUp(field({ ...P[k], flat: true }, post, k, ctx));
      fill(sideBottom, seoExtraPanel(), panel('Migration', 'Webflow ID and old URLs', flat('legacy')));
      // Hints sit behind a "?" so the fields stay on two lines
      const fTip = (k, label, tip) => field({ ...P[k], label, hint: null, tip }, post, k, ctx);
      // read-only: set by the CMS (or carried over from Webflow)
      const dates = h('small', { class: 'dates' }, [['Created', post.createdAt], ['Published', post.publishedAt], ['Modified', post.updatedAt]].map(([k, v]) => h('span', {}, k, ' ', h('b', {}, v ? fmtDay(v) : 'not yet'))));
      fill(sideTop, 
        h('section', { class: 'pn' }, h('h3', {}, 'Post', dates),
          h('div', { class: 'ps' },
            h('div', { class: 'ps__a' }, fTip('name', 'Name', 'Internal name. Not shown on the site.'), fTip('slug', 'Slug', 'The address of the post: niv.travel/posts/<slug>'), f('category'), f('author')),
            h('div', { class: 'ps__b' }, f('countries'), f('cities'),
              field({ ...P.city, placeholder: o => autoLocation(o) ? `Automatic: ${autoLocation(o)}` : 'Automatic' }, post, 'city', ctx)))),
        seoPanel(), planTripPanel(),
        h('section', { class: 'pn pn--rec' }, h('h3', {}, 'Recommended posts', h('small', {}, `Up to ${REC_MAX} "Keep reading" cards. Drag to reorder.`)), field({ ...P.related, label: '' }, post, 'related', ctx)));
    }
    ctx.onRefs = k => { if (!isC && (k === 'cities' || k === 'countries')) drawSettings(); };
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
        const html = await api('POST', isC ? '/api/preview/country' : '/api/preview', post);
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
    async function saveCountry() {
      flush();
      if (!(post.content || []).length) delete post.content;
      if (post.facts) { post.facts = post.facts.filter(f => f.label && f.value); if (!post.facts.length) delete post.facts; }
      try {
        const saved = orig ? await api('PUT', '/api/collections/countries/' + encodeURIComponent(orig), post) : await api('POST', '/api/collections/countries', post);
        errors = null; showErrors();
        COLS.countries = await api('GET', '/api/collections/countries');
        if (saved.id !== orig) { orig = saved.id; ctx.self = orig; slugAuto = false; skipHash = true; location.hash = `${K.back}/${encodeURIComponent(orig)}`; }
        setDirty(false);
        POSTS = await api('GET', '/api/posts');
        drawSettings(); drawBar(); refresh();
        toast('Saved');
      } catch (e) { errors = e; showErrors(); toast(e.status === 422 ? 'Some fields need fixing' : e.message, true); }
    }
    function removeCountry() {
      const n = POSTS.filter(p => (p.countries || []).includes(orig)).length;
      if (n) return toast(`${post.name} is still linked to ${n} post${n === 1 ? '' : 's'}. Unlink them first.`, true);
      modal(`Delete ${post.name}?`, h('p', {}, `${post.name} will be removed from the list of countries. No posts are linked to it. This can't be undone, but you can add it again later.`),
        close => [h('button', { class: 'btn btn--ghost', type: 'button', onclick: close }, 'Cancel'),
          h('button', { class: 'btn', type: 'button', onclick: async () => {
            try { await api('DELETE', '/api/collections/countries/' + encodeURIComponent(orig)); close(); setDirty(false); toast(`Deleted ${post.name}`); location.hash = K.back; }
            catch (e) { close(); toast(e.message, true); }
          } }, 'Delete')]);
    }
    async function save(status) {
      if (isC) return saveCountry();
      flush();
      const prevStatus = post.status;
      if (status) post.status = status;
      try {
        const saved = orig ? await api('PUT', '/api/posts/' + orig, post) : await api('POST', '/api/posts', post);
        const { [K.bodyKey]: _body, ...rest } = saved;
        Object.keys(post).forEach(k => { if (k !== K.bodyKey && !(k in rest)) delete post[k]; });
        Object.assign(post, rest);
        // Tours fetched on Save (lib/gyg.js) come back in the saved body: copy them into the blocks on screen.
        (saved[K.bodyKey] || []).forEach((sb, i) => {
          const b = (post[K.bodyKey] || [])[i];
          if (sb?.type !== 'gyg' || b?.type !== 'gyg') return;
          ['tours', 'more', 'key', 'fetchedAt'].forEach(k => { if (k in sb) b[k] = sb[k]; else delete b[k]; });
          for (const [el, ib] of islands) if (ib === b) drawIsland(el, b);
        });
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
      if (isC) return fill(bar,
        h('a', { class: 'bar__back', href: K.back }, K.backLabel),
        h('div', { class: 'bar__title' }, barTitle, stateEl()),
        tabs([['edit', 'Edit'], ['preview', 'Preview']], mode, setMode),
        mode === 'preview' ? tabs([['desktop', 'Desktop'], ['mobile', 'Mobile']], device, d => { device = d; localStorage.setItem('cms.device', d); drawBar(); fit(); }) : null,
        orig ? [h('a', { class: 'btn btn--ghost', href: '/destinations/' + encodeURIComponent(orig), target: '_blank', rel: 'noopener' }, 'Open page'),
          h('button', { class: 'icon danger', type: 'button', title: 'Delete this country', onclick: removeCountry }, '🗑')] : null,
        h('button', { class: 'btn btn--ink', type: 'button', onclick: () => save() }, 'Save'));
      fill(bar, 
        h('a', { class: 'bar__back', href: '#/posts' }, '← Posts'),
        h('div', { class: 'bar__title' }, barTitle, h('span', { class: 'pill ' + post.status }, post.status), stateEl()),
        tabs([['edit', 'Edit'], ['preview', 'Preview']], mode, setMode),
        mode === 'preview' ? tabs([['desktop', 'Desktop'], ['mobile', 'Mobile']], device, d => { device = d; localStorage.setItem('cms.device', d); drawBar(); fit(); }) : null,
        orig ? [h('button', { class: 'btn btn--ghost', type: 'button', onclick: history }, 'History'),
          h('a', { class: 'btn btn--ghost', href: `/posts/${orig}${pub ? '' : '?preview'}`, target: '_blank', rel: 'noopener' }, pub ? 'View live' : 'Open draft'),
          // Unpublish is a quiet secondary action; Publish (for drafts) stays the main button at the end
          pub ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => save('draft') }, 'Unpublish') : null,
          h('button', { class: 'icon danger', type: 'button', title: 'Move to trash', onclick: remove }, '🗑')] : null,
        h('button', { class: 'btn btn--ink', type: 'button', onclick: () => save() }, 'Save'),
        pub ? null : h('button', { class: 'btn', type: 'button', onclick: () => save('published') }, 'Publish'));
    }

    fill(app, h('div', { class: 'ed' }, bar, work));
    drawCanvas(); drawSettings(); drawBar();
  }
  // Countries are just names for now. Add and delete straight from the list; changes save at once.
  async function countriesView() {
    markNav('countries');
    [COLS.countries, POSTS] = await Promise.all([api('GET', '/api/collections/countries'), api('GET', '/api/posts')]);
    const rows = h('div', { class: 'rows rows--plain' }), count = h('span', { class: 'ct__count' });
    const used = id => POSTS.filter(p => (p.countries || []).includes(id)).length;
    let q = '';
    // Add country opens a popup (name, subheading and photo, required as in Webflow) and saves straight away.
    function add() {
      const words = fold(q.trim()), match = words && COLS.countries.some(c => fold([c.name, c.id, c.subheading].join(' ')).includes(words));
      createItem('countries', { name: match ? '' : q.trim() }).then(c => { if (c) { draw(); toast(`Added ${c.name}. Click it to add fun facts and a write-up.`); } });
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
    const draw = () => {
      const words = fold(q.trim());
      const shown = [...COLS.countries].filter(c => !words || fold([c.name, c.id, c.subheading].join(' ')).includes(words)).sort((a, b) => a.name.localeCompare(b.name));
      count.textContent = words ? `${shown.length} of ${COLS.countries.length}` : `${COLS.countries.length} countries`;
      fill(rows, ...(shown.length ? shown.map(c => {
      const n = used(c.id);
      return h('div', { class: 'row row--country' },
        h('a', { href: '#/countries/' + encodeURIComponent(c.id) }, c.image?.src ? h('img', { src: c.image.src, alt: '', loading: 'lazy', class: 'row__thumb' }) : null, h('b', {}, c.name)),
        h('span', { class: 'meta' }, n ? `${n} post${n === 1 ? '' : 's'}` : 'Not used yet'),
        h('button', { class: 'icon danger', type: 'button', title: n ? 'Remove it from its posts first' : `Delete ${c.name}`, disabled: !!n, onclick: () => confirmRemove(c) }, '✕'));
    }) : [h('div', { class: 'empty' }, COLS.countries.length ? `No country matches "${q.trim()}".` : 'No countries yet.')]));
    };
    fill(app, h('div', { class: 'page', style: 'max-width:720px' },
      h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'Countries'), h('p', {}, "The countries posts can be tagged with (Webflow's Destinations). Click one to edit it.")),
        h('button', { class: 'btn', type: 'button', onclick: add }, '+ Add country')),
      h('div', { class: 'ct__bar' },
        h('input', { class: 'ct__search', type: 'search', placeholder: 'Search countries', oninput: e => { q = e.target.value; draw(); } }),
        count),
      rows));
    draw();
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

  // Cities: one compact row each, A to Z, with search. IDs stay hidden: a new city's ID comes from its name and
  // never changes after that (posts point to it), so renaming a city is safe.
  async function citiesView() {
    markNav('cities');
    let [items] = await Promise.all([api('GET', '/api/collections/cities'), api('GET', '/api/posts').then(p => POSTS = p)]);
    let errors = null, q = cityQuery; cityQuery = '';
    const ctx = { changed: () => { if (!dirty) setDirty(true); } };
    const cname = id => COLS.countries.find(c => c.id === id)?.name || id;
    const uses = id => POSTS.filter(p => (p.cities || []).includes(id)).length;
    const box = h('div', { class: 'ct' }), count = h('span', { class: 'ct__count' });
    // "Plan your trip" for posts tagged with a city: its Things to do (a GetYourGuide search, default the city name; fetched on
    // Save, transfers left out) and Fly to (a Skyscanner code, found from the name on Save when left empty). planSections() in render.js.
    const open = new Set();
    const cityPlan = it => {
      const t = it.plan?.tours, f = it.plan?.flights, list = t?.tours || [];
      const input = (obj, k, ph, after) => h('input', { type: 'text', value: obj[k] || '', placeholder: ph, oninput: e => { const v = e.target.value.trim(); if (v) obj[k] = v; else delete obj[k]; if (after) after(obj); ctx.changed(); } });
      const toggle = (key, label, make) => h('label', { class: 'pl__sw' }, h('input', { type: 'checkbox', checked: !!it.plan?.[key], onchange: e => {
        it.plan ||= {}; if (e.target.checked) it.plan[key] = make(); else delete it.plan[key];
        if (!Object.keys(it.plan).length) delete it.plan; ctx.changed(); draw(); } }), h('span', {}, label));
      return h('div', { class: 'ct__planbox pl' },
        toggle('tours', 'Things to do (GetYourGuide)', () => ({ type: 'gyg', src: it.name || '', count: 12 })),
        t ? h('div', { class: 'pl__body' },
          h('label', {}, h('span', {}, 'Search, link or tour links'), input(t, 'src', it.name || 'City name', o => { delete o.fetchedAt; })),
          h('small', {}, t.fetchedAt && list.length ? `${list.length} tours, fetched ${new Date(t.fetchedAt).toLocaleDateString()}. Posts show 6, leaving out tours already in the post. Save to fetch again.` : 'Save to fetch the tours.'),
          list.length ? h('ol', { class: 'pl__tours' }, list.slice(0, 6).map(x => h('li', {}, x.title))) : null) : null,
        toggle('flights', 'Fly to (boarding pass)', () => ({ type: 'flights', to: it.name || '' })),
        f ? h('div', { class: 'pl__body pl__two' },
          h('label', {}, h('span', {}, 'To'), input(f, 'to', it.name || 'City', o => { delete o.code; draw(); })),
          h('label', {}, h('span', {}, 'Skyscanner code'), input(f, 'code', 'Found on Save')),
          h('small', {}, 'A city (LIM), metro area (TYOA) or airport. Change To and leave the code empty to look it up again on Save. No airport? Use the nearest one.')) : null);
    };
    const draw = () => {
      uid = 0;
      const words = q.toLowerCase().trim();
      const shown = items.filter(it => !words || [it.name, ...(it.countries || []).map(cname)].join(' ').toLowerCase().includes(words))
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      count.textContent = words ? `${shown.length} of ${items.length}` : `${items.length} cities`;
      fill(box, errors ? errorsBox(errors) : '',
        shown.length ? shown.map(it => {
          const n = uses(it.id);
          return h('div', { class: 'ct__row' },
            h('input', { class: 'ct__name', type: 'text', value: it.name || '', 'aria-label': 'City name', oninput: e => { it.name = e.target.value; ctx.changed(); } }),
            h('div', { class: 'ct__countries' }, refsField({ ...SCHEMA.collections.cities.fields.countries, label: '' }, it, 'countries', ctx)),
            h('span', { class: 'ct__uses' }, n ? `${n} ${n > 1 ? 'stories' : 'story'}` : '—'),
            h('button', { class: `ct__plan${it.plan ? ' is-on' : ''}${open.has(it.id) ? ' is-open' : ''}`, type: 'button', title: 'Things to do and Fly to, on posts tagged with this city',
              onclick: () => { open.has(it.id) ? open.delete(it.id) : open.add(it.id); draw(); } }, it.plan ? 'Plan ✓' : 'Plan'),
            h('button', { class: 'icon danger', type: 'button', disabled: n ? true : null,
              title: n ? `Used by ${n} post${n > 1 ? 's' : ''}: remove it from ${n > 1 ? 'them' : 'it'} first` : `Delete ${it.name}`,
              onclick: () => { items = items.filter(x => x !== it); ctx.changed(); draw(); } }, '✕'),
            open.has(it.id) ? cityPlan(it) : null);
        }) : h('div', { class: 'empty' }, `No city matches "${q}".`));
    };
    const save = async () => {
      try {
        items = await api('PUT', '/api/collections/cities', items);
        COLS.cities = items; errors = null; setDirty(false); draw(); toast('Saved');
      } catch (e) { errors = e; draw(); toast('Some fields need fixing', true); }
    };
    const addNew = () => {
      const go = () => createItem('cities').then(c => { if (c) { items = [...COLS.cities]; draw(); } });
      if (!dirty) return go();
      modal('Save your changes first?', h('p', {}, 'Adding a city saves it straight away. Save the changes on this page first so they are not lost.'),
        close => [h('button', { class: 'btn btn--ghost', type: 'button', onclick: close }, 'Cancel'),
          h('button', { class: 'btn btn--ink', type: 'button', onclick: async () => { close(); await save(); if (!dirty) go(); } }, 'Save and continue')]);
    };
    fill(app, h('div', { class: 'page', style: 'max-width:900px' },
      h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'Cities'), h('p', {}, 'Tag posts with these. Each country page builds its route from them.')),
        h('div', { style: 'display:flex;gap:10px;align-items:center' }, stateEl(), h('button', { class: 'btn btn--ink', type: 'button', onclick: save }, 'Save'))),
      h('div', { class: 'ct__bar' },
        h('input', { class: 'ct__search', type: 'search', placeholder: 'Search cities or countries', value: q, oninput: e => { q = e.target.value; draw(); } }),
        count, h('button', { class: 'btn', type: 'button', onclick: addNew }, '+ New city')),
      h('div', { class: 'ct__head' }, h('span', {}, 'City'), h('span', {}, 'Countries'), h('span', {}, 'Used in'), h('span', {}, 'Trip'), h('span')),
      box));
    draw();
  }

  // ---------- analytics ----------
  // Google Analytics, read through /api/analytics (lib/analytics.js). Everything recorded, nothing filtered out.
  let statDays = 7, statDevice = '', statPost = '';
  const statShow = { sessions: true, engaged: true, compare: true };
  async function analyticsView() {
    markNav('analytics');
    let alive = true, data = null, drawn = 0, asked = 0;
    cleanup = () => { alive = false; sizes.disconnect(); };
    const num = n => n.toLocaleString('en-GB'), LABEL = { sessions: 'Sessions', engaged: 'Engaged sessions' };
    const dm = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const change = (now, prev) => !prev ? (now ? 'none before' : 'same as before') : now === prev ? `same as before` : `was ${num(prev)} (${now > prev ? '+' : '−'}${Math.round(Math.abs(now - prev) / prev * 100)}%)`;
    const share = (n, of) => of ? Math.round(n / of * 100) + '%' : '0%';
    const body = h('div', { class: 'an' }), when = h('p', {});
    const chart = h('div', { class: 'an__chart' });
    const choice = (label, options, get, set) => {
      const mark = () => [...el.children].forEach((b, i) => { const on = options[i][0] === get(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      const el = h('div', { class: 'tabs', role: 'group', 'aria-label': label }, options.map(([v, text]) => h('button', { type: 'button', onclick: () => { set(v); mark(); load(); } }, text)));
      mark(); return el;
    };
    const dayTabs = choice('Period', [7, 28, 90].map(d => [d, `${d} days`]), () => statDays, v => { statDays = v; });
    const deviceTabs = choice('Device', [['', 'All devices'], ['desktop', 'Desktop'], ['mobile', 'Mobile']], () => statDevice, v => { statDevice = v; });
    const picked = h('div', { class: 'an__picked', 'aria-live': 'polite' });
    const pickPost = slug => { statPost = slug; load(); app.scrollTo({ top: 0, behavior: 'smooth' }); };
    const drawPicked = () => fill(picked, statPost ? [h('span', {}, 'Post: ', h('b', {}, postOf(statPost)?.name || statPost)), h('button', { type: 'button', onclick: () => pickPost('') }, 'Show all posts ✕')] : null);
    const refresh = h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => load(true) }, 'Refresh');

    const S = (tag, attrs, ...kids) => { const el = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); el.append(...kids); return el; };
    function drawChart() {
      drawn = chart.clientWidth;
      const keys = ['sessions', 'engaged'].filter(k => statShow[k]), when = statShow.compare ? ['prev', 'now'] : ['now'];
      const rows = data.daily, W = Math.max(chart.clientWidth, 280), H = 230, L = 38, R = 10, T = 12, B = 28;
      const top = Math.max(4, ...rows.flatMap(r => when.flatMap(w => keys.map(k => r[w][k]))));
      const pow = 10 ** Math.floor(Math.log10(top / 4)), step = Math.max(1, [1, 2, 5, 10].map(k => k * pow).find(s => s * 4 >= top)), max = Math.ceil(top / step) * step;
      const x = i => L + (W - L - R) * i / (rows.length - 1), y = v => T + (H - T - B) * (1 - v / max);
      const line = (w, k) => rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(r[w][k]).toFixed(1)}`).join('');
      const svg = S('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': `${keys.map(k => LABEL[k]).join(' and ')} per day, last ${data.days} days${statShow.compare ? ` against the ${data.days} days before` : ''}. The numbers are in the table below.` });
      for (let v = 0; v <= max; v += step) svg.append(S('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'an__grid' }), S('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, num(v)));
      const every = Math.ceil(rows.length / Math.max(2, Math.min(7, Math.floor((W - L) / 70))));
      rows.forEach((r, i) => { if (i % every === 0) svg.append(S('text', { x: x(i), y: H - 6, 'text-anchor': !i ? 'start' : i === rows.length - 1 ? 'end' : 'middle' }, dm(r.now.date))); });
      const cross = S('line', { y1: T, y2: H - B, class: 'an__cross', visibility: 'hidden' }), dots = keys.map(k => S('circle', { r: 4.5, class: `an__dot is-${k}`, visibility: 'hidden' }));
      svg.append(cross, ...when.flatMap(w => keys.map(k => S('path', { d: line(w, k), class: `an__line is-${k}${w === 'prev' ? ' an__line--prev' : ''}` }))), ...dots);
      const tip = h('div', { class: 'an__tip', hidden: true });
      const hide = () => { tip.hidden = true; [cross, ...dots].forEach(el => el.setAttribute('visibility', 'hidden')); };
      svg.addEventListener('pointermove', e => {
        const px = e.clientX - svg.getBoundingClientRect().left, i = Math.max(0, Math.min(rows.length - 1, Math.round((px - L) / (W - L - R) * (rows.length - 1)))), r = rows[i];
        cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); dots.forEach((d, n) => { d.setAttribute('cx', x(i)); d.setAttribute('cy', y(r.now[keys[n]])); });
        [cross, ...dots].forEach(el => el.setAttribute('visibility', 'visible'));
        fill(tip, h('b', {}, dm(r.now.date)), keys.map(k => h('span', {}, h('i', { class: `is-${k}` }), `${num(r.now[k])} ${LABEL[k].toLowerCase()}`)),
          statShow.compare ? [h('b', {}, `Before: ${dm(r.prev.date)}`), keys.map(k => h('span', {}, h('i', { class: `is-${k} prev` }), `${num(r.prev[k])} ${LABEL[k].toLowerCase()}`))] : null);
        tip.hidden = false; tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(i) + (x(i) > W / 2 ? -tip.offsetWidth - 12 : 12))) + 'px';
      });
      svg.addEventListener('pointerleave', hide);
      fill(chart, svg, tip);
    }
    const sizes = new ResizeObserver(() => { if (data && chart.isConnected && chart.clientWidth !== drawn) drawChart(); });
    sizes.observe(chart);

    const panel = (title, note, ...kids) => h('section', { class: 'an__panel' }, h('h2', {}, title), note ? h('p', { class: 'an__note' }, note) : null, kids);
    const bar = (n, max, k = 'sessions') => h('span', { class: `an__bar is-${k}`, 'aria-hidden': 'true' }, n ? h('i', { style: `width:${n / max * 100}%` }) : null);
    const key = () => h('div', { class: 'an__legend' }, ['sessions', 'engaged'].map(k => h('span', {}, h('i', { class: `box is-${k}` }), LABEL[k])));
    // One row of a ranked list: sessions and engaged sessions as two bars on the same scale.
    const ranked = (s, max, total, hint) => h('div', { class: 'an__src' },
      h('div', { class: 'an__srctop' }, h('b', {}, s.name, hint ? h('em', {}, hint) : null), h('span', {}, `${num(s.now)} · ${share(s.now, total)}`)),
      bar(s.now, max), bar(s.engaged, max, 'engaged'),
      h('small', {}, `${num(s.engaged)} engaged (${share(s.engaged, s.now)}) · ${change(s.now, s.prev)}`));
    const rankedList = (list, total, hint) => {
      let all = false; const box = h('div', {});
      const show = () => fill(box, list.length ? [key(), (all ? list.slice(0, 50) : list.slice(0, 8)).map(s => ranked(s, list[0].now, total, hint?.(s))),
        list.length > 8 ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { all = !all; show(); } }, all ? 'Show top 8' : `Show ${list.length > 50 ? 'top 50' : 'all ' + list.length}`) : null] : h('div', { class: 'empty' }, 'No sessions in this period.'));
      show(); return box;
    };
    const postOf = slug => POSTS.find(p => p.slug === slug);
    const pageName = p => p.startsWith('/posts/') ? (postOf(p.slice(7))?.name || p) : p === '/' ? 'Homepage' : p;

    function draw() {
      const { now, prev } = data.totals, af = data.affiliate, first = data.daily[0].now.date, last = data.daily[data.daily.length - 1].now.date;
      when.textContent = `${dm(first)} to ${dm(last)}, against the ${data.days} days before.`;
      drawPicked();
      const checks = h('div', { class: 'an__checks', role: 'group', 'aria-label': 'Show on the graph' });
      const drawChecks = () => fill(checks, [['sessions', 'Sessions'], ['engaged', 'Engaged sessions'], ['compare', `Compare with the ${data.days} days before`]].map(([k, text]) => {
        const only = k !== 'compare' && statShow[k] && !statShow[k === 'sessions' ? 'engaged' : 'sessions']; // one line always stays on
        return h('label', { title: only ? 'At least one line stays on' : null }, h('input', { type: 'checkbox', checked: statShow[k], disabled: only, onchange: e => { statShow[k] = e.target.checked; drawChecks(); drawChart(); checks.querySelector(`[data-k=${k}]`).focus(); }, 'data-k': k }), h('i', { class: k === 'compare' ? 'prev' : `is-${k}` }), text);
      }));
      drawChecks();
      const tile = (label, n, was, extra) => h('div', { class: 'an__tile' }, h('span', {}, label), h('b', {}, num(n)), h('small', {}, change(n, was)), extra ? h('small', {}, extra) : null);
      const top = Math.max(1, ...data.sources.map(s => s.now));
      let all = false;
      const list = h('div', { class: 'an__posts' });
      const drawPosts = () => {
        const shown = all ? data.posts : data.posts.filter((p, i) => i < 10 || p.slug === data.post);
        fill(list, shown.length ? h('div', { class: 'an__scroll' }, h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'Post'), h('th', { class: 'n' }, 'Visitors'), h('th', { class: 'n' }, 'Views'), h('th', {}, 'Sessions came from'), h('th', { class: 'n' }, 'Affiliate clicks'), h('th', {}, ''))),
          h('tbody', {}, shown.map(p => {
            const post = postOf(p.slug);
            return h('tr', { class: p.slug === data.post ? 'on' : '', onclick: e => { if (!e.target.closest('a, button')) pickPost(p.slug === data.post ? '' : p.slug); } },
              h('td', {}, h('div', { class: 'an__post' }, post?.image ? h('img', { src: post.image, alt: '', loading: 'lazy' }) : h('span', { class: 'noimg' }), h('div', {}, h('button', { type: 'button', class: 'an__pick', 'aria-pressed': String(p.slug === data.post), onclick: () => pickPost(p.slug === data.post ? '' : p.slug) }, post?.name || p.slug), h('small', {}, post ? `/posts/${p.slug}` : 'Not in the CMS (old or mistyped address)')))),
              h('td', { class: 'n' }, num(p.visitors), h('small', {}, change(p.visitors, p.prev))),
              h('td', { class: 'n' }, num(p.views)),
              h('td', { class: 'an__from' }, p.from.map(([g, n]) => `${g} ${num(n)}`).join(' · ') || '—'),
              h('td', { class: 'n' }, p.clicks ? num(p.clicks) : '—'),
              h('td', {}, post ? h('a', { class: 'an__edit', href: '#/posts/' + p.slug, 'aria-label': `Edit ${post.name || p.slug}` }, 'Edit') : null));
          })))) : h('div', { class: 'empty' }, 'No post visits in this period.'),
          data.posts.length > 10 ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { all = !all; drawPosts(); } }, all ? 'Show top 10' : `Show all ${data.posts.length}`) : null);
      };
      drawPosts();
      fill(body,
        h('div', { class: 'an__tiles' },
          tile('Visitors', now.visitors, prev.visitors), tile('Sessions', now.sessions, prev.sessions),
          tile('Engaged sessions', now.engaged, prev.engaged, `${share(now.engaged, now.sessions)} of sessions`),
          tile('Page views', now.views, prev.views), tile('Affiliate clicks', af.now, af.prev)),
        panel('Sessions per day', null,
          checks, chart,
          h('details', {}, h('summary', {}, 'Show the numbers'), h('div', { class: 'an__scroll' }, h('table', {},
            h('thead', {}, h('tr', {}, h('th', {}, 'Day'), h('th', { class: 'n' }, 'Sessions'), h('th', { class: 'n' }, 'Engaged'), h('th', { class: 'n' }, 'Visitors'), h('th', {}, 'Day compared'), h('th', { class: 'n' }, 'Sessions'), h('th', { class: 'n' }, 'Engaged'))),
            h('tbody', {}, data.daily.map(r => h('tr', {}, h('td', {}, dm(r.now.date)), h('td', { class: 'n' }, num(r.now.sessions)), h('td', { class: 'n' }, num(r.now.engaged)), h('td', { class: 'n' }, num(r.now.visitors)), h('td', {}, dm(r.prev.date)), h('td', { class: 'n' }, num(r.prev.sessions)), h('td', { class: 'n' }, num(r.prev.engaged))))))))),
        h('div', { class: 'an__two' },
          panel('Where sessions came from', 'Direct means Analytics could not tell. Threads and Facebook clicks count as Social here, so these totals differ from Analytics.',
            data.sources.length ? key() : null,
            data.sources.length ? data.sources.map(s => h('div', {}, ranked(s, top, now.sessions),
              s.name !== 'Direct' && s.parts.length ? h('small', {}, s.parts.slice(0, 6).map(([n, c]) => `${n} ${num(c)}`).join(' · ') + (s.parts.length > 6 ? ` · ${s.parts.length - 6} more` : '')) : null)) : h('div', { class: 'empty' }, 'No sessions in this period.')),
          panel('Affiliate clicks', 'Clicks on your partner links. Clicks inside embedded GetYourGuide and Viator widgets are not recorded by Analytics.',
            af.now ? [af.partners.map(([n, c]) => h('div', { class: 'an__src' }, h('div', { class: 'an__srctop' }, h('b', {}, n), h('span', {}, num(c))), bar(c, af.partners[0][1]))),
              data.post ? null : h('h3', {}, 'By page'), data.post ? null : af.pages.map(p => h('div', { class: 'an__click' }, h('span', {}, pageName(p.path), h('small', {}, p.partners.map(([n, c]) => `${n} ${num(c)}`).join(' · '))), h('b', {}, num(p.clicks))))]
              : h('div', { class: 'empty' }, `No affiliate clicks in these ${data.days} days.`))),
        h('div', { class: 'an__two' },
          panel('Top countries', null, rankedList(data.countries, now.sessions)),
          panel('Top cities', 'Unknown means Analytics could not place the visit.', rankedList(data.cities, now.sessions, c => c.country))),
        panel('Top posts', data.post ? 'The selected post is highlighted. Click it again to go back to all posts, or click another one.' : 'Click a post to filter the whole dashboard by it.', list),
        h('p', { class: 'an__note' }, `${data.post ? 'With a post selected, sessions and visitors count everyone who saw that post, wherever they started. ' : ''}Mobile includes tablets. Everything Google Analytics recorded, including bots and your own visits. The last day or two can still change. Fetched ${fmt(data.fetchedAt)}.`));
      drawChart();
    }
    async function load(fresh) {
      const want = ++asked, q = new URLSearchParams({ days: statDays });
      if (statDevice) q.set('device', statDevice);
      if (statPost) q.set('post', statPost);
      if (fresh) q.set('fresh', '1');
      refresh.disabled = true; body.classList.add('is-loading');
      if (!data) fill(body, h('div', { class: 'empty' }, 'Loading from Google Analytics…'));
      try {
        const [d, posts] = await Promise.all([api('GET', `/api/analytics?${q}`), POSTS.length ? POSTS : api('GET', '/api/posts')]);
        if (!alive || want !== asked) return;
        if (!d.countries) throw new Error('The CMS needs a restart to show the new dashboard.');
        POSTS = posts; data = d; draw();
      } catch (e) { if (alive && want === asked) { data = null; when.textContent = ''; drawPicked(); fill(body, errorsBox(e)); } }
      if (alive && want === asked) { refresh.disabled = false; body.classList.remove('is-loading'); }
    }
    fill(app, h('div', { class: 'page' },
      h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'Analytics'), when), refresh), h('div', { class: 'an__tools' }, dayTabs, deviceTabs, picked), body));
    await load();
  }

  // ---------- Cmd+K search ----------
  // Cmd+K (Ctrl+K) anywhere opens one search box for posts, countries, cities and the CMS pages. Arrows move, Enter opens,
  // Esc closes. In post text with words selected (or the caret in a link), Cmd+K still adds a link instead.
  let cityQuery = '';
  const linkTarget = () => {
    const s = getSelection(), n = s.anchorNode, el = n?.nodeType === 1 ? n : n?.parentElement;
    const host = el?.closest('[contenteditable]');
    return host?.dataset.rich && (!s.isCollapsed || el.closest('a'));
  };
  function palette() {
    if (document.querySelector('.cmdk')) return document.querySelector('.cmdk__in').select();
    const back = document.activeElement;
    const input = h('input', { type: 'search', class: 'cmdk__in', placeholder: 'Search posts, countries, cities…', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Search the CMS' });
    const list = h('div', { class: 'cmdk__list', role: 'listbox' });
    const box = h('div', { class: 'cmdk', onmousedown: e => { if (e.target === box) close(); } },
      h('div', { class: 'cmdk__box', role: 'dialog', 'aria-label': 'Search' }, input, list,
        h('div', { class: 'cmdk__foot' }, h('span', {}, h('kbd', {}, '↑'), h('kbd', {}, '↓'), ' to move'), h('span', {}, h('kbd', {}, '↵'), ' to open'), h('span', {}, h('kbd', {}, 'esc'), ' to close'))));
    let at = 0, rows = [];
    const close = () => { box.remove(); if (back?.isConnected) back.focus({ preventScroll: true }); };
    const go = r => { box.remove(); if (r.q !== undefined) cityQuery = r.q; if (location.hash === r.href && r.q !== undefined) route(); else location.hash = r.href; };
    const cname = id => (COLS.countries || []).find(c => c.id === id)?.name || id;
    const pages = [['Posts', '#/posts'], ['Analytics', '#/analytics'], ['New post', '#/posts/new'], ['Travel tools', '#/collections/tools'], ['Post types', '#/collections/categories'], ['Countries', '#/countries'], ['Cities', '#/collections/cities'], ['Authors', '#/collections/authors']];
    const all = () => [
      ...POSTS.map(p => ({ kind: 'Post', label: p.name || p.title, hint: [p.status !== 'published' ? 'Draft' : null, p.city || autoLocation(p), '/posts/' + p.slug].filter(Boolean).join(' · '), find: [p.name, p.title, p.header, p.slug, p.city || autoLocation(p)].join(' '), img: p.image || '', href: '#/posts/' + p.slug, at: p.updatedAt || '' })),
      ...(COLS.countries || []).filter(c => c.id !== 'worldwide').map(c => ({ kind: 'Country', label: c.name, hint: 'Country page', find: c.name + ' ' + c.id, href: '#/countries/' + encodeURIComponent(c.id) })),
      ...(COLS.cities || []).map(c => ({ kind: 'City', label: c.name, hint: (c.countries || []).map(cname).join(', '), find: c.name + ' ' + (c.countries || []).map(cname).join(' '), href: '#/collections/cities', q: c.name })),
      ...pages.map(([label, href]) => ({ kind: 'Page', label, hint: 'Go to ' + label.toLowerCase(), find: label, href }))];
    const draw = () => {
      const words = fold(input.value.trim()).split(/\s+/).filter(Boolean);
      if (!words.length) {
        // Nothing typed: the posts edited last, then the pages.
        rows = [...all().filter(r => r.kind === 'Post').sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 6), ...all().filter(r => r.kind === 'Page')];
      } else {
        rows = all().map(r => {
          const t = fold(r.label), f = fold(r.find + ' ' + r.hint);
          if (!words.every(w => f.includes(w))) return null;
          const score = words.reduce((n, w) => n + (t.startsWith(w) ? 6 : t.includes(w) ? 4 : 1), 0) + (t === words.join(' ') ? 20 : 0) + (r.kind === 'Post' ? 0.5 : 0);
          return { ...r, score };
        }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 40);
      }
      at = Math.min(at, Math.max(rows.length - 1, 0));
      fill(list, rows.length ? rows.map((r, i) => h('button', { type: 'button', role: 'option', class: i === at ? 'on' : '', 'aria-selected': String(i === at),
          onmousedown: e => e.preventDefault(), onmousemove: () => { if (at !== i) { at = i; mark(); } }, onclick: () => go(r) },
        r.img !== undefined ? (r.img ? h('img', { src: r.img, alt: '', loading: 'lazy' }) : h('span', { class: 'noimg' })) : h('span', { class: 'cmdk__ico' }, r.kind[0]),
        h('span', { class: 'cmdk__txt' }, r.label, r.hint ? h('small', {}, r.hint) : null),
        h('span', { class: 'cmdk__kind' }, r.kind))) : h('div', { class: 'pick__none' }, `Nothing matches "${input.value.trim()}"`));
    };
    const mark = () => [...list.children].forEach((b, i) => { b.classList.toggle('on', i === at); b.setAttribute('aria-selected', String(i === at)); if (i === at) b.scrollIntoView({ block: 'nearest' }); });
    input.addEventListener('input', () => { at = 0; draw(); });
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!rows.length) return; at = (at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; mark(); }
      else if (e.key === 'Enter') { if (rows[at]) go(rows[at]); }
      else if (e.key === 'Escape') close();
      else return;
      e.preventDefault(); e.stopPropagation();
    });
    document.body.append(box);
    input.focus();
    draw();
    // The posts list may not be loaded yet (e.g. the page opened on a collection): fetch it once, quietly.
    if (!POSTS.length) api('GET', '/api/posts').then(p => { POSTS = p; if (box.isConnected) draw(); }).catch(() => {});
  }
  document.getElementById('cmdk-open')?.addEventListener('click', palette);
  if (!/Mac|iPhone|iPad/.test(navigator.platform)) document.querySelector('#cmdk-open kbd')?.replaceChildren('Ctrl K');
  addEventListener('keydown', e => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
    if (document.querySelector('.cmdk')) { e.preventDefault(); return document.querySelector('.cmdk').remove(); }
    if (linkTarget() || document.querySelector('.modal')) return;
    e.preventDefault(); palette();
  });

  // ---------- routing ----------
  let current = location.hash;
  async function route() {
    if (skipHash) { skipHash = false; current = location.hash; return; }
    if (dirty) {
      const to = location.hash; skipHash = true; location.hash = current;
      modal('Leave without saving?', h('p', {}, 'You have unsaved changes on this page.'), close => [
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: close }, 'Stay'),
        h('button', { class: 'btn', type: 'button', onclick: () => { close(); setDirty(false); location.hash = to; } }, 'Leave')]);
      return;
    }
    current = location.hash; cleanup(); cleanup = () => {}; setDirty(false);
    document.querySelector('.menu')?.remove();
    document.querySelectorAll('.modal').forEach(m => m.remove()); // a popup belongs to the page it was opened on
    const [, view, id] = (location.hash.replace(/^#\/?/, '') || 'posts').split('/').reduce((a, x) => (a.push(x), a), ['']);
    try {
      if (view === 'posts' && id) await editorView(decodeURIComponent(id)); // 'new' opens a blank post
      else if (view === 'countries' && id) await editorView(id, 'country');
      else if (view === 'countries' || (view === 'collections' && id === 'countries')) await countriesView();
      else if (view === 'collections' && id === 'cities') await citiesView();
      else if (view === 'collections' && id) await collectionView(id);
      else if (view === 'analytics') await analyticsView();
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
