// Visuals only: the waterfront canvas under the SVG map and the dragon canvas above it.
const Scene = (() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mapEl = document.querySelector('.map');
  const worldCanvas = document.getElementById('world');
  const heroCanvas = document.getElementById('hero');
  const blocked = ROUTES.find(r => r.storm);
  let world = null, hero = null, clock = 0, last = 0, paused = false;

  function program(gl, vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name;
      u[n] = gl.getUniformLocation(p, n);
    }
    return { p, u };
  }

  // --- waterfront
  function initWorld(city) {
    const gl = worldCanvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!gl) throw new Error('WebGL2 is not available');
    const live = program(gl, FULL_VS, LIVE_FS);
    gl.bindVertexArray(gl.createVertexArray());
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, city);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    world = { gl, live };
  }

  function drawWorld(flash) {
    const { gl, live } = world, w = worldCanvas.width, h = worldCanvas.height, u = live.u;
    gl.viewport(0, 0, w, h);
    gl.useProgram(live.p);
    gl.uniform2f(u.uRes, w, h);
    gl.uniform1f(u.uT, clock + 3);
    gl.uniform1f(u.uFlash, flash);
    gl.uniform1f(u.uStorm, blocked ? 1 : 0);
    const A = STOPS[blocked ? blocked.a : START], B = STOPS[blocked ? blocked.b : GOAL];
    gl.uniform4f(u.uBlock, A[0], A[1], B[0], B[1]);
    gl.uniform2f(u.uDragon, d.x, d.y);
    gl.uniform1f(u.uAlt, d.alt);
    gl.uniform1f(u.uWin, d.win);
    gl.uniform1f(u.uLose, d.lose);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // --- dragon
  const GX = 40, GY = 30;
  function initHero(img) {
    const gl = heroCanvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true });
    if (!gl) throw new Error('WebGL2 is not available');
    const body = program(gl, HERO_VS, HERO_FS), dots = program(gl, DOT_VS, DOT_FS);
    const verts = [], idx = [];
    for (let y = 0; y <= GY; y++) for (let x = 0; x <= GX; x++) verts.push(x / GX, y / GY);
    // Bottom rows first, so the lowered near wing is drawn over the body.
    for (let y = GY - 1; y >= 0; y--) for (let x = 0; x < GX; x++) {
      const i = y * (GX + 1) + x;
      idx.push(i, i + 1, i + GX + 1, i + 1, i + GX + 2, i + GX + 1);
    }
    const attrib = (p, name, size, stride, offset) => {
      const l = gl.getAttribLocation(p, name);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride, offset);
    };
    const bodyVao = gl.createVertexArray();
    gl.bindVertexArray(bodyVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    attrib(body.p, 'uv', 2, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    const dotVao = gl.createVertexArray(), dotBuf = gl.createBuffer();
    gl.bindVertexArray(dotVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotBuf);
    attrib(dots.p, 'a', 4, 32, 0);
    attrib(dots.p, 'b', 4, 32, 16);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    hero = { gl, body, dots, bodyVao, dotVao, dotBuf, n: idx.length, sparks: [] };
  }

  function drawHero(dt, flash) {
    const { gl, body, dots } = hero, u = body.u, w = heroCanvas.width;
    gl.viewport(0, 0, w, heroCanvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(body.p);
    gl.bindVertexArray(hero.bodyVao);
    const beat = calm ? 0 : Math.sin(d.beat), flap = calm ? .5 : beat * .8 + .2;
    gl.uniform2f(u.uPos, d.x, d.y);
    gl.uniform1f(u.uW, 185);
    gl.uniform1f(u.uFace, 1);
    gl.uniform1f(u.uFlap, flap);
    gl.uniform1f(u.uT, clock);
    gl.uniform1f(u.uFlash, flash);
    gl.uniform2f(u.uShift, 0, -d.alt - 10 - beat * 3);
    gl.drawElements(gl.TRIANGLES, hero.n, gl.UNSIGNED_SHORT, 0);

    const buf = [];
    hero.sparks = hero.sparks.filter(s => (s.life -= dt) > 0);
    for (const s of hero.sparks) {
      s.vy += s.g * dt; s.x += s.vx * dt; s.y += s.vy * dt;
      buf.push(s.x, s.y, s.size * 1.6, 0, ...s.c, s.life / s.max);
    }
    if (!buf.length) return;
    gl.useProgram(dots.p);
    gl.bindVertexArray(hero.dotVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, hero.dotBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(buf), gl.DYNAMIC_DRAW);
    gl.uniform1f(dots.u.uPx, w / 1000);
    gl.drawArrays(gl.POINTS, 0, buf.length / 8);
  }

  // --- motion
  const HOVER = 46;
  const d = { x: 0, y: 0, alt: HOVER, beat: 0, win: 0, lose: 0, end: '' };
  const approach = (v, to, dt, k) => v + (to - v) * (1 - Math.exp(-dt * k));

  function place(stop, end = '') {
    [d.x, d.y] = STOPS[stop];
    Object.assign(d, { alt: HOVER, win: 0, lose: 0, end });
    if (hero) hero.sparks = [];
    if (end === 'won') sparks(160);
  }

  function sparks(n) {
    if (!hero || calm) return;
    const r = Math.random;
    while (n--) {
      const s = { x: d.x, y: d.y - d.alt, vx: (r() - .5) * 210, vy: (r() - .75) * 170, g: 120, life: 1.2 + r(), size: 3 + r() * 6, c: [1, .55 + r() * .35, .18] };
      s.max = s.life;
      hero.sparks.push(s);
    }
  }

  function step(dt) {
    d.beat += dt * 3.2;
    d.win = approach(d.win, d.end === 'won' ? 1 : 0, dt, 2.5);
    d.lose = approach(d.lose, d.end === 'lost' ? 1 : 0, dt, 2.5);
  }

  function frame(now) {
    const dt = Math.max(0, Math.min(.05, (now - last) / 1000));
    last = now;
    if (!calm) clock += dt;
    requestAnimationFrame(frame);
    if (paused) return;
    step(dt);
    // One bolt with a single after-glow every four seconds.
    const p = clock % 4, flash = calm || clock < 1 ? 0 : Math.max(0, 1 - p * 2.6);
    if (world) drawWorld(flash);
    if (hero) drawHero(dt, flash);
  }

  function resize() {
    if (!mapEl.clientWidth) return;
    const fit = (c, max) => {
      const w = Math.min(max, Math.round(mapEl.clientWidth * devicePixelRatio));
      if (c.width !== w) { c.width = w; c.height = Math.round(w / 2); }
    };
    fit(worldCanvas, 1600);
    fit(heroCanvas, 2400);
  }

  // Without WebGL2 the plain SVG map stays and ui.js shows an emoji marker.
  const api = { place, pause(v) { paused = v; }, get ready() { return !!hero; }, onready() {} };
  const load = (src, then, what) => {
    const img = new Image();
    img.onload = () => { try { then(img); } catch (e) { console.warn(what, 'off:', e.message); } };
    img.src = src;
  };
  load(CITY_SRC, img => { initWorld(img); mapEl.classList.add('lit'); }, 'Scene');
  load(DRAGON_SRC, img => { initHero(img); api.onready(); }, 'Dragon');
  let timer;
  new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(resize, 120); }).observe(mapEl);
  resize();
  requestAnimationFrame(t => { last = t; frame(t); });
  return api;
})();
