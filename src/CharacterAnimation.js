// Animation: samples library clips, bakes authored moves with inverse kinematics, and blends everything per character.
import * as THREE from '../vendor/three.js';
import { decode64, clamp, DEG, smooth } from './util.js';
import { B, REST, RESTW, PARENT } from './CharacterModel.js';
import ANIM, { data as ADATA } from '../assets/anims.js';

export const MAIN = ANIM.main, NM = MAIN.length, S = Object.fromEntries(MAIN.map((b, i) => [ANIM.names[b], i]));
const MPAR = MAIN.map(b => MAIN.indexOf(PARENT[b]));
export const CLIPS = {};
{ const buf = decode64(ADATA); for (const k in ANIM.clips) { const c = ANIM.clips[k], q = new Int16Array(buf, c.q, c.n * NM * 4), h = new Int16Array(buf, c.h, c.n * 3); CLIPS[k] = { name: k, n: c.n, dur: c.dur, q: Float32Array.from(q, v => v / 32767), h: Float32Array.from(h, v => v / 16000), loop: /Loop|_Idle|Aim/.test(k) }; } }

const Q = () => new THREE.Quaternion(), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const eul = (y, p, r) => Q().setFromEuler(new THREE.Euler(p * DEG, y * DEG, r * DEG, 'YXZ'));
/** Default fighting stance used as the base of every authored move. */
const STANCE = { hp: [0, -.09, 0], hr: [-12, 2, 0], sp: [4, 12, 0], hd: [0, 4, 0], L: [.12, -.32, .52], R: [-.2, -.42, .34], Lp: [.7, -1, -.3], Rp: [-.7, -1, -.3], Lt: 0, Rt: 0, Lb: 0, Rb: 0, FL: [.17, .24, 0, 12, 0], FR: [-.18, -.24, 0, -38, 6] };
const FIELDS = Object.keys(STANCE);
function interp(keys, t, get) { // monotone cubic, so fast strikes never overshoot
  const n = keys.length; if (t <= keys[0].t) return get(keys[0]); if (t >= keys[n - 1].t) return get(keys[n - 1]); let i = 0; while (keys[i + 1].t < t) i++;
  const a = keys[i], b = keys[i + 1], h = b.t - a.t, va = get(a), vb = get(b), d = (vb - va) / h; const sl = (p, q) => (get(q) - get(p)) / (q.t - p.t);
  const m0 = i ? tang(sl(keys[i - 1], a), d) : 0, m1 = i < n - 2 ? tang(d, sl(b, keys[i + 2])) : 0, u = (t - a.t) / h, u2 = u * u, u3 = u2 * u;
  return va * (2 * u3 - 3 * u2 + 1) + h * m0 * (u3 - 2 * u2 + u) + vb * (3 * u2 - 2 * u3) + h * m1 * (u3 - u2);
}
const tang = (a, b) => a * b <= 0 ? 0 : 2 * a * b / (a + b);
let RIG;
export function setRig(def) { const J = MAIN.map(b => def.J[b]); RIG = { J, off: MAIN.map((b, i) => MPAR[i] < 0 ? J[i].clone() : J[i].clone().sub(J[MPAR[i]]).applyQuaternion(RESTW[PARENT[b]].clone().invert())) }; }
const RW = MAIN.map(b => RESTW[b]);
function limb(out, pos, iU, iL, iE, target, pole, twist, bend) { // two-bone IK; hinge = bone X
  const a = RIG.J[iU].distanceTo(RIG.J[iL]), b = RIG.J[iL].distanceTo(RIG.J[iE]), p = pos[iU], d = target.clone().sub(p); let L = clamp(d.length(), Math.abs(a - b) + .02, (a + b) * .995); d.normalize();
  const ca = clamp((a * a + L * L - b * b) / (2 * a * L), -1, 1), sa = Math.sqrt(1 - ca * ca), pl = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), u = d.clone().multiplyScalar(ca).addScaledVector(pl, sa), k = p.clone().addScaledVector(u, a), f = p.clone().addScaledVector(d, L).sub(k).normalize();
  const x = u.clone().cross(f); if (x.lengthSq() < 1e-6) x.copy(pl).cross(d).negate(); x.normalize(); const basis = (y) => { const z = x.clone().cross(y).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); };
  out[iU] = basis(u); out[iL] = basis(f); pos[iL] = k; pos[iE] = k.clone().addScaledVector(f, b); if (twist) { const tq = Q().setFromAxisAngle(V(0, 1, 0), twist * DEG * .5); out[iL].multiply(tq); } if (iE !== undefined && bend !== undefined) { out[iE] = out[iL].clone().multiply(Q().setFromEuler(new THREE.Euler(bend * DEG, (twist || 0) * DEG * .5, 0))); }
}
/** Bakes a list of pose keys into a clip that plays on every character. */
export function forge(name, keys, o = {}) {
  let prev = { ...STANCE, ...(o.base || {}) }; const K = keys.map(([t, p]) => { const k = { ...prev, ...p, t }; prev = k; return k; }); const dur = K[K.length - 1].t, FPS = 40, n = Math.max(2, Math.round(dur * FPS) + 1);
  const c = { name, n, dur, q: new Float32Array(n * NM * 4), h: new Float32Array(n * 3), loop: !!o.loop, forged: true }, H = RIG.J[0].y, arm = RIG.J[S.upper_arm_L].distanceTo(RIG.J[S.forearm_L]) + RIG.J[S.forearm_L].distanceTo(RIG.J[S.hand_L]);
  for (let fr = 0; fr < n; fr++) {
    const t = dur * fr / (n - 1), P = {}; for (const f of FIELDS) P[f] = Array.isArray(STANCE[f]) ? STANCE[f].map((_, i) => interp(K, t, k => k[f][i] ?? 0)) : interp(K, t, k => k[f]);
    const w = [], pos = []; const hq = eul(...P.hr), sq = hq.clone().multiply(eul(...P.sp)); pos[0] = V(P.hp[0] * H, H * (1 + P.hp[1]), RIG.J[0].z + P.hp[2] * H); w[0] = hq.clone().multiply(RW[0]);
    const put = (i, dq) => { const p = MPAR[i]; pos[i] = pos[p].clone().add(RIG.off[i].clone().applyQuaternion(w[p])); w[i] = dq.clone().multiply(RW[i]); };
    put(S.spine_001, hq.clone().slerp(sq, .3)); put(S.spine_002, hq.clone().slerp(sq, .65)); put(S.spine_003, sq); const hd = eul(...P.hd); put(S.neck, sq.clone().slerp(hd, .45)); put(S.head, hd);
    for (const s of ['L', 'R']) {
      const T = P[s], up = clamp(T[1] * .5 + .1, -.1, .5) * 32, fw = clamp(T[2] * .5, -.3, .5) * 24, sg = s === 'L' ? 1 : -1; put(S['shoulder_' + s], sq.clone().multiply(Q().setFromEuler(new THREE.Euler(0, -fw * sg * DEG, up * sg * DEG))));
      const iu = S['upper_arm_' + s]; put(iu, sq); const tg = pos[iu].clone().add(V(...T).multiplyScalar(arm)); limb(w, pos, iu, S['forearm_' + s], S['hand_' + s], tg, V(...P[s + 'p']), P[s + 't'], P[s + 'b']);
      const F = P['F' + s], ih = S['thigh_' + s]; put(ih, hq); const fq = eul(F[3], F[4], 0), an = RIG.J[S['foot_' + s]]; const ft = V(F[0] * H, an.y + F[2] * H + Math.sin(Math.max(0, F[4]) * DEG) * .16, F[1] * H); limb(w, pos, ih, S['shin_' + s], S['foot_' + s], ft, V(Math.sin((F[3] * .8 + sg * 6) * DEG), .15, Math.cos(F[3] * .8 * DEG)));
      w[S['foot_' + s]] = fq.clone().multiply(RW[S['foot_' + s]]); w[S['toe_' + s]] = eul(F[3], Math.max(0, F[4]) * .1, 0).multiply(RW[S['toe_' + s]]);
    }
    for (let i = 0; i < NM; i++) { const l = MPAR[i] < 0 ? w[i] : w[MPAR[i]].clone().invert().multiply(w[i]); l.normalize(); const k = (fr * NM + i) * 4; c.q[k] = l.x; c.q[k + 1] = l.y; c.q[k + 2] = l.z; c.q[k + 3] = l.w; }
    c.h[fr * 3] = pos[0].x / H; c.h[fr * 3 + 1] = pos[0].y / H; c.h[fr * 3 + 2] = pos[0].z / H;
  }
  return CLIPS[name] = c;
}

const N4 = NM * 4;
function sample(c, t, q, h) {
  let f = t / c.dur * (c.n - 1); if (c.loop) { f %= c.n - 1; if (f < 0) f += c.n - 1; } else f = clamp(f, 0, c.n - 1); const i = Math.min(f | 0, c.n - 2), u = f - i, a = i * N4, b = a + N4, A = c.q;
  for (let k = 0; k < N4; k += 4) { const d = A[a + k] * A[b + k] + A[a + k + 1] * A[b + k + 1] + A[a + k + 2] * A[b + k + 2] + A[a + k + 3] * A[b + k + 3], s = d < 0 ? -u : u; q[k] = A[a + k] * (1 - u) + A[b + k] * s; q[k + 1] = A[a + k + 1] * (1 - u) + A[b + k + 1] * s; q[k + 2] = A[a + k + 2] * (1 - u) + A[b + k + 2] * s; q[k + 3] = A[a + k + 3] * (1 - u) + A[b + k + 3] * s; }
  for (let k = 0; k < 3; k++) h[k] = c.h[i * 3 + k] * (1 - u) + c.h[i * 3 + 3 + k] * u;
}
function blend(q, h, q2, h2, w, mask) {
  for (let i = 0; i < NM; i++) { const m = mask ? w * mask[i] : w; if (m <= 0) continue; const k = i * 4; let d = q[k] * q2[k] + q[k + 1] * q2[k + 1] + q[k + 2] * q2[k + 2] + q[k + 3] * q2[k + 3]; const s = d < 0 ? -m : m; for (let j = 0; j < 4; j++) q[k + j] = q[k + j] * (1 - m) + q2[k + j] * s; const L = 1 / (Math.hypot(q[k], q[k + 1], q[k + 2], q[k + 3]) || 1); for (let j = 0; j < 4; j++) q[k + j] *= L; }
  const m = mask ? w * mask[0] : w; for (let j = 0; j < 3; j++) h[j] += (h2[j] - h[j]) * m;
}
const UPPER = new Float32Array(NM).fill(0); for (const n in S) if (/spine|neck|head|shoulder|arm|hand/.test(n)) UPPER[S[n]] = n === 'spine_001' ? .4 : n === 'spine_002' ? .8 : 1;
const tq = new Float32Array(N4), th = new Float32Array(3), _a = Q(), _b = Q(), _x = V(1, 0, 0), _y = V(0, 1, 0), _z = V(0, 0, 1);
/**
 * Per-character animator. `loco` is a weighted set of looping clips that share one phase; `play` runs an action on top.
 * Every change fades from a snapshot of the last pose, so transitions are always smooth.
 */
export class Animator {
  constructor(char) {
    this.c = char; this.q = new Float32Array(N4); this.h = new Float32Array([0, 1, 0]); this.sq = new Float32Array(N4); this.sh = new Float32Array(3); this.sT = 0; this.sD = 0; this.loco = [['Idle_Loop', 1]]; this.phase = Math.random(); this.rate = 1; this.act = null; this.aw = 0;
    this.aimYaw = 0; this.aimPitch = 0; this.legYaw = 0; this.lean = 0; this.leanF = 0; this.hit = [0, 0, 0]; this.hitV = [0, 0, 0]; this.breath = Math.random() * 6; this.bones = MAIN.map(i => char.bones[i]); this.H = char.def.hipH; this.t = 0; this.first = true;
  }
  snap(fade) { if (this.first) return; this.sq.set(this.q); this.sh.set(this.h); this.sT = 0; this.sD = fade; }
  play(name, o = {}) { const c = CLIPS[name]; if (!c) { console.warn('clip', name); return null; } this.snap(o.fade ?? .1); return this.act = { c, name, t: o.from || 0, speed: o.speed || 1, end: o.to ?? c.dur, upper: !!o.upper, hold: !!o.hold, loop: o.loop ?? false, out: o.out ?? .18, onEnd: o.onEnd, done: false }; }
  stop(fade = .18) { if (this.act) { this.snap(fade); this.act = null; } }
  setLoco(list, rate) { this.loco = list; this.rate = rate; }
  /** Physical flinch, added on top of whatever is playing. */
  flinch(pitch, yaw, roll) { this.hitV[0] += pitch * 14; this.hitV[1] += yaw * 14; this.hitV[2] += roll * 14; }
  update(dt) {
    this.t += dt; const q = this.q, h = this.h; let W = 0; let dur = 0; for (const [n, w] of this.loco) { W += w; dur += CLIPS[n].dur * w; } dur /= W || 1; this.phase = (this.phase + dt * this.rate / dur) % 1; if (this.phase < 0) this.phase += 1;
    let acc = 0; const A = this.act, full = A && !A.upper && !this.sD; if (!full) for (const [n, w] of this.loco) { if (w <= .001) continue; const c = CLIPS[n]; sample(c, this.phase * c.dur, tq, th); acc += w; if (acc === w) { q.set(tq); h.set(th); } else blend(q, h, tq, th, w / acc); }
    if (A) { A.t += dt * A.speed; let t = A.t; if (A.loop) t %= A.c.dur; else if (t >= A.end) { t = A.end; if (!A.done) { A.done = true; if (!A.hold) { this.snapNext = A.out; } if (A.onEnd) A.onEnd(); } } if (this.act === A) { sample(A.c, t, tq, th); if (A.upper) { th[0] = h[0]; th[1] = h[1]; th[2] = h[2]; blend(q, h, tq, th, 1, UPPER); } else { q.set(tq); h.set(th); } } }
    if (this.sD > 0) { this.sT += dt; const k = this.sT / this.sD; if (k >= 1) this.sD = 0; else blend(q, h, this.sq, this.sh, 1 - smooth(k)); }
    for (let i = 0; i < NM; i++) { const k = i * 4; this.bones[i].quaternion.set(q[k], q[k + 1], q[k + 2], q[k + 3]).normalize(); }
    this.bones[0].position.set(h[0] * this.H, h[1] * this.H, h[2] * this.H); this.first = false; if (this.snapNext) { this.snap(this.snapNext); this.snapNext = 0; if (this.act === A) this.act = null; }
    // procedural layer: breathing, aiming, leaning, leg direction, physical flinches
    this.breath += dt * (1.6 + this.rate * .4); const br = Math.sin(this.breath) * .014; for (let k = 0; k < 3; k++) { this.hitV[k] += (-this.hit[k] * 190 - this.hitV[k] * 16) * dt; this.hit[k] += this.hitV[k] * dt; }
    const sp = (i, x, y, z) => { // rotate in character space at bone i, after its parents
      const b = this.bones[i]; let p = b.parent; _a.identity(); while (p && p !== this.c.bones[0]) { _a.premultiply(p.quaternion); p = p.parent; } _b.setFromAxisAngle(_y, y); if (x) _b.multiply(Q1.setFromAxisAngle(_x, x)); if (z) _b.multiply(Q1.setFromAxisAngle(_z, z)); b.quaternion.premultiply(_a).premultiply(_b).premultiply(_a.invert());
    };
    if (this.legYaw) sp(0, 0, this.legYaw, 0); const ay = (this.aimYaw - this.legYaw) / 3, ap = this.aimPitch / 3; sp(1, ap + br + this.hit[0] * .35 + this.leanF * .5, ay + this.hit[1] * .3, this.hit[2] * .3 - this.lean * .4); sp(2, ap + this.hit[0] * .35, ay + this.hit[1] * .35, this.hit[2] * .3 - this.lean * .3); sp(3, ap - br * .5 + this.hit[0] * .3, ay + this.hit[1] * .35, this.hit[2] * .3 - this.lean * .2); if (Math.abs(this.hit[0]) + Math.abs(this.hit[1]) > .02) sp(S.head, this.hit[0] * .5, this.hit[1] * .4, 0);
  }
}
const Q1 = Q();
/** Ground speed that a walking clip was made for, measured from its planted foot (metres per second at scale 1). */
export function stride(name, def) {
  const c = CLIPS[name]; if (c.stride) return c.stride; const q = new Float32Array(N4), h = new Float32Array(3), J = i => def.J[MAIN[i]], out = []; const chain = ['hips', 'thigh_L', 'shin_L', 'foot_L'].map(n => S[n]); let pz = null, py = null; const N = 48, dt = c.dur / N;
  for (let f = 0; f <= N; f++) { sample({ ...c, loop: true }, dt * f, q, h); const W = Q(), p = V(h[0] * def.hipH, h[1] * def.hipH, h[2] * def.hipH); chain.forEach((i, k) => { if (k) p.add(J(i).clone().sub(J(chain[k - 1])).applyQuaternion(RESTW[MAIN[chain[k - 1]]].clone().invert()).applyQuaternion(W)); W.multiply(Q().set(q[i * 4], q[i * 4 + 1], q[i * 4 + 2], q[i * 4 + 3])); }); if (pz !== null) out.push([(p.y + py) / 2, (pz - p.z) / dt]); pz = p.z; py = p.y; }
  out.sort((a, b) => a[0] - b[0]); const low = out.slice(0, Math.max(6, N * .28 | 0)).map(x => x[1]).sort((a, b) => a - b); return c.stride = Math.max(.6, low[low.length >> 1]);
}
