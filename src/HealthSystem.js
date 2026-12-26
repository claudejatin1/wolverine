// Health with temporary resistance, shared by the player and enemies.
import { clamp } from './util.js';
export class HealthSystem {
  constructor(max) { this.max = max; this.hp = max; this.resist = 0; this.resT = 0; this.since = 99; }
  get frac() { return clamp(this.hp / this.max); }
  damage(n) { const d = n * (1 - (this.resT > 0 ? this.resist : 0)); this.hp = Math.max(0, this.hp - d); this.since = 0; return d; }
  heal(n) { this.hp = Math.min(this.max, this.hp + n); }
  harden(k, t) { this.resist = k; this.resT = Math.max(this.resT, t); }
  update(dt) { this.since += dt; if (this.resT > 0) this.resT -= dt; }
}
