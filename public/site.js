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

// Search: the magnifier, Cmd+K (Ctrl+K) or / opens a search box (or the /search page without JavaScript). Arrows move
// through the results and Enter opens the highlighted one. Results come from
// /search.json, a small index of published posts and country pages built with the site. Matches every word typed, in any order;
// a country page whose name is typed comes first.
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
      const score = words.reduce((n, w) => n + (t.includes(w) ? 5 : 0) + (meta.includes(w) ? 2 : 0) + 1, 0) + (p.k === 'd' && words.some(w => t.includes(w)) ? 100 : 0);
      return { p, score };
    }).filter(Boolean).sort((a, b) => b.score - a.score).map(r => r.p);
  }
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function show(root, q, list) {
    const ul = root.querySelector('.search__results'), hint = root.querySelector('.search__hint');
    ul.replaceChildren();
    const hits = rank(q, list);
    hint.textContent = !q.trim() ? 'Type to search posts and destinations.' : hits.length ? `${hits.length} ${hits.length === 1 ? 'result' : 'results'} found` : `Nothing found for "${q.trim()}". Try a country, a city or a dish.`;
    hits.slice(0, onPage ? 50 : 8).forEach(p => {
      const a = el('a', p.k === 'd' ? 'hit hit--dest' : 'hit'); a.href = p.u;
      const img = el('span', 'hit__img');
      if (p.i) { const i = el('img'); i.src = p.i; i.alt = ''; i.loading = 'lazy'; img.append(i); }
      const txt = el('span', 'hit__txt');
      txt.append(el('span', 'hit__meta', [p.c, p.w].filter(Boolean).join(' · ')), el('span', 'hit__t', p.t));
      if (p.d) txt.append(el('span', 'hit__d', p.d));
      a.append(img, txt);
      const li = el('li'); li.append(a); ul.append(li);
    });
    mark(root, -1);
  }
  // Keyboard: nothing is highlighted until an arrow is pressed (Down starts at the first result, Up at the last).
  // Enter opens the highlighted result, or the first one if none is highlighted.
  function mark(root, i) {
    const hits = [...root.querySelectorAll('.search__results .hit')];
    hits.forEach((a, n) => a.classList.toggle('is-on', n === i));
    root.dataset.at = hits.length ? i : -1;
    if (hits[i] && i > 0) hits[i].scrollIntoView({ block: 'nearest' });
  }
  function wire(root) {
    const input = root.querySelector('input[type=search]');
    root.querySelector('form').addEventListener('submit', e => {
      e.preventDefault();
      const hits = root.querySelectorAll('.search__results .hit');
      const pick = hits[+root.dataset.at] || hits[0];
      if (pick) location.href = pick.href;
    });
    input.addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const n = root.querySelectorAll('.search__results .hit').length;
      if (!n) return;
      e.preventDefault();
      const at = +root.dataset.at;
      mark(root, at < 0 ? (e.key === 'ArrowDown' ? 0 : n - 1) : (at + (e.key === 'ArrowDown' ? 1 : -1) + n) % n);
    });
    root.querySelector('.search__results').addEventListener('mousemove', e => {
      const a = e.target.closest('.hit');
      if (a) mark(root, [...root.querySelectorAll('.search__results .hit')].indexOf(a));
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
    document.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.focus(); input.select(); }
    });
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
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); box.hidden ? open() : close(); }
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

// Flights cards (flightsCard() in lib/render.js): "how much would it cost?" for Skyscanner. The card is complete in the HTML;
// this guesses the visitor's home airport and local Skyscanner site from their time zone, suggests places in the From and To
// boxes as they type (Skyscanner's own place search, or a short built-in list if Skyscanner doesn't answer: suggestions only,
// never page content), puts the months in order (This month, Next month, then by name) and opens Skyscanner through our
// partner link: the month of prices with a sample return trip selected, or for a country its page of every city's fare.
(function () {
  const cards = document.querySelectorAll('.flight');
  if (!cards.length) return;
  // time zone → [home airport, city, Skyscanner market, currency]. Unknown zone: no airport (they type one), market US, USD.
  const TZ = {
    'Asia/Kolkata': ['DEL', 'New Delhi', 'IN', 'INR'], 'Asia/Calcutta': ['DEL', 'New Delhi', 'IN', 'INR'], 'Asia/Tokyo': ['HND', 'Tokyo', 'JP', 'JPY'],
    'Asia/Singapore': ['SIN', 'Singapore', 'SG', 'SGD'], 'Asia/Bangkok': ['BKK', 'Bangkok', 'TH', 'THB'], 'Asia/Ho_Chi_Minh': ['SGN', 'Ho Chi Minh City', 'VN', 'VND'],
    'Asia/Saigon': ['SGN', 'Ho Chi Minh City', 'VN', 'VND'], 'Asia/Jakarta': ['CGK', 'Jakarta', 'ID', 'IDR'], 'Asia/Makassar': ['DPS', 'Bali', 'ID', 'IDR'],
    'Asia/Kuala_Lumpur': ['KUL', 'Kuala Lumpur', 'MY', 'MYR'], 'Asia/Manila': ['MNL', 'Manila', 'PH', 'PHP'], 'Asia/Hong_Kong': ['HKG', 'Hong Kong', 'HK', 'HKD'],
    'Asia/Shanghai': ['PVG', 'Shanghai', 'CN', 'CNY'], 'Asia/Seoul': ['ICN', 'Seoul', 'KR', 'KRW'], 'Asia/Dubai': ['DXB', 'Dubai', 'AE', 'AED'],
    'Asia/Tbilisi': ['TBS', 'Tbilisi', 'GE', 'USD'], 'Asia/Almaty': ['ALA', 'Almaty', 'KZ', 'KZT'], 'Asia/Tashkent': ['TAS', 'Tashkent', 'UZ', 'USD'],
    'Asia/Taipei': ['TPE', 'Taipei', 'TW', 'TWD'], 'Asia/Jerusalem': ['TLV', 'Tel Aviv', 'IL', 'ILS'],
    'Europe/London': ['LHR', 'London', 'UK', 'GBP'], 'Europe/Dublin': ['DUB', 'Dublin', 'IE', 'EUR'], 'Europe/Paris': ['CDG', 'Paris', 'FR', 'EUR'],
    'Europe/Berlin': ['BER', 'Berlin', 'DE', 'EUR'], 'Europe/Amsterdam': ['AMS', 'Amsterdam', 'NL', 'EUR'], 'Europe/Madrid': ['MAD', 'Madrid', 'ES', 'EUR'],
    'Europe/Lisbon': ['LIS', 'Lisbon', 'PT', 'EUR'], 'Europe/Rome': ['FCO', 'Rome', 'IT', 'EUR'], 'Europe/Brussels': ['BRU', 'Brussels', 'BE', 'EUR'],
    'Europe/Vienna': ['VIE', 'Vienna', 'AT', 'EUR'], 'Europe/Zurich': ['ZRH', 'Zurich', 'CH', 'CHF'], 'Europe/Oslo': ['OSL', 'Oslo', 'NO', 'NOK'],
    'Europe/Stockholm': ['ARN', 'Stockholm', 'SE', 'SEK'], 'Europe/Copenhagen': ['CPH', 'Copenhagen', 'DK', 'DKK'], 'Europe/Warsaw': ['WAW', 'Warsaw', 'PL', 'PLN'],
    'Europe/Prague': ['PRG', 'Prague', 'CZ', 'CZK'], 'Europe/Budapest': ['BUD', 'Budapest', 'HU', 'HUF'], 'Europe/Athens': ['ATH', 'Athens', 'GR', 'EUR'],
    'Europe/Istanbul': ['IST', 'Istanbul', 'TR', 'TRY'], 'Europe/Belgrade': ['BEG', 'Belgrade', 'RS', 'EUR'], 'Europe/Tirane': ['TIA', 'Tirana', 'AL', 'EUR'],
    'America/New_York': ['JFK', 'New York', 'US', 'USD'], 'America/Chicago': ['ORD', 'Chicago', 'US', 'USD'], 'America/Denver': ['DEN', 'Denver', 'US', 'USD'],
    'America/Los_Angeles': ['LAX', 'Los Angeles', 'US', 'USD'], 'America/Phoenix': ['PHX', 'Phoenix', 'US', 'USD'], 'America/Toronto': ['YYZ', 'Toronto', 'CA', 'CAD'],
    'America/Vancouver': ['YVR', 'Vancouver', 'CA', 'CAD'], 'America/Edmonton': ['YEG', 'Edmonton', 'CA', 'CAD'], 'America/Halifax': ['YHZ', 'Halifax', 'CA', 'CAD'],
    'America/Mexico_City': ['MEX', 'Mexico City', 'MX', 'MXN'], 'America/Cancun': ['CUN', 'Cancún', 'MX', 'MXN'], 'America/Sao_Paulo': ['GRU', 'São Paulo', 'BR', 'BRL'],
    'America/Lima': ['LIM', 'Lima', 'PE', 'USD'], 'America/Bogota': ['BOG', 'Bogotá', 'CO', 'COP'], 'America/Santiago': ['SCL', 'Santiago', 'CL', 'CLP'],
    'America/Argentina/Buenos_Aires': ['EZE', 'Buenos Aires', 'AR', 'USD'], 'Australia/Sydney': ['SYD', 'Sydney', 'AU', 'AUD'], 'Australia/Melbourne': ['MEL', 'Melbourne', 'AU', 'AUD'],
    'Australia/Brisbane': ['BNE', 'Brisbane', 'AU', 'AUD'], 'Australia/Perth': ['PER', 'Perth', 'AU', 'AUD'], 'Pacific/Auckland': ['AKL', 'Auckland', 'NZ', 'NZD'],
    'Africa/Casablanca': ['CMN', 'Casablanca', 'MA', 'MAD'], 'Africa/Johannesburg': ['JNB', 'Johannesburg', 'ZA', 'ZAR'], 'Africa/Cairo': ['CAI', 'Cairo', 'EG', 'EGP'],
    'Africa/Nairobi': ['NBO', 'Nairobi', 'KE', 'KES']
  };
  let zone = ''; try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
  const home = TZ[zone] || null, market = home ? home[2] : 'US';
  const AIRPORTS = Object.values(TZ).map(a => [a[0], a[1]]).concat([
    ['BOM', 'Mumbai'], ['BLR', 'Bengaluru'], ['MAA', 'Chennai'], ['HYD', 'Hyderabad'], ['CCU', 'Kolkata'], ['GOI', 'Goa'], ['MAN', 'Manchester'],
    ['EDI', 'Edinburgh'], ['BHX', 'Birmingham'], ['BFS', 'Belfast'], ['MXP', 'Milan'], ['BCN', 'Barcelona'], ['OPO', 'Porto'], ['FRA', 'Frankfurt'],
    ['MUC', 'Munich'], ['IAD', 'Washington'], ['SFO', 'San Francisco'], ['MIA', 'Miami'], ['BOS', 'Boston'], ['SEA', 'Seattle'], ['YUL', 'Montreal'],
    ['DOH', 'Doha'], ['HAN', 'Hanoi'], ['DPS', 'Bali (Denpasar)'], ['HKT', 'Phuket'], ['CNX', 'Chiang Mai'], ['MDE', 'Medellín'], ['RAK', 'Marrakesh']
  ]).filter((a, i, all) => all.findIndex(b => b[0] === a[0]) === i);
  const fallback = q => { const s = q.toLowerCase(); return AIRPORTS.filter(a => a[1].toLowerCase().includes(s) || a[0].toLowerCase() === s).slice(0, 8).map(a => ({ id: a[0], name: a[1], sub: '' })); };
  // Skyscanner's place search. From leaves out countries (no CityId): a flight leaves from a city or an airport.
  async function suggest(q, signal, countries) {
    try {
      const r = await fetch(`https://www.skyscanner.net/g/autosuggest-search/api/v1/search-flight/${market}/en-GB/${encodeURIComponent(q)}`, { signal });
      if (!r.ok) throw new Error(r.status);
      return (await r.json()).filter(p => countries || p.CityId).slice(0, 8).map(p => ({ id: p.PlaceId, name: p.PlaceName,
        sub: !p.CityId ? 'Country · every city' : p.CityId === p.PlaceId ? `${p.CountryName} · all airports` : p.CityName && p.CityName !== p.PlaceName ? `${p.CityName}, ${p.CountryName}` : p.CountryName,
        city: !!p.CityId && p.CityId !== p.PlaceId && !!p.CityName && p.CityName !== p.PlaceName }));
    } catch (e) { if (e.name === 'AbortError') throw e; return fallback(q); }
  }
  // the visitor's own Skyscanner site, so prices show in their currency (anywhere else: skyscanner.net)
  const SITES = { UK: 'net', US: 'com', IN: 'co.in', AU: 'com.au', CA: 'ca', IE: 'ie', DE: 'de', FR: 'fr', ES: 'es', IT: 'it', NL: 'nl', PT: 'pt',
    SG: 'com.sg', MY: 'com.my', TH: 'co.th', JP: 'jp', KR: 'co.kr', HK: 'com.hk', NZ: 'co.nz', AE: 'ae', MX: 'com.mx', BR: 'com.br', ZA: 'co.za' };
  const site = `https://www.skyscanner.${SITES[market] || 'net'}`;
  const two = n => String(n).padStart(2, '0'), yymm = d => `${two(d.getFullYear() % 100)}${two(d.getMonth() + 1)}`;
  // trip length → [the weekday it starts on (5 Fri, 6 Sat), nights away]
  const TRIPS = { weekend: [5, 2], week: [6, 7], '2weeks': [6, 14], month: [6, 28], oneway: [6, 0] };
  const escH = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  // A place box with suggestions (From or To). onPick gets { id, name } or null while the visitor is typing.
  function placeBox(end, countries, start, onPick) {
    const input = end.querySelector('.flight__place'), code = end.querySelector('.flight__code'), list = end.querySelector('.flight__sugg');
    // the city box is as wide as the name, so its arrow follows it: CSS field-sizing where supported, else set here (mono type: 1ch + .14em a letter)
    const fit = CSS.supports('field-sizing', 'content') ? () => {} : () => { const n = Math.max(input.value.length, input.placeholder.length, 3); input.style.width = `calc(${n}ch + ${n * .14}em + 24px)`; };
    fit(); input.addEventListener('input', fit);
    let picked = null, items = [], active = -1, ctl = null, timer = 0;
    const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; };
    const pick = p => { picked = p; if (p) input.value = p.name; fit(); code.textContent = p ? p.id : '···'; input.setCustomValidity(p ? '' : 'Pick a place from the list'); close(); onPick(p); };
    const mark = i => { active = i; [...list.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === i))); if (i >= 0) { input.setAttribute('aria-activedescendant', `${list.id}-${i}`); list.children[i].scrollIntoView({ block: 'nearest' }); } };
    const draw = q => {
      list.innerHTML = items.length ? items.map((p, i) => `<li id="${list.id}-${i}" role="option" aria-selected="false"${p.city ? ' class="is-sub"' : ''}>${escH(p.name)}<code>${escH(p.id)}</code><small>${escH(p.sub || '')}</small></li>`).join('') : `<li class="flight__none">Nothing called “${escH(q)}”</li>`;
      list.hidden = false; input.setAttribute('aria-expanded', 'true'); mark(items.length ? 0 : -1);
    };
    input.required = true;
    pick(start);
    input.addEventListener('input', () => {
      picked = null; code.textContent = '···'; input.setCustomValidity('Pick a place from the list'); onPick(null);
      clearTimeout(timer); if (ctl) ctl.abort();
      const q = input.value.trim(); if (q.length < 2) { close(); return; }
      timer = setTimeout(async () => { ctl = new AbortController(); try { items = await suggest(q, ctl.signal, countries); if (input.value.trim() === q) draw(q); } catch (e) {} }, 180);
    });
    input.addEventListener('keydown', e => {
      if (list.hidden) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); mark(Math.min(items.length - 1, active + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); mark(Math.max(0, active - 1)); }
      else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(items[active]); }
      else if (e.key === 'Escape') close();
    });
    list.addEventListener('mousedown', e => { const li = e.target.closest('li[role=option]'); if (li) { e.preventDefault(); pick(items[[...list.children].indexOf(li)]); } });
    input.addEventListener('blur', () => { setTimeout(close, 100); const v = input.value.trim().toLowerCase(); if (!picked && v) { const exact = items.find(p => p.name.toLowerCase() === v); if (exact) pick(exact); } });
    input.addEventListener('focus', () => input.select());
    return () => picked;
  }

  cards.forEach(card => {
    const form = card.querySelector('form');
    const getFrom = placeBox(card.querySelector('.flight__end--from'), false, home ? { id: home[0], name: home[1] } : null, () => {});
    // the destination can be changed too; a country hides the trip menu (Skyscanner's country page covers the whole month)
    const getTo = placeBox(card.querySelector('.flight__end--to'), true, { id: card.dataset.dest, name: card.dataset.destName },
      p => { if (p) card.toggleAttribute('data-country', p.id.length === 2); });

    // months: This month, Next month (selected), then the next ten by name (next year's get their year)
    const month = form.elements.month, now = new Date();
    month.replaceChildren(...Array.from({ length: 12 }, (_, k) => {
      const d = new Date(now.getFullYear(), now.getMonth() + k, 1);
      const o = new Option(k === 0 ? 'This month' : k === 1 ? 'Next month' : NAMES[d.getMonth()] + (d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''), `${d.getFullYear()}-${d.getMonth()}`);
      return o;
    }));
    month.selectedIndex = 1;

    form.addEventListener('submit', e => {
      e.preventDefault();
      const a = getFrom(), b = getTo();
      if (!a) { form.elements.from.reportValidity(); return; }
      if (!b) { form.elements.to.reportValidity(); return; }
      const dest = b.id.toLowerCase(), [y, m] = month.value.split('-').map(Number);
      const country = dest.length === 2, trip = country ? 'return' : form.elements.trip.value, oneway = trip === 'oneway';
      const q = new URLSearchParams({ adultsv2: '1', cabinclass: 'economy', rtn: oneway ? '0' : '1' });
      if (country) {
        // a country: Skyscanner's page for it that month, every city with its cheapest fare
        q.set('oym', yymm(new Date(y, m, 1))); q.set('iym', yymm(new Date(y, m, 1)));
      } else {
        // the month of prices, with a sample trip selected: the first Friday (weekend) or Saturday that's at least two days away
        const [day, nights] = TRIPS[trip] || TRIPS.week;
        const go = new Date(Math.max(new Date(y, m, 1), new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2)));
        while (go.getDay() !== day) go.setDate(go.getDate() + 1);
        q.set('oym', yymm(go)); q.set('selectedoday', two(go.getDate()));
        if (!oneway) { const back = new Date(go); back.setDate(go.getDate() + nights); q.set('iym', yymm(back)); q.set('selectediday', two(back.getDate())); }
      }
      const url = `https://skyscanner.pxf.io/c/4650230/1103262/13416?u=${encodeURIComponent(`${site}/transport/flights/${a.id.toLowerCase()}/${dest}/?${q}`)}`;
      window.open(url, '_blank', 'noopener');
    });
  });
})();

// Tours cards (gygCard() in lib/render.js): on a phone, 3 or more tours sit in a sideways row. The ← → buttons are in the HTML,
// hidden; this shows them, moves one card per press and dims each at its end. Without it the row still scrolls by swiping.
(function () {
  document.querySelectorAll('.gyg--scroll').forEach(g => {
    const row = g.querySelector('.gyg__row'), btns = [...g.querySelectorAll('.gyg__arrow')];
    if (!row || btns.length !== 2) return;
    const step = () => { const c = row.querySelector('.gyg__card'); return c ? c.getBoundingClientRect().width + parseFloat(getComputedStyle(row).columnGap || 0) : row.clientWidth; };
    const sync = () => { const max = row.scrollWidth - row.clientWidth - 2; btns[0].disabled = row.scrollLeft <= 2; btns[1].disabled = row.scrollLeft >= max; };
    btns.forEach(b => { b.hidden = false; b.addEventListener('click', () => row.scrollBy({ left: +b.dataset.dir * step(), behavior: 'smooth' })); });
    row.addEventListener('scroll', sync, { passive: true }); addEventListener('resize', sync); sync();
  });
})();

// Destination pages: the Field notes list marks the section being read, like a post's contents list (post.js).
{
  const links = [...document.querySelectorAll('.dx-notes__side ol a')];
  if (links.length) {
    const heads = links.map(a => document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1))));
    const mark = () => {
      let cur = 0;
      heads.forEach((h, i) => { if (h && h.getBoundingClientRect().top < innerHeight * 0.3) cur = i; });
      links.forEach((l, i) => l.classList.toggle('active', i === cur));
    };
    addEventListener('scroll', () => requestAnimationFrame(mark), { passive: true });
    addEventListener('resize', mark);
    mark();
  }
}

// Footer name: a wave of photos when it first shows, then each letter's photo on hover (CSS), with the place's name above.
// Touch screens can't hover, so there one letter at a time keeps changing while the name is on screen, until a letter is tapped:
// the first tap shows its photo and place, a second tap on the same letter opens the link. With reduced motion, no wave or cycling.
(function () {
  const word = document.querySelector('.foot__mark'), say = document.querySelector('.foot__say');
  if (!word || !say || !word.children.length || !('IntersectionObserver' in window)) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(hover: none)').matches;
  const letters = [...word.children], idle = say.textContent;
  const name = a => { say.textContent = a ? a.dataset.name : idle; };
  letters.forEach(a => ['mouseenter', 'focus'].forEach(e => a.addEventListener(e, () => name(a))));
  word.addEventListener('mouseleave', () => name());
  word.addEventListener('focusout', () => name(open));

  let open = null, tapped = false, timer;
  const show = a => { if (open) open.classList.remove('open'); open = a; if (a) a.classList.add('open'); name(a); };
  if (touch) {
    word.addEventListener('click', e => {
      const a = e.target.closest('a');
      if (!a || a === open || e.detail === 0) return; // second tap, or Enter on a keyboard: follow the link
      e.preventDefault();
      tapped = true; clearInterval(timer);
      letters.forEach(l => l.classList.remove('on'));
      show(a);
    });
    document.addEventListener('click', e => { if (open && !word.contains(e.target)) show(null); });
  }

  // Fetch the photos a little before the name arrives; the wave waits for them.
  let ready, i = 0, waved = false;
  const load = () => ready = ready || Promise.all(letters.map(a => { const img = a.querySelector('img'); img.loading = 'eager'; return img.decode().catch(() => {}); }));
  new IntersectionObserver(([e], io) => { if (e.isIntersecting) { load(); io.disconnect(); } }, { rootMargin: '800px' }).observe(word);
  if (still) return;
  const flash = (a, ms) => { if (tapped) return; a.classList.add('on'); setTimeout(() => a.classList.remove('on'), ms); };
  new IntersectionObserver(([e]) => {
    clearInterval(timer);
    if (!e.isIntersecting) return;
    if (!waved) { waved = true; load().then(() => letters.forEach((a, k) => setTimeout(() => flash(a, 420), k * 90))); }
    if (touch && !tapped) timer = setInterval(() => { const a = letters[(i = (i + 3) % letters.length)]; flash(a, 1300); name(a); }, 1500);
  }, { threshold: .6 }).observe(word);
})();
