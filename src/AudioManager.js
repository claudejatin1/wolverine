// All sound is synthesised here: effects are rendered into buffers once, and music is an original layered score
// played by a small step sequencer that follows the action.
import { clamp, rand, pick } from './util.js';
const TAU = Math.PI * 2;
let SR = 32000;
const buf = (d, f) => { const n = Math.floor(d * SR), a = new Float32Array(n); f(a, n); return a; };
const env = (t, a, d) => t < a ? t / a : Math.exp(-(t - a) / d);
/** Resonant band-pass applied to an array, with a frequency that may move over time. */
function bp(x, f, q) { let a = 0, b = 0; const o = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { const fc = typeof f === 'function' ? f(i / SR) : f, w = Math.min(1.4, 2 * Math.sin(Math.PI * Math.min(fc, SR * .22) / SR)); const h = x[i] - a - b / q; b += w * h; a += w * b; o[i] = b; } return o; }
function lp(x, f) { let a = 0; const o = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { a += (1 - Math.exp(-TAU * (typeof f === 'function' ? f(i / SR) : f) / SR)) * (x[i] - a); o[i] = a; } return o; }
const noise = n => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = Math.random() * 2 - 1; return a; };
const mixIn = (a, b, g = 1, off = 0) => { const o = Math.floor(off * SR); for (let i = 0; i < b.length && i + o < a.length; i++) a[i + o] += b[i] * g; };
const norm = (a, g = .9) => { let m = 1e-6; for (const v of a) m = Math.max(m, Math.abs(v)); for (let i = 0; i < a.length; i++) a[i] *= g / m; const f = Math.min(400, a.length); for (let i = 0; i < f; i++) a[a.length - 1 - i] *= i / f; return a; };
const ring = (d, fs, dec, g = 1) => buf(d, (a, n) => { fs.forEach((f, k) => { const p = rand(6), dk = dec / (1 + k * .35); for (let i = 0; i < n; i++) { const t = i / SR; a[i] += Math.sin(TAU * f * t + p) * Math.exp(-t / dk) * g / (1 + k * .4); } }); });
const thump = (d, f0, f1, k, dec) => buf(d, (a, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / SR; p += TAU * (f1 + (f0 - f1) * Math.exp(-t * k)) / SR; a[i] = Math.sin(p) * Math.exp(-t / dec) * Math.min(1, t * 400); } });
const burst = (d, f, q, a0, dec) => buf(d, (a, n) => { const x = bp(noise(n), f, q); for (let i = 0; i < n; i++) a[i] = x[i] * env(i / SR, a0, dec); });
/** Formant voice: a rough glottal pulse through three vowel resonances. */
function voice(d, p0, p1, V, rough = .3, breath = .2) {
  return buf(d, (a, n) => { let ph = 0; const g = new Float32Array(n); let jit = 0; for (let i = 0; i < n; i++) { const t = i / SR, u = t / d; if (i % 90 === 0) jit = rand(-1, 1) * rough * .22; ph += (p0 + (p1 - p0) * u) * (1 + jit) / SR; const s = ph % 1; g[i] = ((s < .6 ? Math.sin(Math.PI * s / .6) : 0) - .35) * (1 + rough * (Math.sin(ph * Math.PI) > 0 ? .5 : -.3)) + rand(-1, 1) * breath; } V.forEach(([f, q, m], k) => { const o = bp(g, t => (Array.isArray(f) ? f[0] + (f[1] - f[0]) * t / d : f), q); for (let i = 0; i < n; i++) a[i] += o[i] * m; }); for (let i = 0; i < n; i++) { const u = i / n; a[i] = Math.tanh(a[i] * 1.6) * Math.min(1, u * 14) * Math.pow(1 - u, .7); } });
}
const S = {
  slash: () => { const a = burst(.34, t => 900 + 5200 * Math.sin(Math.min(1, t / .2) * Math.PI), 2.2, .05, .07); mixIn(a, ring(.34, [3150, 4720, 6890].map(f => f * rand(.95, 1.05)), .09), .1, .05); return a; },
  slashH: () => { const a = burst(.5, t => 380 + 2600 * Math.sin(Math.min(1, t / .3) * Math.PI), 1.6, .1, .11); mixIn(a, ring(.5, [1480, 2230, 3790, 5210], .16), .12, .08); mixIn(a, thump(.4, 120, 60, 9, .1), .5, .06); return a; },
  flesh: () => { const a = thump(.3, 210, 55, 30, .06); mixIn(a, burst(.22, 900, 1.1, .002, .035), .9); mixIn(a, burst(.25, t => 2600 - 6000 * t, 1.5, .004, .05), .5, .012); return a; },
  fleshH: () => { const a = thump(.5, 170, 38, 18, .13); mixIn(a, burst(.35, 520, .9, .002, .06), 1); mixIn(a, burst(.3, t => 2900 - 5000 * t, 1.4, .006, .07), .6, .02); return a; },
  metal: () => { const f = rand(.9, 1.1), a = ring(.7, [820, 1330, 2170, 3390, 4720, 6150].map(x => x * f), .16); mixIn(a, burst(.1, 5200, .8, .001, .015), 1.4); mixIn(a, thump(.2, 260, 110, 30, .04), .8); return a; },
  clang: () => { const a = ring(1.3, [310, 497, 731, 1180, 1690, 2540], .4); mixIn(a, burst(.12, 3000, .7, .001, .02), 1.2); mixIn(a, thump(.3, 190, 60, 20, .09), 1); return a; },
  parry: () => { const a = ring(1.1, [1760, 2637, 3520, 5274, 7040], .3); mixIn(a, burst(.1, 6000, .8, .001, .02), 1.5); return a; },
  out: () => { const a = burst(.42, t => 1500 + 9000 * t, 3, .02, .09); mixIn(a, ring(.42, [2480, 3720, 5190], .13), .35, .07); mixIn(a, burst(.06, 2500, 1, .001, .01), 1.4, .06); return a; },
  in: () => { const a = burst(.3, t => 5200 - 13000 * t, 3, .01, .08); mixIn(a, burst(.05, 1800, 1, .001, .01), 1.6, .14); return a; },
  step: () => { const a = thump(.14, 120, 60, 40, .025); mixIn(a, burst(.12, 700, .7, .002, .018), .55); return a; },
  stepS: () => { const a = burst(.2, 1500, .8, .012, .04); mixIn(a, burst(.16, 3400, 1, .02, .03), .7, .03); return a; },
  stepM: () => { const a = thump(.2, 160, 80, 40, .03); mixIn(a, ring(.25, [430, 760, 1290], .06), .35); mixIn(a, burst(.08, 1800, .8, .001, .012), .4); return a; },
  stepW: () => { const a = thump(.14, 120, 60, 40, .02); mixIn(a, burst(.2, t => 1100 + 2600 * t, 2, .008, .04), .8); return a; },
  dodge: () => burst(.3, t => 500 + 1900 * Math.sin(Math.min(1, t / .25) * Math.PI), 1.1, .07, .08),
  jump: () => { const a = burst(.22, t => 400 + 1600 * t, 1, .03, .06); mixIn(a, thump(.15, 100, 60, 20, .03), .5); return a; },
  land: () => { const a = thump(.3, 130, 42, 22, .07); mixIn(a, burst(.2, 480, .7, .002, .04), .7); return a; },
  slam: () => { const a = thump(1.1, 130, 28, 9, .3); mixIn(a, burst(.8, t => 900 * Math.exp(-t * 5) + 90, .7, .002, .16), 1.3); return a; },
  boom: () => { const a = thump(2, 110, 24, 5, .5); const x = lp(noise(Math.floor(2 * SR)), t => 3200 * Math.exp(-t * 3.4) + 80); for (let i = 0; i < x.length; i++) x[i] *= Math.exp(-i / SR / .5) * 3; mixIn(a, x, 1); return a; },
  shot: () => { const a = burst(.26, 1500, .6, .001, .028); mixIn(a, thump(.2, 260, 60, 36, .04), .9); mixIn(a, burst(.26, 420, .8, .004, .07), .5); return a; },
  charge: () => buf(1, (a, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / SR; p += TAU * (120 + 700 * t * t) / SR; a[i] = (Math.sin(p) + .5 * Math.sin(p * 2.01)) * t * t * (1 - Math.pow(t, 20)) + rand(-.1, .1) * t; } }),
  beam: () => buf(1.1, (a, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / SR; p += TAU * (190 + 40 * Math.sin(t * 60)) / SR; a[i] = Math.tanh(Math.sin(p) * 2 + Math.sin(p * 3.02)) * .5 * env(t, .02, .5) + rand(-.2, .2) * Math.exp(-t * 3); } }),
  heal: () => buf(1.5, (a, n) => { for (const [k, f] of [220, 330, 440, 660, 880].entries()) { let p = 0; for (let i = 0; i < n; i++) { const t = i / SR; p += TAU * f * (1 + .01 * Math.sin(t * 9 + k)) / SR; a[i] += Math.sin(p) * env(Math.max(0, t - k * .08), .12, .35) * (t > k * .08) / (1 + k * .5); } } mixIn(a, burst(1.2, t => 600 + 2600 * t, 3, .4, .3), .4); }),
  rage: () => { const a = thump(1.8, 90, 34, 3, .6); mixIn(a, burst(1.6, t => 200 + 1800 * t, 1.2, .5, .3), 1); mixIn(a, voice(1.3, 120, 74, [[[620, 480], 5, 1], [1120, 7, .5], [2400, 8, .25]], .9, .5), 1.2, .25); return a; },
  heart: () => { const a = thump(.8, 80, 40, 20, .07); mixIn(a, thump(.4, 70, 36, 20, .08), .7, .2); return a; },
  perfect: () => { const a = ring(1.2, [523, 784, 1568, 2093], .35); mixIn(a, burst(.7, t => 4000 * Math.exp(-t * 4) + 200, 2, .01, .2), .8); return a; },
  ui: () => { const a = ring(.1, [920, 1840], .02); mixIn(a, burst(.05, 3000, 1, .001, .008), .5); return a; },
  uiOk: () => { const a = ring(.4, [392, 588, 1176], .1); mixIn(a, ring(.3, [588, 882], .09), .8, .07); return a; },
  level: () => { const a = new Float32Array(Math.floor(1.6 * SR)); [293, 392, 440, 587].forEach((f, i) => mixIn(a, ring(1.2, [f, f * 2, f * 3.01], .3), .7, i * .11)); return a; },
  objective: () => { const a = ring(1.6, [146.8, 220, 440, 659], .5); mixIn(a, thump(.8, 100, 40, 8, .2), .9); return a; },
  pickup: () => { const a = ring(.7, [740, 1110], .14); mixIn(a, ring(.6, [1110, 1660], .16), .9, .09); return a; },
  alert: () => { const a = ring(.3, [660, 990], .06); mixIn(a, ring(.3, [880, 1320], .08), 1, .1); return a; },
  crate: () => { const a = burst(.4, 700, .7, .002, .07); mixIn(a, thump(.3, 180, 70, 20, .06), .9); for (let i = 0; i < 4; i++) mixIn(a, burst(.08, rand(900, 2600), 2, .001, .012), .7, .05 + i * .05); return a; },
  frost: () => { const a = ring(.9, [2093, 2790, 3951, 5587].map(f => f * rand(.97, 1.03)), .2); mixIn(a, burst(.5, 6500, .9, .003, .08), .9); return a; },
  steam: () => burst(1.4, 5200, .5, .1, .5), door: () => { const a = burst(1.6, t => 180 + 60 * Math.sin(t * 30), 2, .1, .7); mixIn(a, ring(1.4, [94, 141, 233], .5), .5); mixIn(a, thump(.4, 100, 40, 15, .12), 1, 1.1); return a; },
  vHurt: () => voice(rand(.2, .32), rand(135, 170), rand(90, 110), [[[640, 520], 5, 1], [1150, 7, .6], [2500, 8, .3]], .5, .3), vHurt2: () => voice(rand(.16, .26), 150, 118, [[480, 5, 1], [1450, 7, .5], [2300, 8, .3]], .5, .4),
  vDie: () => voice(rand(.7, 1), 165, 62, [[[700, 420], 5, 1], [[1200, 800], 7, .6], [2500, 8, .25]], .7, .35), vShout: () => { const a = voice(.26, 175, 190, [[560, 5, 1], [1700, 7, .6], [2600, 8, .3]], .35, .2), b = new Float32Array(Math.floor(.62 * SR)); mixIn(b, a); mixIn(b, voice(.3, 195, 140, [[700, 5, 1], [1180, 7, .6], [2500, 8, .3]], .4, .2), 1, .24); return b; },
  vFem: () => voice(.24, 270, 205, [[760, 5, 1], [1350, 7, .6], [2900, 8, .3]], .3, .3), vFemDie: () => voice(.8, 300, 130, [[[820, 500], 5, 1], [1400, 7, .6], [2900, 8, .3]], .5, .35),
  vHero: () => voice(rand(.18, .28), rand(118, 130), 92, [[590, 5, 1], [1050, 7, .5], [2350, 8, .25]], .65, .4), vHeroHurt: () => voice(.3, 150, 95, [[660, 5, 1], [1100, 7, .5], [2400, 8, .25]], .7, .4), vBig: () => voice(1.1, 72, 48, [[[430, 520], 4, 1], [880, 6, .6], [2100, 8, .2]], 1, .5), vBigHurt: () => voice(.4, 84, 60, [[460, 4, 1], [900, 6, .6], [2100, 8, .2]], .9, .5),
};
const VAR = { slash: 3, flesh: 3, metal: 3, step: 3, stepS: 3, stepM: 3, stepW: 3, vHurt: 3, vHurt2: 2, vHero: 3, vDie: 2, shot: 2, crate: 2 };
const VOICE = /^v[A-Z]/;
/* ---- score ---- */
const M = m => 440 * Math.pow(2, (m - 69) / 12);
// Original themes. `roots` is one bass note per bar; `lead` holds [step, scale degree] pairs over four bars.
const THEMES = {
  menu: { bpm: 66, scale: [0, 2, 3, 5, 7, 8, 10], key: 38, roots: [0, 0, 5, 3], pad: 1, lead: [[0, 4], [6, 5], [12, 2], [22, 1], [32, 4], [38, 7], [44, 5], [54, 3]], bell: 1, kick: '................', drum: 'x...............' },
  foundry: { bpm: 94, scale: [0, 1, 3, 5, 7, 8, 10], key: 38, roots: [0, 0, 5, 1], pad: .8, bassP: 'x..x..x.x..x..x.', kick: 'x.....x.x.......', snare: '....x.......x..x', hat: '..x...x...x...x.', drum: 'x..x....x.x...x.', anvil: '......x.......x.', lead: [[0, 7], [3, 8], [8, 7], [14, 4], [32, 7], [35, 10], [40, 8], [46, 5]] },
  forest: { bpm: 80, scale: [0, 2, 3, 5, 7, 9, 10], key: 33, roots: [0, 3, 5, 4], pad: 1, bell: 1, bassP: 'x.......x.....x.', kick: 'x.........x.....', snare: '........x.......', hat: '....x.......x...', drum: 'x.....x.x...x...', lead: [[0, 9], [10, 7], [16, 8], [28, 4], [32, 5], [42, 7], [48, 9], [58, 11]] },
  city: { bpm: 112, scale: [0, 2, 3, 5, 7, 8, 10], key: 42, roots: [0, 5, 3, 4], pad: .7, arp: 1, bassP: 'x.xx.x.xx.xx.x.x', kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.xxx.x.x.xxx.xx', drum: '..x...x...x..x..', lead: [[0, 7], [6, 9], [10, 8], [16, 7], [24, 4], [32, 5], [38, 7], [42, 9], [48, 11], [56, 9]] },
  boss: { bpm: 138, scale: [0, 1, 3, 5, 7, 8, 11], key: 36, roots: [0, 0, 1, 5], pad: .8, bassP: 'x.xxx.xxx.xxx.xx', kick: 'x..x..x.x..x..x.', snare: '....x.......x.x.', hat: 'x.x.x.x.x.x.x.x.', drum: 'x.xx..x.x.xx.x.x', anvil: 'x.......x.......', lead: [[0, 7], [4, 8], [8, 11], [14, 8], [16, 7], [24, 5], [32, 7], [36, 8], [40, 12], [46, 11], [52, 8]] },
  victory: { bpm: 76, scale: [0, 2, 4, 5, 7, 9, 10], key: 38, roots: [0, 3, 5, 0], pad: 1, bell: 1, kick: 'x.......x.......', drum: 'x.......x.......', lead: [[0, 4], [8, 5], [12, 7], [24, 9], [32, 7], [44, 4], [56, 7]] },
};
export class AudioManager {
  constructor(settings) { this.s = settings; this.b = {}; this.ctx = null; this.int = 0; this.want = 0; this.theme = null; this.L = { x: 0, y: 0, z: 0, yaw: 0 }; this.last = {}; }
  /** Starts audio; must run from a tap or key press. */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; } try { this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch { return; } const c = this.ctx; SR = Math.min(32000, c.sampleRate); const G = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.cmp = c.createDynamicsCompressor(); this.cmp.threshold.value = -16; this.cmp.ratio.value = 5; this.cmp.connect(c.destination); this.master = G(1, this.cmp); this.sfx = G(1, this.master); this.voice = G(1, this.master); this.duck = G(1, this.master); this.mus = G(1, this.duck);
    const L = Math.floor(c.sampleRate * 2.2), ir = c.createBuffer(2, L, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let l = 0; for (let i = 0; i < L; i++) { const t = i / L; l += (rand(-1, 1) - l) * (1 - t * .8); d[i] = l * Math.pow(1 - t, 3.2); } } this.rev = c.createConvolver(); this.rev.buffer = ir; this.revIn = G(.3, this.rev); this.rev.connect(this.master);
    this.lay = {}; for (const k of ['pad', 'low', 'drum', 'lead']) this.lay[k] = G(0, this.mus); this.mrev = G(.35, this.rev); this.lay.pad.connect(this.mrev); this.lay.lead.connect(this.mrev); this.apply(); this.queue = Object.keys(S); this.work(); this.next = c.currentTime + .1; this.step = 0; this.timer = setInterval(() => this.seq(), 60); this.ambience();
  }
  make(k) { if (this.b[k]) return; this.b[k] = Array.from({ length: VAR[k] || 1 }, () => { const a = norm(S[k]()), x = this.ctx.createBuffer(1, a.length, SR); x.copyToChannel(a, 0); return x; }); }
  work() { const t = performance.now(); while (this.queue.length && performance.now() - t < 7) this.make(this.queue.shift()); if (this.queue.length) setTimeout(() => this.work(), 12); }
  apply() { if (!this.ctx) return; const v = this.s.vol, t = this.ctx.currentTime, f = (g, x) => g.gain.setTargetAtTime(x, t, .05); f(this.master, this.s.mute ? 0 : v.master); f(this.sfx, v.sfx); f(this.voice, v.voice); f(this.mus, v.music * .75); }
  play(k, o = {}) {
    const c = this.ctx; if (!c || c.state !== 'running' || !S[k]) return; const n = c.currentTime; if (n - (this.last[k] || -1) < (o.gap ?? .035)) return; this.last[k] = n; this.make(k); let g = o.vol ?? .7, pan = 0; if (o.pos) { const dx = o.pos.x - this.L.x, dz = o.pos.z - this.L.z, d = Math.hypot(dx, dz); g *= 1 / (1 + d * d * .012); if (g < .015) return; const a = Math.atan2(dx, dz) - this.L.yaw; pan = clamp(-Math.sin(a) * Math.min(1, d / 4) * -1, -.85, .85); }
    const s = c.createBufferSource(); s.buffer = pick(this.b[k]); s.playbackRate.value = (o.pitch || 1) * rand(.94, 1.06) * (this.rate || 1); const q = c.createGain(); q.gain.value = g; const P = c.createStereoPanner(); P.pan.value = pan; s.connect(q); q.connect(P); P.connect(VOICE.test(k) ? this.voice : this.sfx); if (!o.dry) q.connect(this.revIn); s.start(n + (o.delay || 0)); return s;
  }
  listen(p, yaw) { this.L.x = p.x; this.L.y = p.y; this.L.z = p.z; this.L.yaw = yaw; }
  ambience(kind) {
    if (!this.ctx) { this.pend = kind; return; } kind = kind || this.pend; if (this.amb) { const a = this.amb; a.g.gain.setTargetAtTime(0, this.ctx.currentTime, .4); setTimeout(() => a.s.stop(), 2500); this.amb = null; } if (!kind) return; const c = this.ctx, n = SR * 6, d = new Float32Array(n), w = lp(noise(n), { foundry: 160, forest: 420, city: 900 }[kind]); for (let i = 0; i < n; i++) { const t = i / SR; d[i] = w[i] * (kind === 'forest' ? 1 + .7 * Math.sin(t * TAU / 6) + .4 * Math.sin(t * TAU / 2 + 1) : 1) * (kind === 'city' ? 1.4 : 2.6) + (kind === 'foundry' ? .05 * Math.sin(TAU * 50 * t) + .03 * Math.sin(TAU * 100 * t + Math.sin(t * TAU / 3)) : 0) + (kind === 'city' ? .02 * Math.sin(TAU * 60 * t) : 0); } for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[n - 4000 + i] * (1 - k); }
    const b = c.createBuffer(1, n - 4000, SR); b.copyToChannel(d.subarray(0, n - 4000), 0); const s = c.createBufferSource(); s.buffer = b; s.loop = true; const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(.32, c.currentTime, 1.2); s.connect(g); g.connect(this.sfx); s.start(); this.amb = { s, g };
  }
  music(theme) { if (this.theme === theme) return; this.theme = theme; this.step = 0; if (this.ctx) this.next = Math.max(this.next || 0, this.ctx.currentTime + .15); }
  intensity(v) { this.want = v; }
  tone(type, f, t, d, g, to, o = {}) { const c = this.ctx, s = c.createOscillator(), q = c.createGain(), l = c.createBiquadFilter(); s.type = type; s.frequency.value = f; if (o.det) s.detune.value = o.det; l.type = 'lowpass'; l.frequency.setValueAtTime(o.cut || 2000, t); if (o.cut2) l.frequency.exponentialRampToValueAtTime(o.cut2, t + d); l.Q.value = o.q || 1; q.gain.setValueAtTime(0, t); q.gain.linearRampToValueAtTime(g, t + (o.a || .01)); q.gain.setTargetAtTime(0, t + d * .6, d * .25); s.connect(l); l.connect(q); q.connect(to); s.start(t); s.stop(t + d * 1.8); }
  hitS(k, t, g, r = 1, to) { this.make(k); const c = this.ctx, s = c.createBufferSource(), q = c.createGain(); s.buffer = this.b[k][0]; s.playbackRate.value = r; q.gain.value = g; s.connect(q); q.connect(to || this.lay.drum); s.start(t); }
  seq() {
    const c = this.ctx, T = THEMES[this.theme]; if (!c || c.state !== 'running') return; this.int += (this.want - this.int) * .06; if (!T) return; const I = this.int, t0 = c.currentTime, f = (k, v) => this.lay[k].gain.setTargetAtTime(v, t0, .3); f('pad', .5); f('low', T.bassP ? clamp(I * 1.3) * .5 : .3); f('drum', T.bassP ? clamp(I * 1.6 - .15) * .62 : .35); f('lead', T.bell ? .3 : clamp(I - .3) * .4 + .06);
    if (this.next < t0 - .3) this.next = t0 + .05; const st = 60 / T.bpm / 4; while (this.next < t0 + .22) {
      const t = this.next, s = this.step % 16, bar = Math.floor(this.step / 16) % 4, bar8 = Math.floor(this.step / 64) % 2, deg = d => { const n = T.scale.length; return T.scale[((d % n) + n) % n] + 12 * Math.floor(d / n); }, root = T.key + deg(T.roots[bar]);
      if (s === 0) for (const [d, g] of [[0, .11], [2, .07], [4, .08], [7, .045]]) for (const e of [-7, 6]) this.tone('sawtooth', M(T.key + 12 + deg(T.roots[bar] + d)), t, st * 17, g * T.pad, this.lay.pad, { a: st * 5, cut: 260 + I * 500, cut2: 620 + I * 700, det: e });
      if (T.bassP && T.bassP[s] === 'x') { this.tone('sawtooth', M(root - (s % 8 === 6 ? 0 : 0)), t, st * 1.1, .34, this.lay.low, { cut: 500 + I * 700, cut2: 120, q: 5 }); this.tone('sine', M(root - 12), t, st * 1.3, .36, this.lay.low, { cut: 300 }); }
      if (T.arp) { const d = [0, 2, 4, 7, 4, 2, 7, 9][this.step % 8]; this.tone('square', M(T.key + 24 + deg(T.roots[bar] + d)), t, st * .9, .05, this.lay.pad, { cut: 1100 + 900 * Math.sin(this.step * .1), q: 3 }); }
      if (T.kick && T.kick[s] === 'x') this.hitS('land', t, .95, .8); if (T.snare && T.snare[s] === 'x') { this.hitS('crate', t, .4, 1.7); this.hitS('shot', t, .16, .8); } if (T.hat && T.hat[s] === 'x' && I > .4) this.hitS('ui', t, .1 + (s % 4 ? 0 : .05), 3); if (T.drum && T.drum[s] === 'x') this.hitS('slam', t, s % 8 ? .3 : .5, 1.5); if (T.anvil && T.anvil[s] === 'x' && bar % 2) this.hitS('clang', t, .1, 1.1);
      const ls = this.step % 64; for (const [a, d] of T.lead) if (a === ls && (T.bell || bar8 || I > .8)) { const m = T.key + 24 + deg(d); if (T.bell) { this.tone('sine', M(m + 12), t, st * 8, .16, this.lay.lead, { cut: 5000 }); this.tone('sine', M(m + 24) * 1.003, t, st * 4, .06, this.lay.lead, { cut: 8000 }); this.tone('triangle', M(m), t, st * 7, .13, this.lay.lead, { a: .05 }); } else { this.tone('sawtooth', M(m), t, st * 5, .15, this.lay.lead, { a: .03, cut: 1600, cut2: 700, det: 5 }); this.tone('sawtooth', M(m - 12), t, st * 5, .12, this.lay.lead, { a: .03, cut: 1200, cut2: 500, det: -6 }); } }
      this.next += st; this.step++;
    }
  }
  slow(on) { this.rate = on ? .55 : 1; if (this.ctx) this.duck.gain.setTargetAtTime(on ? .35 : 1, this.ctx.currentTime, .06); }
  suspend(v) { if (this.ctx) v ? this.ctx.suspend() : this.ctx.resume(); }
}
