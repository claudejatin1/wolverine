// Collision world: yaw-rotated boxes and cylinders in a spatial hash, terrain height, ramps, ray tests,
// and a flow field that leads every enemy around walls towards the player.
import { clamp } from './util.js';

const CELL = 6;
export class Physics {
  constructor(size, heightFn) { this.size = size; this.height = heightFn || (() => 0); this.flat = !heightFn; this.boxes = []; this.grid = new Map(); this.stamp = 0; }
  /** Box centred at x,z from y0 to y1. `ramp` = 'x+' | 'x-' | 'z+' | 'z-' makes the top slope up in that local direction. */
  box(x, z, hx, hz, y0, y1, yaw = 0, o = {}) {
    const b = { x, z, hx, hz, y0, y1, c: Math.cos(yaw), s: Math.sin(yaw), yaw, on: true, st: 0, ...o }; const r = Math.hypot(hx, hz); b.r = r; this.boxes.push(b);
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const k = i * 4096 + j; let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(b); } return b;
  }
  cyl(x, z, r, y0, y1, o = {}) { return this.box(x, z, r, r, y0, y1, 0, { round: true, ...o }); }
  near(x, z, r, fn) {
    const s = ++this.stamp; for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const a = this.grid.get(i * 4096 + j); if (a) for (const b of a) if (b.st !== s && b.on) { b.st = s; if (fn(b)) return true; } } return false;
  }
  top(b, x, z) { if (!b.ramp) return b.y1; const dx = x - b.x, dz = z - b.z, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c, k = b.ramp[0] === 'x' ? lx / b.hx : lz / b.hz; return b.y0 + (b.y1 - b.y0) * clamp((b.ramp[1] === '+' ? k : -k) * .5 + .5); }
  /** Highest surface at x,z that is not above y + step. */
  ground(x, z, y, step = .55, r = .15) {
    let g = this.height(x, z), hit = null; this.near(x, z, r, b => { const dx = x - b.x, dz = z - b.z; if (b.round) { if (dx * dx + dz * dz > (b.hx + r) ** 2) return; } else { const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c; if (Math.abs(lx) > b.hx + r || Math.abs(lz) > b.hz + r) return; } const t = this.top(b, x, z); if (t <= y + step && t > g && !b.noTop) { g = t; hit = b; } }); this.groundBox = hit; return g;
  }
  /** Pushes a vertical capsule out of walls. Returns the box it touched. */
  push(p, r, h, step = .5) {
    let touched = null; for (let it = 0; it < 2; it++) this.near(p.x, p.z, r + .1, b => {
      if (p.y + h < b.y0 + .05) return; const dx = p.x - b.x, dz = p.z - b.z;
      if (b.round) { const d = Math.hypot(dx, dz), R = b.hx + r; if (d >= R || this.top(b, p.x, p.z) <= p.y + step) return; const k = d > 1e-4 ? (R - d) / d : 0; p.x += dx * k; p.z += dz * k; touched = b; return; }
      const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c, cx = clamp(lx, -b.hx, b.hx), cz = clamp(lz, -b.hz, b.hz); let ex = lx - cx, ez = lz - cz, d = Math.hypot(ex, ez); if (d >= r || this.top(b, p.x, p.z) <= p.y + step) return; let nx = lx, nz = lz;
      if (d > 1e-5) { nx = cx + ex / d * r; nz = cz + ez / d * r; } else { const px = b.hx - Math.abs(lx), pz = b.hz - Math.abs(lz); if (px < pz) nx = Math.sign(lx || 1) * (b.hx + r); else nz = Math.sign(lz || 1) * (b.hz + r); }
      p.x = b.x + nx * b.c + nz * b.s; p.z = b.z - nx * b.s + nz * b.c; touched = b;
    }); const S = this.size - 1; p.x = clamp(p.x, -S, S); p.z = clamp(p.z, -S, S); return touched;
  }
  /** Distance to the first wall along a ray, or max. */
  ray(ox, oy, oz, dx, dy, dz, max, skip) {
    let best = max; const st = CELL * .5; const seen = ++this.rs || (this.rs = 1);
    for (let t = 0; t <= Math.min(best, max) + st; t += st) { const i = Math.floor((ox + dx * t) / CELL), j = Math.floor((oz + dz * t) / CELL); for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { const L = this.grid.get((i + a) * 4096 + j + c); if (!L) continue; for (const b of L) { if (b.rs === seen || !b.on) continue; b.rs = seen; if (skip && b[skip]) continue; const px = ox - b.x, pz = oz - b.z, lx = px * b.c - pz * b.s, lz = px * b.s + pz * b.c, vx = dx * b.c - dz * b.s, vz = dx * b.s + dz * b.c; let t0 = 0, t1 = best; const sl = (o, d, h0, h1) => { if (Math.abs(d) < 1e-7) return o >= h0 && o <= h1; let u = (h0 - o) / d, w = (h1 - o) / d; if (u > w) [u, w] = [w, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, w); return t0 <= t1; }; if (sl(lx, vx, -b.hx, b.hx) && sl(lz, vz, -b.hz, b.hz) && sl(oy, dy, b.y0, b.y1) && t0 < best) { if (b.ramp) { for (let u = t0; u <= Math.min(t1, best); u += .3) if (oy + dy * u < this.top(b, ox + dx * u, oz + dz * u)) { best = u; break; } } else best = t0; } } } }
    if (!this.flat) for (let t = 1; t < best; t += 1) if (oy + dy * t < this.height(ox + dx * t, oz + dz * t)) { best = t; break; } return best;
  }
  sees(a, b, h = 1.5) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz) || 1; return this.ray(a.x, a.y + h, a.z, dx / L, dy / L, dz / L, L, 'low') >= L - .4; }
  /* ---- navigation ---- */
  buildNav() {
    const n = this.nn = Math.ceil(this.size * 2), W = this.walk = new Uint8Array(n * n); this.dist = new Uint16Array(n * n).fill(65535); this.queue = new Int32Array(n * n); const p = { x: 0, y: 0, z: 0 };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i - this.size + .5, z = j - this.size + .5; let ok = Math.abs(x) < this.size - 1.5 && Math.abs(z) < this.size - 1.5; if (ok) { const y = this.ground(x, z, this.height(x, z) + .1, .5); p.x = x; p.y = y; p.z = z; this.push(p, .5, 1.6, .5); ok = Math.abs(p.x - x) + Math.abs(p.z - z) < .08; if (ok && !this.flat) ok = Math.abs(this.height(x + .7, z) - this.height(x - .7, z)) < 1.5 && Math.abs(this.height(x, z + .7) - this.height(x, z - .7)) < 1.5; } W[j * n + i] = ok ? 1 : 0; }
  }
  cell(x, z) { const n = this.nn; return clamp(Math.floor(z + this.size), 0, n - 1) * n + clamp(Math.floor(x + this.size), 0, n - 1); }
  flow(x, z) {
    const n = this.nn, D = this.dist, Q = this.queue, W = this.walk; D.fill(65535); let h = 0, t = 0; let s = this.cell(x, z); if (!W[s]) { let bd = 9; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const k = s + a * n + b; const X = Math.floor(x + this.size) + b - this.size + .5, Z = Math.floor(z + this.size) + a - this.size + .5, L = Math.hypot(X - x, Z - z) || 1; if (W[k] && L < bd && this.ray(x, this.height(x, z) + .7, z, (X - x) / L, 0, (Z - z) / L, L) >= L - .01) { bd = L; this._k = k; } } if (bd < 9) s = this._k; } D[s] = 0; Q[t++] = s;
    while (h < t) { const k = Q[h++], d = D[k] + 1; for (const o of [1, -1, n, -n]) { const m = k + o; if (m >= 0 && m < W.length && W[m] && D[m] > d) { D[m] = d; Q[t++] = m; } } }
  }
  /** Direction to walk from x,z along the flow field. */
  dir(x, z, out) { const n = this.nn, k = this.cell(x, z), D = this.dist; let best = D[k], bx = 0, bz = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const m = k + a * n + b; if (m < 0 || m >= D.length || (a && b && (D[k + a * n] === 65535 || D[k + b] === 65535))) continue; if (D[m] < best) { best = D[m]; bx = b; bz = a; } } const L = Math.hypot(bx, bz); if (!L) return false; out.x = bx / L; out.z = bz / L; return true; }
  free(x, z) { return this.walk[this.cell(x, z)] === 1 && this.dist[this.cell(x, z)] < 65535; }
}
