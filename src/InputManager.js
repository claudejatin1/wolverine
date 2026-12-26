// Keyboard, mouse and gamepad input. Touch controls feed the same actions, so gameplay code reads only this.
import { clamp } from './util.js';
export class InputManager {
  constructor(settings, canvas) {
    this.s = settings; this.canvas = canvas; this.move = { x: 0, y: 0 }; this.look = { x: 0, y: 0 }; this.held = {}; this.pressed = {}; this.touch = { x: 0, y: 0, held: {}, sprint: false }; this.enabled = false; this.zoom = 0; this.device = 'keys'; this.capture = null;
    const down = c => { if (this.capture) { const f = this.capture; this.capture = null; f(c); return true; } let used = false; for (const a in this.s.keys) if (this.s.keys[a] === c) { used = true; if (a === 'pause') { used = !!this.onPause && this.onPause() !== false; this.menuKey = used; continue; } if (this.enabled && !this.held[a]) this.pressed[a] = performance.now(); this.held[a] = true; } return used; };
    const up = c => { for (const a in this.s.keys) if (this.s.keys[a] === c) this.held[a] = false; };
    addEventListener('keydown', e => { if (/INPUT|SELECT/.test(e.target.tagName) && !this.capture) return; this.device = 'keys'; if (e.code === 'Escape' && this.onPause && !this.capture) { this.onPause(); return; } if (e.repeat && !this.capture) { if (this.enabled) e.preventDefault(); return; } this.menuKey = false; if (down(e.code) && (this.enabled || this.menuKey)) e.preventDefault(); });
    addEventListener('keyup', e => up(e.code)); addEventListener('blur', () => { this.held = {}; });
    addEventListener('mousedown', e => { if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return; if (this.capture) { e.preventDefault(); down('Mouse' + e.button); return; } if (!this.enabled || e.target.closest('button,.panel')) return; this.device = 'keys'; if (!document.pointerLockElement && !this.noLock) this.lock(); down('Mouse' + e.button); e.preventDefault(); });
    addEventListener('mouseup', e => up('Mouse' + e.button)); addEventListener('contextmenu', e => e.preventDefault());
    let lx = 0, ly = 0; addEventListener('mousemove', e => { if (!this.enabled) return; let dx = e.movementX, dy = e.movementY; if (!document.pointerLockElement) { if (!this.noLock) return; dx = e.clientX - lx; dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; } if (Math.abs(dx) > 300 || Math.abs(dy) > 300) return; this.look.x += dx * .0024 * this.s.sens; this.look.y += dy * .0021 * this.s.sens; });
    addEventListener('wheel', e => { if (this.enabled) this.zoom += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.enabled && this.wasLocked && this.onPause) this.onPause(true); this.wasLocked = !!document.pointerLockElement; });
  }
  lock() { try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { this.noLock = true; }); } catch { this.noLock = true; } }
  unlock() { this.wasLocked = false; if (document.pointerLockElement) document.exitPointerLock(); }
  /** True once per press; presses are buffered for a moment so that combos feel responsive. */
  take(a, buffer = 260) { const t = this.pressed[a]; if (t && performance.now() - t < buffer) { this.pressed[a] = 0; return true; } return false; }
  peek(a, buffer = 260) { const t = this.pressed[a]; return !!t && performance.now() - t < buffer; }
  is(a) { return !!(this.held[a] || this.touch.held[a] || this.pad && this.pad[a]); }
  press(a) { this.pressed[a] = performance.now(); }
  update(dt) {
    let x = (this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0), y = (this.is('forward') ? 1 : 0) - (this.is('back') ? 1 : 0); const L = Math.hypot(x, y); if (L > 1) { x /= L; y /= L; } if (Math.hypot(this.touch.x, this.touch.y) > .05) { x = this.touch.x; y = this.touch.y; }
    const g = navigator.getGamepads && [...navigator.getGamepads()].find(p => p && p.mapping === 'standard');
    if (g && this.enabled) { const dz = v => Math.abs(v) < .16 ? 0 : v, m = { jump: 0, dodge: 1, light: 2, heavy: 3, block: 4, finish: 5, crouch: 11, sprint: 10, claws: 12, heal: 13, rage: 7, lock: 6 }; if (dz(g.axes[0]) || dz(g.axes[1])) { x = dz(g.axes[0]); y = -dz(g.axes[1]); } this.look.x += dz(g.axes[2]) * dt * 3.2 * this.s.sens; this.look.y += dz(g.axes[3]) * dt * 2.2 * this.s.sens; const o = this.pad || {}; this.pad = {}; for (const a in m) { this.pad[a] = g.buttons[m[a]] && g.buttons[m[a]].pressed; if (this.pad[a] && !o[a]) { this.press(a); this.device = 'pad'; } } const st = g.buttons[9].pressed; if (st && !this.padStart && this.onPause) this.onPause(); this.padStart = st; }
    this.move.x = clamp(x, -1, 1); this.move.y = clamp(y, -1, 1);
  }
  clear() { this.pressed = {}; this.held = {}; this.touch.held = {}; this.look.x = this.look.y = 0; this.touch.x = this.touch.y = 0; }
}
