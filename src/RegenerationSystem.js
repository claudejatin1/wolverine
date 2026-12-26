// Corin's cinderglass blood: wounds knit shut on their own, and a surge heals a large amount at once with a cooldown.
import { damp, clamp } from './util.js';
export class RegenerationSystem {
  constructor(p) { this.p = p; this.cd = 0; this.active = false; this.glow = 0; this.wound = 0; this.surge = 0; this.tick = 0; }
  get cooldown() { return this.p.st.surgeCd; }
  canSurge() { return this.cd <= 0 && this.p.health.frac < .98; }
  startSurge() { this.cd = this.cooldown; this.surge = 1.1; this.p.health.harden(.5, 5); }
  heavyHit() { this.p.health.harden(.3, 1.6); this.glow = Math.max(this.glow, .7); }
  update(dt) {
    const p = this.p, h = p.health; if (this.cd > 0) this.cd -= dt; let k = 0; this.active = !p.dead && h.since > p.st.regenDelay && h.hp < h.max;
    if (this.active) { h.heal(p.st.regen * dt * (p.rage > 0 ? 1.8 : 1)); k = .55; } if (this.surge > 0) { this.surge -= dt; h.heal(h.max * p.st.surge * dt / 1.1); k = 1.4; }
    if (!p.dead && h.frac < .3) k = Math.max(k, .5); this.glow = damp(this.glow, k, k > this.glow ? 6 : 2, dt); this.wound = damp(this.wound, 1 - h.frac, this.wound < 1 - h.frac ? 14 : 2.2, dt);
    p.char.set('uWound', clamp(this.wound * 1.15)); p.char.set('uHeal', this.glow); if (k > .3 && (this.tick -= dt) < 0) { this.tick = this.surge > 0 ? .03 : .16; p.G.fx.embers(p.pos, this.surge > 0 ? 4 : 1, [1, .4, .1], .35, 1.4); }
  }
}
