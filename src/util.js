// Small maths helpers shared by every system.
import * as THREE from '../vendor/three.js';
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const wrapPi = a => { a = (a + Math.PI) % (Math.PI * 2); return a < 0 ? a + Math.PI : a - Math.PI; };
export const dampAngle = (a, b, k, dt) => a + wrapPi(b - a) * (1 - Math.exp(-k * dt));
export const turnTo = (a, b, max) => a + clamp(wrapPi(b - a), -max, max);
export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const pick = a => a[Math.random() * a.length | 0];
export const DEG = Math.PI / 180;
/** Deterministic random generator, so that levels are identical on every visit. */
export function seeded(s) {
  const f = (a = 1, b) => {
    s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; const r = ((t ^ t >>> 14) >>> 0) / 4294967296;
    return b === undefined ? r * a : a + r * (b - a);
  };
  f.pick = a => a[f() * a.length | 0];
  return f;
}
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
export function decode64(s) {
  const b = atob(s), u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u.buffer;
}
