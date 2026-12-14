// Post page behaviour: header photo shrinks into a frame, reading progress,
// and the active contents entry.
{
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const hero = document.getElementById('hero'), photo = document.getElementById('photo');
  const pimg = photo && photo.querySelector('img');
  const cap = document.getElementById('cap'), meta = document.getElementById('meta');
  const bar = document.getElementById('progress'), art = document.querySelector('.article');
  const links = [...document.querySelectorAll('.toc ol a')];
  const heads = links.map(a => document.getElementById(a.getAttribute('href').slice(1)));

  // Screen height from the sticky stage (100lvh): unlike innerHeight it stays the same while mobile browsers
  // (DuckDuckGo, Chrome) show and hide their toolbars, so the header animation doesn't jump.
  const stage = hero.querySelector('.p-stage');
  function frame() {
    const sh = stage ? stage.offsetHeight : innerHeight;
    const vw = innerWidth, vh = Math.max(sh, 600);
    const r = hero.getBoundingClientRect();
    const p = reduce ? 0 : clamp(-r.top / (r.height - sh));
    const W = vw <= 640 ? vw * 0.8 : Math.min(vw * 0.5, 820), Hh = W * (vw <= 640 ? 1.1 : 0.62);
    const k = ease(clamp(p / 0.8));
    photo.style.clipPath = `inset(${k * (vh - Hh) / 2}px ${k * (vw - W) / 2}px round ${k * 4}px)`;
    if (pimg) pimg.style.transform = `scale(${1.14 - 0.14 * k})`;
    photo.style.setProperty('--o', 1 - k * 0.3);
    if (cap) { cap.style.top = (vh + Hh) / 2 + 14 + 'px'; cap.style.opacity = clamp((p - 0.65) / 0.25); }
    meta.style.opacity = 1 - clamp(p / 0.35);

    const a = art.getBoundingClientRect();
    bar.style.transform = `scaleX(${clamp(-a.top / (a.height - innerHeight))})`;
    let cur = 0;
    heads.forEach((h, i) => { if (h && h.getBoundingClientRect().top < innerHeight * 0.3) cur = i; });
    links.forEach((l, i) => l.classList.toggle('active', i === cur));
  }
  addEventListener('scroll', () => requestAnimationFrame(frame), { passive: true });
  // Toolbars showing/hiding change only the height: nothing to redo then.
  let lastW = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; frame(); } });
  frame();
}

// Video cards: the cover is a link to YouTube; a click plays the video here instead (privacy-friendly player).
// Instagram cards have no player, so they just open the reel. Cmd/Ctrl-click still opens YouTube.
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a.vid__frame[data-embed]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  const f = document.createElement('iframe');
  f.src = a.dataset.embed; f.title = (a.getAttribute('aria-label') || 'Video').replace(/^Play video: /, '');
  f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true;
  const box = document.createElement('div'); box.className = 'vid__frame is-playing'; box.append(f);
  a.replaceWith(box);
});

// Contents list on phones: lists of more than 9 sections show 7 rows and a "Show all" button (CSS hides the button on desktop,
// where the list is a sticky rail). Without this script every row simply shows.
{
  const toc = document.querySelector('.toc');
  const list = toc && toc.querySelector('ol');
  const n = list ? list.children.length : 0;
  if (n > 9) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toc__more';
    btn.setAttribute('aria-expanded', 'false');
    const label = () => { btn.textContent = toc.classList.contains('is-open') ? 'Show Less' : 'Show All'; };
    btn.addEventListener('click', () => {
      const open = toc.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', String(open));
      label();
      // Folding back up: keep the card in view instead of leaving the reader further down the page.
      if (!open && toc.getBoundingClientRect().top < 0) toc.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
    label();
    toc.classList.add('toc--fold');
    list.after(btn);
  }
}
