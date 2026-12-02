// Real-time 3D leg between two stops: builds the world for a Course, drives it and draws it.
// World axes: x right, y up, and the route runs along -z (z = -s).
const Travel = (() => {
  const root = document.getElementById('travel');
  const canvas = document.getElementById('view3d');
  const el = id => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let gl = null, prog = {}, mesh = {}, wingTex, shadow, waterVao, sparkBuf, quadVao;
  let leg = null, scale = 1, slow = 0;

  // --- small matrix helpers (column major)
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const perspective = (tan, asp, n, f) => new Float32Array([1 / (tan * asp), 0, 0, 0, 0, 1 / tan, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
  const ortho = (r, n, f) => new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1]);
  const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  const crossp = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dotp = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function view(eye, at, roll = 0) {
    const f = norm(at.map((v, i) => v - eye[i]));
    let r = norm(crossp(f, [Math.sin(roll), Math.cos(roll), 0])); const u = crossp(r, f);
    return { f, r, u, m: new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dotp(r, eye), -dotp(u, eye), dotp(f, eye), 1]) };
  }
  function model(x, y, z, yaw, pitch, roll) {
    const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
    // yaw * pitch * roll
    return new Float32Array([cy * cr + sy * sp * sr, cp * sr, -sy * cr + cy * sp * sr, 0, -cy * sr + sy * sp * cr, cp * cr, sy * sr + cy * sp * cr, 0, sy * cp, -sp, cy * cp, 0, x, y, z, 1]);
  }

  // --- GL setup
  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(t);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }

  function upload(data) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 12], [2, 4, 24], [3, 4, 40]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 56, o); });
    return { vao, n: data.length / Models.STRIDE };
  }

  function init(wingImg) {
    gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    prog = { std: program(STD_VS, STD_FS), stdDepth: program(STD_VS, DEPTH_FS), dragon: program(DRAGON3D_VS, STD_FS), dragonDepth: program(DRAGON3D_VS, DEPTH_FS),
      sky: program(FULL_VS, SKY_FS), water: program(WATER_VS, WATER_FS), spark: program(SPARK_VS, SPARK_FS) };
    for (const k of ['unitBox', 'facade', 'ground', 'tank', 'tree', 'lamp', 'car', 'bus', 'person', 'heli', 'balloon', 'bridge', 'lattice', 'container', 'buoy', 'piling', 'ferry', 'tug', 'ring', 'tulip', 'dragonBody', 'dragonWings']) mesh[k] = upload(Models[k]());
    quadVao = gl.createVertexArray();

    wingTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, wingTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, wingImg); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);

    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 2048, 2048, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    shadow = { tex, fb };

    const W = 170, H = 190, v = [], idx = [];
    for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) v.push(i / W * 2 - 1, j / H * 2 - 1);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * (W + 1) + i; idx.push(k, k + 1, k + W + 1, k + 1, k + W + 2, k + W + 1); }
    waterVao = gl.createVertexArray(); gl.bindVertexArray(waterVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    waterVao.n = idx.length;
    sparkBuf = { vao: gl.createVertexArray(), b: gl.createBuffer() }; gl.bindVertexArray(sparkBuf.vao); gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf.b);
    for (const l of [0, 1]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, l * 16); }
    gl.bindVertexArray(null);
    addEventListener('keydown', e => key(e, 1)); addEventListener('keyup', e => key(e, 0));
  }

  // --- world: lists of instances, 12 floats each: x y z rotY, sx sy sz seed, r g b extra
  const inst = (list, x, y, z, rot, sx, sy, sz, seed, rgb = [1, 1, 1], extra = 0) => list.push([x, y, z, rot, sx, sy, sz, seed, ...rgb, extra]);
  const BRICK = [[.42, .20, .13], [.50, .28, .18], [.36, .30, .26], [.58, .52, .44], [.46, .42, .38], [.62, .56, .46], [.30, .24, .22], [.52, .38, .28]];
  const GLASS = [[.16, .24, .30], [.20, .28, .31], [.12, .18, .24], [.26, .30, .32]];
  const PAINT = [[.95, .66, .05], [.95, .66, .05], [.95, .66, .05], [.06, .06, .07], [.75, .76, .78], [.55, .56, .58], [.45, .06, .05], [.08, .14, .32], [.88, .88, .86]];
  const COAT = [[.65, .12, .10], [.10, .22, .48], [.85, .80, .70], [.12, .12, .14], [.80, .60, .12], [.15, .40, .28], [.55, .35, .55], [.45, .45, .48]];

  function buildWorld(c) {
    const r = Course.random(c.seed ^ 0x5bd1e995), pick = a => a[Math.floor(r() * a.length)];
    const fly = c.mode === 'fly', side = c.heading; // the city lies to this side, the Hudson to the other
    const L = { facade: [], unitBox: [], tank: [], tree: [], lamp: [], ground: [], tulip: [], car1: [], car2: [], bus1: [], person1: [], container: [] };
    const END = c.length + 720, start = -140;
    const y0 = fly ? 0 : 2.4, bank = fly ? -side * 150 : side * 44, ave = fly ? 0 : side * 72, half = fly ? 16 : 10;
    const road = [ave, half, half + 17, fly ? bank : bank];

    const tower = (x, z, w, d, h, style) => {
      const rgb = style ? pick(GLASS) : pick(BRICK), seed = r();
      inst(L.facade, x, y0, z, 0, w, h, d, seed, rgb, style);
      if (h > 46) { inst(L.facade, x, y0 + h, z, 0, w * .74, h * .28, d * .74, seed, rgb, style); if (r() < .4) inst(L.unitBox, x, y0 + h * 1.28, z, 0, .5, 12 + r() * 14, .5, 0, [.25, .25, .27]); }
      else if (r() < .55) inst(L.tank, x + (r() - .5) * w * .5, y0 + h, z + (r() - .5) * d * .5, 0, 1, 1, 1, 0);
      if (!style) for (let i = 0; i < 2; i++) inst(L.unitBox, x + (r() - .5) * w * .6, y0 + h * (h > 46 ? 1.28 : 1), z + (r() - .5) * d * .6, 0, 2 + r() * 3, 1.5 + r() * 1.5, 2 + r() * 3, 0, [.36, .36, .36]);
    };
    const rows = [], cityFrom = fly ? 33 : 96;
    for (let i = 0; i < 7; i++) rows.push(cityFrom + 13 + i * 29 + Math.floor(i / 2) * 15);
    for (let s = start; s < END; s += 80) {
      for (const sd of fly ? [1, -1] : [side]) rows.forEach((dx, i) => {
        if (fly && sd === -side && dx > 122) return;
        for (let k = 0; k < 3; k++) {
          const tall = i > 1 && r() < .35, h = (tall ? 55 + r() * 75 : (i === 0 ? 17 : 22) + r() * (i === 0 ? 32 : 40)) * (c.to === 'Hudson Yards' && s > c.length - 260 && r() < .5 ? 1.8 : 1);
          const x = fly ? sd * dx : sd * dx;
          tower(x, -(s + 20 + k * 20), 25.5, 19.4, h, (tall || h > 70) && r() < .6 ? 1 : 0);
        }
      });
      // street life
      const edge = fly ? [[1, half + 2.2], [-1, half + 2.2], [1, half + 13.5], [-1, half + 13.5]] : [[side, 50], [side, 56], [side, 84.5], [side, 60]];
      edge.forEach(([sd, x], e) => {
        for (let k = 0; k < 6; k++) if (r() < .85) inst(L.tree, sd * x, y0, -(s + 13 + k * 11 + r() * 2), r() * 6, .85 + r() * .5, .85 + r() * .5, .85 + r() * .5, r(), pick([[.18, .30, .09], [.25, .33, .10], [.40, .33, .10], [.15, .26, .10]]));
        if (e < 2) for (let k = 0; k < 3; k++) inst(L.lamp, sd * (x - 1.2), y0, -(s + 16 + k * 24), sd > 0 ? Math.PI : 0, 1, 1, 1, 0);
      });
      for (let k = 0; k < 6; k++) inst(L.car2, -230 + r() * 460, y0, -(s + (k % 2 ? 2.4 : -2.4)), k % 2 ? -Math.PI / 2 : Math.PI / 2, 1, 1, 1, r(), pick(PAINT), (k % 2 ? 1 : -1) * (7 + r() * 3));
    }
    // cross traffic must stay on land when there is water on the other side
    if (!fly) L.car2 = [];
    for (let lane = 0; lane < half / 2; lane++) {
      const x = ave - half + 2 + lane * 4, dir = x > ave ? -1 : 1, n = 22;
      for (let k = 0; k < n; k++) {
        const z = k * 640 / n + r() * 12, v = dir * (9 + (lane % 2) * 3);
        if (k % 9 === 4 && lane % 3 === 0) inst(L.bus1, x, y0, z, dir < 0 ? 0 : Math.PI, 1, 1, 1, r(), [1, 1, 1], v);
        else inst(L.car1, x, y0, z, dir < 0 ? 0 : Math.PI, 1, 1, 1, r(), pick(PAINT), v);
      }
    }
    for (let k = 0; k < 420; k++) {
      const sd = fly ? (r() < .5 ? 1 : -1) : side, x = fly ? sd * (half + 3.5 + r() * 12) : side * (46 + r() * 13), dir = r() < .5 ? -1 : 1, z = 1.15 + r() * .2;
      inst(L.person1, x, y0, r() * 640, dir < 0 ? 0 : Math.PI, z, z, z, r(), pick(COAT), dir * (1 + r() * .6));
    }
    // land, bulkhead and the far shore
    const landW = 1400, mid = -(c.length / 2), len = c.length + 2600;
    inst(L.ground, fly ? bank + side * landW / 2 : bank + side * landW / 2, y0, mid, 0, landW, 1, len, 0, [.8, .8, .8]);
    inst(L.unitBox, bank, y0 - 7, mid, 0, 1.6, 7.4, len, 0, [.34, .31, .28]);
    for (let s = -100; s < END; s += 7) if (Math.abs(s) % 2 === 0) inst(L.unitBox, bank, y0 + .4, -s, 0, .18, 1, .18, 0, [.12, .13, .14]);
    for (let s = start; s < END; s += 240) { // piers with sheds reaching into the river
      const px = bank - side * 24;
      if (!fly) { inst(L.unitBox, bank - side * 3, -.5, -(s + 120), 0, 6, 2.6, 26, 0, [.36, .28, .20]); continue; }
      inst(L.unitBox, px, -2.2, -(s + 100), 0, 48, 2, 20, 0, [.40, .32, .24]); inst(L.facade, px, -.2, -(s + 100), 0, 40, 8, 14, r(), pick(BRICK), 0);
    }
    const jersey = -side * (fly ? 760 : 560);
    inst(L.ground, jersey - side * 600, 1.5, mid, 0, 1200, 1, len, 0, [.5, .55, .5]);
    for (let s = -400; s < END + 300; s += 26) for (let k = 0; k < 2; k++) inst(L.facade, jersey - side * (14 + k * 45 + r() * 12), 1.5, -s, 0, 20 + r() * 6, (14 + r() * 30) * (r() < .16 ? 3.4 : 1), 20, r(), r() < .5 ? pick(BRICK) : pick(GLASS), r() < .4 ? 1 : 0);
    // the stop itself
    const e = -(c.length + 34);
    if (fly) { inst(L.unitBox, 0, 0, e, 0, 30, .5, 30, 0, [.7, .6, .4]); } else inst(L.unitBox, 0, -1, e - 22, 0, 70, 2.2, 26, 0, [.42, .33, .24]);
    if (c.to === 'Little Island') for (let k = 0; k < 26; k++) { const a = k * 2.4, d = 8 + k * 1.4; inst(L.tulip, Math.cos(a) * d, fly ? -6 + k % 5 : -5 + k % 4, e - 46 + Math.sin(a) * d * .7, 0, .9, .9, .9, r()); inst(L.tree, Math.cos(a) * d, fly ? 2 + k % 5 : 3 + k % 4, e - 46 + Math.sin(a) * d * .7, 0, .9, .8, .9, r(), [.20, .34, .10]); }
    if (c.to === 'High Line') { inst(L.unitBox, 0, 9, e - 44, 0, 260, 1.6, 11, 0, [.34, .24, .18]); for (let x = -120; x <= 120; x += 14) { inst(L.unitBox, x, 0, e - 44, 0, 1.2, 9, 1.2, 0, [.16, .17, .18]); inst(L.tree, x + 4, 10.4, e - 44, x, .7, .6, .7, r(), [.22, .34, .12]); } }
    if (c.to === 'Pier 60' || c.to === 'Pier 25') { inst(L.facade, 0, fly ? .4 : 1, e - 34, 0, 66, 11, 22, .4, [.62, .56, .46], 0); }
    if (c.to === 'Hudson Yards') for (let k = 0; k < 5; k++) inst(L.facade, side * (64 + k * 30), y0, e - 70 - (k % 2) * 40, 0, 27, 150 + k * 22, 27, r(), pick(GLASS), 1);
    if (c.to === 'Battery Park') for (let k = 0; k < 60; k++) inst(L.tree, -60 + r() * 120, 0, e - 30 - r() * 60, r() * 6, 1.2, 1.2, 1.2, r(), [.17, .30, .09]);

    // static lists are sorted along the route, so only the visible stretch is drawn
    const draws = [];
    const put = (name, meshName, mode, sorted, castShadow = true) => {
      const list = L[name]; if (!list.length) return;
      if (sorted) list.sort((a, b) => b[2] - a[2]);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list.flat()), gl.STATIC_DRAW);
      draws.push({ mesh: mesh[meshName], b, n: list.length, mode, zs: sorted ? list.map(i => -i[2]) : null, castShadow, name });
    };
    put('ground', 'ground', 0, false, false); put('facade', 'facade', 0, true); put('unitBox', 'unitBox', 0, true); put('tank', 'tank', 0, true); put('tree', 'tree', 0, true);
    put('lamp', 'lamp', 0, true, false); put('tulip', 'tulip', 0, true); put('car1', 'car', 1, false); put('bus1', 'bus', 1, false); put('person1', 'person', 1, false); put('car2', 'car', 2, true);
    return { draws, road, y0, bank, dyn: gl.createBuffer(), sun: norm(fly ? [-side * .42, .60, -.62] : [-side * .50, .46, -.70]) };
  }

  // Obstacles are few and move, so their instances are rebuilt each frame.
  function obstacleLists(c, run) {
    const D = {}, put = (k, ...a) => inst(D[k] ||= [], ...a), wob = (o, a, f) => Math.sin(run.t * f + o.s) * a;
    for (const o of c.obstacles) {
      if (o.s < run.s - 60 || o.s > run.s + 560) continue;
      const x = o.x + Course.offset(o, run.t), z = -o.s, dir = o.swing ? Math.sign(Math.cos(o.swing.w * run.t + o.swing.ph)) : 1;
      if (o.kind === 'bridge') { put('bridge', 0, o.y, z, 0, 72, 7.6, 7.6, 0); }
      if (o.kind === 'crane') {
        const [boom, load] = o.parts;
        put('lattice', boom.dx, o.y, z, 0, boom.hx * 2, 2.4, 2.4, 0, [.95, .62, .06]); put('lattice', o.side * 36, o.y / 2 + 4, z, 0, 3, o.y + 14, 3, 0, [.95, .62, .06]); put('lattice', o.side * 46, o.y, z, 0, 20, 2, 2, 0, [.95, .62, .06]);
        put('unitBox', o.side * 33, o.y - 4, z + 1.5, 0, 3, 3, 3, 0, [.85, .85, .82]); put('unitBox', load.dx, o.y - 10, z, 0, .25, 9.5, .25, 0, [.08, .08, .08]); put('container', load.dx, o.y - 16.2, z, 0, 6.6, 6.4, 6.6, 0, [.62, .20, .12]);
      }
      if (o.kind === 'heli') put('heli', x, o.y + wob(o, .5, 2), z, -dir * .9, 1.15, 1.15, 1.15, 0);
      if (o.kind === 'balloons') o.parts.forEach((p, i) => put('balloon', p.dx, o.y + p.dy, z - p.ds, i, 1.05, 1.05, 1.05, 0, [[.80, .12, .08], [.10, .25, .62], [.85, .50, .06]][i]));
      if (o.kind === 'buoys') o.parts.forEach((p, i) => put('buoy', p.dx, wob(o, .2, 1.6) - .1, z - p.ds, 0, 1.15, 1.25, 1.15, 0));
      if (o.kind === 'pilings') o.parts.forEach((p, i) => put('piling', p.dx, 0, z - p.ds, i * 2, 1.5, 1.15, 1.5, 0));
      if (o.kind === 'barge') {
        const y = wob(o, .12, 1); put('unitBox', x, y - 1.2, z, 0, 14, 3, 33, 0, [.20, .12, .10]);
        for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) for (let h = 0; h < 1 + (i + k) % 2; h++) put('container', x - 3 + k * 6, y + 1.8 + h * 2.6, z - 12 + i * 8, 0, 5, 2.5, 7, 0, [[.55, .14, .09], [.10, .26, .42], [.72, .48, .10], [.16, .36, .20]][(i + k * 2 + h) % 4]);
      }
      if (o.kind === 'ferry') put('ferry', x, wob(o, .15, 1.2), z, 0, 1, 1, 1, 0);
      if (o.kind === 'tug') { put('tug', x - 9, wob(o, .15, 1.5), z, dir > 0 ? 0 : Math.PI, 1, 1, 1, 0); put('unitBox', x + 9, wob(o, .1, 1.3) - .8, z - 4, 0, 10, 2.2, 6, 0, [.28, .20, .14]); put('container', x + 9, 1.3, z - 4, 0, 6, 2.6, 4.4, 0, [.55, .30, .10]); }
    }
    const e = -(c.length + 2), p = 1 + Math.sin(run.t * 3) * .03, y = c.mode === 'fly' ? 26 : 6;
    put('ring', 0, y, e, 0, 13 * p, 13 * p, 13, 0); put('ring', 0, y, e - 8, 0, 10 * p, 10 * p, 10, 0);
    return D;
  }

  // --- input
  const keys = {}, drag = { on: false, x: 0, y: 0 };
  const NAMES = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r', ArrowUp: 'u', w: 'u', W: 'u', ArrowDown: 'd', s: 'd', S: 'd' };
  function key(e, v) { const k = NAMES[e.key]; if (!leg || !k) return; keys[k] = v; e.preventDefault(); }
  function point(e) {
    const b = canvas.getBoundingClientRect();
    drag.on = e.type !== 'pointerup' && e.type !== 'pointercancel' && e.buttons > 0;
    drag.x = Math.max(-1, Math.min(1, ((e.clientX - b.left) / b.width - .5) * 3.2)); drag.y = Math.max(-1, Math.min(1, (.55 - (e.clientY - b.top) / b.height) * 3.2));
  }
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) canvas.addEventListener(t, point);
  addEventListener('blur', () => { for (const k in keys) keys[k] = 0; drag.on = false; });
  const input = () => drag.on ? { x: drag.x, y: drag.y } : { x: (keys.r || 0) - (keys.l || 0), y: (keys.u || 0) - (keys.d || 0) };

  // --- particles
  function spray(n, x, y, z, v, up, life, size, c) {
    const R = Math.random;
    while (n--) leg.sparks.push({ x: x + (R() - .5) * .8, y: y + R() * .2, z: z + (R() - .5) * .8, vx: v[0] + (R() - .5) * 3, vy: up * (.4 + R()), vz: v[2] + (R() - .5) * 3, g: 9.8, life: life * (.5 + R()), size: size * (.5 + R()), c });
    if (leg.sparks.length > 1600) leg.sparks.splice(0, leg.sparks.length - 1600);
  }

  // --- one leg
  function start({ from, to, mode, seed, onArrive, onCrash }) {
    const course = Course.build(from, to, mode, seed ?? Math.floor(Math.random() * 1e9));
    const run = Course.begin(course, 3);
    leg = { course, run, world: buildWorld(course), sparks: [], trail: [], lastTrail: 0, stroke: 0, cam: null, roll: 0, pitch: 0, yaw: 0, beat: 0, shake: 0, hurt: 0, flash: 0, end: 0, onArrive, onCrash, last: performance.now() };
    for (const k in keys) keys[k] = 0;
    drag.on = false;
    root.hidden = false;
    root.className = mode;
    el('legName').textContent = `${mode === 'fly' ? 'Fly' : 'Swim'} to ${to}${course.storm ? ' through the storm' : ''}`;
    el('legHelp').textContent = mode === 'fly' ? `Arrow keys or WASD to steer, climb and dive. Or press and drag.${course.storm ? ' Gusts will push you sideways.' : ''}` : 'Left and right to steer, up to swim faster, down to slow. Or press and drag.';
    el('flash').className = '';
    requestAnimationFrame(frame);
  }

  function stop() {
    if (!leg) return;
    for (const d of leg.world.draws) gl.deleteBuffer(d.b);
    gl.deleteBuffer(leg.world.dyn);
    leg = null;
    root.hidden = true;
  }

  function frame(now) {
    if (!leg) return;
    const raw = (now - leg.last) / 1000, dt = Math.max(0, Math.min(.05, raw)); leg.last = now;
    // lower the resolution when the machine cannot keep up
    slow = leg.run.t < 2 ? 0 : slow * .97 + (raw > .024 ? .03 : 0);
    if (slow > .6 && scale > .5) { scale -= .15; slow = 0; }
    update(dt);
    if (!leg) return;
    draw();
    hud();
    requestAnimationFrame(frame);
  }

  function update(dt) {
    const { course, run } = leg, fly = course.mode === 'fly', i = input();
    const wasSafe = run.safe;
    for (let n = 0; n < 2; n++) {
      Course.step(course, run, i, dt / 2);
      if (run.hit) {
        leg.shake = calm ? 0 : 1; leg.hurt = 1;
        el('flash').className = ''; void el('flash').offsetWidth; el('flash').className = 'hit';
        spray(120, run.x, run.y + 1, -run.s - 4, [0, 0, 6], 9, .9, .22, fly ? [1, .7, .3, 1] : [.9, .95, .95, .9]);
        run.hit = null;
      }
    }
    const k = (v, to, r) => v + (to - v) * (1 - Math.exp(-r * dt));
    const turn = run.vx / 27;
    leg.roll = k(leg.roll, -turn * (fly ? .75 : .30), 6); leg.yaw = k(leg.yaw, -turn * .38, 6); leg.pitch = k(leg.pitch, fly ? run.vy / 22 * .38 : .02 + Math.sin(run.t * 2) * .02, 5);
    leg.beat += dt * (fly ? 5.2 + Math.max(0, run.vy) * .25 : 3.4);
    leg.shake *= Math.exp(-4 * dt); leg.hurt *= Math.exp(-2.2 * dt);
    if (!fly) {
      const z = -run.s;
      if (run.t - leg.lastTrail > .15) { leg.lastTrail = run.t; leg.trail.unshift([run.x, z + 2, run.t]); if (leg.trail.length > 22) leg.trail.pop(); }
      // bow wave, and a splash from each paddling stroke
      const sp = run.speed / 24; for (const s of [-1, 1]) spray(4, run.x + s * 1.0, .15, z - 3.2, [s * 4.5 * sp, 0, -run.speed * .6], 2.4 * sp, .5, .11, [.86, .92, .94, .6]);
      leg.stroke += dt * 5.5;
      for (const s of [-1, 1]) if (Math.sin(leg.stroke + s * 1.57) > .55) spray(9, run.x + s * 2.1, .1, z + (Math.random() - .3) * 3, [s * 2.4, 0, -run.speed * .4], 4.4, .6, .12, [.90, .95, .96, .7]);
      spray(2, run.x + Math.sin(run.t * 2.6 - 4) * 1.2, .05, z + 8, [0, 0, -run.speed * .4], 1.6, .45, .10, [.9, .95, .96, .5]);
    }
    if (course.storm) {
      // lightning every few seconds, and rain falling past the camera
      const p = (run.t + 1.3) % 5.2; leg.flash = calm ? 0 : p < .08 ? 1 : p < .16 ? .2 : p < .24 ? .75 : Math.max(0, .75 - (p - .24) * 4);
      const R = Math.random;
      for (let n = 0; n < 34; n++) leg.sparks.push({ x: run.x + (R() - .5) * 70, y: run.y + 4 + R() * 30, z: -run.s - R() * 70 + 12, vx: -Course.wind(course, run.t) * .6, vy: -38, vz: run.speed * .2, g: 0, life: .9, size: .07, c: [.55, .60, .68, .45] });
    }
    for (const s of leg.sparks) { s.life -= dt; s.vy -= s.g * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; }
    leg.sparks = leg.sparks.filter(s => s.life > 0 && s.y > -.6);
    if (run.status !== 'moving') {
      if (!leg.end) el('flash').className = run.status === 'arrived' ? 'arrive' : 'crash';
      leg.end += dt;
      run.s += run.speed * dt * (run.status === 'arrived' ? .8 : .2);
      if (run.status === 'crashed' && fly) run.y = Math.max(2, run.y - leg.end * 14 * dt);
      if (leg.end > 1.1) { const done = run.status === 'arrived' ? leg.onArrive : leg.onCrash; stop(); done(); }
    }
  }

  // --- drawing
  function drawInstances(p, d, zFrom, zTo) {
    let a = 0, n = d.n;
    if (d.zs) {
      const find = v => { let lo = 0, hi = d.zs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (d.zs[m] < v) lo = m + 1; else hi = m; } return lo; };
      a = find(zFrom); n = find(zTo) - a;
    }
    if (n <= 0) return;
    gl.bindVertexArray(d.mesh.vao); gl.bindBuffer(gl.ARRAY_BUFFER, d.b);
    for (let l = 0; l < 3; l++) { gl.enableVertexAttribArray(4 + l); gl.vertexAttribPointer(4 + l, 4, gl.FLOAT, false, 48, a * 48 + l * 16); gl.vertexAttribDivisor(4 + l, 1); }
    gl.uniform1i(p.u.uMode, d.mode);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, d.mesh.n, n);
  }

  function drawScene(std, drg, vp, cam, near, far, shadowPass, dyn) {
    const { course, run, world } = leg, fly = course.mode === 'fly';
    gl.useProgram(std.p); common(std, vp, cam);
    for (const d of world.draws) if (!shadowPass || d.castShadow) drawInstances(std, d, near, d.name === 'person1' || d.name === 'tree' ? Math.min(far, run.s + 420) : far);
    for (const name in dyn) {
      gl.bindBuffer(gl.ARRAY_BUFFER, world.dyn); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dyn[name].flat()), gl.DYNAMIC_DRAW);
      drawInstances(std, { mesh: mesh[name], b: world.dyn, n: dyn[name].length, mode: 0 });
    }
    gl.useProgram(drg.p); common(drg, vp, cam);
    const bob = fly ? -Math.sin(leg.beat) * .35 : Math.sin(run.t * 2.2) * .16 + .12;
    gl.uniformMatrix4fv(drg.u.uModel, false, model(run.x, run.y + bob, -run.s, leg.yaw, leg.pitch, leg.roll));
    gl.uniform1f(drg.u.uBeat, leg.beat); gl.uniform1f(drg.u.uFlap, fly ? .55 + Math.max(0, run.vy) * .012 : .3); gl.uniform1f(drg.u.uFold, fly ? 0 : 1); gl.uniform1f(drg.u.uPaddle, fly ? 0 : 1);
    if (drg.u.uHurt) gl.uniform1f(drg.u.uHurt, run.safe > 0 && Math.sin(run.t * 26) > 0 ? .35 : leg.hurt * .4);
    for (const m of ['dragonBody', 'dragonWings']) { gl.bindVertexArray(mesh[m].vao); for (let l = 4; l < 7; l++) gl.disableVertexAttribArray(l); gl.drawArrays(gl.TRIANGLES, 0, mesh[m].n); }
  }

  function common({ u }, vp, cam) {
    const { world, run } = leg;
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uCam, cam); gl.uniform1f(u.uT, run.t + leg.end);
    if (u.uSun) gl.uniform3fv(u.uSun, world.sun);
    if (u.uShadowVP) gl.uniformMatrix4fv(u.uShadowVP, false, leg.shadowVP);
    if (u.uShadow) gl.uniform1i(u.uShadow, 1);
    if (u.uWing) gl.uniform1i(u.uWing, 0);
    if (u.uRoad) gl.uniform4fv(u.uRoad, world.road);
    if (u.uHurt) gl.uniform1f(u.uHurt, 0);
    if (u.uStorm) gl.uniform1f(u.uStorm, leg.course.storm ? 1 : 0);
    if (u.uFlash) gl.uniform1f(u.uFlash, leg.flash);
  }

  function draw() {
    const { course, run, world } = leg, fly = course.mode === 'fly';
    const dpr = Math.min(1.5, devicePixelRatio) * scale, w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const asp = w / h, tan = asp < 1 ? .85 : .62, z = -run.s, back = fly ? 21 : 19;
    const eye = [run.x * .80, run.y + (fly ? 6.2 : 7.6), z + back], at = [run.x * .92, run.y + (fly ? 1.0 : 1.2), z - 26];
    if (!leg.cam) leg.cam = eye; else leg.cam = leg.cam.map((v, i) => i === 2 ? eye[2] : v + (eye[i] - v) * .12);
    const cam = leg.cam.map((v, i) => v + (i < 2 ? Math.sin(run.t * 47 + i * 9) * leg.shake * .6 : 0));
    const vw = view(cam, at, calm ? 0 : leg.roll * -.16), vp = mul(perspective(tan, asp, .5, 2600), vw.m);

    // shadow map around the dragon
    const c = [run.x * .5, 10, z - 62], lv = view(c.map((v, i) => v + world.sun[i] * 260), c);
    leg.shadowVP = mul(ortho(120, 10, 520), lv.m);
    const dyn = obstacleLists(course, run);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, wingTex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fb); gl.viewport(0, 0, 2048, 2048); gl.clear(gl.DEPTH_BUFFER_BIT);
    drawScene(prog.stdDepth, prog.dragonDepth, leg.shadowVP, cam, run.s - 70, run.s + 190, true, dyn);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shadow.tex); gl.activeTexture(gl.TEXTURE0);
    gl.disable(gl.DEPTH_TEST); gl.useProgram(prog.sky.p); common(prog.sky, vp, cam);
    gl.uniform2f(prog.sky.u.uRes, w, h); gl.uniform3fv(prog.sky.u.uF, vw.f); gl.uniform3fv(prog.sky.u.uR, vw.r); gl.uniform3fv(prog.sky.u.uU, vw.u); gl.uniform1f(prog.sky.u.uTan, tan);
    gl.bindVertexArray(quadVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    drawScene(prog.std, prog.dragon, vp, cam, run.s - 40, run.s + 720, false, dyn);

    const p = prog.water; gl.useProgram(p.p); common(p, vp, cam);
    gl.uniform3f(p.u.uMid, fly ? 0 : run.x, 0, z - (fly ? 0 : 2)); gl.uniform1f(p.u.uLevel, fly ? -2 : 0);
    const trail = leg.trail.flatMap(t => [t[0], t[1], run.t - t[2], Math.min(1, (run.t - t[2]) * 6)]);
    gl.uniform1i(p.u.uN, leg.trail.length); if (trail.length) gl.uniform4fv(p.u.uTrail, trail);
    gl.uniform4f(p.u.uBody, run.x, z, fly ? 0 : 1, world.bank);
    gl.bindVertexArray(waterVao); gl.drawElements(gl.TRIANGLES, waterVao.n, gl.UNSIGNED_INT, 0);

    if (leg.sparks.length) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      const buf = new Float32Array(leg.sparks.flatMap(s => [s.x, s.y, s.z, s.size, s.c[0], s.c[1], s.c[2], s.c[3] * Math.min(1, s.life * 3)]));
      gl.useProgram(prog.spark.p); gl.uniformMatrix4fv(prog.spark.u.uVP, false, vp); gl.uniform1f(prog.spark.u.uPx, h / tan);
      gl.bindVertexArray(sparkBuf.vao); gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf.b); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW); gl.drawArrays(gl.POINTS, 0, leg.sparks.length);
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
  }

  function hud() {
    const { course, run } = leg, f = Math.min(1, run.s / course.length);
    el('legBar').style.width = `${f * 100}%`;
    el('legLeft').textContent = `${Math.max(0, Math.round(course.length - run.s))} m`;
    el('legHealth').textContent = '♥'.repeat(Math.max(0, run.health)) + '♡'.repeat(3 - Math.max(0, run.health));
    el('legHealth').setAttribute('aria-label', `${run.health} hits left`);
    const [x0, y0] = STOPS[course.from], [x1, y1] = STOPS[course.to];
    el('miniDot').setAttribute('cx', x0 + (x1 - x0) * f); el('miniDot').setAttribute('cy', y0 + (y1 - y0) * f);
    el('legHelp').style.opacity = run.t > 7 ? 0 : 1;
  }

  const api = { start, stop, ready: false, get leg() { return leg; } };
  const img = new Image();
  img.onload = () => { try { init(img); api.ready = true; } catch (e) { console.warn('3D travel off:', e.message); } };
  img.src = WING_SRC;
  return api;
})();
