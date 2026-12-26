// Builds skinned characters: body, clothes, hair, fitted armour ("gear"), retractable blades and coat cloth.
import * as THREE from '../vendor/three.js';
import { decode64, DEG } from './util.js';
import * as Mat from './Materials.js';
import ANIM from '../assets/anims.js';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
export const BONES = ANIM.names; export const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
export const REST = ANIM.rest.map(q => new THREE.Quaternion(...q)); export const RESTW = ANIM.restWorld.map(q => new THREE.Quaternion(...q));
export const PARENT = ANIM.parents;
const texCache = {}; const loader = new THREE.TextureLoader();
/** Texture with a 1x1 fallback, so that a failed download never leaves a hole in a model. */
function tex(name, srgb = true, repeat = false) {
  const f = name.replace(/\.png$/, /eyes/.test(name) ? '.jpg' : '.webp'); if (texCache[f]) return texCache[f];
  const url = new URL('../assets/tex/' + f, import.meta.url).href;
  const t = loader.load(url, undefined, undefined, () => console.warn('texture missing', f));
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return texCache[f] = t;
}
const defs = {};
export async function loadCharacter(name) {
  if (defs[name]) return defs[name];
  const mod = await import(`../assets/chars/${name}.js`); const d = mod.default, buf = decode64(mod.data);
  d.J = d.joints.map(p => new THREE.Vector3(...p)); d.hipH = d.J[1].y;
  for (const p of d.parts) {
    const g = p.geo = new THREE.BufferGeometry(); const q = new Uint16Array(buf, p.p[0], p.p[1]), pos = new Float32Array(p.n * 3);
    for (let i = 0; i < pos.length; i++) { const a = i % 3; pos[i] = p.mn[a] + q[i] / 65535 * (p.mx[a] - p.mn[a]); }
    const nr = new Int8Array(buf, p.nr[0], p.nr[1]), nf = new Float32Array(nr.length); for (let i = 0; i < nr.length; i++) nf[i] = nr[i] / 127;
    const uq = new Int16Array(buf, p.uv[0], p.uv[1]), uv = new Float32Array(uq.length); for (let i = 0; i < uv.length; i++) uv[i] = uq[i] / 16384;
    const c = new Uint8Array(buf, p.c[0], p.c[1]);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nf, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buf, p.j[0], p.j[1]), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(buf, p.w[0], p.w[1]), 4, true));
    g.setAttribute('comp', new THREE.BufferAttribute(Float32Array.from(c), 1)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, p.i[0], p.i[1]), 1));
    const mk = Object.keys(p.morph);
    if (mk.length) {
      g.morphAttributes.position = mk.map(k => {
        const [vi, vd] = p.morph[k], I = new Uint16Array(buf, vi[0], vi[1]), D = new Int16Array(buf, vd[0], vd[1]), a = new Float32Array(p.n * 3);
        for (let i = 0; i < I.length; i++) for (let k2 = 0; k2 < 3; k2++) a[I[i] * 3 + k2] = D[i * 3 + k2] / 1e5; const at = new THREE.BufferAttribute(a, 3); at.name = k; return at;
      }); g.morphTargetsRelative = true;
    }
  }
  d.part = k => d.parts.find(p => p.kind === k);
  return defs[name] = d;
}

/** Collects armour pieces in bind-pose space and merges them into one skinned geometry. */
export class Gear {
  constructor(def) { this.d = def; this.P = []; this.N = []; this.C = []; this.M = []; this.J = []; this.W = []; this.I = []; this.n = 0; }
  j(name) { return this.d.J[B[name]].clone(); }
  /** Rigid piece bound to one bone. `at` is a position in bind space. */
  add(geo, bone, at, o = {}) {
    const g = geo.index ? geo : geo; const p = g.attributes.position, n = g.attributes.normal, c = new THREE.Color(o.c ?? 0x222222), mre = o.mre || [.6, .5, 0];
    _m.compose(at || new THREE.Vector3(), _q.setFromEuler(new THREE.Euler(...(o.r || [0, 0, 0]))), new THREE.Vector3(...(o.s || [1, 1, 1])));
    const nm = new THREE.Matrix3().getNormalMatrix(_m), b = B[bone], base = this.n;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(_m); this.P.push(_v.x, _v.y, _v.z); _v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.N.push(_v.x, _v.y, _v.z);
      this.C.push(c.r, c.g, c.b); this.M.push(...mre); this.J.push(b, 0, 0, 0); this.W.push(1, 0, 0, 0);
    }
    const flip = _m.determinant() < 0, id = g.index ? g.index.array : null, cnt = id ? id.length : p.count;
    for (let i = 0; i < cnt; i += 3) { const a = id ? id[i] : i, b2 = id ? id[i + 1] : i + 1, c2 = id ? id[i + 2] : i + 2; flip ? this.I.push(base + a, base + c2, base + b2) : this.I.push(base + a, base + b2, base + c2); }
    this.n += p.count; return this;
  }
  /** Mirrors a piece to both sides: `bone` without its _L/_R suffix and `at` given for the left. */
  both(geo, bone, at, o = {}) {
    this.add(geo, bone + '_L', at, o); const s = o.s || [1, 1, 1], r = o.r || [0, 0, 0];
    return this.add(geo, bone + '_R', new THREE.Vector3(-at.x, at.y, at.z), { ...o, s: [-s[0], s[1], s[2]], r: [r[0], -r[1], -r[2]] });
  }
  /** Fitted plate: the body surface where fn(p,n)>0, pushed outwards, with a closed rim. */
  shell(kind, fn, o = {}) {
    const g = typeof kind === 'string' ? this.d.part(kind).geo : kind, P = g.attributes.position, N = g.attributes.normal, SJ = g.attributes.skinIndex, SW = g.attributes.skinWeight, I = g.index.array;
    const off = o.off ?? .008, th = o.th ?? .012, c = new THREE.Color(o.c ?? 0x222222), mre = o.mre || [.6, .5, 0];
    const F = new Float32Array(P.count), p = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) F[i] = fn(p.fromBufferAttribute(P, i), n.fromBufferAttribute(N, i));
    const cache = new Map();
    const vert = (a, b) => { // a on inside, b outside or equal
      const key = a === b ? a : a < b ? a * 65536 + b + 1e10 : b * 65536 + a + 1e10; let r = cache.get(key); if (r !== undefined) return r;
      const t = a === b ? 0 : F[a] / (F[a] - F[b]); p.fromBufferAttribute(P, a); n.fromBufferAttribute(N, a);
      if (t) { p.lerp(_v.fromBufferAttribute(P, b), t); n.lerp(_v.fromBufferAttribute(N, b), t).normalize(); }
      const d = off + th * (a === b ? 1 : 1) + (o.bulge ? o.bulge(p) : 0);
      this.P.push(p.x + n.x * d, p.y + n.y * d, p.z + n.z * d); this.N.push(n.x, n.y, n.z); this.C.push(c.r, c.g, c.b); this.M.push(...mre);
      const s = t > .5 ? b : a; for (let k = 0; k < 4; k++) { this.J.push(SJ.getComponent(s, k)); this.W.push(SW.getComponent(s, k)); }
      cache.set(key, r = this.n++); return r;
    };
    const rim = (x, y) => { // quad from the edge down to the surface
      const a = this.n; for (const i of [x, y]) for (const dn of [0, 1]) {
        const q = i * 3, nx = this.N[q], ny = this.N[q + 1], nz = this.N[q + 2], d = dn * (th + off * .9);
        this.P.push(this.P[q] - nx * d, this.P[q + 1] - ny * d, this.P[q + 2] - nz * d);
        const ex = this.P[y * 3] - this.P[x * 3], ey = this.P[y * 3 + 1] - this.P[x * 3 + 1], ez = this.P[y * 3 + 2] - this.P[x * 3 + 2]; _v.set(ey * nz - ez * ny, ez * nx - ex * nz, ex * ny - ey * nx).normalize();
        this.N.push(_v.x, _v.y, _v.z); this.C.push(c.r * .8, c.g * .8, c.b * .8); this.M.push(mre[0], mre[1], mre[2]);
        for (let k = 0; k < 4; k++) { this.J.push(this.J[i * 4 + k]); this.W.push(this.W[i * 4 + k]); } this.n++;
      } this.I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    };
    for (let t = 0; t < I.length; t += 3) {
      const v = [I[t], I[t + 1], I[t + 2]], s = v.map(i => F[i] > 0), k = s[0] + s[1] + s[2]; if (!k) continue;
      if (k === 3) { this.I.push(vert(v[0], v[0]), vert(v[1], v[1]), vert(v[2], v[2])); continue; }
      const r = k === 1 ? s.indexOf(true) : (s.indexOf(false) + 1) % 3, a = v[r], b = v[(r + 1) % 3], c2 = v[(r + 2) % 3];
      if (k === 1) { const A = vert(a, a), X = vert(a, b), Y = vert(a, c2); this.I.push(A, X, Y); rim(X, Y); }
      else { const A = vert(a, a), D = vert(b, b), X = vert(b, c2), Y = vert(a, c2); this.I.push(A, D, X, A, X, Y); rim(X, Y); }
    }
    return this;
  }
  /** Smooth height field of the torso, seen from the front (1) or back (-1), used as a clean base for plates. */
  torso(dir) {
    const key = 'torso' + dir; if (this.d[key]) return this.d[key];
    const g = this.d.part('outfit').geo, P = g.attributes.position, I = g.index.array, y0 = this.j('hips').y - .06, y1 = this.j('neck').y + .08, st = .015, nx = 37, ny = Math.ceil((y1 - y0) / st), x0 = -(nx - 1) / 2 * st, Z = new Float32Array(nx * ny).fill(NaN);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2], ax = P.getX(a), ay = P.getY(a), bx = P.getX(b), by = P.getY(b), cx = P.getX(c), cy = P.getY(c); if (Math.max(Math.abs(ax), Math.abs(bx), Math.abs(cx)) > .32) continue; const D = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(D) < 1e-9) continue;
      for (let i = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / st)); i <= Math.min(nx - 1, (Math.max(ax, bx, cx) - x0) / st); i++) for (let j = Math.max(0, Math.ceil((Math.min(ay, by, cy) - y0) / st)); j <= Math.min(ny - 1, (Math.max(ay, by, cy) - y0) / st); j++) {
        const x = x0 + i * st, y = y0 + j * st, u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / D, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / D; if (u < -.001 || v < -.001 || u + v > 1.001) continue; const z = (u * P.getZ(a) + v * P.getZ(b) + (1 - u - v) * P.getZ(c)) * dir, k = j * nx + i; if (!(Z[k] >= z)) Z[k] = z;
      }
    }
    for (let it = 0; it < 40; it++) { const o = Z.slice(); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let q = 0, n = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= nx || y >= ny) continue; const z = o[y * nx + x]; if (z === z) { q += z; n++; } } const k = j * nx + i; if (o[k] !== o[k]) { if (n) Z[k] = q / n - .012; } else if (it > 34 && n) Z[k] = Math.max(o[k] - .002, o[k] * .4 + q / n * .6); } }
    const G = new THREE.BufferGeometry(), pos = [], idx = [], J = [], W = [], b = ['hips', 'spine_001', 'spine_002', 'spine_003'], by = b.map(n => this.j(n).y + .05);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const y = y0 + j * st, z = Z[j * nx + i]; pos.push(x0 + i * st, y, (z === z ? z : 0) * dir); let k = 0; while (k < 3 && y > by[k + 1]) k++; const f = k < 3 ? Math.max(0, Math.min(1, (y - by[k]) / (by[k + 1] - by[k]))) : 0; J.push(B[b[k]], B[b[Math.min(3, k + 1)]], 0, 0); W.push(1 - f, f, 0, 0); if (i < nx - 1 && j < ny - 1) { const a = j * nx + i; dir > 0 ? idx.push(a, a + 1, a + nx, a + 1, a + nx + 1, a + nx) : idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); } }
    G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setIndex(idx); G.computeVertexNormals(); G.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(J, 4)); G.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4)); return this.d[key] = G;
  }
  plate(dir, fn, o) { return this.shell(this.torso(dir), fn, o); }
  /** Belt or band fitted around the torso at height y. */
  ring(y, h, bone, o = {}) {
    const P = this.d.part('outfit').geo.attributes.position, N = 28, R = new Float32Array(N); for (let i = 0; i < P.count; i++) { if (Math.abs(P.getY(i) - y) > .05 || Math.abs(P.getX(i)) > .3) continue; const a = (Math.atan2(P.getX(i), P.getZ(i)) / Math.PI / 2 * N + N) % N, r = Math.hypot(P.getX(i), P.getZ(i)); for (const k of [Math.floor(a), Math.ceil(a) % N]) R[k] = Math.max(R[k], r); }
    for (let i = 0; i < N; i++) if (!R[i]) R[i] = (R[(i + 1) % N] + R[(i + N - 1) % N]) / 2 || .15; const S = R.map((r, i) => (r * 2 + R[(i + 1) % N] + R[(i + N - 1) % N]) / 4 + (o.off ?? .012)), pos = [], idx = [], th = o.th ?? .014, sec = [[0, -h], [th, -h * .8], [th, h * .8], [0, h]];
    for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, r = S[i % N]; for (const [d, yy] of sec) pos.push(Math.sin(a) * (r + d), y + yy + (o.tilt || 0) * Math.sin(a), Math.cos(a) * (r + d)); if (i < N) for (let k = 0; k < 3; k++) { const q = i * 4 + k; idx.push(q, q + 4, q + 1, q + 1, q + 4, q + 5); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return this.add(g, bone, new THREE.Vector3(), o);
  }
  /** Copies a whole clothing part (such as boots) in as gear, which saves a draw call. */
  part(kind, o = {}) { return this.shell(kind, () => 1, { off: 0, th: 0, ...o }); }
  build() {
    const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); f('position', this.P, 3); f('normal', this.N, 3); f('color', this.C, 3); f('mre', this.M, 3);
    const uv = new Float32Array(this.n * 2); for (let i = 0; i < this.n; i++) { const x = Math.abs(this.N[i * 3]), z = Math.abs(this.N[i * 3 + 2]); uv[i * 2] = (x > z ? this.P[i * 3 + 2] : this.P[i * 3]) * 3; uv[i * 2 + 1] = this.P[i * 3 + 1] * 3; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(this.J), 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.W, 4)); g.setIndex(this.I); return g;
  }
}

/** Curved blade swept along a centreline, with a diamond section and a glowing inner edge. */
export function bladeGeometry({ len = .55, width = .05, thick = .012, curve = .07, hook = 1, edge = [1, .3, .05], body = [.05, .05, .06], seg = 18 }) {
  const P = [], C = [], M = [], I = [];
  for (let i = 0; i <= seg; i++) {
    const s = i / seg, x = len * s, y = curve * Math.sin(s * Math.PI * .95) - hook * curve * s * s * .9, w = width * Math.pow(1 - s, .55) * (.75 + .5 * Math.sin(Math.min(1, s * 1.6) * Math.PI)), t = thick * (1 - s * .8);
    const pts = [[y - w * .62, 0], [y - w * .28, t], [y + w * .38, t * .6], [y + w * .38, -t * .6], [y - w * .28, -t]];
    pts.forEach(([yy, z], k) => { P.push(x, yy, z); k === 0 ? (C.push(...edge), M.push(.3, .3, .3)) : (C.push(...body), M.push(1, .22, 0)); });
    if (i) for (let k = 0; k < 5; k++) { const a = (i - 1) * 5 + k, b = (i - 1) * 5 + (k + 1) % 5; I.push(a, a + 5, b, b, a + 5, b + 5); }
  }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('mre', new THREE.Float32BufferAttribute(M, 3)); g.setIndex(I);
  g = g.toNonIndexed(); g.computeVertexNormals(); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2).map((_, i) => g.attributes.position.array[(i >> 1) * 3 + i % 2] * 5), 2)); return g;
}

/** Verlet cloth hanging from the hips (coat tails, cloaks). Simulated in world space. */
export class Cloth {
  constructor(char, { cols = 9, rows = 6, len = .75, arc = [-1.0, 1.0], r = [.2, .15], y = .06, flare = .1, bone = 'hips', gap = true, color = 0x222222, material }) {
    this.c = char; this.cols = cols; this.rows = rows; this.bone = char.bones[B[bone]]; const n = cols * rows, H = char.def.J[B[bone]], inv = RESTW[B[bone]].clone().invert();
    this.pin = []; this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.rest = len / (rows - 1); this.w = [];
    for (let i = 0; i < cols; i++) { const a = Math.PI + arc[0] + (arc[1] - arc[0]) * i / (cols - 1), p = new THREE.Vector3(Math.sin(a) * r[0], y, Math.cos(a) * r[1] + (o => o)(0)); this.pin.push(p.applyQuaternion(inv)); }
    for (let i = 0; i < cols - 1; i++) this.w.push(this.pin[i].distanceTo(this.pin[i + 1]));
    this.flare = flare; this.gap = gap && (cols - 1) / 2; const g = this.g = new THREE.BufferGeometry(), I = [], uv = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { uv.push(i / (cols - 1) * 1.4, j / (rows - 1) * 1.4); if (j < rows - 1 && i < cols - 1 && !(this.gap && i === Math.floor(this.gap) && j > 0)) { const a = j * cols + i; I.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); } }
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setIndex(I);
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.fresh = true; this.t = 0;
  }
  update(dt, scale = 1) {
    dt = Math.min(dt, .033); const { cols, rows, p, o } = this; const rest = this.rest * scale; this.t += dt;
    for (let i = 0; i < cols; i++) { _v.copy(this.pin[i]).applyMatrix4(this.bone.matrixWorld); const k = i * 3; p[k] = o[k] = _v.x; p[k + 1] = o[k + 1] = _v.y; p[k + 2] = o[k + 2] = _v.z; }
    if (this.fresh || Math.hypot(p[0] - p[(rows - 1) * cols * 3], p[2] - p[(rows - 1) * cols * 3 + 2]) > 3) { this.fresh = false; for (let j = 1; j < rows; j++) for (let i = 0; i < cols; i++) { const k = (j * cols + i) * 3; p[k] = o[k] = p[i * 3]; p[k + 1] = o[k + 1] = p[i * 3 + 1] - j * rest; p[k + 2] = o[k + 2] = p[i * 3 + 2]; } }
    const damp = Math.exp(-2.2 * dt), g = -9 * dt * dt, wind = Math.sin(this.t * 1.7) * .35;
    for (let k = cols * 3; k < p.length; k += 3) { const x = p[k], y = p[k + 1], z = p[k + 2]; p[k] += (x - o[k]) * damp + wind * dt * dt * Math.sin(k + this.t * 3); p[k + 1] += (y - o[k + 1]) * damp + g; p[k + 2] += (z - o[k + 2]) * damp + .3 * dt * dt * Math.cos(k * .7 + this.t * 2); o[k] = x; o[k + 1] = y; o[k + 2] = z; }
    const cap = this.caps || (this.caps = [['thigh_L', 'shin_L', .105], ['shin_L', 'foot_L', .075], ['thigh_R', 'shin_R', .105], ['shin_R', 'foot_R', .075]].map(([a, b, r]) => [this.c.bones[B[a]], this.c.bones[B[b]], r]));
    const cp = cap.map(([a, b, r]) => { const A = a.matrixWorld.elements, D = b.matrixWorld.elements; return [A[12], A[13], A[14], D[12] - A[12], D[13] - A[13], D[14] - A[14], r * scale]; });
    const con = (a, b, L) => { const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, k = (d - L) / d; const pa = a < cols * 3; const f = pa ? 0 : .5, h = pa ? 1 : .5; p[a] += dx * k * f; p[a + 1] += dy * k * f; p[a + 2] += dz * k * f; p[b] -= dx * k * h; p[b + 1] -= dy * k * h; p[b + 2] -= dz * k * h; };
    for (let it = 0; it < 3; it++) {
      for (let j = 1; j < rows; j++) for (let i = 0; i < cols; i++) { const k = (j * cols + i) * 3; con(k - cols * 3, k, rest); if (i && !(this.gap && i === Math.floor(this.gap) + 1)) con(k - 3, k, this.w[i - 1] * scale * (1 + this.flare * j)); }
      for (let k = cols * 3; k < p.length; k += 3) for (const c of cp) { const x = p[k] - c[0], y = p[k + 1] - c[1], z = p[k + 2] - c[2], L = c[3] * c[3] + c[4] * c[4] + c[5] * c[5], t = Math.max(0, Math.min(1, (x * c[3] + y * c[4] + z * c[5]) / L)), dx = x - c[3] * t, dy = y - c[4] * t, dz = z - c[5] * t, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d < c[6] && d > 1e-5) { const f = (c[6] - d) / d; p[k] += dx * f; p[k + 1] += dy * f; p[k + 2] += dz * f; } }
    }
    this.g.attributes.position.needsUpdate = true; this.g.computeVertexNormals();
  }
}

/** One animated character in the scene. */
export class Character {
  constructor(def, look, q = {}) {
    this.def = def; this.look = look; this.root = new THREE.Group(); this.scale = look.scale || 1; this.root.scale.setScalar(this.scale);
    this.bones = BONES.map((n, i) => { const b = new THREE.Bone(); b.name = n; return b; });
    BONES.forEach((n, i) => { const p = PARENT[i], b = this.bones[i]; if (p < 0) return; this.bones[p].add(b); if (p === 0) { b.position.copy(def.J[i]); b.quaternion.copy(RESTW[i]); } else { b.position.copy(def.J[i]).sub(def.J[p]).applyQuaternion(_q.copy(RESTW[p]).invert()); b.quaternion.copy(REST[i]); } });
    this.root.add(this.bones[0]); this.root.updateMatrixWorld(true);
    // inverse binds are taken at scale 1
    const inv = BONES.map((n, i) => new THREE.Matrix4().compose(i ? def.J[i] : new THREE.Vector3(), i ? RESTW[i] : new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)).invert());
    this.skeleton = new THREE.Skeleton(this.bones, inv); this.meshes = []; this.u = [];
    for (const p of def.parts) {
      const T = p.tex.split('|'); let m;
      if (p.kind === 'skin') m = Mat.skinMaterial(tex(T[0]), look.skin ?? 0xffffff, look.embers);
      else if (p.kind === 'outfit') m = Mat.clothMaterial(tex(T[0]), T[1] ? tex(T[1], false) : null, look.cloth, look.clothOpt);
      else if (p.kind === 'hair') { if (look.hair === undefined) continue; m = Mat.hairMaterial(tex(T[0]), look.hair, look.hairTip); }
      else if (p.kind === 'eyebrows') { m = Mat.hairMaterial(tex(T[0]), look.brow ?? look.hair ?? 0x221a14); m.alphaTest = .15; m.polygonOffset = true; m.polygonOffsetFactor = -2; }
      else if (p.kind === 'eyes') { if (look.noEyes) continue; m = Mat.patch(new THREE.MeshStandardMaterial({ map: tex(T[0]), roughness: .12, emissive: look.eyeGlow || 0, emissiveMap: look.eyeGlow ? tex(T[0]) : null, emissiveIntensity: 1.5 }), { key: 'eyes' + !!look.eyeGlow }); }
      else continue; // shoes come in through the gear
      this.addSkinned(p.geo, m, p.kind);
    }
    const gg = def['gear_' + (look.id || '')] || (def['gear_' + (look.id || '')] = look.gear(new Gear(def)).build()); this.gearMat = Mat.gearMaterial(Character.suitTex); if (look.glow) this.gearMat.userData.u.uEc.value.set(look.glow); this.addSkinned(gg, this.gearMat, 'gear');
    this.grip(look.grip ?? 1); this.morph = { blink: 0, angry: 0, shout: 0 }; this.blinkT = 2; this.blades = [];
    if (look.blades) this.makeBlades(look.blades);
    if (look.cape) { const m = Mat.clothMaterial(tex(look.cape.tex || 'outfit_male_worksuit01_dye.jpg'), null, [look.cape.color], { double: true }); this.cloth = new Cloth(this, { ...look.cape, material: m }); const cnt = this.cloth.cols * this.cloth.rows; this.cloth.g.setAttribute('comp', new THREE.BufferAttribute(new Float32Array(cnt), 1)); const u = this.cloth.g.attributes.uv; for (let i = 0; i < cnt; i++) u.setXY(i, .68 + u.getX(i) * .1, .4 + u.getY(i) * .22); this.u.push(m.userData.u); }
  }
  addSkinned(geo, m, kind) {
    const s = new THREE.SkinnedMesh(geo, m); s.bind(this.skeleton, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = kind !== 'eyes' && kind !== 'eyebrows'; s.receiveShadow = kind !== 'eyes'; s.name = kind;
    this.root.add(s); this.meshes.push(s); if (m.userData.u) this.u.push(m.userData.u); return s;
  }
  /** Curls the fingers: 0 open, 1 fist. */
  grip(k, side) {
    for (const n of BONES) { if (!/^(f_|thumb)/.test(n) || (side && !n.endsWith(side))) continue; const i = B[n], th = n[0] === 't', a = th ? (n.includes('01') ? .25 : .55) : n.includes('01') ? 1.25 : 1.45; this.bones[i].quaternion.copy(REST[i]).multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), a * k * (th ? .8 : 1))); }
  }
  makeBlades(o) {
    this.bladeMat = Mat.gearMaterial(Character.suitTex); if (o.glow) this.bladeMat.userData.u.uEc.value.set(o.glow); this.u.push(this.bladeMat.userData.u); const F = this.def.J; const flen = F[B.forearm_L].distanceTo(F[B.hand_L]);
    for (const s of ['L', 'R']) {
      const pv = new THREE.Group(); this.bones[B['forearm_' + s]].add(pv); // bone +Y runs along the arm; +X is the elbow axis
      pv.position.set(0, flen * .8, 0);
      for (const k of [1, -1]) { const m = new THREE.Mesh(bladeGeometry(o), this.bladeMat); m.rotation.z = Math.PI / 2; const h = new THREE.Group(); h.add(m); h.rotation.y = Math.PI / 2; const f = new THREE.Group(); f.add(h); f.scale.z = k; f.position.z = k * (o.gap || .05); m.castShadow = true; pv.add(f); }
      const base = new THREE.Object3D(), tip = new THREE.Object3D(); base.position.set(0, .12, 0); tip.position.set(0, o.len * .98, 0); pv.add(base, tip); this.blades.push({ pv, base, tip, y: flen * .8 });
    }
    this.setBlades(1);
  }
  /** 0 retracted inside the gauntlets, 1 fully extended. */
  setBlades(k) { this.bladeK = k; const L = this.look.blades.len; for (const b of this.blades) { b.pv.visible = k > .02; b.pv.position.y = b.y - L * .75 * (1 - k); b.pv.scale.set(.5 + .5 * k, 1, .5 + .5 * k); } }
  set(name, v) { for (const u of this.u) if (u[name]) u[name].value = v; }
  face(dt) {
    this.blinkT -= dt; if (this.blinkT < 0) this.blinkT = 1.5 + Math.random() * 3.5; const bl = this.blinkT < .14 ? Math.sin(this.blinkT / .14 * Math.PI) : 0;
    const T = [Math.min(1, bl + this.morph.blink), this.morph.angry, this.morph.shout];
    for (const m of this.meshes) if (m.morphTargetInfluences) for (let i = 0; i < 3; i++) m.morphTargetInfluences[i] += (T[i] - m.morphTargetInfluences[i]) * Math.min(1, dt * 22);
  }
  world(bone, out = new THREE.Vector3()) { const e = this.bones[B[bone]].matrixWorld.elements; return out.set(e[12], e[13], e[14]); }
  shadows(on) { for (const m of this.meshes) m.castShadow = on && m.name !== 'eyes' && m.name !== 'eyebrows'; }
  dispose() { for (const m of this.meshes) m.material.dispose(); if (this.bladeMat) this.bladeMat.dispose(); if (this.cloth) { this.cloth.g.dispose(); this.cloth.mesh.material.dispose(); this.cloth.mesh.removeFromParent(); } this.skeleton.dispose(); this.root.removeFromParent(); }
}
