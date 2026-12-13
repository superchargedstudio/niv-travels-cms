// Shared behaviour: nav theme switching, reveal on scroll.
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
