(() => {
  const root = document.documentElement;
  const toggle = document.querySelector('.theme-toggle');
  const themeMeta = document.querySelector('meta[name="theme-color"]');

  const applyTheme = (theme) => {
    root.dataset.theme = theme;
    themeMeta?.setAttribute('content', theme === 'dark' ? '#0f1d33' : '#eaf6ff');
    toggle?.setAttribute('aria-label', theme === 'dark' ? 'تغییر به حالت روشن' : 'تغییر به حالت تیره');
  };

  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  const storedTheme = () => {
    try { return localStorage.getItem('weblens-theme-v2') || ''; } catch { return ''; }
  };
  const resolvedTheme = () => {
    const stored = storedTheme();
    if (stored === 'light' || stored === 'dark') return stored;
    return systemTheme.matches ? 'dark' : 'light';
  };

  applyTheme(resolvedTheme());
  systemTheme.addEventListener('change', () => {
    if (storedTheme() === 'light' || storedTheme() === 'dark') return;
    applyTheme(resolvedTheme());
  });
  toggle?.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem('weblens-theme-v2', next); } catch {}
  });

  const revealItems = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && revealItems.length) {
    root.classList.add('js-reveal');
    revealItems.forEach((el) => {
      const siblings = [...el.parentElement.children].filter((child) => child.classList.contains('reveal'));
      el.style.setProperty('--delay', `${siblings.indexOf(el) * 0.08}s`);
    });
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    revealItems.forEach((el) => observer.observe(el));
  }
})();

(() => {
  const viewport = document.querySelector('.viewport');
  const doc = viewport?.querySelector('.doc');
  if (!viewport || !doc) return;

  const xray = doc.cloneNode(true);
  xray.classList.add('is-xray');
  viewport.insertBefore(xray, viewport.querySelector('.lens'));

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const targets = [...doc.querySelectorAll('[data-tag]')];
  const pos = { x: 0, y: 0 };
  const goal = { x: 0, y: 0 };
  let tourIndex = 0;
  let tourTimer = 0;
  let resumeTimer = 0;
  let touring = !reduceMotion;

  const centerOf = (el) => {
    const box = viewport.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const inset = Math.min(r.width * 0.4, 110);
    return { x: r.right - box.left - inset, y: r.top - box.top + Math.min(r.height * 0.4, 46) };
  };

  const apply = () => {
    viewport.style.setProperty('--x', `${pos.x}px`);
    viewport.style.setProperty('--y', `${pos.y}px`);
  };

  const nextStop = () => {
    const target = targets[tourIndex % targets.length];
    tourIndex += 1;
    Object.assign(goal, centerOf(target));
  };

  const startTour = () => {
    if (reduceMotion) return;
    touring = true;
    clearInterval(tourTimer);
    nextStop();
    tourTimer = setInterval(nextStop, 2600);
  };

  const stopTour = () => {
    touring = false;
    clearInterval(tourTimer);
    clearTimeout(resumeTimer);
  };

  const moveTo = (event) => {
    const box = viewport.getBoundingClientRect();
    goal.x = event.clientX - box.left;
    goal.y = event.clientY - box.top;
    if (reduceMotion) {
      Object.assign(pos, goal);
      apply();
    }
  };

  viewport.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    stopTour();
    moveTo(event);
  });

  viewport.addEventListener('pointerdown', (event) => {
    stopTour();
    moveTo(event);
    resumeTimer = setTimeout(startTour, 5000);
  });

  viewport.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'mouse') return;
    resumeTimer = setTimeout(startTour, 1200);
  });

  const start = targets.find((el) => el.dataset.tag === 'h1') || targets[0];
  Object.assign(pos, centerOf(start));
  Object.assign(goal, pos);
  apply();

  if (reduceMotion) return;

  const tick = () => {
    const ease = touring ? 0.06 : 0.22;
    pos.x += (goal.x - pos.x) * ease;
    pos.y += (goal.y - pos.y) * ease;
    apply();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  tourIndex = targets.indexOf(start) + 1;
  tourTimer = setInterval(nextStop, 2600);

  window.addEventListener('resize', () => {
    if (touring) nextStop();
  });
})();
