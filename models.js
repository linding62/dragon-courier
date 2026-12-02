// Procedural 3D models. A vertex is: position(3) normal(3) colour(3) material(1) aux(1) local(3).
// Materials: 0 plain, 1 facade, 2 foliage, 3 light, 4 glossy, 5 lattice, 6 ground, 10 dragon skin, 11 dragon wing.
const Models = (() => {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

  class Mesh {
    constructor() { this.v = []; }
    vert(p, n, c, mat, aux, loc) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], mat, aux, loc[0], loc[1], loc[2]); }
    tri(a, b, c, col, mat = 0, aux = 0, n = null) {
      const f = n ? null : unit(cross(sub(b, a), sub(c, a)));
      [a, b, c].forEach((p, i) => this.vert(p, n ? n[i] : f, col, mat, aux, p));
    }
    quad(a, b, c, d, col, mat, aux, n) {
      this.tri(a, b, c, col, mat, aux, n && [n[0], n[1], n[2]]);
      this.tri(a, c, d, col, mat, aux, n && [n[0], n[2], n[3]]);
    }
    // A box given its centre, size and how much its top is narrowed.
    box(c, s, col, mat = 0, aux = 0, taper = 1) {
      const [x, y, z] = c, [a, b, d] = [s[0] / 2, s[1] / 2, s[2] / 2], t = taper;
      const p = [[-a, -b, d], [a, -b, d], [a * t, b, d * t], [-a * t, b, d * t], [-a, -b, -d], [a, -b, -d], [a * t, b, -d * t], [-a * t, b, -d * t]].map(q => [q[0] + x, q[1] + y, q[2] + z]);
      for (const f of [[0, 1, 2, 3], [5, 4, 7, 6], [1, 5, 6, 2], [4, 0, 3, 7], [3, 2, 6, 7], [4, 5, 1, 0]]) this.quad(...f.map(i => p[i]), col, mat, aux);
      return this;
    }
    // A tube through [x, y, z, radiusX, radiusY] stations, smooth shaded.
    tube(st, seg, col, mat = 0, aux = 0) {
      const rings = st.map((q, i) => {
        const t = unit(sub(st[Math.min(i + 1, st.length - 1)], st[Math.max(i - 1, 0)]));
        let u = Math.abs(t[1]) > .9 ? [1, 0, 0] : unit(cross([0, 1, 0], t)); const w = unit(cross(t, u)); u = unit(cross(w, t));
        return Array.from({ length: seg + 1 }, (_, k) => {
          const a = k / seg * Math.PI * 2, cu = Math.cos(a), cw = Math.sin(a), rx = q[3], ry = q[4] ?? q[3];
          return { p: add(add(q, u, cu * rx), w, cw * ry), n: unit(add(add([0, 0, 0], u, cu / Math.max(rx, .02)), w, cw / Math.max(ry, .02))) };
        });
      });
      for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < seg; k++) {
        const [a, b, c, d] = [rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]];
        this.quad(a.p, b.p, c.p, d.p, col, mat, aux, [a.n, b.n, c.n, d.n]);
      }
      return this;
    }
    ball(c, r, col, mat = 0, aux = 0, lat = 7, lon = 10, rough = 0) {
      const at = (i, k) => {
        const a = i / lat * Math.PI, b = (k % lon) / lon * Math.PI * 2;
        const n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
        const j = 1 + rough * (Math.sin(n[0] * 9 + c[0] * 5) * Math.sin(n[1] * 8 + c[1] * 3) * Math.sin(n[2] * 9 + c[2]));
        return { p: [c[0] + n[0] * r[0] * j, c[1] + n[1] * r[1] * j, c[2] + n[2] * r[2] * j], n: unit([n[0] / r[0], n[1] / r[1], n[2] / r[2]]) };
      };
      for (let i = 0; i < lat; i++) for (let k = 0; k < lon; k++) {
        const [a, b, d, e] = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)];
        this.quad(a.p, b.p, d.p, e.p, col, mat, aux, [a.n, b.n, d.n, e.n]);
      }
      return this;
    }
    cyl(a, b, r0, r1, seg, col, mat = 0, aux = 0) { return this.tube([[...a, .001], [...a, r0], [...b, r1], [...b, .001]], seg, col, mat, aux); }
    cone(a, b, r, col, mat = 0, aux = 0) { return this.tube([[...a, r], [...b, .01]], 7, col, mat, aux); }
    get data() { return new Float32Array(this.v); }
  }

  function dragonBody() {
    const m = new Mesh(), green = [.22, .32, .17], dark = [.13, .18, .10], horn = [.58, .52, .40];
    const key = [[12, .25, .03, .03], [10, .12, .12, .12], [8, .02, .25, .26], [6, -.02, .42, .46], [4, 0, .70, .76], [2.4, .02, .98, 1.02], [.9, .04, 1.0, 1.06],
      [-.6, .10, 1.12, 1.22], [-1.9, .15, 1.14, 1.24], [-2.9, .36, .84, .94], [-3.7, .76, .60, .68], [-4.6, 1.26, .47, .54], [-5.4, 1.66, .42, .48],
      [-6.0, 1.88, .50, .52], [-6.6, 1.90, .58, .50], [-7.2, 1.80, .46, .38], [-7.9, 1.66, .33, .26], [-8.5, 1.58, .27, .20], [-8.8, 1.54, .10, .08]];
    const st = [];
    for (let i = 0; i + 1 < key.length; i++) for (let k = 0; k < 4; k++) {
      const t = k / 4, q = [key[Math.max(0, i - 1)], key[i], key[i + 1], key[Math.min(key.length - 1, i + 2)]];
      const f = j => .5 * (2 * q[1][j] + (q[2][j] - q[0][j]) * t + (2 * q[0][j] - 5 * q[1][j] + 4 * q[2][j] - q[3][j]) * t * t + (3 * q[1][j] - q[0][j] - 3 * q[2][j] + q[3][j]) * t ** 3);
      st.push([0, f(1), f(0), Math.max(.02, f(2)), Math.max(.02, f(3))]);
    }
    m.tube(st, 18, green, 10);
    const radiusAt = z => { let b = st[0]; for (const q of st) if (Math.abs(q[2] - z) < Math.abs(b[2] - z)) b = q; return b; };
    for (let z = -5.6; z < 11; z += .62) { // dorsal spikes
      const q = radiusAt(z), top = q[1] + q[4], h = .18 + .42 * Math.min(1, q[4]);
      m.cone([0, top - .08, z], [0, top + h, z + h * 1.1], .13 + .12 * q[4], dark, 10);
    }
    for (const s of [-1, 1]) {
      m.tube([[s * .34, 2.25, -6.3, .17], [s * .50, 2.55, -5.6, .13], [s * .66, 2.72, -4.9, .07], [s * .72, 2.95, -4.4, .01]], 8, horn);
      m.cone([s * .52, 1.95, -6.3], [s * .98, 2.12, -5.4], .12, horn); m.cone([s * .52, 1.72, -6.4], [s * .95, 1.66, -5.6], .10, horn); m.cone([s * .46, 1.55, -6.7], [s * .80, 1.36, -6.1], .08, horn);
      m.ball([s * .47, 2.02, -6.95], [.10, .10, .13], [1, .72, .2], 3);
      m.ball([s * .13, 1.72, -8.55], [.05, .04, .05], [.03, .03, .03]);
      m.tube([[s * .45, 2.2, -6.5, .10], [s * .47, 2.22, -7.0, .10], [s * .34, 2.0, -7.5, .05]], 7, dark, 10);
      // hind and fore legs, trailing in flight; aux 2 paddles them
      m.tube([[s * .75, -.25, 1.7, .55], [s * 1.05, -.9, 2.1, .46], [s * 1.15, -1.25, 2.9, .30], [s * 1.10, -1.35, 3.9, .18], [s * 1.10, -1.45, 4.5, .20], [s * 1.10, -1.5, 5.0, .08]], 10, green, 10, 2 * s);
      m.tube([[s * .80, -.3, -1.7, .46], [s * 1.12, -.95, -1.5, .34], [s * 1.18, -1.25, -.8, .22], [s * 1.12, -1.35, 0, .15], [s * 1.1, -1.42, .4, .17], [s * 1.1, -1.5, .8, .07]], 10, green, 10, 2 * s);
      for (const k of [-1, 0, 1]) { m.cone([s * 1.1 + k * .1, -1.5, 4.9], [s * 1.1 + k * .17, -1.66, 5.4], .05, horn, 0, 2 * s); m.cone([s * 1.1 + k * .09, -1.47, .7], [s * 1.1 + k * .15, -1.6, 1.15], .045, horn, 0, 2 * s); }
      // wing arm: shoulder, elbow, wrist, tip (aux 1 bends with the wing)
      const W = wingPoint, arm = [[605, 400], [560, 365], [498, 320], [488, 200], [478, 95], [430, 68], [300, 42], [150, 22], [48, 12]].map(([x, y]) => W(x, y, s));
      m.tube(arm.map((p, i) => [...p, [.5, .40, .30, .22, .20, .15, .11, .08, .02][i]]), 8, [.40, .36, .24], 10, s);
      m.cone(W(478, 95, s), add(W(490, 60, s), [0, .25, -.5]), .14, horn, 0, s);
    }
    // harness, parcels and the burger they carry
    const strap = [.26, .15, .08], crate = [.50, .36, .20];
    for (const [z, k] of [[-.2, 1.04], [-1.5, 1.04], [1.3, 1.04]]) { const q = radiusAt(z); m.tube([[0, q[1], z - .16, q[3] * k, q[4] * k], [0, q[1], z + .16, q[3] * k, q[4] * k]], 18, strap); }
    for (const s of [-1, 1]) { m.box([s * 1.38, .12, .1], [.85, .85, 1.05], crate); m.box([s * 1.38, .12, .1], [.89, .89, .14], strap); m.box([s * 1.38, .12, .1], [.89, .14, 1.09], strap); m.box([s * 1.3, .25, 1.35], [.7, .7, .8], crate); }
    const y = 1.12, z = .75;
    m.box([0, y, z], [1.9, .16, 2.0], crate).box([0, y, z], [1.94, .18, .16], strap);
    m.cyl([0, y + .08, z], [0, y + .34, z], .78, .86, 20, [.80, .48, .18]);
    m.cyl([0, y + .34, z], [0, y + .56, z], .90, .90, 20, [.24, .11, .05]);
    m.box([0, y + .59, z], [1.45, .06, 1.45], [1, .70, .10]);
    m.cyl([0, y + .62, z], [0, y + .70, z], .95, .92, 16, [.30, .62, .16]);
    m.ball([0, y + .70, z], [.88, .55, .88], [.86, .54, .20], 0, 0, 8, 18);
    for (let i = 0; i < 14; i++) { const a = i * 2.4, r = .18 + .045 * i; m.ball([Math.cos(a) * r, y + .70 + .55 * Math.sqrt(1 - (r / .88) ** 2), z + Math.sin(a) * r], [.05, .035, .05], [.97, .88, .66], 0, 0, 4, 5); }
    return m.data;
  }

  // Sprite pixel of the wing -> 3D point on the spread wing. side is -1 left, 1 right.
  function wingPoint(px, py, side) {
    const up = 400 - py, left = 605 - px, a = .62, k = .0152;
    return [side * (.75 + (up * Math.cos(a) + left * Math.sin(a)) * k), .72, -1.7 + (left * Math.cos(a) - up * Math.sin(a)) * k];
  }
  function dragonWings() {
    const m = new Mesh(), N = 22;
    for (const s of [-1, 1]) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => ({ p: wingPoint(30 + a / N * 600, 10 + b / N * 520, s), uv: [a / N, b / N, 0] }));
      for (const t of [[0, 1, 2], [0, 2, 3]]) for (const q of t) m.vert(c[q].p, [0, 1, 0], [1, 1, 1], 11, s, c[q].uv);
    }
    return m.data;
  }

  const make = f => { const m = new Mesh(); f(m); return m.data; };
  return {
    STRIDE: 14, dragonBody, dragonWings,
    unitBox: () => make(m => m.box([0, .5, 0], [1, 1, 1], [1, 1, 1], 0)),
    facade: () => make(m => m.box([0, .5, 0], [1, 1, 1], [1, 1, 1], 1)),
    ground: () => make(m => m.quad([-.5, 0, .5], [.5, 0, .5], [.5, 0, -.5], [-.5, 0, -.5], [1, 1, 1], 6)),
    tank: () => make(m => { for (const x of [-1, 1]) for (const z of [-1, 1]) m.box([x, 1, z], [.2, 2, .2], [.2, .17, .15]); m.cyl([0, 2, 0], [0, 4.6, 0], 1.7, 1.6, 12, [.34, .22, .14]); m.cone([0, 4.6, 0], [0, 6, 0], 1.8, [.20, .17, .16]); }),
    tree: () => make(m => { m.cyl([0, 0, 0], [0, 2.6, 0], .22, .14, 6, [.22, .15, .10]);
      for (const [x, y, z, r] of [[0, 4.2, 0, 1.7], [.9, 3.6, .4, 1.2], [-.8, 3.7, .5, 1.25], [.1, 3.5, -1, 1.2], [.2, 5.1, .1, 1.1]]) m.ball([x, y, z], [r, r * .9, r], [1, 1, 1], 2, 0, 6, 8, .25); }),
    lamp: () => make(m => { m.cyl([0, 0, 0], [0, 7, 0], .10, .07, 6, [.10, .11, .12]); m.box([.6, 7, 0], [1.3, .1, .12], [.10, .11, .12]); m.box([1.1, 6.9, 0], [.6, .12, .3], [1, .80, .5], 3); }),
    car: () => make(m => { const g = [.05, .07, .09];
      m.box([0, .62, 0], [1.9, .62, 4.5], [1, 1, 1], 4); m.box([0, 1.18, .25], [1.65, .58, 2.4], g, 4, 0, .80); m.box([0, 1.49, .25], [1.3, .06, 1.85], [1, 1, 1], 4);
      for (const x of [-.85, .85]) for (const z of [-1.4, 1.4]) m.tube([[x - .12, .36, z, .01], [x - .12, .36, z, .36], [x + .12, .36, z, .36], [x + .12, .36, z, .01]], 9, [.03, .03, .03]);
      for (const x of [-.65, .65]) { m.box([x, .68, -2.26], [.4, .18, .06], [1.4, 1.25, .95], 3); m.box([x, .72, 2.26], [.42, .16, .06], [1.4, .08, .05], 3); } }),
    bus: () => make(m => { m.box([0, 1.75, 0], [2.6, 2.7, 11.5], [.86, .88, .9], 4); m.box([0, 2.15, 0], [2.64, .95, 10.6], [.05, .07, .1], 4); m.box([0, 1.0, 0], [2.65, .35, 11.5], [.1, .25, .6]);
      for (const x of [-1.15, 1.15]) for (const z of [-3.8, 3.6]) m.box([x, .45, z], [.35, .9, .9], [.03, .03, .03]); for (const x of [-.9, .9]) { m.box([x, .9, -5.78], [.45, .25, .06], [1.4, 1.25, .95], 3); m.box([x, .9, 5.78], [.4, .3, .06], [1.4, .08, .05], 3); } }),
    person: () => make(m => { const skin = [.62, .44, .33];
      m.box([0, 1.12, 0], [.46, .62, .26], [1, 1, 1], 0, 0, 1.1).ball([0, 1.62, 0], [.14, .17, .15], skin, 0, 0, 5, 7).ball([0, 1.69, .02], [.15, .13, .16], [.12, .08, .06], 0, 0, 5, 7);
      for (const s of [-1, 1]) { m.box([s * .12, .42, 0], [.18, .84, .2], [.12, .14, .22], 0, s * 3); m.box([s * .31, 1.08, 0], [.12, .62, .14], [1, 1, 1], 0, -s * 3); } }),
    heli: () => make(m => { const r = [.75, .12, .10], d = [.10, .11, .13];
      m.ball([0, 0, -.6], [1.5, 1.5, 2.9], r, 4, 0, 10, 14); m.ball([0, .15, -1.8], [1.32, 1.15, 1.9], [.06, .10, .14], 4, 0, 8, 12); m.tube([[0, .3, 1.5, .75], [0, .55, 4, .35], [0, .8, 6.4, .2]], 9, r, 4); m.box([0, 1.5, 6.3], [.12, 1.7, .9], r); m.box([0, .7, 5.8], [2, .1, .6], r);
      m.cyl([0, 1.3, -.2], [0, 2.0, -.2], .25, .15, 8, d); for (const s of [-1, 1]) { m.tube([[s * 1.1, -1.75, -2.6, .09], [s * 1.1, -1.85, -2, .09], [s * 1.1, -1.85, 1.6, .09]], 6, d); m.box([s * .95, -1.4, -1.2], [.1, .8, .1], d); m.box([s * .95, -1.4, .6], [.1, .8, .1], d); }
      for (const a of [0, 1, 2, 3]) { const c = Math.cos(a * Math.PI / 2), s = Math.sin(a * Math.PI / 2); m.quad([0, 2, 0], [c * 5.2 + s * .2, 2, s * 5.2 - c * .2], [c * 5.2 - s * .2, 2, s * 5.2 + c * .2], [0, 2, 0], d, 0, 9); m.quad([0, 2.01, 0], [c * 5.2 - s * .2, 2.01, s * 5.2 + c * .2], [c * 5.2 + s * .2, 2.01, s * 5.2 - c * .2], [0, 2.01, 0], d, 0, 9); }
      m.ball([0, -1.4, -1], [.15, .15, .15], [1.5, .1, .1], 3); }),
    balloon: () => make(m => { const st = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI; st.push([0, 2.5 - Math.cos(a) * 6.4 * (a < 1 ? 1.05 : 1), 0, Math.max(.05, Math.sin(a) * 6.2 * (a < 1.2 ? .75 + .2 * a : 1))]); }
      m.tube(st, 24, [1, 1, 1], 12); m.box([0, -6.3, 0], [2, 1.5, 2], [.42, .27, .14]); for (const x of [-.9, .9]) for (const z of [-.9, .9]) m.box([x, -4.9, z], [.06, 2, .06], [.2, .18, .15]); m.ball([0, -4.4, 0], [.25, .5, .25], [2, 1.1, .3], 3); }),
    bridge: () => make(m => { m.box([0, 0, 0], [1, 1, 1], [1, 1, 1], 13); }),
    lattice: () => make(m => m.box([0, 0, 0], [1, 1, 1], [1, 1, 1], 5)),
    container: () => make(m => m.box([0, .5, 0], [1, 1, 1], [1, 1, 1], 14)),
    buoy: () => make(m => { m.cyl([0, -.8, 0], [0, .5, 0], 1.25, 1.25, 14, [.75, .10, .06], 4); m.tube([[0, .5, 0, 1.0], [0, 3.2, 0, .32]], 10, [.82, .14, .07], 4); m.tube([[0, 1.5, 0, .78], [0, 2.2, 0, .6]], 10, [.93, .93, .9]); m.ball([0, 3.5, 0], [.32, .32, .32], [2, .5, .2], 3); }),
    piling: () => make(m => { for (const [x, z, h] of [[0, 0, 6.4], [1.1, .5, 5.8], [-1, .7, 6.1], [.4, -1.2, 5.6], [-.8, -.9, 6.6]]) m.cyl([x, -3, z], [x, h, z], .62, .54, 10, [.23, .16, .11]); m.cyl([0, 4.3, 0], [0, 4.8, 0], 2.0, 2.0, 14, [.12, .12, .12]); }),
    // boats face +x
    ferry: () => make(m => { const o = [.90, .42, .08], w = [.90, .90, .87], g = [.05, .08, .11];
      m.tube([[-10.5, .5, 0, .6, 1.2], [-9, .6, 0, 2.6, 1.8], [-3, .6, 0, 3.5, 2], [3, .6, 0, 3.5, 2], [9, .6, 0, 2.6, 1.8], [10.5, .5, 0, .6, 1.2]], 14, o, 4);
      m.box([0, 3.4, 0], [17, 2.4, 6], w, 4).box([0, 3.6, 0], [16.4, 1.0, 6.06], g, 4).box([0, 5.6, 0], [13, 2, 5.2], o, 4).box([0, 5.8, 0], [12.4, .9, 5.26], g, 4).box([0, 6.75, 0], [14, .3, 5.8], w); m.cyl([0, 6.8, 0], [0, 9, 0], .9, .7, 12, o); m.box([5, 7.6, 0], [2, 1.5, 3], w).box([-5, 7.6, 0], [2, 1.5, 3], w); }),
    tug: () => make(m => { m.tube([[-6.3, .7, 0, 1.4, 1.2], [-4, .6, 0, 2.6, 1.6], [2, .7, 0, 2.6, 1.8], [5, 1.0, 0, 1.6, 1.7], [6.6, 1.3, 0, .2, .9]], 14, [.10, .12, .16], 4); m.box([-.2, 3.2, 0], [5.5, 2, 3.2], [.72, .12, .08], 4).box([.6, 5.2, 0], [2.8, 2, 2.7], [.9, .9, .86], 4).box([.6, 5.5, 0], [2.84, .8, 2.74], [.05, .08, .11], 4); m.cyl([-2.2, 4, 0], [-2.2, 6.8, 0], .6, .5, 10, [.1, .1, .1]); for (let i = -2; i <= 2; i++) m.tube([[6.2 - Math.abs(i) * .7, 1.2, i * .8, .01], [6.2 - Math.abs(i) * .7, 1.2, i * .8, .5], [6.5 - Math.abs(i) * .7, 1.2, i * .8, .5], [6.5 - Math.abs(i) * .7, 1.2, i * .8, .01]], 8, [.03, .03, .03]); }),
    ring: () => make(m => { const st = []; for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2; st.push([Math.cos(a), Math.sin(a), 0, .022]); } m.tube(st, 8, [2.2, 1.5, .5], 3); }),
    tulip: () => make(m => m.tube([[0, 0, 0, 1], [0, 5, 0, 1.1], [0, 8, 0, 3.4], [0, 9.5, 0, 4.6], [0, 9.6, 0, .05]], 12, [.72, .68, .60])),
  };
})();
