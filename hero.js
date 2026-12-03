// Hero background: a small model-predictive controller plans with the cross-entropy method.
// Each cycle samples imagined action sequences, keeps the cheapest ones, refits, and then
// executes the first steps of the best plan. The pointer sets the goal.
(() => {
  const hero = document.querySelector('.hero');
  const canvas = hero?.querySelector('.rollout-field');
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;
  const copy = hero.querySelector('.hero-copy');
  const caption = hero.querySelector('.rollout-caption');
  const stats = caption.querySelector('.rollout-stats');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');

  const H = 26, N = 56, ELITE = 7, ITERS = 3;
  const COLORS = { dot: 'rgba(203,188,240,.10)', sample: '203,188,240', elite: '#cbbcf0', best: '#f2a541' };
  let W = 0, Ht = 0, dpr = 1, region = { x0: 0, y0: 0, x1: 0, y1: 0 };
  let agent, vel, goal, obstacles = [], mean, std, samples = [], best = null, trail = [];
  let iter = 0, phase = 'plan', phaseStart = 0, execStep = 0, frame = 0, visible = true;
  let pointerGoal = null, pointerTime = -1e9, cost = 0;

  const rand = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(2 * Math.PI * rand());
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function layout() {
    const r = hero.getBoundingClientRect();
    const c = copy.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; Ht = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(Ht * dpr);
    const wide = W > 736;
    const floor = hero.querySelector('.hero-affiliations').getBoundingClientRect().top - r.top - 56;
    region = wide
      ? { x0: Math.min(c.right - r.left + 60, W * .55), y0: 110, x1: W - 50, y1: floor }
      : { x0: 28, y0: c.bottom - r.top + 36, x1: W - 28, y1: floor };
    if (region.y1 - region.y0 < 140) region.y0 = region.y1 - 140;
    const rw = region.x1 - region.x0, rh = region.y1 - region.y0;
    obstacles = [
      { x: region.x0 + rw * .5, y: region.y0 + rh * .42, r: Math.min(rw, rh) * .13 },
      { x: region.x0 + rw * .78, y: region.y0 + rh * .78, r: Math.min(rw, rh) * .09 }
    ];
    if (!agent || !inside(agent)) { agent = { x: region.x0 + rw * .12, y: region.y0 + rh * .8 }; vel = { x: 0, y: 0 }; trail = []; }
    if (!goal || !inside(goal)) goal = pickGoal();
    resetDistribution();
  }

  const inside = p => p.x >= region.x0 && p.x <= region.x1 && p.y >= region.y0 && p.y <= region.y1;

  function pickGoal() {
    const rw = region.x1 - region.x0, rh = region.y1 - region.y0;
    for (let k = 0; k < 40; k++) {
      const g = { x: region.x0 + rw * (.1 + .8 * rand()), y: region.y0 + rh * (.1 + .8 * rand()) };
      const far = Math.hypot(g.x - agent.x, g.y - agent.y) > Math.min(rw, rh) * .55;
      const free = obstacles.every(o => Math.hypot(g.x - o.x, g.y - o.y) > o.r + 30);
      if (far && free) return g;
    }
    return { x: region.x0 + rw * .85, y: region.y0 + rh * .2 };
  }

  function resetDistribution() {
    mean = Array.from({ length: H }, () => ({ x: 0, y: 0 }));
    std = Array.from({ length: H }, () => ({ x: 1.1, y: 1.1 }));
  }

  // Simple double-integrator dynamics with drag.
  function rollout(actions) {
    let p = { ...agent }, v = { ...vel }, c = 0;
    const pts = [p];
    const scale = Math.min(region.x1 - region.x0, region.y1 - region.y0) / 240;
    for (let h = 0; h < H; h++) {
      v = { x: (v.x + actions[h].x * 1.1 * scale) * .86, y: (v.y + actions[h].y * 1.1 * scale) * .86 };
      p = { x: p.x + v.x, y: p.y + v.y };
      pts.push(p);
      for (const o of obstacles) {
        const d = Math.hypot(p.x - o.x, p.y - o.y);
        if (d < o.r + 8) c += (o.r + 8 - d) * 4;
      }
      if (!inside(p)) c += 6;
      c += .02 * (actions[h].x ** 2 + actions[h].y ** 2);
    }
    const dg = Math.hypot(p.x - goal.x, p.y - goal.y);
    c += dg * 1.2 + pts.slice(H / 2).reduce((s, q) => s + Math.hypot(q.x - goal.x, q.y - goal.y), 0) * .05;
    return { pts, cost: c, actions };
  }

  function sampleIteration() {
    samples = [];
    for (let n = 0; n < N; n++) {
      const actions = mean.map((m, h) => ({ x: m.x + std[h].x * gauss(), y: m.y + std[h].y * gauss() }));
      samples.push(rollout(actions));
    }
    samples.push(rollout(mean.map(m => ({ ...m }))));
    samples.sort((a, b) => a.cost - b.cost);
    const elites = samples.slice(0, ELITE);
    for (let h = 0; h < H; h++) {
      const mx = elites.reduce((s, e) => s + e.actions[h].x, 0) / ELITE;
      const my = elites.reduce((s, e) => s + e.actions[h].y, 0) / ELITE;
      const sx = Math.sqrt(elites.reduce((s, e) => s + (e.actions[h].x - mx) ** 2, 0) / ELITE);
      const sy = Math.sqrt(elites.reduce((s, e) => s + (e.actions[h].y - my) ** 2, 0) / ELITE);
      mean[h] = { x: mx, y: my };
      std[h] = { x: Math.max(.12, sx), y: Math.max(.12, sy) };
    }
    best = samples[0];
    cost = best.cost;
  }

  function path(pts, upto = pts.length) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < upto; i++) ctx.lineTo(pts[i].x, pts[i].y);
  }

  function draw(progress) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, Ht);

    // Latent field
    ctx.fillStyle = COLORS.dot;
    const step = 28;
    for (let x = region.x0 % step; x < W; x += step)
      for (let y = region.y0 % step; y < Ht; y += step) ctx.fillRect(x, y, 1.2, 1.2);

    // Obstacles
    for (const o of obstacles) {
      ctx.save();
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(203,188,240,.05)'; ctx.fill();
      ctx.setLineDash([3, 5]); ctx.strokeStyle = 'rgba(203,188,240,.28)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
    }

    // Goal
    ctx.save();
    ctx.strokeStyle = 'rgba(242,165,65,.85)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(goal.x, goal.y, 11, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(goal.x, goal.y, 3, 0, Math.PI * 2); ctx.fillStyle = COLORS.best; ctx.fill();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.beginPath(); ctx.moveTo(goal.x + dx * 15, goal.y + dy * 15); ctx.lineTo(goal.x + dx * 21, goal.y + dy * 21); ctx.stroke();
    }
    ctx.restore();

    // Imagined rollouts
    if (samples.length) {
      const reveal = Math.max(2, Math.round((H + 1) * Math.min(1, progress * 1.6)));
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let i = samples.length - 1; i >= ELITE; i--) {
        path(samples[i].pts, reveal);
        ctx.strokeStyle = `rgba(${COLORS.sample},${.08 + .16 * (1 - i / samples.length)})`;
        ctx.lineWidth = 1; ctx.stroke();
      }
      for (let i = ELITE - 1; i > 0; i--) {
        path(samples[i].pts, reveal);
        ctx.strokeStyle = 'rgba(203,188,240,.45)'; ctx.lineWidth = 1.1; ctx.stroke();
      }
      if (best && (phase === 'exec' || iter === ITERS)) {
        path(best.pts);
        ctx.strokeStyle = COLORS.best; ctx.lineWidth = 2; ctx.stroke();
      }
    }

    // Executed trail
    if (trail.length > 1) {
      for (let i = 1; i < trail.length; i++) {
        ctx.beginPath(); ctx.moveTo(trail[i - 1].x, trail[i - 1].y); ctx.lineTo(trail[i].x, trail[i].y);
        ctx.strokeStyle = `rgba(242,165,65,${.5 * i / trail.length})`; ctx.lineWidth = 2; ctx.stroke();
      }
    }

    // Agent
    const glow = ctx.createRadialGradient(agent.x, agent.y, 0, agent.x, agent.y, 26);
    glow.addColorStop(0, 'rgba(242,165,65,.35)'); glow.addColorStop(1, 'rgba(242,165,65,0)');
    ctx.fillStyle = glow; ctx.fillRect(agent.x - 26, agent.y - 26, 52, 52);
    ctx.beginPath(); ctx.arc(agent.x, agent.y, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.best; ctx.fill();
  }

  function report() {
    if (W <= 736 && !finePointer.matches) { stats.textContent = `CEM planning, ${N} imagined rollouts per step`; return; }
    const label = phase === 'exec' ? 'executing best plan' : `refit ${iter} of ${ITERS}`;
    stats.textContent = `CEM, ${N} rollouts, ${label}, cost ${cost.toFixed(0)}`;
  }

  function tick(now) {
    frame = 0;
    const elapsed = now - phaseStart;
    if (pointerGoal && now - pointerTime < 4000) goal = pointerGoal;

    if (phase === 'plan') {
      if (iter === 0 || elapsed > 650) {
        if (iter < ITERS) { sampleIteration(); iter++; phaseStart = now; report(); }
        else { phase = 'exec'; execStep = 0; phaseStart = now; report(); }
      }
      draw(Math.min(1, (now - phaseStart) / 500));
    } else {
      const target = Math.min(7, Math.floor(elapsed / 70));
      while (execStep < target) {
        execStep++;
        const p = best.pts[execStep];
        vel = { x: p.x - agent.x, y: p.y - agent.y };
        agent = { ...p };
        trail.push({ ...agent });
        if (trail.length > 60) trail.shift();
      }
      draw(1);
      if (execStep >= 7) {
        // Warm start: shift the mean, widen the spread, then plan again.
        mean = [...mean.slice(7), ...Array.from({ length: 7 }, () => ({ x: 0, y: 0 }))];
        std = Array.from({ length: H }, () => ({ x: .9, y: .9 }));
        if (Math.hypot(agent.x - goal.x, agent.y - goal.y) < 22) {
          if (!(pointerGoal && now - pointerTime < 4000)) goal = pickGoal();
          resetDistribution();
        }
        phase = 'plan'; iter = 0; phaseStart = now;
      }
    }
    if (visible && !document.hidden && !motion.matches) frame = requestAnimationFrame(tick);
  }

  function staticFrame() {
    iter = 0; phase = 'plan';
    for (let i = 0; i < ITERS; i++) sampleIteration();
    iter = ITERS;
    draw(1);
    stats.textContent = `CEM planning, ${N} imagined rollouts per step`;
  }

  function sync() {
    cancelAnimationFrame(frame); frame = 0;
    if (motion.matches) { staticFrame(); return; }
    if (visible && !document.hidden) { phaseStart = performance.now(); frame = requestAnimationFrame(tick); }
  }

  hero.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const r = hero.getBoundingClientRect();
    const p = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (!inside(p)) return;
    if (obstacles.some(o => Math.hypot(p.x - o.x, p.y - o.y) < o.r + 10)) return;
    pointerGoal = p; pointerTime = performance.now();
  });
  hero.addEventListener('pointerdown', e => {
    const r = hero.getBoundingClientRect();
    const p = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (e.target.closest('a, button') || !inside(p)) return;
    pointerGoal = p; pointerTime = performance.now();
  });

  new ResizeObserver(() => { layout(); if (motion.matches) staticFrame(); else draw(1); }).observe(hero);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(hero);
  document.addEventListener('visibilitychange', sync);
  motion.addEventListener('change', sync);
  caption.hidden = false;
  const hint = caption.querySelector('.rollout-hint');
  const syncHint = () => { hint.hidden = !finePointer.matches || motion.matches; };
  motion.addEventListener('change', syncHint);
  syncHint();
  layout();
  sync();
})();
