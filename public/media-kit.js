// /media-kit: the departure board's numbers flip through a few characters, then land on the value that is
// already in the HTML. Enhancement only: without JavaScript (or with reduced motion) the numbers just show.
(function () {
  const boards = document.querySelectorAll('.mk-flaps');
  if (!boards.length || !('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const CHARS = '0123456789.K+M';
  function run(el) {
    [...el.children].forEach((tile, i) => {
      const final = tile.textContent;
      let n = 6 + i * 3;
      const tick = () => {
        tile.classList.remove('is-flip'); void tile.offsetWidth; tile.classList.add('is-flip');
        if (--n <= 0) { tile.textContent = final; return; }
        tile.textContent = CHARS[Math.floor(Math.random() * CHARS.length)];
        setTimeout(tick, 70);
      };
      tick();
    });
  }
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) { io.unobserve(e.target); run(e.target); }
  }), { threshold: .6 });
  boards.forEach(b => io.observe(b));
})();
