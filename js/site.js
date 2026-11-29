/* Site-wide behaviour: phone/tablet routing, sideways wheel scrolling and the one-time scroll hint. */
(function () {
  'use strict';
  var touchOrNarrow = window.matchMedia('(max-width: 1024px), (hover: none)').matches;

  // Phones and tablets always use the vertical home page.
  if (touchOrNarrow) {
    document.querySelectorAll('a[href="index.html"], a[href="./"], a[href="/"]').forEach(function (a) {
      a.setAttribute('href', 'grid.html');
    });
  }

  var rail = document.body.dataset.page === 'Main' && document.getElementById('rail');
  if (!rail || touchOrNarrow) return;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // A normal (vertical) mouse wheel scrolls the rail sideways.
  rail.addEventListener('wheel', function (e) {
    if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    if (rail.scrollWidth <= rail.clientWidth + 4) return;
    var atStart = rail.scrollLeft <= 0 && e.deltaY < 0;
    var atEnd = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 1 && e.deltaY > 0;
    if (atStart || atEnd) return;
    e.preventDefault();
    var unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? rail.clientWidth : 1;
    rail.scrollLeft += e.deltaY * unit;
  }, { passive: false });

  // One-time hint: shows on the first visit of the session and goes away on scroll, click or after 6 seconds.
  var seen = false;
  try { seen = sessionStorage.getItem('railHint') === '1'; } catch (err) {}
  if (seen || rail.scrollWidth <= rail.clientWidth + 4) return;

  var hint = document.createElement('button');
  hint.type = 'button';
  hint.className = 'rail-hint';
  hint.setAttribute('aria-label', 'Scroll right to see more work');
  hint.innerHTML = '<span>Scroll right to see more</span>' +
    '<span class="rh-arrow" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>';
  document.body.appendChild(hint);

  var gone = false;
  function dismiss() {
    if (gone) return;
    gone = true;
    try { sessionStorage.setItem('railHint', '1'); } catch (err) {}
    hint.classList.add('hide');
    setTimeout(function () { hint.remove(); }, 400);
    rail.removeEventListener('scroll', onScroll);
  }
  function onScroll() { if (rail.scrollLeft > 40) dismiss(); }

  hint.addEventListener('click', function () {
    rail.scrollBy({ left: Math.max(320, rail.clientWidth * 0.6), behavior: reduce ? 'auto' : 'smooth' });
    dismiss();
  });
  rail.addEventListener('scroll', onScroll, { passive: true });
  setTimeout(function () { hint.classList.add('show'); }, 900);
  setTimeout(dismiss, 6900);
})();
