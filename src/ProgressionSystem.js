// Experience, levels and the upgrade tree.
export const UPGRADES = [
  { id: 'hp', name: 'Tempered Frame', max: 5, cost: [1, 1, 2, 2, 3], text: v => `Maximum health ${100 + v * 20}`, icon: 'M16 27C6 20 4 14 6 9C9 4 15 6 16 10C17 6 23 4 26 9C28 14 26 20 16 27Z' },
  { id: 'regen', name: 'Restless Blood', max: 5, cost: [1, 1, 2, 2, 3], text: v => `Regenerate ${5 + v * 2.2} health a second, starting after ${(4 - v * .4).toFixed(1)}s`, icon: 'M13 5H19V13H27V19H19V27H13V19H5V13H13Z' },
  { id: 'surge', name: 'Kiln Heart', max: 3, cost: [2, 2, 3], text: v => `Surge heal restores ${45 + v * 12}% every ${22 - v * 4}s`, icon: 'M16 4L20 14L28 16L20 18L16 28L12 18L4 16L12 14Z' },
  { id: 'dmg', name: 'Honed Glass', max: 5, cost: [1, 2, 2, 3, 3], text: v => `Blade damage +${v * 12}%`, icon: 'M5 27C12 24 22 16 27 5C28 17 20 26 9 29Z' },
  { id: 'atk', name: 'Quick Hands', max: 4, cost: [1, 2, 2, 3], text: v => `Attack speed +${v * 6}%`, icon: 'M18 3L7 18H15L13 29L25 13H17Z' },
  { id: 'dodge', name: 'Smoke Step', max: 3, cost: [1, 2, 3], text: v => `Longer dodge, and a perfect dodge window of ${(.2 + v * .04).toFixed(2)}s`, icon: 'M6 16H20M14 8L22 16L14 24M26 7V25' },
  { id: 'ext', name: 'Cinder Wheel', max: 1, cost: [2], text: v => v ? 'Fifth light attack unlocked: a spinning double hit' : 'Adds a fifth light attack that hits all around you', icon: 'M16 5A11 11 0 1 1 5 16M16 10A6 6 0 1 1 10 16' },
  { id: 'fin', name: 'Executioner', max: 2, cost: [2, 3], text: v => ['Adds an overhead finisher', 'Overhead finisher unlocked. Next: finishers erupt and hit nearby enemies', 'Finishers erupt and hit nearby enemies'][v], icon: 'M16 4L19 13L28 16L19 19L16 28L13 19L4 16L13 13Z' },
  { id: 'rage', name: 'Overburn', max: 4, cost: [1, 2, 2, 3], text: v => `Overburn lasts ${9 + v * 1.5}s and the meter fills ${v * 15}% faster`, icon: 'M16 3C18 10 25 12 24 20C23 26 19 29 16 29C12 29 8 26 8 20C8 16 11 15 12 10C14 12 15 14 15 16C17 13 17 8 16 3Z' },
  { id: 'refl', name: 'Mirror Guard', max: 1, cost: [3], text: v => v ? 'Blocked shots fly back at the shooter' : 'Blocking sends shots back at the shooter, not only a perfect parry', icon: 'M16 4L26 8V16C26 22 21 26 16 28C11 26 6 22 6 16V8Z' },
];
export const xpFor = l => 160 + l * 90;
export class ProgressionSystem {
  constructor(save) { this.save = save; this.cache = null; }
  get d() { return this.save.data; }
  up(id) { return this.d.up[id] || 0; }
  /** Every number the hero's systems read, with upgrades applied. */
  stats() {
    if (this.cache) return this.cache; const u = id => this.up(id); return this.cache = { hp: 100 + u('hp') * 20 + (this.d.level - 1) * 2, regenDelay: 4 - u('regen') * .4, regen: 5 + u('regen') * 2.2, surge: .45 + u('surge') * .12, surgeCd: 22 - u('surge') * 4, dmg: 1 + u('dmg') * .12 + (this.d.level - 1) * .015, atk: 1.06 + u('atk') * .06, ext: u('ext'), fin: u('fin'), dodgeV: 11.5 + u('dodge') * .9, dodgeCd: .62 - u('dodge') * .05, iframes: .36 + u('dodge') * .03, perfect: .2 + u('dodge') * .04, rageGain: 1 + u('rage') * .15, rageT: 9 + u('rage') * 1.5, reflect: u('refl') };
  }
  cost(U) { return U.cost[this.up(U.id)]; }
  buy(id) { const U = UPGRADES.find(x => x.id === id), v = this.up(id); if (v >= U.max || this.d.points < U.cost[v]) return false; this.d.points -= U.cost[v]; this.d.up[id] = v + 1; this.cache = null; this.save.save(); return true; }
  refund() { let n = 0; for (const U of UPGRADES) for (let i = 0; i < this.up(U.id); i++) n += U.cost[i]; this.d.points += n; this.d.up = {}; this.cache = null; this.save.save(); return n; }
  /** Adds experience and returns how many levels were gained. */
  add(n) { this.d.xp += Math.round(n); let g = 0; while (this.d.xp >= xpFor(this.d.level)) { this.d.xp -= xpFor(this.d.level); this.d.level++; this.d.points += 2; g++; } if (g) this.cache = null; return g; }
}
