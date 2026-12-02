// One 3D leg: its length, obstacles, steering and collisions. No DOM, no drawing.
// s = metres along the route, x = metres right of centre, y = metres above the ground or water.
const Course = (() => {
  const FLY = { x: 27, yMin: 9, yMax: 58, speed: 36, side: 27, climb: 22, half: [3.4, 1.5, 4] };
  const SWIM = { x: 29, speed: 24, throttle: 7, side: 20, half: [2.3, 2, 4.5] };
  const HIT_PAUSE = 1.8; // seconds of safety after a hit

  function random(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const box = (dx, dy, ds, hx, hy, hs) => ({ dx, dy, ds, hx, hy, hs });

  // Each maker returns one obstacle; `swing` moves it sideways over time.
  const FLY_KINDS = {
    bridge: (r, s) => ({ kind: 'bridge', s, x: 0, y: 17 + r() * 30, parts: [box(0, 0, 0, 36, 4, 4)] }),
    crane: (r, s) => {
      const side = r() < .5 ? -1 : 1, reach = 8 + r() * 8, load = -reach + 5 + r() * 8;
      return { kind: 'crane', s, x: 0, y: 32 + r() * 20, side, reach, load,
        parts: [box(side * (36 - reach) / 2, 0, 0, (36 + reach) / 2, 1.3, 1.3), box(side * load, -13, 0, 3.4, 3.4, 3.4), box(side * load, -5, 0, .4, 5, .4)] };
    },
    heli: (r, s) => ({ kind: 'heli', s, x: 0, y: 18 + r() * 30, swing: { ax: 18, w: .8 + r() * .5, ph: r() * 6.28 }, parts: [box(0, 0, 0, 3.4, 2.2, 5)] }),
    balloons: (r, s) => {
      const n = 3, parts = [];
      for (let i = 0; i < n; i++) parts.push(box(-18 + i * 18 + (r() - .5) * 8, (r() - .5) * 26, (r() - .5) * 12, 6, 7.5, 6));
      return { kind: 'balloons', s, x: 0, y: 32, parts };
    },
  };
  const SWIM_KINDS = {
    buoys: (r, s) => {
      const gap = Math.floor(r() * 6), parts = [];
      for (let i = 0; i < 8; i++) if (i < gap || i > gap + 1) parts.push(box(-28 + i * 8, 0, (r() - .5) * 5, 1.3, 4, 1.3));
      return { kind: 'buoys', s, x: 0, y: 0, parts };
    },
    barge: (r, s) => ({ kind: 'barge', s, x: -20 + r() * 40, y: 0, parts: [box(0, 0, 0, 7.5, 6, 17)] }),
    ferry: (r, s) => ({ kind: 'ferry', s, x: 0, y: 0, swing: { ax: 24, w: .5 + r() * .25, ph: r() * 6.28 }, parts: [box(0, 0, 0, 10, 8, 4)] }),
    tug: (r, s) => ({ kind: 'tug', s, x: 0, y: 0, swing: { ax: 14, w: .7 + r() * .3, ph: r() * 6.28 }, parts: [box(-9, 0, 0, 6.5, 6, 3), box(9, 0, 4, 5, 4, 3)] }),
    pilings: (r, s) => {
      const parts = [];
      for (let i = 0; i < 3; i++) parts.push(box(-20 + i * 20 + (r() - .5) * 9, 0, (r() - .5) * 8, 3, 7, 3));
      return { kind: 'pilings', s, x: 0, y: 0, parts };
    },
  };

  function build(from, to, mode, seed) {
    const [x0, y0] = STOPS[from], [x1, y1] = STOPS[to];
    const length = Math.max(800, Math.min(1100, Math.hypot(x1 - x0, y1 - y0) * 6.5));
    const storm = !!ROUTES.find(q => q.storm && (q.a === from && q.b === to || q.a === to && q.b === from));
    const r = random(seed), kinds = mode === 'fly' ? FLY_KINDS : SWIM_KINDS, names = Object.keys(kinds);
    const obstacles = [];
    let gap = storm ? 66 : mode === 'fly' ? 84 : 62, last = '';
    for (let s = 170; s < length - 120; s += gap) {
      let name;
      do name = names[Math.floor(r() * names.length)]; while (name === last);
      last = name;
      obstacles.push(kinds[name](r, s));
      gap = Math.max(storm ? 50 : mode === 'fly' ? 62 : 50, gap - 2.5); // rows get closer together
    }
    return { from, to, mode, seed, length, obstacles, storm, heading: x1 >= x0 ? 1 : -1 };
  }

  // Gusts push the dragon sideways on the storm route.
  const wind = (c, t) => c.storm ? 7 * Math.sin(t * .45) + 4 * Math.sin(t * 1.3 + 1) : 0;
  const offset = (o, t) => o.swing ? o.swing.ax * Math.sin(o.swing.w * t + o.swing.ph) : 0;

  function hits(course, run) {
    const h = (course.mode === 'fly' ? FLY : SWIM).half;
    for (const o of course.obstacles) {
      if (Math.abs(o.s - run.s) > 40) continue;
      const ox = o.x + offset(o, run.t);
      for (const p of o.parts) {
        if (Math.abs(ox + p.dx - run.x) < p.hx + h[0] && Math.abs(o.s + p.ds - run.s) < p.hs + h[2] &&
          (course.mode === 'swim' || Math.abs(o.y + p.dy - run.y) < p.hy + h[1])) return o;
      }
    }
    return null;
  }

  const begin = (course, health) => ({ s: 0, x: 0, y: course.mode === 'fly' ? 30 : 0, vx: 0, vy: 0, t: 0, health, safe: 0,
    speed: (course.mode === 'fly' ? FLY : SWIM).speed, status: 'moving', hit: null });

  // input.x: -1 left to 1 right. input.y: up/down when flying, faster/slower when swimming.
  function step(course, run, input, dt) {
    if (run.status !== 'moving') return;
    const fly = course.mode === 'fly', L = fly ? FLY : SWIM;
    const ease = (v, to, k) => v + (to - v) * (1 - Math.exp(-k * dt));
    run.t += dt;
    run.safe = Math.max(0, run.safe - dt);
    run.vx = ease(run.vx, input.x * L.side, 5);
    run.vy = fly ? ease(run.vy, input.y * L.climb, 5) : 0;
    run.speed = ease(run.speed, L.speed + (fly ? 0 : input.y * L.throttle), 1.6);
    run.s += run.speed * dt;
    run.x = Math.max(-L.x, Math.min(L.x, run.x + (run.vx + wind(course, run.t)) * dt));
    if (fly) run.y = Math.max(L.yMin, Math.min(L.yMax, run.y + run.vy * dt));
    run.hit = null;
    if (run.safe === 0) {
      const o = hits(course, run);
      if (o) {
        run.hit = o;
        run.health--;
        run.safe = HIT_PAUSE;
        run.speed *= .45;
        if (run.health <= 0) { run.status = 'crashed'; return; }
      }
    }
    if (run.s >= course.length) run.status = 'arrived';
  }

  return { build, begin, step, hits, offset, wind, random };
})();
