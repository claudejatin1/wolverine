// Saves progress and settings in this browser. Falls back to memory when storage is unavailable.
import { DEFAULTS } from './Settings.js';
const KEY = 'ashen-talon-save-v1', SET = 'ashen-talon-settings-v1';
const merge = (a, b) => { const o = Array.isArray(a) ? [...a] : { ...a }; for (const k in b || {}) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' ? merge(a[k], b[k]) : b[k]; return o; };
export const NEW_GAME = { started: false, mission: 0, unlocked: 0, xp: 0, level: 1, points: 0, up: {}, best: { score: 0, wave: 0, board: [] }, found: {}, stats: { kills: 0, time: 0, combo: 0 } };
export class SaveManager {
  constructor() { this.ok = true; this.data = merge(NEW_GAME, this.read(KEY)); this.settings = merge(DEFAULTS, this.read(SET)); }
  read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { this.ok = false; return null; } }
  write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { this.ok = false; return false; } }
  save() { return this.write(KEY, this.data); }
  saveSettings() { return this.write(SET, this.settings); }
  reset() { const { best, found } = this.data; this.data = merge(NEW_GAME, { best, found }); this.data.started = true; this.save(); }
}
