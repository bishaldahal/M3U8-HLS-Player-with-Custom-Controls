// Native fragment links handle jumps, deep links and browser history.
export function setupNavigation(): () => void {
  const nav = document.querySelector<HTMLElement>('.sidenav')!;
  const items = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'), (link) => ({
    link,
    section: document.getElementById(link.hash.slice(1))!,
  }));
  const root = document.documentElement;
  const initialHash = location.hash;
  const loading = new AbortController();
  const cancelJump = () => loading.abort();
  for (const event of ['wheel', 'pointerdown', 'keydown', 'hashchange']) {
    window.addEventListener(event, cancelJump, { passive: true, signal: loading.signal });
  }
  let current: HTMLAnchorElement | undefined;

  function update(): void {
    // Allow for the sticky header and the extra navigation row on small screens.
    const threshold = parseFloat(getComputedStyle(root).scrollPaddingTop) + 32;
    const atBottom =
      window.scrollY > 0 && window.scrollY + window.innerHeight >= root.scrollHeight - 1;
    let next = items[0].link;
    for (const { link, section } of items) {
      if (!atBottom && section.getBoundingClientRect().top > threshold) break;
      next = link;
    }
    if (current === next) return;

    current?.removeAttribute('aria-current');
    next.setAttribute('aria-current', 'location');
    current = next;
    revealCurrent();
  }

  function revealCurrent(): void {
    if (current && nav.scrollWidth > nav.clientWidth) {
      nav.scrollLeft = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
    }
  }

  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', () => {
    update();
    revealCurrent();
  });
  new ResizeObserver(update).observe(document.querySelector('main')!);
  update();

  // The shortcut editor and history load after the browser's initial fragment jump.
  return () => {
    if (loading.signal.aborted) return;
    loading.abort();
    if (!initialHash || initialHash !== location.hash) return;
    const target = document.getElementById(initialHash.slice(1));
    if (target?.closest('main > section')) {
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
      update();
    }
  };
}
