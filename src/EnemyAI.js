// Enemy behaviour: patrol, perception, cover, ranged bursts, group tactics with attack turns, dodging, reactions and death.
import { V3, clamp, damp, wrapPi, turnTo, yawTo, dist2, rand, pick } from './util.js';
import { Character, loadCharacter } from './CharacterModel.js';
import { Animator, stride, CLIPS } from './CharacterAnimation.js';
import { LOOKS } from './Cast.js';
import { HealthSystem } from './HealthSystem.js';

/** Enemy attacks: `act` is the active window in clip seconds, `red` marks attacks that cannot be blocked. */
export const ATK = {
  butt: { clip: 'butt', act: [.38, .5], range: 2, arc: 1.4, dmg: 9, lunge: 1.4 }, baton1: { clip: 'baton1', act: [.44, .56], range: 2.3, arc: 1.7, dmg: 12, lunge: 2.2, next: 'baton2' }, baton2: { clip: 'baton2', act: [.36, .47], range: 2.3, arc: 2.4, dmg: 13, lunge: 1.8 },
  slam: { clip: 'slam', act: [.86, .98], range: 3, arc: 1.5, dmg: 30, lunge: 2.6, heavy: 1, red: 1, slam: 3.2 }, sweep: { clip: 'sweep', act: [.76, .95], range: 3.1, arc: 3.4, dmg: 20, lunge: 1.8, heavy: 1, next: 'sweep2' }, sweep2: { clip: 'sweep2', act: [.38, .56], range: 3.1, arc: 3.4, dmg: 20, lunge: 1.8, heavy: 1 },
  st1: { clip: 'L1', act: [.11, .22], range: 2.1, arc: 2, dmg: 9, lunge: 2.4, speed: .62, next: 'st2' }, st2: { clip: 'L2', act: [.1, .21], range: 2.1, arc: 2, dmg: 9, lunge: 2, speed: .75, next: 'st3' }, st3: { clip: 'L4', act: [.15, .27], range: 2.3, arc: 2, dmg: 15, lunge: 2.6, speed: .7, heavy: 1 }, stSpin: { clip: 'L5', act: [.14, .42], range: 2.6, arc: 6.3, dmg: 16, lunge: 3, speed: .7, heavy: 1, red: 1 },
};
export const TYPES = {
  trooper: { look: 'trooper', hp: 62, speed: 3.3, ranged: 1, melee: ['butt'], poise: 45, xp: 20, gun: [3, .13, 7] }, raider: { look: 'raider', hp: 78, speed: 4.1, melee: ['baton1', 'baton1', 'baton2'], poise: 55, xp: 24 },
  snowtroop: { look: 'snowtroop', hp: 74, speed: 3.4, ranged: 1, melee: ['butt'], poise: 50, xp: 26, gun: [3, .12, 8], tint: [.4, .8, 1] }, snowraider: { look: 'snowraider', hp: 92, speed: 4.3, melee: ['baton1', 'baton2'], poise: 60, xp: 30 },
  citytroop: { look: 'citytroop', hp: 88, speed: 3.6, ranged: 1, melee: ['butt'], poise: 55, xp: 32, gun: [5, .09, 7], tint: [1, .2, .5] }, cityraider: { look: 'cityraider', hp: 104, speed: 4.7, melee: ['baton1', 'baton2'], poise: 65, xp: 36, dodge: .15 },
  heavy: { look: 'heavy', hp: 270, speed: 2.7, melee: ['slam', 'sweep', 'sweep'], poise: 150, xp: 90, armored: 1, big: 1, r: .6, h: 2.2, idle: 'bigIdle' }, stalker: { look: 'stalker', hp: 135, speed: 5.6, melee: ['st1', 'st1', 'stSpin'], poise: 80, xp: 70, dodge: .5, elite: 1, fem: 1 },
  civ1: { look: 'civ1', hp: 60, speed: 3.6, melee: [], poise: 60, xp: 0, idle: 'Idle_Loop' }, civ2: { look: 'civ2', hp: 60, speed: 3.6, melee: [], poise: 60, xp: 0, idle: 'Idle_Loop' },
};
/** Loads every model that a list of enemy types needs. */
export const preload = types => Promise.all([...new Set(types.map(t => LOOKS[(TYPES[t] || { look: t }).look].def))].map(loadCharacter));
let uid = 0;
export class Enemy {
  constructor(G, type, def, pos, o = {}) {
    const T = this.T = TYPES[type] || o.T; const look = LOOKS[T.look]; this.G = G; this.type = type; this.o = o; this.id = uid++; this.char = new Character(def, look); this.an = new Animator(this.char); G.scene.add(this.char.root); if (this.char.cloth) G.scene.add(this.char.cloth.mesh); this.scale = this.char.scale; this.pos = V3(pos.x, 0, pos.z); this.pos.y = pos.y ?? G.world.phys.ground(pos.x, pos.z, 50, 99); this.home = this.pos.clone(); this.vel = V3(); this.vy = 0; this.yaw = o.yaw ?? rand(6.28); this.r = T.r || .42; this.h = T.h || 1.8; const k = G.diff.hp * (1 + (G.level || 0) * .06);
    this.health = new HealthSystem(T.hp * k * (o.hp || 1)); this.poiseMax = T.poise; this.poise = T.poise; this.armored = T.armored; this.state = o.alert ? 'chase' : 'patrol'; this.t = 0; this.think = rand(.5); this.cd = rand(.6, 2); this.wp = 0; this.slot = rand(6.28); this.side = Math.random() < .5 ? 1 : -1; this.grounded = true; this.aware = o.alert ? 1 : 0; this.lose = 0; this.sway = rand(9); this.W = { walk: stride('Walk_Loop', def) * this.scale, jog: stride('Jog_Fwd_Loop', def) * this.scale, run: stride('Sprint_Loop', def) * this.scale }; this.lod = 0; this.dirv = { x: 0, z: 1 }; this.idle = T.idle || (T.ranged ? 'gunIdle' : 'stance'); this.def = T; if (look.blades) this.char.setBlades(o.alert ? 1 : 0); if (o.pose) { this.state = 'pose'; this.an.play(o.pose, { fade: 0, loop: CLIPS[o.pose].loop, hold: true }); }
    if (o.drop) { this.pos.y += o.drop; this.grounded = false; this.vy = -3; }
  }
  get alive() { return !this.dead; }
  set(s) { this.state = s; this.t = 0; }
  say(k, v = .55) { this.G.audio.play(this.T.fem ? (k === 'vDie' ? 'vFemDie' : 'vFem') : this.T.big ? (k === 'vHurt' ? 'vBigHurt' : 'vBig') : k, { pos: this.pos, vol: v, pitch: this.pitch || (this.pitch = rand(.88, 1.14)), gap: .12 }); }
  canFinish() { return !this.dead && (this.state === 'stun' || this.state === 'fly' && false); }
  beginFin(yaw) { this.release(); this.state = 'fin'; this.yaw = yaw; this.vel.set(0, 0, 0); this.t = 0; }
  finKill() { this.die('fin'); }
  release() { this.G.director.give(this); this.atk = null; }
  /* ---- sensing ---- */
  sense(dt) {
    const G = this.G, p = G.player, d = dist2(this.pos, p.pos); if (p.dead) { this.see = false; return; } if ((this.think -= dt) < 0) { this.think = rand(.16, .3); const a = Math.abs(wrapPi(yawTo(this.pos, p.pos) - this.yaw)); const range = this.aware >= 1 ? 40 : p.crouch ? 8 : 17; this.see = d < range && (this.aware >= 1 || a < 1.05 || d < (p.crouch ? 1.6 : 4.5)) && G.world.phys.sees(this.pos, p.pos, 1.4); }
    if (this.aware < 1) { this.aware = clamp(this.aware + (this.see ? dt * (d < 6 ? 4 : 1.7) : -dt * .3)); if (this.aware >= 1) this.alert(); }
  }
  alert(quiet) { if (this.dead || this.friendly) return; const was = this.alerted; this.aware = 1; this.alerted = true; if (this.state === 'patrol' || this.state === 'idle' || this.state === 'pose') { this.an.stop(.2); this.set('notice'); } if (was || quiet) return; this.say('vShout', .7); this.G.audio.play('alert', { pos: this.pos, vol: .3, gap: .5 }); this.G.ui.mark(this, '!'); for (const e of this.G.enemies) if (e !== this && !e.alerted && !e.dead && dist2(e.pos, this.pos) < 15) setTimeout(() => e.alert(true), rand(200, 700)); }
  /* ---- main update ---- */
  update(dt) {
    const G = this.G, p = G.player; this.t += dt; this.health.update(dt); this.flashT > 0 && (this.flashT -= dt) <= 0 && this.char.set('uFlash', 0); if (this.poise < this.poiseMax && this.health.since > 3) this.poise = Math.min(this.poiseMax, this.poise + dt * 14); this.char.set('uWound', (1 - this.health.frac) * .8);
    if (this.dead) { this.deadUpdate(dt); this.anim(dt); return; } if (!this.friendly) this.sense(dt); const d = dist2(this.pos, p.pos); this.pd = d; this.cd -= dt; let want = null, speed = 0, face = null; const T = this.T;
    switch (this.state) {
      case 'pose': break;
      case 'patrol': { const R = this.o.patrol; if (R && R.length) { const w = R[this.wp % R.length], dx = w[0] - this.pos.x, dz = w[1] - this.pos.z; if (Math.hypot(dx, dz) < .8) { if (this.t > 2.5) { this.wp++; this.t = 0; } } else { this.t = 0; want = { x: dx, z: dz }; speed = 1.35; } } else face = this.o.yaw !== undefined ? this.o.yaw + Math.sin(this.t * .5 + this.sway) * .7 : null; break; }
      case 'notice': face = yawTo(this.pos, p.pos); if (this.t > .5) { this.char.blades.length && this.char.setBlades(1); this.set('chase'); } break;
      case 'chase': [want, speed, face] = this.engage(dt, d); break;
      case 'aim': { face = yawTo(this.pos, p.pos); const k = this.gun; if (!this.see && this.t < .4) { this.endGun(1); break; } if (this.t > k.wind) { k.n -= 0; k.w -= dt; if (k.w <= 0) { k.w = T.gun[1]; k.n--; this.shoot(); if (k.n <= 0) this.endGun(rand(1.4, 2.8)); } } break; }
      case 'cover': { const c = this.coverP; const cd = Math.hypot(c.x - this.pos.x, c.z - this.pos.z); if (cd > .6 && this.t < 5) { want = this.path(c); speed = T.speed * 1.2; if (this.an.act && this.an.act.name === 'coverIdle') this.an.stop(.2); } else { face = yawTo(this.pos, p.pos); if (!this.an.act) this.an.play('coverIdle', { fade: .25, loop: true }); this.hidden = (this.hidden || 0) + dt; if (this.hidden > this.hideFor || d < 4) { this.hidden = 0; this.coverP = null; this.an.stop(.2); this.set('chase'); this.cd = 0; } } break; }
      case 'attack': this.attackUpdate(dt, d); break;
      case 'dodge': { const v = 7.5 * Math.max(0, 1 - this.t / .5); this.vel.x = this.dv.x * v; this.vel.z = this.dv.z * v; face = yawTo(this.pos, p.pos); if (this.t > .5) { this.set('chase'); this.cd = Math.min(this.cd, .15); } break; }
      case 'hurt': if (this.t > this.hurtT) this.set('chase'); break;
      case 'stun': if (this.t > 3.6) { this.an.stop(.25); this.poise = this.poiseMax; this.set('chase'); } break;
      case 'fly': if (this.grounded && this.t > .12) { this.an.play('lie', { fade: .08, hold: true }); this.set('lie'); G.audio.play('land', { pos: this.pos, vol: .6 }); G.fx.dust(this.pos, 6); } break;
      case 'lie': if (this.t > (this.T.elite ? .6 : 1.1)) { this.an.play('rise', { fade: .12, speed: 1.25 }); this.set('rise'); } break;
      case 'rise': if (this.t > .84) this.set('chase'); break;
      case 'fin': break;
      default: if (this.custom) [want, speed, face] = this.custom(dt, d) || [];
    }
    if (want) { const L = Math.hypot(want.x, want.z) || 1; this.avoid(want, L); const l = Math.hypot(want.x, want.z) || 1; this.vel.x = damp(this.vel.x, want.x / l * speed, 9, dt); this.vel.z = damp(this.vel.z, want.z / l * speed, 9, dt); if (face === null || face === undefined) face = Math.atan2(this.vel.x, this.vel.z); } else if (!['dodge', 'fly', 'attack'].includes(this.state)) { const k = Math.exp(-(this.state === 'hurt' || this.state === 'stun' ? 6 : 11) * dt); this.vel.x *= k; this.vel.z *= k; }
    if (face !== null && face !== undefined) this.yaw = turnTo(this.yaw, face, dt * (T.big ? 3.4 : 8)); this.physics(dt); this.anim(dt);
  }
  avoid(w, L) { w.x /= L; w.z /= L; for (const e of this.G.enemies) { if (e === this || e.dead) continue; const dx = this.pos.x - e.pos.x, dz = this.pos.z - e.pos.z, d2 = dx * dx + dz * dz, R = (this.r + e.r) * 2; if (d2 < R * R && d2 > 1e-4) { const d = Math.sqrt(d2), k = (R - d) / R * 1.3; w.x += dx / d * k; w.z += dz / d * k; } } }
  path(t) { const ph = this.G.world.phys; const dx = t.x - this.pos.x, dz = t.z - this.pos.z, d = Math.hypot(dx, dz); if (t === this.G.player.pos && !(this.see && d < 14)) { if (ph.dir(this.pos.x, this.pos.z, this.dirv)) return { x: this.dirv.x, z: this.dirv.z }; } if (d > 2 && ph.ray(this.pos.x, this.pos.y + .7, this.pos.z, dx / d, 0, dz / d, Math.min(d, 2.4)) < Math.min(d, 2.4)) { if (ph.dir(this.pos.x, this.pos.z, this.dirv)) return { x: this.dirv.x + dz / d * this.side * .6, z: this.dirv.z - dx / d * this.side * .6 }; } return { x: dx, z: dz }; }
  /** Decides how to fight: shoot, take cover, circle, flank or attack when it is this enemy's turn. */
  engage(dt, d) {
    const G = this.G, p = G.player, T = this.T, D = G.director; if (p.dead) return [null, 0, null]; const toP = yawTo(this.pos, p.pos); if (Math.abs(this.pos.y - p.pos.y) > 2.2 && d < 5 && !T.ranged) { const a = this.slot; return [{ x: p.pos.x + Math.sin(a) * 6 - this.pos.x, z: p.pos.z + Math.cos(a) * 6 - this.pos.z }, T.speed * .6, toP]; }
    if (T.ranged) {
      if (d < 2.4 && this.cd < .8 && D.take(this, 'm')) { this.strike(pick(T.melee)); return [null, 0, toP]; }
      if (this.cd <= 0 && this.see && d < 24 && D.take(this, 'r')) { this.set('aim'); this.gun = { n: T.gun[0], w: 0, wind: .65 * G.diff.wind }; this.an.play('gunAim', { fade: .18, loop: true }); G.ui.mark(this, 'aim'); return [null, 0, toP]; }
      if (this.health.frac < .7 && !this.covered || this.cd > 1.6 && Math.random() < dt * .8) { const c = G.world.cover(this.pos, p.pos); if (c) { this.covered = true; this.coverP = c; this.hideFor = rand(1.2, 2.6); this.set('cover'); return [null, 0, null]; } }
      if (d < 6) { const a = toP + Math.PI + this.side * .5; return [{ x: Math.sin(a), z: Math.cos(a) }, T.speed * .75, toP]; } if (d > 15 || !this.see) return [this.path(p.pos), T.speed, null]; const a = toP + this.side * 1.5; if (Math.random() < dt * .35) this.side *= -1; return [{ x: Math.sin(a), z: Math.cos(a) }, 1.4, toP];
    }
    if (this.cd <= 0 && d < 9 && this.see && D.take(this, 'm')) this.turn = 1; if (this.turn) { if (!D.has(this)) this.turn = 0; else { const A = ATK[T.melee[0]]; if (d < A.range + A.lunge * .55 && this.see) { this.turn = 0; this.strike(pick(T.melee)); return [null, 0, toP]; } if (this.t > 5) { this.turn = 0; D.give(this); this.cd = 1; } return [this.path(p.pos), T.speed * 1.12, null]; } }
    if (d > 7 || !this.see) { this.t = Math.min(this.t, 1); return [this.path(p.pos), T.speed, null]; }
    // wait for a turn: spread around the player, elites drift towards the back
    this.slot += dt * this.side * (T.elite ? .75 : .28); if (Math.random() < dt * .2) this.side *= -1; const R = T.elite ? 3.8 : T.big ? 3.6 : 4.4, n = D.ring(this), a = n * .55 + this.slot * .5 + p.yaw * 0; const sx = p.pos.x + Math.sin(a) * R, sz = p.pos.z + Math.cos(a) * R, dx = sx - this.pos.x, dz = sz - this.pos.z, L = Math.hypot(dx, dz); if (L < .5) return [null, 0, toP]; return [{ x: dx, z: dz }, Math.min(T.speed * .75, L * 1.6), toP];
  }
  strike(name) { const A = this.atk = { ...ATK[name], name, hit: false }; this.set('attack'); this.aw = 1 / this.G.diff.wind; this.asp = (A.speed || 1); this.an.play(A.clip, { fade: .1, speed: this.asp * this.aw }); this.ct = 0; this.G.ui.mark(this, A.red ? 'red' : 'atk'); this.warned = true; if (Math.random() < .5) this.say('vShout', .4); this.dist = clamp(this.pd - 1.3 - this.r, 0, A.lunge); }
  attackUpdate(dt, d) {
    const A = this.atk, G = this.G, p = G.player; if (!A) { this.set('chase'); return; } const wind = this.ct < A.act[0]; this.ct += dt * this.asp * (wind ? this.aw : 1); if (this.an.act) this.an.act.speed = this.asp * (wind ? this.aw : 1); if (wind) { this.yaw = turnTo(this.yaw, yawTo(this.pos, p.pos), dt * (this.T.big ? 2.2 : 6) * (this.ct < A.act[0] * .75 ? 1 : .25)); const from = A.act[0] * .55; if (this.ct > from) { const v = this.dist / (A.act[0] - from) * this.asp; this.vel.x = Math.sin(this.yaw) * v; this.vel.z = Math.cos(this.yaw) * v; } else { this.vel.x *= Math.exp(-10 * dt); this.vel.z *= Math.exp(-10 * dt); } } else { this.vel.x *= Math.exp(-12 * dt); this.vel.z *= Math.exp(-12 * dt); }
    if (!wind && !A.snd) { A.snd = 1; G.audio.play(A.heavy ? 'slashH' : 'slash', { pos: this.pos, vol: .5, pitch: .75 }); if (A.slam) { const at = V3(this.pos.x + Math.sin(this.yaw) * 1.7 * this.scale, this.pos.y, this.pos.z + Math.cos(this.yaw) * 1.7 * this.scale); G.fx.ring(at, A.slam * 1.3, 0xffa040, .4); G.fx.dust(at, 14); G.fx.decal('crack', at.x, at.y, at.z, A.slam * 1.2, 12); G.audio.play('slam', { pos: at }); G.cam.shake(clamp(1.1 - d / 14, 0, .7)); } }
    if (!wind && this.ct < A.act[1] && !A.hit) { const dy = Math.abs(p.pos.y - this.pos.y); if (d < A.range * (this.scale > 1.2 ? this.scale : 1) + p.r && dy < 1.7 && Math.abs(wrapPi(yawTo(this.pos, p.pos) - this.yaw)) < A.arc / 2) { A.hit = true; this.hitPlayer(A); } }
    const end = A.end || CLIPS[A.clip].dur - .1; if (A.next && this.ct > A.act[1] + .12 && d < 4 && !A.chained) { A.chained = 1; if (Math.random() < .7) { this.strike(A.next); return; } } if (this.ct >= end) { this.release(); this.cd = rand(1, 2.4) * G.diff.cd * (this.T.elite ? .7 : 1); this.set('chase'); }
  }
  hitPlayer(A) { const r = this.G.player.takeHit({ dmg: A.dmg, pos: this.pos, heavy: A.heavy, unblock: A.red, push: A.heavy ? 8 : 4, from: this }); if (r === 'parry') { this.release(); this.poise -= 60; if (this.T.big && this.poise > 0) { this.an.play('stagger', { fade: .05 }); this.hurtT = .7; this.set('hurt'); } else this.stun(); } return r; }
  shoot() { const G = this.G, p = G.player, m = this.char.world('hand_R'); m.x += Math.sin(this.yaw) * .5; m.z += Math.cos(this.yaw) * .5; m.y += .06; const lead = .12, t = V3(p.pos.x + p.vel.x * lead, p.pos.y + (p.crouch ? .75 : 1.15), p.pos.z + p.vel.z * lead).sub(m); const L = t.length(); const s = G.diff.spread * .05; t.x += rand(-s, s) * L; t.y += rand(-s, s) * L * .5; t.z += rand(-s, s) * L; G.shots.fire(m, t.normalize(), 34, this.T.gun[2], this, this.T.tint || [1, .6, .2]); G.fx.light(m, 0xffb060, 14, .06, 8); G.fx.add.add(m.x, m.y, m.z, 0, 0, 0, .05, .4, .2, 5, 3, 1.2, 1); G.audio.play('shot', { pos: m, vol: .5, gap: .02 }); this.an.play('gunShot', { fade: .02, hold: true }); }
  endGun(cd) { this.release(); this.an.stop(.25); this.cd = cd * this.G.diff.cd; this.set('chase'); }
  /** Elites read the hero's swing and slip away from it. */
  onPlayerSwing(a) { const T = this.T; if (!T.dodge || this.dead || !['chase'].includes(this.state) || this.pd > 4.2 || !this.see) return; if (Math.random() < T.dodge * (this.G.player.rage > 0 ? .4 : 1) * this.G.diff.dodge) { const y = yawTo(this.G.player.pos, this.pos) + this.side * rand(.5, 1.4); this.dv = { x: Math.sin(y), z: Math.cos(y) }; this.set('dodge'); this.an.play('knockback', { fade: .05, speed: 1.4 }); this.G.audio.play('dodge', { pos: this.pos, vol: .4 }); } }
  stun() { this.release(); this.set('stun'); this.poise = 0; this.an.play('stun', { fade: .12, loop: true }); this.G.ui.mark(this, 'fin'); this.G.audio.play('clang', { pos: this.pos, vol: .4 }); }
  takeHit(h) {
    const G = this.G; if (this.dead || this.state === 'fin') return 'dodge'; if (this.state === 'dodge' && this.t < .32 && !h.nova) { return 'dodge'; } if (!this.alerted) { h.dmg *= 2; h.stag *= 3; G.ui.toast('Ambush'); this.alert(); } if (this.state === 'stun') h.dmg *= 1.35; if (this.armored && !h.big && this.state !== 'stun') h.dmg *= .6; const d = this.health.damage(h.dmg); G.ui.damage(this, d, h.crit || h.big); this.char.set('uFlash', .38); this.flashT = .07; this.poise -= h.stag; const dir = h.dir; this.an.flinch(-.28 * (h.big ? 1.6 : 1), (h.side || 1) * .5, (h.side || 1) * .12); G.onHit(this, d);
    if (this.health.hp <= 0) { this.die(h.launch || h.push > 6 ? 'fly' : 'hit', h); return 'hit'; } if (Math.random() < .5) this.say(Math.random() < .5 ? 'vHurt' : 'vHurt2', .5);
    const fixed = this.noStagger || this.armored && this.poise > 0; if (this.state === 'stun') { this.vel.addScaledVector(dir, 1.5); this.t = Math.max(0, this.t - .3); return 'hit'; } if (fixed) { this.vel.addScaledVector(dir, h.push * .15); return 'hit'; }
    if (h.launch && !this.T.big || h.trip && !this.T.big || this.state === 'fly') { this.release(); this.vy = h.launch || h.juggle || (h.trip ? 3 : 3.4); this.grounded = false; this.vel.copy(dir).multiplyScalar(h.push * .8); if (this.state !== 'fly') this.an.play('fly', { fade: .06, hold: true }); this.set('fly'); return 'hit'; }
    if (this.poise <= 0) { this.stun(); this.vel.copy(dir).multiplyScalar(h.push * .8); return 'hit'; } if (this.state === 'lie' || this.state === 'rise') return 'hit'; this.release(); this.vel.copy(dir).multiplyScalar(h.push); this.an.play(h.big ? 'stagger' : h.side < 0 ? 'hurtL' : 'hurtR', { fade: .04 }); this.hurtT = h.big ? .62 : .36; this.set('hurt'); this.cd = Math.max(this.cd, .5); return 'hit';
  }
  die(kind, h) { const G = this.G; this.dead = true; this.release(); this.t = 0; this.say('vDie', .7); if (kind !== 'fin') { if (kind === 'fly' && h) { this.vel.copy(h.dir).multiplyScalar(Math.max(5, h.push)); this.vy = 3.6; this.grounded = false; this.an.play('fly', { fade: .05, hold: true }); this.flying = 1; } else { this.an.play(pick(['dieB', 'dieF', 'dieS', 'Death01']), { fade: .08, hold: true }); if (h) this.vel.copy(h.dir).multiplyScalar(2); } } G.onKill(this, kind); }
  deadUpdate(dt) { if (this.flying && this.grounded) { this.flying = 0; this.an.play('lie', { fade: .08, hold: true }); this.G.audio.play('land', { pos: this.pos, vol: .6 }); this.G.fx.dust(this.pos, 5); } this.vel.x *= Math.exp(-3.5 * dt); this.vel.z *= Math.exp(-3.5 * dt); this.physics(dt); if (this.t > 1.6 && !this.bled) { this.bled = 1; this.G.fx.decal('blood', this.pos.x, this.pos.y, this.pos.z, 1.9, 16); } if (this.t > 7) { this.sink = (this.sink || 0) + dt * .35; if (this.sink > .7) this.gone = true; } }
  physics(dt) {
    const ph = this.G.world.phys, p = this.pos; if (this.state === 'fin' && !this.dead) return; p.x += this.vel.x * dt; p.z += this.vel.z * dt; if (!this.dead || this.t < 2) ph.push(p, this.r, this.h, .5); const g = ph.ground(p.x, p.z, p.y, .55, .1); if (this.grounded) { if (g < p.y - .7) { this.grounded = false; this.vy = 0; } else p.y = damp(p.y, g, 18, dt); } else { this.vy -= 20 * dt; p.y += this.vy * dt; if (p.y <= g && this.vy <= 0) { p.y = g; this.grounded = true; this.vy = 0; if (this.o.drop) { this.o.drop = 0; this.G.fx.dust(p, 6); this.G.audio.play('land', { pos: p, vol: .4 }); } } }
  }
  anim(dt) {
    const v = Math.hypot(this.vel.x, this.vel.z), a = this.an, W = this.W; if (!this.dead) { if (v > .3 && ['patrol', 'chase', 'cover', 'custom'].includes(this.state)) { const k1 = clamp(v / 1.2), k2 = clamp((v - 1.9) / 1.6), k3 = clamp((v - 4.6) / 1.6); let ly = wrapPi(Math.atan2(this.vel.x, this.vel.z) - this.yaw), dir = 1; if (Math.abs(ly) > 1.75) { ly = wrapPi(ly + Math.PI); dir = -1; } const base = (W.walk * (1 - k2) + W.jog * k2) * (1 - k3) + W.run * k3; a.setLoco([[this.aware >= 1 ? this.idle : 'Idle_Loop', 1 - k1], ['Walk_Loop', k1 * (1 - k2)], ['Jog_Fwd_Loop', k2 * (1 - k3)], ['Sprint_Loop', k3]], clamp(v / base, .5, 1.6) * dir); a.legYaw = damp(a.legYaw, clamp(ly, -1.2, 1.2), 9, dt); if (this.lid !== 'm') { a.snap(.2); this.lid = 'm'; } this.stepD = (this.stepD || 0) + v * dt; if (this.stepD > 1.5) { this.stepD = 0; if (this.pd < 18) this.G.footstep(this.pos, this.T.big ? .5 : .16, this.T.big ? .6 : 1); } } else { const id = this.aware >= 1 || this.friendly ? this.idle : 'Idle_Loop'; a.setLoco([[id, 1]], 1); a.legYaw = damp(a.legYaw, 0, 9, dt); if (this.lid !== id) { a.snap(.2); this.lid = id; } } if (this.state === 'aim') { const p = this.G.player.pos; a.aimPitch = damp(a.aimPitch, clamp(-Math.atan2(p.y - this.pos.y, Math.max(2, this.pd)), -.7, .7), 8, dt); } else a.aimPitch = damp(a.aimPitch, 0, 6, dt); }
    this.acc = (this.acc || 0) + dt; const cd = this.G.camera.position.distanceTo(this.pos); const f = cd > 38 ? 4 : cd > 24 ? 2 : 1; const r = this.char.root; const vis = cd < 75 * this.G.q.draw + 10; if (r.visible !== vis) r.visible = vis; if (++this.lod % f === 0 && vis) { a.update(this.acc); this.acc = 0; this.char.face(dt * f); r.position.set(this.pos.x, this.pos.y - (this.sink || 0), this.pos.z); r.rotation.y = this.yaw; r.updateMatrixWorld(true); if (this.char.cloth) this.char.cloth.update(dt * f, this.scale); const sh = cd < 26; if (sh !== this.sh) { this.sh = sh; this.char.shadows(sh); } }
    if (this.char.blades.length && this.trail) { const on = this.state === 'attack' && this.atk && this.ct > this.atk.act[0] - .05 && this.ct < this.atk.act[1] + .05 || this.trailOn; if (on) { const b = this.char.blades[1]; this.trail.push(b.base.getWorldPosition(V3()), b.tip.getWorldPosition(V3())); } }
  }
  dispose() { this.release(); this.char.dispose(); }
}
/** Hands out attack turns so that groups pressure the player without all striking at once. */
export class Director {
  constructor(G) { this.G = G; this.m = new Set(); this.r = new Set(); }
  take(e, k) { const S = this[k], max = k === 'm' ? this.G.diff.melee : this.G.diff.ranged; for (const x of S) if (x.dead || x.gone) S.delete(x); if (S.has(e)) return true; if (S.size >= max) return false; S.add(e); return true; }
  has(e) { return this.m.has(e) || this.r.has(e); }
  give(e) { this.m.delete(e); this.r.delete(e); }
  ring(e) { let i = 0; for (const x of this.G.enemies) { if (x === e) return i; if (!x.dead && !x.T.ranged) i++; } return i; }
  clear() { this.m.clear(); this.r.clear(); }
}
