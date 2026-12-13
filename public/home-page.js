// Homepage behaviour only. Every word and image is already in the HTML from the server (lib/home.js);
// this script just animates it: the departures board, the clock, the hero scroll timeline and the city hover preview.
{
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Departures board: rotates through the destinations the server listed ----------
  const dataEl = document.getElementById('board-data');
  const dests = dataEl ? JSON.parse(dataEl.textContent) : [];
  const label = { boarding: 'Boarding', reading: 'Now reading', final: 'Final call' };
  const W1 = 9, W2 = 10, AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const rows = [...document.querySelectorAll('#rows .brow')];
  function flip(el, word, w) {
    const target = word.padEnd(w).slice(0, w);
    el.querySelectorAll('i').forEach((c, i) => {
      if (c.textContent === target[i]) return;
      if (reduce) { c.textContent = target[i]; return; }
      let n = 4 + Math.floor(Math.random() * 8);
      const t = setInterval(() => {
        c.textContent = --n <= 0 ? target[i] : AZ[Math.floor(Math.random() * 26)];
        if (n <= 0) clearInterval(t);
      }, 55);
    });
  }
  const pic = document.getElementById('pic');
  const picImg = pic && pic.querySelector('img');
  const title = s => s[0] + s.slice(1).toLowerCase();
  function setPic(d) {
    if (!picImg || picImg.dataset.src === d.img) return;
    picImg.dataset.src = d.img;
    picImg.style.opacity = 0;
    setTimeout(() => { picImg.src = d.img; picImg.alt = title(d.city); picImg.style.opacity = 1; }, 220);
    pic.href = d.url || '#';
    pic.querySelector('b').textContent = d.city;
    pic.querySelector('span').textContent = `${d.guide} · ${title(d.country)}`;
  }
  function fill(row, d, on) {
    flip(row.querySelector('.d'), d.city, W1);
    flip(row.querySelector('.cty'), d.country, W2);
    row.querySelector('.guide').textContent = d.guide;
    row.href = d.url || '#';  // the link follows the destination now showing in this row
    const st = row.querySelector('.status'); st.className = 'status ' + d.status; st.textContent = label[d.status];
    row.classList.toggle('on', on);
    row.onmouseenter = () => setPic(d);
  }
  let off = 1;
  if (rows.length && dests.length) {
    rows.forEach((row, r) => { row.onmouseenter = () => setPic(dests[r % dests.length]); });
    setInterval(() => {
      rows.forEach((row, r) => fill(row, dests[(off + r) % dests.length], r === 0));
      setPic(dests[off % dests.length]);
      off++;
    }, 5000);
  }
  const clock = document.getElementById('clock');
  const tick = () => clock && (clock.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  tick(); setInterval(tick, 30000);

  // ---------- Hero scroll timeline ----------
  const hero = document.getElementById('hero');
  const flies = [...hero.querySelectorAll('.fly')];
  const word = hero.querySelector('.hero__word');
  const final = document.getElementById('final');
  const feat = document.getElementById('feature');
  const corners = hero.querySelectorAll('.hero__corner');
  const open = document.getElementById('open'), openImg = open.querySelector('img');
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  // Screen height from the sticky stage (100lvh), not innerHeight, which changes as mobile toolbars show and hide.
  const stage = hero.querySelector('.hero__stage');
  function frame() {
    const r = hero.getBoundingClientRect(), vh = stage ? stage.offsetHeight : innerHeight;
    const p = reduce ? 1 : clamp(-r.top / (r.height - vh));

    // 1. full-screen photo zooms out into a centred frame, revealing the green
    const vw = innerWidth, W = vw <= 640 ? vw * 0.72 : Math.min(vw * 0.36, 620), Hh = W * 0.7;
    const sk = ease(clamp(p / 0.14));
    open.style.clipPath = `inset(${sk * (vh - Hh) / 2}px ${sk * (vw - W) / 2}px round ${sk * 4}px)`;
    openImg.style.transform = `scale(${1.18 - 0.18 * sk})`;
    open.style.setProperty('--o', 1 - sk * 0.25);
    // 2. ...then the frame flies up and away like the other photos
    const u = clamp((p - 0.15) / 0.2);
    open.style.visibility = u >= 1 ? 'hidden' : 'visible';
    open.style.transform = `translateY(${-u * (vh / 2 + Hh / 2 + 80)}px) rotate(${-u * 3}deg)`;

    // 3. the rest of the photos fly through the headline
    // They start below the real bottom of the screen, which can be lower than the stage when the toolbars hide.
    const flyH = 2 * Math.max(window.nivTallest || 0, innerHeight, vh) - vh;
    flies.forEach((el, i) => {
      const t = (p - (i * 0.055 + 0.22)) / 0.3;
      if (t <= 0 || t >= 1) { el.style.visibility = 'hidden'; return; }
      const y = (0.5 - t) * (flyH + el.offsetHeight) * 1.04;
      el.style.visibility = 'visible';
      el.style.transform = `translate(calc(-50% + var(--x)), calc(-50% + ${y}px)) rotate(var(--r))`;
    });
    // 4. latest story opens from the centre
    const f = clamp((p - 0.66) / 0.22), e = 1 - Math.pow(1 - f, 3);
    final.style.clipPath = `inset(${(1 - e) * 50}% ${(1 - e) * 50}% round ${(1 - e) * 6}px)`;
    const fade = clamp((p - 0.78) / 0.1);
    word.style.opacity = 1 - fade;
    word.style.transform = `scale(${1 + p * 0.12})`;
    corners.forEach(c => c.style.opacity = 1 - clamp(p / 0.12));
    const ft = clamp((p - 0.88) / 0.09);
    feat.style.opacity = ft;
    feat.style.transform = `translateY(${(1 - ft) * 24}px)`;
    feat.classList.toggle('live', ft > 0.5);
  }
  addEventListener('scroll', () => requestAnimationFrame(frame), { passive: true });
  let lastW = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; frame(); } });
  frame();

  // ---------- City hover preview follows the cursor ----------
  const peek = document.querySelector('.peek');
  if (peek && matchMedia('(hover: hover)').matches) {
    const pimg = peek.querySelector('img');
    document.querySelectorAll('.crow').forEach(a => {
      a.addEventListener('mouseenter', () => { pimg.src = a.dataset.img; peek.classList.add('on'); });
      a.addEventListener('mouseleave', () => peek.classList.remove('on'));
      a.addEventListener('mousemove', e => {
        const x = e.clientX + 180 > innerWidth - 120 ? e.clientX - 180 : e.clientX + 180;
        peek.style.left = x + 'px'; peek.style.top = e.clientY + 'px';
      });
    });
  }
}
