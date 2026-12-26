// Touch controls: a joystick that appears under the thumb, drag-to-look, and large action buttons that can be rearranged.
import { clamp } from './util.js';
// Positions are offsets from the bottom right corner, in units of the button size.
export const BUTTONS = [
  { a: 'light', x: 1.15, y: 1.15, s: 1.4, icon: 'M5 27C12 24 22 16 27 5C28 17 20 26 9 29ZM4 20C10 18 16 13 19 6', label: 'Light' },
  { a: 'heavy', x: 2.65, y: .85, s: 1.1, icon: 'M4 26C8 14 14 8 28 4C24 18 18 24 6 28ZM16 4L28 16', label: 'Heavy' },
  { a: 'dodge', x: .8, y: 2.65, s: 1.05, icon: 'M6 16H20M14 8L22 16L14 24M26 7V25', label: 'Dodge' },
  { a: 'jump', x: 2.15, y: 2.2, s: 1.05, icon: 'M16 5L26 16H20V26H12V16H6Z', label: 'Jump' },
  { a: 'block', x: 3.8, y: .85, s: .95, icon: 'M16 4L26 8V16C26 22 21 26 16 28C11 26 6 22 6 16V8Z', label: 'Block', hold: true },
  { a: 'finish', x: 3.35, y: 2.05, s: .95, icon: 'M16 4L19 13L28 16L19 19L16 28L13 19L4 16L13 13Z', label: 'Finish' },
  { a: 'rage', x: 1.7, y: 3.45, s: .95, icon: 'M16 3C18 10 25 12 24 20C23 26 19 29 16 29C12 29 8 26 8 20C8 16 11 15 12 10C14 12 15 14 15 16C17 13 17 8 16 3Z', label: 'Burn' },
  { a: 'heal', x: 2.95, y: 3.15, s: .8, icon: 'M13 5H19V13H27V19H19V27H13V19H5V13H13Z', label: 'Heal' },
  { a: 'crouch', x: 4.7, y: 1.75, s: .72, icon: 'M6 10L16 20L26 10M8 26H24', label: 'Crouch' },
  { a: 'lock', x: 4.35, y: 2.75, s: .72, icon: 'M16 4V10M16 22V28M4 16H10M22 16H28M16 11A5 5 0 1 0 16 21A5 5 0 1 0 16 11', label: 'Lock' },
];
export class MobileControls {
  constructor(input, settings, root) {
    this.i = input; this.s = settings; this.el = root; this.vis = false; this.edit = false; this.stick = null; this.lookId = null;
    root.innerHTML = '<div class="stick"><i></i></div><div class="sprint-hint">Sprint</div>' + BUTTONS.map(b => `<div class="tb" data-a="${b.a}" role="button" aria-label="${b.label}"><svg viewBox="0 0 32 32"><path d="${b.icon}"/></svg><span>${b.label}</span></div>`).join('');
    this.base = root.querySelector('.stick'); this.knob = this.base.firstChild; this.hint = root.querySelector('.sprint-hint'); this.btn = {}; root.querySelectorAll('.tb').forEach(e => this.btn[e.dataset.a] = e); this.active = new Map();
    const o = { passive: false }; root.addEventListener('touchstart', e => this.start(e), o); root.addEventListener('touchmove', e => this.moveT(e), o); for (const n of ['touchend', 'touchcancel']) root.addEventListener(n, e => this.end(e), o);
    addEventListener('resize', () => this.layout()); this.layout();
  }
  show(v) { this.vis = v; this.el.classList.toggle('on', v); if (!v) this.release(); else this.layout(); }
  release() { this.active.clear(); this.stick = this.lookId = null; this.i.touch.x = this.i.touch.y = 0; this.i.touch.held = {}; this.i.touch.sprint = false; this.base.classList.remove('live'); for (const k in this.btn) this.btn[k].classList.remove('dn'); }
  layout() {
    const H = Math.min(innerHeight, innerWidth), W = innerWidth, u = this.u = clamp(H * .165, 50, 84) * this.s.touch.scale; this.el.style.opacity = this.edit ? 1 : this.s.touch.opacity;
    for (const b of BUTTONS) { const e = this.btn[b.a], p = this.s.touch.pos[b.a], d = u * b.s; const x = p ? p[0] * innerWidth : W - (b.x + .1) * u, y = p ? p[1] * innerHeight : innerHeight - (b.y - .02) * u; Object.assign(e.style, { width: d + 'px', height: d + 'px', left: clamp(x - d / 2, 0, W - d) + 'px', top: clamp(y - d / 2, 0, innerHeight - d) + 'px' }); }
    const s = u * 2; Object.assign(this.base.style, { width: s + 'px', height: s + 'px', left: u * .9 + 'px', top: innerHeight - s - u * .55 + 'px' }); this.home = [u * .9 + s / 2, innerHeight - s / 2 - u * .55];
  }
  start(e) {
    e.preventDefault(); this.i.device = 'touch';
    for (const t of e.changedTouches) {
      const b = t.target.closest('.tb'); if (this.edit) { if (b) this.active.set(t.identifier, { drag: b.dataset.a }); continue; }
      if (b) { const a = b.dataset.a; this.i.press(a); this.i.touch.held[a] = true; b.classList.add('dn'); this.active.set(t.identifier, { btn: a, x: t.clientX, y: t.clientY }); if (navigator.vibrate) try { navigator.vibrate(8); } catch { } continue; }
      if (t.clientX < innerWidth * .42 && this.stick === null) { this.stick = t.identifier; this.sx = t.clientX; this.sy = t.clientY; const r = this.u; this.base.style.left = t.clientX - r + 'px'; this.base.style.top = t.clientY - r + 'px'; this.base.classList.add('live'); this.knob.style.transform = ''; }
      else if (this.lookId === null) { this.lookId = t.identifier; this.lx = t.clientX; this.ly = t.clientY; }
      else { this.pinch = this.pinch || t.identifier; }
    }
  }
  moveT(e) {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const A = this.active.get(t.identifier); if (A && A.drag) { this.s.touch.pos[A.drag] = [t.clientX / innerWidth, t.clientY / innerHeight]; this.layout(); continue; }
      if (t.identifier === this.stick) {
        const R = this.u * .85; let dx = t.clientX - this.sx, dy = t.clientY - this.sy; const d = Math.hypot(dx, dy); if (d > R * 1.5) { this.sx += dx * (1 - R * 1.5 / d); this.sy += dy * (1 - R * 1.5 / d); this.base.style.left = this.sx - this.u + 'px'; this.base.style.top = this.sy - this.u + 'px'; } const k = Math.min(1, R / (d || 1)); dx *= k; dy *= k; this.knob.style.transform = `translate(${dx}px,${dy}px)`;
        const m = Math.min(1, d / R), q = m < .12 ? 0 : (m - .12) / .88; this.i.touch.x = dx / R / (m || 1) * q; this.i.touch.y = -dy / R / (m || 1) * q; const sp = d > R * 1.32 && dy < 0; if (sp !== this.i.touch.sprint) { this.i.touch.sprint = sp; this.i.touch.held.sprint = sp; this.hint.classList.toggle('on', sp); }
      } else if (t.identifier === this.lookId || A) { const px = A ? A.x : this.lx, py = A ? A.y : this.ly, k = .0052 * this.s.touchSens * (A ? .8 : 1); this.i.look.x += (t.clientX - px) * k; this.i.look.y += (t.clientY - py) * k * .8; if (A) { A.x = t.clientX; A.y = t.clientY; } else { this.lx = t.clientX; this.ly = t.clientY; } }
    }
  }
  end(e) {
    e.preventDefault();
    for (const t of e.changedTouches) { const A = this.active.get(t.identifier); if (A) { if (A.btn) { this.i.touch.held[A.btn] = false; this.btn[A.btn].classList.remove('dn'); } this.active.delete(t.identifier); } if (t.identifier === this.stick) { this.stick = null; this.i.touch.x = this.i.touch.y = 0; this.i.touch.sprint = this.i.touch.held.sprint = false; this.hint.classList.remove('on'); this.base.classList.remove('live'); this.knob.style.transform = ''; this.layout(); } if (t.identifier === this.lookId) this.lookId = null; }
  }
  /** Reflects readiness (rage full, finisher available) on the buttons. */
  state(o) { for (const k in o) { const e = this.btn[k]; if (e && e._s !== o[k]) { e._s = o[k]; e.classList.toggle('hot', o[k] === 2); e.classList.toggle('dim', o[k] === 0); } } }
  setEdit(v) { this.edit = v; this.el.classList.toggle('edit', v); this.layout(); }
}
