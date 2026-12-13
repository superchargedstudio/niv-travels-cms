// Shared behaviour: nav theme switching, reveal on scroll.
// Screen height, locked: --vh is 1% of the window height when the page opens, and changes only when the width
// does (rotating the phone). In-app browsers like DuckDuckGo resize the whole page as their toolbars slide in and
// out, which changes vh, lvh and innerHeight alike; tall sections sized with --vh don't move when that happens.
// window.nivTallest is the tallest the window can get (toolbars hidden), for animations that should reach the
// real bottom of the screen even when it is below the locked height.
(function () {
  let w = 0;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;height:100lvh;visibility:hidden;pointer-events:none';
  const lock = () => {
    if (innerWidth === w) return;
    w = innerWidth;
    document.documentElement.style.setProperty('--vh', innerHeight / 100 + 'px');
    document.body.appendChild(probe);
    let h = Math.max(innerHeight, probe.offsetHeight);
    probe.remove();
    if (matchMedia('(pointer: coarse)').matches && screen.height && screen.width) {
      const sh = innerWidth > innerHeight ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
      if (sh > h && sh < h * 1.4) h = sh;
    }
    window.nivTallest = h;
  };
  lock();
  addEventListener('resize', lock);
})();
(function () {
  const nav = document.querySelector('.nav');
  const ticker = document.querySelector('.ticker');

  function navTheme() {
    if (!nav) return;
    const tickerH = ticker ? ticker.offsetHeight : 0;
    nav.classList.toggle('is-stuck', window.scrollY > tickerH);
    // Find the section beneath the nav and read its data-nav theme.
    const y = nav.getBoundingClientRect().bottom - 4;
    let theme = 'clear';
    document.querySelectorAll('[data-nav]').forEach(s => {
      const r = s.getBoundingClientRect();
      if (r.top <= y && r.bottom > y) theme = s.dataset.nav;
    });
    nav.classList.toggle('is-light', theme === 'light');
    nav.classList.toggle('is-dark', theme === 'dark');
  }
  window.addEventListener('scroll', navTheme, { passive: true });
  window.addEventListener('resize', navTheme);
  navTheme();

  const io = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.rv').forEach(el => io.observe(el));
})();

// Search: the magnifier opens a search box (or the /search page without JavaScript). Results come from
// /search.json, a small index of published posts built with the site. Matches every word typed, in any order.
(function () {
  const box = document.getElementById('search');
  const onPage = document.body.classList.contains('page--search');
  let index = null;
  const load = () => index || (index = fetch('/search.json').then(r => r.json()).catch(() => []));
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  function rank(q, list) {
    const words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return list.map(p => {
      const t = norm(p.t), meta = norm(`${p.c} ${p.w} ${p.d}`), all = `${t} ${meta} ${norm(p.x)}`;
      if (!words.every(w => all.includes(w))) return null;
      const score = words.reduce((n, w) => n + (t.includes(w) ? 5 : 0) + (meta.includes(w) ? 2 : 0) + 1, 0);
      return { p, score };
    }).filter(Boolean).sort((a, b) => b.score - a.score).map(r => r.p);
  }
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function show(root, q, list) {
    const ul = root.querySelector('.search__results'), hint = root.querySelector('.search__hint');
    ul.replaceChildren();
    const hits = rank(q, list);
    hint.textContent = !q.trim() ? 'Type to search every post.' : hits.length ? `${hits.length} ${hits.length === 1 ? 'post' : 'posts'} found` : `Nothing found for "${q.trim()}". Try a country, a city or a dish.`;
    hits.slice(0, onPage ? 50 : 8).forEach(p => {
      const a = el('a', 'hit'); a.href = p.u;
      const img = el('span', 'hit__img');
      if (p.i) { const i = el('img'); i.src = p.i; i.alt = ''; i.loading = 'lazy'; img.append(i); }
      const txt = el('span', 'hit__txt');
      txt.append(el('span', 'hit__meta', [p.c, p.w].filter(Boolean).join(' · ')), el('span', 'hit__t', p.t));
      if (p.d) txt.append(el('span', 'hit__d', p.d));
      a.append(img, txt);
      const li = el('li'); li.append(a); ul.append(li);
    });
  }
  function wire(root) {
    const input = root.querySelector('input[type=search]');
    root.querySelector('form').addEventListener('submit', e => {
      e.preventDefault();
      const first = root.querySelector('.search__results a');
      if (first) location.href = first.href;
    });
    input.addEventListener('input', async () => {
      show(root, input.value, await load());
      if (onPage) history.replaceState(null, '', input.value.trim() ? `?q=${encodeURIComponent(input.value.trim())}` : location.pathname);
    });
    return input;
  }

  if (onPage) {
    const root = document.querySelector('.pg-search');
    const input = wire(root);
    const q = new URLSearchParams(location.search).get('q') || '';
    input.value = q; input.focus();
    if (q) load().then(list => show(root, q, list));
    return;
  }
  if (!box) return;
  const input = wire(box);
  const open = () => { box.hidden = false; document.documentElement.classList.add('no-scroll'); input.focus(); input.select(); load(); };
  const close = () => { box.hidden = true; document.documentElement.classList.remove('no-scroll'); };
  document.querySelectorAll('[data-search]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); open(); }));
  box.querySelector('.search__x').addEventListener('click', close);
  box.addEventListener('click', e => { if (e.target === box) close(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !box.hidden) close();
    if (e.key === '/' && box.hidden && !/input|textarea|select/i.test(document.activeElement.tagName) && !document.activeElement.isContentEditable) { e.preventDefault(); open(); }
  });
})();

// Phone and tablet menu
(function () {
  const nav = document.querySelector('.nav'), btn = nav && nav.querySelector('.nav__burger');
  if (!btn) return;
  const set = open => { nav.classList.toggle('is-open', open); btn.setAttribute('aria-expanded', String(open)); };
  btn.addEventListener('click', () => set(!nav.classList.contains('is-open')));
  nav.querySelectorAll('.nav__links a').forEach(a => a.addEventListener('click', () => set(false)));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') set(false); });
})();
