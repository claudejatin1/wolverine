// The heart of the game: renderer, frame loop, time control, spawning, scoring and mode changes.
import * as THREE from '../vendor/three.js';
import { V3, clamp, damp, rand, pick, dist2, yawTo } from './util.js';
import { U, bake } from './Materials.js';
import { Character, loadCharacter } from './CharacterModel.js';
import { setRig } from './CharacterAnimation.js';
import { buildMoves } from './Moves.js';
import { PRESETS, recommend, isTouch } from './Settings.js';
import { SaveManager } from './SaveManager.js';
import { InputManager } from './InputManager.js';
import { MobileControls } from './MobileControls.js';
import { CameraController } from './CameraController.js';
import { AudioManager } from './AudioManager.js';
import { Effects } from './Effects.js';
import { WorldManager, LEVELS } from './WorldManager.js';
import { PlayerController } from './PlayerController.js';
import { Enemy, Director, TYPES, preload } from './EnemyAI.js';
import { Boss, BOSSES } from './BossController.js';
import { Shots, Hazards } from './Projectiles.js';
import { ProgressionSystem } from './ProgressionSystem.js';
import { MissionManager } from './MissionManager.js';
import { UIManager } from './UIManager.js';
import { PostProcessing } from './PostProcessing.js';
import { LOOKS } from './Cast.js';
const DIFF = { easy: { hp: .75, dmg: .55, wind: 1.3, cd: 1.35, melee: 1, ranged: 1, spread: 1.6, dodge: .6 }, normal: { hp: 1, dmg: .85, wind: 1.08, cd: 1, melee: 2, ranged: 1, spread: 1, dodge: 1 }, hard: { hp: 1.25, dmg: 1.25, wind: .9, cd: .75, melee: 3, ranged: 2, spread: .7, dodge: 1.4 } };
const frame = () => new Promise(r => { let d = 0; const f = () => { if (!d) { d = 1; r(); } }; requestAnimationFrame(() => setTimeout(f, 0)); setTimeout(f, 80); });
export class GameEngine {
  constructor(canvas) {
    this.canvas = canvas; this.save = new SaveManager(); this.s = this.save.settings; this.prog = new ProgressionSystem(this.save); this.time = 0; this.enemies = []; this.state = 'boot'; this.locked = false; this.score = 0; this.scale = 1; this.dyn = 1; this.slowT = 0; this.slowK = 1; this.stopT = 0; this.acc = 0; this.last = 0; this.fps = 60;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); this.renderer.setPixelRatio(1); this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.info.autoReset = true; this.rec = recommend(this.renderer.getContext());
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(58, 1, .12, 400); this.input = new InputManager(this.s, canvas); this.mobile = new MobileControls(this.input, this.s, document.getElementById('touch')); this.cam = new CameraController(this.camera, this.s); this.audio = new AudioManager(this.s); this.shots = new Shots(this); this.hazards = new Hazards(this); this.director = new Director(this); this.world = new WorldManager(this); this.post = new PostProcessing(this.renderer); this.ui = new UIManager(this); this.mission = new MissionManager(this); this.applyQuality(true); this.resize();
    addEventListener('resize', () => this.resize()); addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250)); document.addEventListener('visibilitychange', () => { if (document.hidden) { this.audio.suspend(true); if (this.state === 'play') this.pause(true); } else this.audio.suspend(false); }); canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ui.fatal('The graphics driver was reset. Reload the page to continue. Your progress is saved.'); }); this.input.onPause = f => { if (this.state === 'play') this.pause(true); else if (this.state === 'pause' && f !== true) this.ui.back(); else return false; };
  }
  get diff() { return DIFF[this.s.difficulty] || DIFF.normal; }
  /* ---- quality ---- */
  /** Merges the preset with individual overrides. Returns true when the level has to be rebuilt. */
  applyQuality(first) { const id = this.s.preset === 'auto' ? this.rec : this.s.preset; const o = this.q; const q = this.q = { ...PRESETS[id], ...this.s.gfx, id }; q.cheapLF = q.post === 0; q.aoMaps = q.post >= 1; this.renderer.shadowMap.enabled = q.shadow > 0; this.dyn = 1; this.post.configure(q); this.post.setSize(this.W || 2, this.H || 2); if (!first) { this.resize(); this.camera.far = 400; } return !!o && ['shadow', 'particles', 'texSize', 'post', 'draw', 'aniso'].some(k => o[k] !== q[k]); }
  resize() { const w = Math.max(2, innerWidth), h = Math.max(2, innerHeight), r = Math.min(devicePixelRatio || 1, isTouch ? 2 : 1.5) * this.q.scale * this.dyn; const W = Math.max(2, Math.round(w * r)), H = Math.max(2, Math.round(h * r)); this.vw = w; this.vh = h; if (W !== this.W || H !== this.H) { this.W = W; this.H = H; this.renderer.setSize(W, H, false); this.post.setSize(W, H); } this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.ui.resize && this.ui.resize(w, h); }
  /* ---- start-up ---- */
  async boot() { const ui = this.ui; await ui.progress('Waking the hero', .1); this.heroDef = await loadCharacter('hero'); setRig(this.heroDef); await ui.progress('Forging the moves', .3); await frame(); buildMoves(); Character.suitTex = bake(this.renderer, 'suit', 512, .12); await ui.progress('Warming the kiln', .6); }
  async enter(level, setup) {
    this.state = 'load'; this.input.enabled = false; this.mobile.show(false); this.ui.hud(false); this.ui.loading(true, LEVELS[level].config.name); const tick = async (t, k) => { await this.ui.progress(t, k); await frame(); };
    try {
      await tick('Clearing the ashes', .04); this.clear(); if (this.world.name !== level || !this.world.group || this.dirty) { if (this.player) this.dropPlayer(); this.freshFx(); await this.world.load(level, tick); this.dirty = false; } else this.world.resetProps(); if (!this.player) this.player = new PlayerController(this, this.heroDef); this.player.applyStats(); this.player.revive(); this.player.meter = 0; this.score = 0; this.level = 0; this.mission.begin(); this.ui.clearTalk(); await setup(tick); await tick('Compiling shaders', .82); this.world.update(.016); this.player.update(.016); this.cam.snap = true; this.cam.update(.016, .016, this.player, this.world, this.input, {}); for (const e of this.enemies) e.anim(.016); this.renderer.compile(this.scene, this.camera); await tick('Stepping inside', .93); this.render(.016); await tick('Ready', 1);
      this.audio.ambience(LEVELS[level].config.ambience); this.audio.music(LEVELS[level].config.music); this.ui.loading(false); this.ui.hud(true); this.state = 'play'; this.resume(true);
    } catch (e) { console.error(e); this.ui.fatal('This level could not be loaded: ' + e.message); }
  }
  freshFx() { if (this.fx) { this.fx.clear(); this.fx.weather(null); const drop = [this.fx.add.mesh, this.fx.alp.mesh, ...this.fx.rings.map(r => r.m), ...this.fx.lights.map(l => l.l), ...this.fx.trails.map(t => t.mesh)]; for (const o of drop) { o.removeFromParent(); if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); } } this.fx = new Effects(this.scene, this.q, this.s); }
  dropPlayer() { this.player.char.dispose(); this.player = null; }
  clear() { for (const e of this.enemies) e.dispose(); this.enemies = []; this.shots.clear(); this.hazards.clear(); this.director.clear(); this.ui.boss(null); this.ui.clearMarks(); this.slowT = this.stopT = 0; this.locked = false; this.leash = null; this.cam.cine = null; if (this.player) { this.player.lock = null; this.player.after = null; } }
  pause(show) { if (this.state !== 'play') return; this.state = 'pause'; this.input.enabled = false; this.input.unlock(); this.mobile.show(false); this.audio.intensity(0); if (show) this.ui.open('pause'); }
  resume(first) { this.state = 'play'; this.input.clear(); this.input.enabled = true; this.mobile.show(isTouch || this.input.device === 'touch'); this.ui.closeAll(); this.last = performance.now(); if (!first && !isTouch && this.input.device === 'keys') this.input.lock(); }
  /* ---- time ---- */
  stop(t) { this.stopT = Math.max(this.stopT, t); }
  slow(k, d) { this.slowK = k; this.slowT = Math.max(this.slowT, d); }
  start() { const f = t => { requestAnimationFrame(f); this.tick(t); }; requestAnimationFrame(f); }
  tick(t) {
    const cap = this.q.fps, el = t - this.last; if (cap && el < 1000 / cap - 2.5) return; const raw = el / 1000; this.last = t; if (raw <= 0) return; this.fps += (1 / raw - this.fps) * .06; if (this.state !== 'play' && this.state !== 'menu3d') { if (this.state === 'pause' && !this.pausedDrawn) { this.pausedDrawn = true; } return; } this.pausedDrawn = false; this.step(Math.min(raw, .05)); this.adapt(raw);
  }
  /** Lowers or raises the internal resolution to hold the frame rate. */
  adapt(raw) { if (this.s.dynamic === false || document.hidden) return; const T = 1 / (this.q.fps || 60); this.slowF = (this.slowF || 0) * .97 + raw * .03; this.aT = (this.aT || 0) + raw; if (this.aT < 1.6) return; const r = this.slowF / T; if (r > 1.22 && this.dyn > .55) { this.dyn = Math.max(.55, this.dyn * .88); this.resize(); this.aT = 0; } else if (r < 1.05 && this.dyn < 1) { this.dyn = Math.min(1, this.dyn * 1.06); this.resize(); this.aT = -2; } else this.aT = 1; }
  step(rdt) {
    if (this.slowT > 0) { this.slowT -= rdt; if (this.slowT <= 0) this.audio.slow(false); else if (!this.wasSlow) this.audio.slow(true); } this.wasSlow = this.slowT > 0; let ts = this.slowT > 0 ? this.slowK : 1; if (this.stopT > 0) { this.stopT -= rdt; ts = .02; } this.tsS = this.stopT > 0 ? ts : damp(this.tsS ?? 1, ts, 18, rdt); const dt = rdt * this.tsS; this.time += dt; U.time.value = this.time;
    const p = this.player; this.input.update(rdt); this.navT = (this.navT || 0) - dt; if (this.navT < 0) { this.navT = .3; this.world.phys.flow(p.pos.x, p.pos.z); } let near = 99, alive = 0, boss = null; for (const e of this.enemies) if (!e.dead && !e.friendly && (e.alerted || e.boss)) { near = Math.min(near, dist2(e.pos, p.pos)); alive++; if (e.boss && e.state !== 'intro') boss = e; } this.inCombat = near < 16; p.update(dt); if (p.lock && (p.lock.dead || dist2(p.lock.pos, p.pos) > 24)) p.lock = p.lock.boss ? null : p.combat.pick(14); for (const e of this.enemies) e.update(dt); for (let i = this.enemies.length; i--;) if (this.enemies[i].gone) { this.enemies[i].dispose(); this.enemies.splice(i, 1); }
    const Q = this.leash; if (Q) for (const o of [p, boss]) if (o) { o.pos.x = clamp(o.pos.x, Q[0], Q[2]); o.pos.z = clamp(o.pos.z, Q[1], Q[3]); }
    this.shots.update(dt); this.hazards.update(dt); this.world.update(dt); this.mission.update(dt); this.fx.update(dt); const mm = this.moving; this.cam.update(dt, rdt, p, this.world, this.input, { lock: p.lock, combat: this.inCombat, boss }); this.audio.listen(this.camera.position, this.cam.yaw + Math.PI); this.cT = damp(this.cT || 0, boss ? 1 : this.inCombat ? .55 + Math.min(.4, alive * .08) : 0, 1, rdt); this.audio.intensity(this.cT); this.save.data.stats.time += dt; this.ui.update(rdt); this.render(rdt);
  }
  render(dt) { const p = this.player; this.world.preRender && this.world.preRender(this); this.post.render(this.scene, this.camera, { rage: p ? p.rageV || 0 : 0, hurt: p ? clamp(1 - p.health.frac * 2.4) : 0, time: this.time, slow: this.wasSlow ? 1 : 0, dt }); }
  /* ---- actors ---- */
  async load(types) { await preload(types); }
  /** Adds an enemy or boss. Its model must be loaded with `load` first. */
  spawn(type, x, z, o = {}) { const L = LOOKS[(TYPES[type] || BOSSES[type] || { look: type }).look]; const def = this.defs[L.def]; const y = o.y ?? this.world.phys.ground(x, z, o.floor ?? this.world.phys.height(x, z) + .3, .4); const e = BOSSES[type] ? new Boss(this, type, def, { x, y, z }, o) : new Enemy(this, type, def, { x, y, z }, o); this.enemies.push(e); if (o.alert && !e.boss) { e.alerted = true; } return e; }
  get defs() { return this._d || (this._d = {}); }
  async need(types) { for (const t of new Set(types)) { const d = LOOKS[(TYPES[t] || BOSSES[t] || { look: t }).look].def; if (!this.defs[d]) this.defs[d] = await loadCharacter(d); } }
  /** Reinforcements appear on free ground near a point. */
  spawnNear(types, c, r) { let n = 0; for (const t of types) for (let k = 0; k < 24; k++) { const a = rand(6.28), d = rand(r * .6, r * 1.3), x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; if (this.world.phys.free(x, z) && dist2({ x, z }, this.player.pos) > 4) { const e = this.spawn(t, x, z, { alert: true }); this.arrive(e); n++; break; } } return n; }
  arrive(e) { this.fx.smoke(e.pos, 10, { c: [.12, .12, .13], s: .6, a: .7 }); this.fx.ring(e.pos, 1.8, 0xff6a30, .4); e.set('notice'); }
  explode(p, r, dmg) { this.fx.explosion(p, r); this.audio.play('boom', { pos: p }); this.cam.shake(clamp(1.1 - dist2(p, this.player.pos) / 16, 0, .9)); for (const e of this.enemies) { const d = dist2(e.pos, p); if (!e.dead && !e.friendly && d < r) e.takeHit({ dmg: dmg * (1.2 - d / r * .6), dir: V3(e.pos.x - p.x, 0, e.pos.z - p.z).normalize(), push: 9, stag: 80, launch: 6, big: 1, from: this.player }); } if (dist2(this.player.pos, p) < r * .8 && Math.abs(this.player.pos.y - p.y) < 3) this.player.takeHit({ dmg: 26, pos: p, heavy: 1, unblock: 1, push: 11 }); for (const b of this.world.breakables) if (!b.broken && Math.hypot(b.x - p.x, b.z - p.z) < r * .85) { b.chain = 1; this.world.break(b, V3(b.x - p.x, 0, b.z - p.z).normalize()); } }
  /* ---- events ---- */
  onHit(e, d) { this.addScore(Math.round(d)); }
  onKill(e, kind) { if (e.friendly) return; this.save.data.stats.kills++; this.addXP(e.T.xp * (kind === 'fin' ? 1.4 : 1)); this.addScore(e.T.xp * 5); if (this.player.lock === e) this.player.lock = this.player.combat.pick(12); this.player.addRage(8); if (kind === 'fin' && this.prog.up('fin') > 1 && !e.boss) for (const o of this.enemies) if (o !== e && !o.dead && !o.friendly && dist2(o.pos, e.pos) < 4) { this.fx.ring(e.pos, 4, 0xff5a20, .4); o.takeHit({ dmg: 45, dir: V3(o.pos.x - e.pos.x, 0, o.pos.z - e.pos.z).normalize(), push: 8, stag: 60, big: 1, launch: 5, from: this.player }); } this.mission.onKill(e); }
  addScore(n) { this.score += Math.round(n * this.player.combat.mult); }
  addXP(n) { const g = this.prog.add(n); this.ui.xp(); if (g) { this.ui.banner('Level ' + this.prog.d.level, 'Two upgrade points earned'); this.audio.play('level'); this.player.applyStats(); this.player.health.heal(40); this.save.save(); } }
  footstep(pos, vol, pitch = 1) { const k = this.world.C.step; this.audio.play(pos.y > .8 && k === 'stepS' ? 'step' : k, { pos, vol, pitch, gap: .05 }); }
  interact() { const i = this.world.usable(this.player.pos); if (!i) return false; i.on = false; i.act(i); this.audio.play('uiOk', { vol: .6 }); return true; }
  respawn() { this.player.takeHit({ dmg: 15, pos: this.player.pos, unblock: 1 }); const c = this.mission.ck || [0, 0, 0]; this.player.place(c[0], this.world.phys.ground(c[0], c[1], 40, 99), c[1], c[2] || 0); this.cam.snap = true; }
  onDeath() { this.mission.onDeath(); }
}
