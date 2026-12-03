// Navigation: collapses on narrow screens; stays expanded without scripting.
(() => {
  const siteHeader = document.querySelector('.site-header');
  const header = siteHeader.querySelector('.nav');
  const button = header.querySelector('.menu-toggle');
  const menu = header.querySelector('nav');
  const hero = document.querySelector('.hero');
  const narrow = matchMedia('(max-width: 46rem)');

  function close() {
    button.setAttribute('aria-expanded', 'false');
    menu.hidden = narrow.matches;
  }
  function resize() {
    button.hidden = !narrow.matches;
    close();
  }
  button.addEventListener('click', () => {
    const open = menu.hidden;
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? 'Close' : 'Menu';
    menu.hidden = !open;
  });
  menu.addEventListener('click', event => {
    if (!narrow.matches) return;
    const link = event.target.closest('a[href^="#"]');
    close();
    button.textContent = 'Menu';
    if (link) {
      const title = document.querySelector(link.hash)?.querySelector('h2');
      if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden && narrow.matches) { close(); button.textContent = 'Menu'; button.focus(); }
  });
  document.addEventListener('pointerdown', event => {
    if (narrow.matches && !header.contains(event.target)) { close(); button.textContent = 'Menu'; }
  });
  narrow.addEventListener('change', resize);
  resize();

  // Light header once the dark hero has scrolled away; dark again over the contact band.
  const contact = document.querySelector('.contact');
  function tone() {
    const y = siteHeader.offsetHeight / 2;
    const heroBottom = hero.getBoundingClientRect().bottom;
    const contactTop = contact.getBoundingClientRect().top;
    siteHeader.dataset.tone = (heroBottom > y || contactTop < y) ? 'dark' : 'light';
  }
  addEventListener('scroll', tone, { passive: true });
  addEventListener('resize', tone);
  tone();

  // Mark the section currently in view.
  const links = [...menu.querySelectorAll('a[href^="#"]')];
  const sections = links.map(a => document.querySelector(a.hash)).filter(Boolean);
  if ('IntersectionObserver' in window) {
    const seen = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        for (const a of links) {
          if (a.hash === '#' + entry.target.id) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        }
      }
    }, { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach(s => seen.observe(s));
  }
})();

// The HTML ships verified dates; GitHub refreshes them when reachable.
(() => {
  const list = document.querySelector('.updates-list');
  if (!list) return;
  const items = [...list.querySelectorAll('[data-repo]')];
  const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  async function refreshItem(item) {
    try {
      const name = item.dataset.repo;
      const response = await fetch('https://api.github.com/repos/Yu-han-Shu/' + name + '/commits?per_page=1', {
        credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(6000)
      });
      if (!response.ok) return;
      const [latest] = await response.json();
      if (!/^[0-9a-f]{40}$/.test(latest?.sha)) return;
      const date = new Date(latest.commit.committer.date);
      if (!Number.isFinite(date.getTime())) return;
      const time = item.querySelector('time');
      time.dateTime = date.toISOString().slice(0, 10);
      time.textContent = dateFormat.format(date);
      const subject = latest.commit.message.split(/\r?\n/)[0].trim();
      if (subject && !/^merge\b/i.test(subject)) {
        const anchor = item.querySelector('a');
        const note = anchor.querySelector('.update-note');
        note.textContent = subject;
        note.title = subject;
        anchor.href = 'https://github.com/Yu-han-Shu/' + name + '/commit/' + latest.sha;
      }
    } catch { /* Keep the published dates when offline or rate-limited. */ }
  }

  Promise.all(items.map(refreshItem)).then(() => {
    items.sort((a, b) => b.querySelector('time').dateTime.localeCompare(a.querySelector('time').dateTime));
    list.append(...items);
  });
})();
