// Leave the navigation expanded for browsers without scripting.
(() => {
  const header = document.querySelector('.nav');
  const button = header.querySelector('.menu-toggle');
  const menu = header.querySelector('nav');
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
    menu.hidden = !open;
  });
  menu.addEventListener('click', event => {
    if (!narrow.matches) return;
    const link = event.target.closest('a[href^="#"]');
    close();
    if (link) {
      const title = document.querySelector(link.hash)?.querySelector('h2');
      if (title) { title.tabIndex = -1; title.focus({preventScroll: true}); }
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden && narrow.matches) { close(); button.focus(); }
  });
  document.addEventListener('pointerdown', event => {
    if (narrow.matches && !header.contains(event.target)) close();
  });
  narrow.addEventListener('change', resize);
  resize();
})();

// The HTML contains verified dates and works even when GitHub is unavailable.
(() => {
  const band = document.querySelector('.updates-band');
  const items = Array.from(band.querySelectorAll('[data-repo]'));
  const list = band.querySelector('.updates-list');
  const controls = band.querySelector('.update-controls');
  const toggle = controls.querySelector('[data-update="play"]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const dateFormat = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
  });
  let current = items[0];
  let playing = !motion.matches;
  let visible = false;
  let hovered = false;
  let interacted = false;
  let timer;

  function render() {
    for (const item of items) item.hidden = item !== current;
    toggle.textContent = playing ? 'Pause' : 'Play';
    toggle.setAttribute('aria-label', playing ? 'Pause project updates' : 'Play project updates');
  }

  function advance(offset) {
    const next = (items.indexOf(current) + offset + items.length) % items.length;
    current = items[next];
    render();
  }

  function sync() {
    clearInterval(timer);
    if (playing && visible && !hovered && !list.contains(document.activeElement) && !document.hidden)
      timer = setInterval(() => advance(1), 7000);
  }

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
      time.dateTime = date.toISOString().slice(0,10);
      time.textContent = dateFormat.format(date);
      const subject = latest.commit.message.split(/\r?\n/)[0].trim();
      if (subject && !/^merge\b/i.test(subject)) {
        const anchor = item.querySelector('a');
        anchor.querySelector('span').textContent = subject.length > 95 ? subject.slice(0,92) + '…' : subject;
        anchor.href = 'https://github.com/Yu-han-Shu/' + name + '/commit/' + latest.sha;
      }
    } catch { /* Keep the published dates when offline or rate-limited. */ }
  }

  controls.addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.update;
    if (!action) return;
    interacted = true;
    if (action === 'play') { playing = !playing; hovered = false; render(); }
    else advance(action === 'prev' ? -1 : 1);
    sync();
  });
  band.addEventListener('pointerenter', event => { hovered = event.pointerType === 'mouse'; sync(); });
  band.addEventListener('pointerleave', () => { hovered = false; sync(); });
  band.addEventListener('focusin', sync);
  band.addEventListener('focusout', () => queueMicrotask(sync));
  document.addEventListener('visibilitychange', sync);
  motion.addEventListener('change', () => { playing = !motion.matches; render(); sync(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(band);
  }
  render();
  controls.hidden = false;
  Promise.all(items.map(refreshItem)).then(() => {
    items.sort((a,b) => b.querySelector('time').dateTime.localeCompare(a.querySelector('time').dateTime));
    if (!interacted && !band.matches(':hover, :focus-within')) current = items[0];
    render();
  });
})();
