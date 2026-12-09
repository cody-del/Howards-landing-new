// Conversion layout: the hero photo ends just below the top of the consultation form, and the
// sticky phone bar stays out of the way of the form. Layout only: no tracking here.
(() => {
  // Hero: on phones the photo ends 64px into the form card; side by side it covers the copy and
  // all but the bottom 88px of the card (Beautiful Blinds' hero-layout.js).
  const hero = document.querySelector('.paper-hero');
  const copy = hero?.querySelector('.paper-hero-content');
  const quote = hero?.querySelector('.consultation-anchor');
  if (hero && copy && quote) {
    let queued = false;
    const layout = () => {
      queued = false;
      const top = hero.getBoundingClientRect().top;
      const copyBottom = copy.getBoundingClientRect().bottom - top;
      const card = quote.getBoundingClientRect();
      const stacked = card.top - top >= copyBottom - 1;
      const height = stacked ? card.top - top + 64 : Math.max(copyBottom + 48, card.bottom - top - 88);
      hero.style.setProperty('--hero-media-height', `${Math.ceil(height)}px`);
    };
    const schedule = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(layout);
    };
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(schedule);
      observer.observe(copy);
      observer.observe(quote);
    }
    window.addEventListener('resize', schedule, {passive: true});
    document.fonts?.ready.then(schedule);
    layout();
  }

  // Sticky phone bar (John Crawford's .mobile-contact): hidden while the form is on screen or the
  // on-screen keyboard is open. It starts hidden in the HTML, so it never covers the form on load.
  const form = document.querySelector('#consultation');
  const bar = document.querySelector('.mobile-contact');
  if (!form || !bar) return;
  if (!('IntersectionObserver' in window)) {
    bar.hidden = false;
    return;
  }
  let formVisible = true;
  const sync = () => {
    const keyboardOpen = window.visualViewport ? window.visualViewport.height < window.innerHeight * 0.75 : false;
    bar.hidden = formVisible || keyboardOpen;
  };
  new IntersectionObserver(([entry]) => {
    formVisible = entry.isIntersecting;
    sync();
  }, {rootMargin: '0px 0px 80px 0px'}).observe(form);
  window.visualViewport?.addEventListener('resize', sync);
})();
