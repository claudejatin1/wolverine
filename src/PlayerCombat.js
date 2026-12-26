// The hero's melee: combo graph, targeting, hit tests, finishers and the Overburn state.
import { clamp, wrapPi, yawTo, dist2, V3, rand, pick, damp } from './util.js';
import { CLIPS } from './CharacterAnimation.js';

/* hit = [start, end] in clip seconds; cancel = when the next attack may start; stag = poise damage */
const A = {
  L1: { hit: [[.1, .22]], dmg: 13, range: 2.3, arc: 2.3, push: 2.2, stag: 14, lunge: 2.4, cancel: .25, blade: 'R', next: { light: 'L2', heavy: 'H2' } },
  L2: { hit: [[.09, .21]], dmg: 14, range: 2.3, arc: 2.3, push: 2.2, stag: 14, lunge: 2, cancel: .25, blade: 'L', next: { light: 'L3', heavy: 'launch' } },
  L3: { hit: [[.12, .27]], dmg: 18, range: 2.3, arc: 1.9, push: 2.6, stag: 20, lunge: 2.2, cancel: .3, blade: 'R', up: 1, next: { light: 'L4', heavy: 'H1' } },
  L4: { hit: [[.14, .27]], dmg: 26, range: 2.4, arc: 2.1, push: 5.5, stag: 30, lunge: 2.6, cancel: .4, blade: 'LR', big: 1, next: { light: 'L5', heavy: 'H1' } },
  L5: { hit: [[.14, .26], [.27, .42]], dmg: 22, range: 2.8, arc: 6.3, push: 5, stag: 30, lunge: 1.5, cancel: .56, blade: 'LR', big: 1, next: { light: 'L1', heavy: 'H3' } },
  H1: { hit: [[.3, .42]], dmg: 40, range: 2.5, arc: 1.7, push: 4, stag: 55, lunge: 2.4, cancel: .54, blade: 'LR', big: 1, slam: 1.6, next: { light: 'L1', heavy: 'H2' } },
  H2: { hit: [[.24, .37]], dmg: 34, range: 2.7, arc: 3.2, push: 7, stag: 45, lunge: 2.4, cancel: .46, blade: 'R', big: 1, next: { light: 'L2', heavy: 'H3' } },
  H3: { hit: [[.26, .36], [.5, .58]], dmg: 30, range: 3, arc: 1.3, push: 9, stag: 45, lunge: 4, cancel: .64, blade: 'LR', big: 1, next: { light: 'L1', heavy: 'H1' } },
  launch: { hit: [[.16, .3]], dmg: 24, range: 2.4, arc: 1.8, push: 1.2, stag: 30, lunge: 2, cancel: .36, blade: 'LR', big: 1, launch: 7.6, next: { light: 'L1', heavy: 'H1' } },
  sprintAtk: { hit: [[.14, .32]], dmg: 28, range: 2.7, arc: 1.9, push: 7, stag: 40, lunge: 6.5, cancel: .46, blade: 'R', big: 1, next: { light: 'L2', heavy: 'H1' } },
  jumpAtk: { hit: [[.1, .22], [.28, .4]], dmg: 15, range: 2.4, arc: 2.6, push: 1, stag: 14, lunge: 2, cancel: .38, blade: 'LR', air: 1, juggle: 2.6, next: { light: 'jumpAtk', heavy: 'dive' } },
  counter: { hit: [[.05, .15], [.2, .3]], dmg: 34, range: 3, arc: 1.9, push: 3, stag: 60, lunge: 5, cancel: .36, blade: 'LR', big: 1, crit: 1, next: { light: 'L3', heavy: 'launch' } },
  crouchAtk: { hit: [[.1, .22]], dmg: 18, range: 2.4, arc: 3, push: 2, stag: 26, lunge: 1.5, cancel: .28, blade: 'R', trip: 1, next: { light: 'L3', heavy: 'launch' } },
  rageBurst: { hit: [[.22, .34]], dmg: 95, range: 6.2, arc: 6.3, push: 12, stag: 200, lunge: 0, cancel: .6, blade: 'LR', big: 1, nova: 1, next: {} },
};
const NAMES = { L1: 'First Cut', L3: 'Rising Kiln', L4: 'Twin Eclipse', L5: 'Cinder Wheel', H1: 'Hammerfall', H2: 'Wide Harvest', H3: 'Gate Breaker', launch: 'Updraft', sprintAtk: 'Comet Rush', dive: 'Meteor Drop', counter: 'Mirror Edge', rageBurst: 'Ash Nova', crouchAtk: 'Low Tide' };
export class PlayerCombat {
  constructor(p) { this.p = p; this.G = p.G; this.a = null; this.combo = 0; this.comboT = 0; this.best = 0; this.mult = 1; this.trails = [this.G.fx.trail(0xff5a18), this.G.fx.trail(0xff5a18)]; this.target = null; this.finT = null; this.varied = []; }
  get speed() { return this.p.st.atk * (this.p.rage > 0 ? 1.32 : 1); }
  /** Best enemy for the current stick direction, preferring near ones that are in front. */
  pick(range = 6.5, dir) { const p = this.p; let best = null, bs = 1e9; const yaw = dir ?? p.yaw; for (const e of this.G.enemies) { if (e.dead || e.gone || e.friendly) continue; const d = dist2(p.pos, e.pos) - e.r; if (d > range || Math.abs(e.pos.y - p.pos.y) > 3) continue; const a = Math.abs(wrapPi(yawTo(p.pos, e.pos) - yaw)), s = d + a * (dir === undefined ? 1.4 : 3) + (e.state === 'lie' ? 3 : 0) - (e === p.lock ? 4 : 0) - (e.state === 'stun' ? .6 : 0); if (s < bs) { bs = s; best = e; } } return best; }
  want(kind) {
    const p = this.p; let n = null; if (!p.grounded) n = kind === 'heavy' ? 'dive' : 'jumpAtk'; else if (this.a && this.a.next && this.a.next[kind]) n = this.a.next[kind]; else if (p.counterT > 0) n = 'counter'; else if (p.sprinting && p.speed > 5) n = 'sprintAtk'; else if (p.crouch) n = 'crouchAtk'; else n = kind === 'heavy' ? 'H1' : 'L1';
    if (n === 'L5' && !p.st.ext) n = 'L1'; return n;
  }
  start(n) {
    const p = this.p, G = this.G; p.counterT = 0; if (p.clawK < .5) p.setClaws(true); if (n === 'dive') { p.setState('dive'); p.vy = -4; p.an.play('dive', { fade: .06, hold: true }); this.a = null; this.swing('LR'); return; }
    const a = this.a = { ...A[n], n, t: 0, hitSet: new Set(), wi: -1, dur: CLIPS[n].dur, moved: 0 }; const m = p.wish.len > .2 ? p.wish.yaw : undefined; const T = this.target = this.pick(a.lunge + 3.4, m); p.setState('attack'); p.an.play(n, { fade: n === 'L1' || n === 'H1' ? .05 : .07, speed: this.speed }); p.char.morph.angry = 1;
    if (T) p.faceTo = yawTo(p.pos, T.pos); else p.faceTo = m ?? p.yaw; const d = T ? dist2(p.pos, T.pos) - T.r - 1.05 : 1; a.dist = T ? clamp(d, -.3, a.lunge + (p.rage > 0 ? 1.5 : 0)) : a.lunge * .45; a.ltime = a.hit[0][0] + .03; if (a.air) { p.vy = Math.max(p.vy, 1.6); } G.audio.play(a.big ? 'slashH' : 'slash', { pos: p.pos, vol: a.big ? .6 : .45, delay: Math.max(0, a.hit[0][0] - .07) / this.speed }); if (Math.random() < (a.big ? .7 : .25)) G.audio.play('vHero', { pos: p.pos, vol: .5, gap: .3 }); for (const e of G.enemies) if (e.onPlayerSwing) e.onPlayerSwing(a);
    if (NAMES[n] && n !== 'L1') this.lastName = NAMES[n]; if (a.nova) { p.rage = 0; }
  }
  swing(which) { this.sw = which; }
  update(dt) {
    const p = this.p, G = this.G; if (this.combo && (this.comboT -= dt) <= 0) { this.endCombo(); } const a = this.a; this.sw = p.state === 'dive' ? 'LR' : null;
    if (a) {
      a.t += dt * this.speed; const w = a.hit.findIndex(([s, e]) => a.t >= s && a.t <= e); if (a.t < a.ltime && a.dist) { const v = a.dist / a.ltime * this.speed; p.vel.x = Math.sin(p.faceTo) * v; p.vel.z = Math.cos(p.faceTo) * v; if (this.target && a.t < a.ltime * .7) p.faceTo = yawTo(p.pos, this.target.pos); } else { p.vel.x *= Math.exp(-14 * dt); p.vel.z *= Math.exp(-14 * dt); }
      if (w >= 0) { if (w !== a.wi) { a.wi = w; a.hitSet.clear(); if (w && !a.nova) G.audio.play('slash', { pos: p.pos, vol: .4 }); if (a.slam) this.slam(a.slam); if (a.nova) this.nova(); } this.sw = a.blade; this.test(a); } const k = a.hit[0][0], end = a.hit[a.hit.length - 1][1]; if (a.t > k - .05 && a.t < end + .03) this.sw = a.blade; if (a.air && !p.grounded && p.vy < -2) p.vy += 14 * dt; if (a.t >= a.dur || (a.t > a.cancel + .1 && p.wish.len > .3)) { this.a = null; if (p.state === 'attack') p.setState(p.grounded ? 'move' : 'air'); if (p.an.act) p.an.stop(.2); p.char.morph.angry = .35; }
    }
    const B = p.char.blades; for (let i = 0; i < 2; i++) { const on = this.sw && this.sw.includes(i ? 'R' : 'L') && p.clawK > .5; if (on) { const b = B[i]; this.trails[i].push(b.base.getWorldPosition(V3()), b.tip.getWorldPosition(V3())); } this.trails[i].life = p.rage > 0 ? .26 : .17; this.trails[i].m.uniforms.k.value = p.rage > 0 ? 1.5 : .85; }
    this.finT = null; if (p.grounded && p.free()) { let bd = 3.1; for (const e of G.enemies) if (e.canFinish && e.canFinish()) { const d = dist2(p.pos, e.pos) - (e.boss ? .8 : 0); if (d < bd) { bd = d; this.finT = e; } } }
  }
  canChain(kind) { const a = this.a; return !a || a.t >= a.cancel; }
  dmg(a) { const p = this.p; return a.dmg * p.st.dmg * (p.rage > 0 ? 1.6 : 1) * (1 + Math.min(.5, this.combo * .01)) * rand(.93, 1.07); }
  test(a) {
    const p = this.p, G = this.G; for (const e of G.enemies) { if (e.dead || e.gone || e.friendly || a.hitSet.has(e)) continue; const d = dist2(p.pos, e.pos) - e.r; if (d > a.range || Math.abs(e.pos.y - p.pos.y) > (a.air ? 2.6 : 2)) continue; if (d > .3 && Math.abs(wrapPi(yawTo(p.pos, e.pos) - p.yaw)) > a.arc / 2) continue; a.hitSet.add(e); this.land(e, a); }
    for (const b of G.world.breakables) { if (b.broken || a.hitSet.has(b)) continue; if (Math.hypot(b.x - p.pos.x, b.z - p.pos.z) - b.r < a.range && Math.abs(b.y - p.pos.y) < 1.8) { a.hitSet.add(b); G.world.break(b, V3(Math.sin(p.yaw), 0, Math.cos(p.yaw))); G.stop(.04); G.cam.shake(.2); } }
  }
  land(e, a) {
    const p = this.p, G = this.G, dir = V3(e.pos.x - p.pos.x, 0, e.pos.z - p.pos.z).normalize(); const r = e.takeHit({ dmg: this.dmg(a), dir, push: a.push, stag: a.stag * (p.rage > 0 ? 1.5 : 1), launch: a.launch, juggle: a.juggle, big: a.big, trip: a.trip, crit: a.crit, side: a.blade === 'L' ? -1 : 1, from: p, nova: a.nova }); const at = V3(p.pos.x, 0, p.pos.z).lerp(V3(e.pos.x, 0, e.pos.z), .62); at.y = e.pos.y + e.h * .66 + (a.up ? .25 : 0) + rand(-.1, .1);
    if (r === 'dodge') return; const metal = r === 'block' || e.armored && !a.big; const sd = V3(Math.cos(p.yaw), 0, -Math.sin(p.yaw)).multiplyScalar(a.blade === 'L' ? -.9 : a.blade === 'R' ? .9 : 0).add(dir); G.fx.hit(at, sd, { metal, power: a.big ? 1.5 : 1 }); if (e.armored || e.boss) G.fx.sparks(at, sd, 8);
    G.audio.play(metal ? 'metal' : a.big ? 'fleshH' : 'flesh', { pos: at, vol: a.big ? .95 : .8 }); if (r === 'block') { G.stop(.05); G.cam.shake(.18); return; } this.addHit(a.n); G.stop(a.big ? .085 : .042); G.cam.shake(a.big ? .34 : .16); G.cam.punch(sd.x * .05, 0, sd.z * .05); p.addRage(a.big ? 5 : 3); if (navigator.vibrate && G.input.device === 'touch') try { navigator.vibrate(a.big ? 28 : 12); } catch { }
  }
  addHit(n) { this.combo++; this.comboT = 3.2; this.varied = this.varied.filter(x => x !== n).slice(-5); this.varied.push(n); this.mult = Math.min(8, 1 + Math.floor(this.combo / 8) * .5 + Math.max(0, this.varied.length - 2) * .25); this.best = Math.max(this.best, this.combo); this.G.ui.combo(this.combo, this.mult, this.lastName); }
  endCombo() { if (this.combo > 5) this.G.addScore(this.combo * 10 * this.mult); this.G.save.data.stats.combo = Math.max(this.G.save.data.stats.combo, this.combo); this.combo = 0; this.mult = 1; this.varied = []; this.lastName = ''; this.G.ui.combo(0); }
  slam(r) { const p = this.p, G = this.G, at = V3(p.pos.x + Math.sin(p.yaw) * 1.3, p.pos.y, p.pos.z + Math.cos(p.yaw) * 1.3); G.fx.ring(at, r * 1.4, 0xff7a30, .32); G.fx.dust(at, 9); G.fx.decal('crack', at.x, at.y, at.z, r * 1.5, 9, 1); G.audio.play('slam', { pos: at, vol: .55 }); G.cam.shake(.3); }
  nova() { const p = this.p, G = this.G; G.fx.explosion(p.pos, 4); G.fx.ring(p.pos, 7.5, 0xff4010, .6); G.fx.embers(p.pos, 60, [1, .3, .05], 3, 5); G.audio.play('boom', { pos: p.pos }); G.cam.shake(.9); G.slow(.35, .4); }
  diveLand() { const p = this.p, G = this.G, k = clamp((p.fallFrom - p.pos.y) / 6, .3, 1.4); this.slam(2 + k); G.fx.ring(p.pos, 4 + k * 2, 0xff8038, .4); const a = { ...A.H1, n: 'dive', range: 3 + k * 1.4, arc: 7, dmg: 34 + 30 * k, push: 7, launch: 4.5, big: 1, hitSet: new Set() }; this.lastName = NAMES.dive; this.test(a); G.cam.shake(.5); p.an.play('diveLand', { fade: .03 }); p.setState('recover', .42); }
  finisher(e) {
    const p = this.p, G = this.G; this.a = null; const B = e.boss, n = B ? (e.def.fin || 'finA') : pick(p.st.fin ? ['finA', 'finB', 'finC'] : ['finA', 'finC']); const yaw = yawTo(p.pos, e.pos); p.yaw = p.faceTo = yaw; p.setState('finisher'); p.invuln = 9; p.setClaws(true); const gap = (n === 'finB' ? 1.15 : .98) * (1 + (e.scale - 1) * .9); const mid = V3(e.pos.x, e.pos.y, e.pos.z); p.pos.x = mid.x - Math.sin(yaw) * gap; p.pos.z = mid.z - Math.cos(yaw) * gap; p.vel.set(0, 0, 0); e.beginFin(yaw + Math.PI); p.an.play(n, { fade: .1 }); e.an.play(n + 'v', { fade: .1, hold: true }); p.char.morph.angry = 1; p.char.morph.shout = .7;
    const H = { finA: [.24, .86, 1.3], finB: [.7, 1.22], finC: [.2, .56] }[n], dur = CLIPS[n].dur; const s = Math.random() < .5 ? 1 : -1, F = V3(Math.sin(yaw), 0, Math.cos(yaw)), R = V3(F.z * s, 0, -F.x * s), c = p.pos.clone().addScaledVector(F, gap * .5); c.y += 1.15 * Math.max(1, e.scale * .9); G.cam.shot(dur + (B ? .8 : 0), (t, pos, tg) => { pos.copy(c).addScaledVector(R, 2.7 + (B ? 1 : 0) - t * .5).addScaledVector(F, -.7 + t * 1.3); pos.y += .1 + t * .35; tg.copy(c); }, 44); G.slow(.75, .3); G.ui.letterbox(true);
    p.seq = H.map((t, i) => ({ t, f: () => { const last = i === H.length - 1, at = e.char.world('spine_003'); G.fx.hit(at, F, { power: last ? 2 : 1.4 }); G.fx.blood(at, V3(R.x, .4, R.z), 1.4); G.audio.play('fleshH', { pos: at }); G.audio.play('slashH', { pos: at, vol: .4 }); G.stop(last ? .12 : .07); G.cam.shake(last ? .6 : .35); if (last) { G.slow(B ? .22 : .3, B ? 1 : .55); if (B) { G.fx.explosion(at.clone().setY(e.pos.y), 3); G.fx.embers(at, 50, e.def.color || [1, .3, .05], 1, 5); } e.finKill(); p.health.heal(p.health.max * .18); p.addRage(18); this.lastName = 'Finisher'; this.addHit('fin'); G.addScore(250); } } }));
    p.finEnd = dur;
  }
}
