// Third-person action camera: orbit, collision, combat framing, lock-on, boss framing, finisher shots and trauma shake.
import * as THREE from '../vendor/three.js';
import { clamp, damp, dampAngle, lerp, wrapPi, V3 } from './util.js';
export class CameraController {
  constructor(cam, settings) { this.cam = cam; this.s = settings; this.yaw = 0; this.pitch = .16; this.dist = 4.4; this.cur = 4.4; this.zoom = 1; this.focus = V3(); this.trauma = 0; this.t = 0; this.fov = 58; this.kick = V3(); this.cine = null; this.idle = 0; this.off = .55; this.side = 1; }
  shake(k) { this.trauma = Math.min(1, this.trauma + k * this.s.shake); }
  punch(x, y, z) { this.kick.x += x; this.kick.y += y; this.kick.z += z; }
  /** Short authored shot: `fn(t, pos, target)` positions the camera for `dur` seconds. */
  shot(dur, fn, fov) { this.cine = { t: 0, dur, fn, fov }; }
  update(dt, rdt, p, world, input, ctx) {
    this.t += rdt; const cam = this.cam; const lx = input.look.x, ly = input.look.y; input.look.x = input.look.y = 0; if (input.zoom) { this.zoom = clamp(this.zoom + input.zoom * .1, .65, 1.6); input.zoom = 0; }
    this.yaw -= lx; this.pitch = clamp(this.pitch + ly * (this.s.invertY ? -1 : 1), -.55, 1.15); this.idle = Math.abs(lx) + Math.abs(ly) > .0005 ? 0 : this.idle + rdt;
    const T = ctx.lock; if (T) { const a = Math.atan2(T.pos.x - p.pos.x, T.pos.z - p.pos.z) + Math.PI; this.yaw = dampAngle(this.yaw, a, this.idle > .4 ? 5 : 1, rdt); this.pitch = damp(this.pitch, .2, this.idle > .4 ? 2 : 0, rdt); }
    else if (this.idle > 1.1 && p.speed > 2.5) { const a = wrapPi(p.moveYaw + Math.PI - this.yaw); if (Math.abs(a) < 2.4) this.yaw += a * (1 - Math.exp(-(input.device === 'touch' ? 1.5 : .7) * rdt)) * Math.min(1, Math.abs(Math.sin(a)) + .15); this.pitch = damp(this.pitch, .18, .7, rdt); }
    const combat = ctx.combat, boss = ctx.boss; let want = (combat ? 4.9 : 4.1) * this.zoom + (boss ? 1.5 : 0) + (p.sprinting ? .5 : 0) - (p.rage > 0 ? .3 : 0) - (p.crouch ? .5 : 0); this.dist = damp(this.dist, want, 3, rdt);
    const f = V3(p.pos.x, p.pos.y + (p.crouch ? 1.05 : 1.45), p.pos.z); if (boss && !T) { const d = Math.min(1, 8 / (Math.hypot(boss.pos.x - f.x, boss.pos.z - f.z) + 1)); f.x += (boss.pos.x - f.x) * .16 * d; f.z += (boss.pos.z - f.z) * .16 * d; }
    if (this.snap) { this.focus.copy(f); this.snap = false; } this.focus.x = damp(this.focus.x, f.x, 14, rdt); this.focus.z = damp(this.focus.z, f.z, 14, rdt); this.focus.y = damp(this.focus.y, f.y, 8, rdt);
    const cp = Math.cos(this.pitch), dir = V3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp), right = V3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); this.off = damp(this.off, combat ? .25 : .5, 3, rdt); const o = this.focus.clone().addScaledVector(right, this.off * this.side);
    let d = world.phys.ray(o.x, o.y, o.z, dir.x, dir.y, dir.z, this.dist + .35, 'noCam') - .35; for (const s of [-.28, .28]) d = Math.min(d, world.phys.ray(o.x + right.x * s, o.y + .1, o.z + right.z * s, dir.x, dir.y, dir.z, this.dist + .35, 'noCam') - .3); d = Math.max(.7, d); this.cur = d < this.cur ? damp(this.cur, d, 26, rdt) : damp(this.cur, d, 4, rdt);
    const pos = o.clone().addScaledVector(dir, this.cur); const gy = world.phys.height(pos.x, pos.z) + .3; if (pos.y < gy) pos.y = gy; let look = o; let fov = 58 + (p.sprinting ? 7 : 0) + (p.rage > 0 ? 5 : 0) + (innerWidth / innerHeight > 2 ? -4 : 0);
    const c = this.cine; if (c) { c.t += rdt; const k = Math.min(1, c.t / .16) * Math.min(1, (c.dur - c.t) / .3); const cp2 = V3(), ct = V3(); c.fn(c.t / c.dur, cp2, ct); const dd = cp2.clone().sub(ct), L = dd.length(); dd.divideScalar(L); const hit = world.phys.ray(ct.x, ct.y, ct.z, dd.x, dd.y, dd.z, L, 'noCam'); if (hit < L) cp2.copy(ct).addScaledVector(dd, Math.max(.8, hit - .3)); const w = clamp(k); const s = w * w * (3 - 2 * w); pos.lerp(cp2, s); look = o.clone().lerp(ct, s); fov = lerp(fov, c.fov || 46, s); if (c.t >= c.dur) this.cine = null; }
    this.trauma = Math.max(0, this.trauma - rdt * 1.7); const q = this.trauma * this.trauma, n = (a, b) => Math.sin(this.t * a) * Math.sin(this.t * b + 1.3); this.kick.multiplyScalar(Math.exp(-9 * rdt)); pos.add(this.kick); pos.x += n(47, 31) * q * .22; pos.y += n(53, 37) * q * .2; pos.z += n(43, 29) * q * .22;
    cam.position.copy(pos); cam.lookAt(look); cam.rotateZ(n(39, 27) * q * .05 + (this.roll || 0)); this.fov = damp(this.fov, fov, 6, rdt); if (Math.abs(cam.fov - this.fov) > .01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}
