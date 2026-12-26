// Original character designs: colours, fitted armour, weapons and faction look for everyone in the game.
import * as THREE from '../vendor/three.js';
import { B } from './CharacterModel.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const box = (x, y, z, b = .12) => { // chamfered box
  const g = new THREE.BoxGeometry(x, y, z, 3, 3, 3), p = g.attributes.position, r = Math.min(x, y, z) * b; const h = [x / 2, y / 2, z / 2], v = V();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const c = V(Math.max(-h[0] + r, Math.min(h[0] - r, v.x)), Math.max(-h[1] + r, Math.min(h[1] - r, v.y)), Math.max(-h[2] + r, Math.min(h[2] - r, v.z))); const o = [v.x, v.y, v.z], q = o.map((k, a) => Math.abs(k) > h[a] - 1e-4 ? k : Math.sign(k) * (h[a] - r)); v.set(...q); const d = v.clone().sub(V(...q.map((k, a) => Math.max(-h[a] + r, Math.min(h[a] - r, k))))); const cc = V(...q.map((k, a) => Math.max(-h[a] + r, Math.min(h[a] - r, k)))); if (d.lengthSq() > 0) v.copy(cc).add(d.normalize().multiplyScalar(r)); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
};
const cyl = (r, l, r2 = r, s = 14) => new THREE.CylinderGeometry(r2, r, l, s);
const ball = (r, a = Math.PI * 2, t = Math.PI) => new THREE.SphereGeometry(r, 22, 16, 0, a, 0, t);
const tor = (r, t, a = Math.PI * 2) => new THREE.TorusGeometry(r, t, 8, 26, a);
const lathe = (pts, s = 24) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), s);
/** Signed rounded box in the front or back plane; positive inside. Used to cut armour plates. */
const rb = (x, y, cx, cy, hx, hy, r = .03) => { const dx = Math.abs(x - cx) - hx + r, dy = Math.abs(y - cy) - hy + r; return r - Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - Math.min(Math.max(dx, dy), 0); };
const min = Math.min, abs = Math.abs;
const STEEL = [.82, .36, 0], DARK = [.55, .46, 0], LEATHER = [0, .72, 0], RUBBER = [0, .85, 0];

/** Limb plates: `t` runs 0..1 from joint a to joint b, `side(p,n)` restricts the angle. */
const along = (g, a, b) => { const A = g.j(a), D = g.j(b).sub(A), L = D.lengthSq(); return p => (p.x - A.x) * D.x / L + (p.y - A.y) * D.y / L + (p.z - A.z) * D.z / L; };
function limbPlate(g, part, bone, a, b, t0, t1, side, o) { for (const s of ['_L', '_R']) { const f = along(g, a + s, b + s), sx = s === '_L' ? 1 : -1; g.shell(part, (p, n) => (p.x * sx < (bone === 'thigh' ? .05 : 0) ? -1 : min(min(f(p) - t0, t1 - f(p)) * .4, side(p, n, sx))), o); } }
function boots(g, c, o = {}) { g.part('shoes', { c, mre: o.mre || LEATHER }); limbPlate(g, 'outfit', 'shin', 'shin', 'foot', .52, 1.04, (p, n) => .1, { c, mre: LEATHER, off: .004, th: .012 }); }
// Gear.both needs paired bones, so head and torso details use this helper instead.
const pair = (g, geo, bone, at, o = {}) => { g.add(geo, bone, at, o); const r = o.r || [0, 0, 0], s = o.s || [1, 1, 1]; g.add(geo, bone, V(-at.x, at.y, at.z), { ...o, s: [-s[0], s[1], s[2]], r: [r[0], -r[1], -r[2]] }); };
function helmet(g, o) {
  const h = g.j('head'), y = h.y + .115, z = h.z + .025, w = .112, c = o.c, trim = o.trim ?? c;
  g.add(ball(1, Math.PI * 2, Math.PI * .64), 'head', V(0, y + .012, z), { s: [w, .155, .14], c, mre: DARK });
  g.add(lathe([[.98, -.62], [1.05, -.5], [1.06, -.05], [1.0, .05]]), 'head', V(0, y - .02, z - .012), { s: [w, .16, .125], c: trim, mre: RUBBER });
  g.add(box(.05, .035, .2, .3), 'head', V(0, y + .15, z - .01), { c: trim, mre: DARK });
  if (o.visor !== undefined) { if (o.slit) pair(g, box(.062, .02, .03, .3), 'head', V(.043, y + .005, z + .137), { c: o.visor, mre: [.1, .2, .9], r: [0, .3, -.16] }); else g.add(new THREE.CylinderGeometry(1, 1, .062, 20, 1, false, -1.05, 2.1), 'head', V(0, y + .002, z + .004), { s: [w * 1.1, 1, .148], c: o.visor, mre: o.vm || [.3, .1, .35] }); }
  g.add(box(.12, .1, .1, .35), 'head', V(0, y - .095, z + .088), { c: trim, mre: DARK, r: [.16, 0, 0] }); pair(g, cyl(.024, .04), 'head', V(.05, y - .105, z + .12), { c: 0x0c0d0f, mre: DARK, r: [1.3, 0, -.5] }); pair(g, cyl(.034, .03), 'head', V(w + .004, y - .01, z), { c: trim, mre: DARK, r: [0, 0, 1.57] });
}
function smg(g) { // held in the right hand: barrel along -X, sights towards +Z
  const h = g.j('hand_R'), o = V(h.x - .1, h.y - .035, h.z + .02), c = 0x15171a, at = (x, z, y = 0) => V(o.x - x, o.y + y, o.z + z);
  g.add(box(.34, .045, .075), 'hand_R', at(.09, .075), { c, mre: DARK }); g.add(cyl(.013, .22), 'hand_R', at(.36, .085), { c: 0x2b2e33, mre: STEEL, r: [0, 0, 1.57] }); g.add(cyl(.021, .1), 'hand_R', at(.44, .085), { c, mre: DARK, r: [0, 0, 1.57] });
  g.add(box(.045, .034, .13), 'hand_R', at(0, -.02), { c, mre: RUBBER }); g.add(box(.05, .03, .16), 'hand_R', at(.13, -.04), { c: 0x22252a, mre: DARK, r: [0, .15, 0] }); g.add(box(.2, .03, .05), 'hand_R', at(-.16, .06), { c, mre: RUBBER }); g.add(box(.03, .034, .11), 'hand_R', at(-.25, .035), { c, mre: RUBBER });
  g.add(box(.09, .03, .035), 'hand_R', at(.05, .135), { c: 0x0b0c0e, mre: DARK }); g.add(cyl(.011, .012), 'hand_R', at(.005, .137), { c: 0xff2a10, mre: [0, .3, .7], r: [0, 0, 1.57] });
}
const rod = (g, hand, { len = 1, back = .2, r = .016, c = 0x22252a, mre = DARK, dy = -.035 }) => { const h = g.j(hand), s = hand.endsWith('L') ? 1 : -1; const o = V(h.x + s * .1, h.y + dy, h.z); g.add(cyl(r, len), hand, V(o.x, o.y, o.z + len / 2 - back), { c, mre, r: [1.5708, 0, 0] }); return t => V(o.x, o.y, o.z + len * t - back); };

const TROOP = [0x3a4038, 0x23262a, 0x191b1e, 0x191b1e];
function trooperGear(g, { plate = 0x565e66, accent = 0x8a2a12, visor = 0xff6a1e, gun = true, medic }) {
  boots(g, 0x141517); const ch = g.j('spine_003'), hp = g.j('hips');
  g.plate(1, p => rb(p.x, p.y, 0, ch.y + .06, .165, .15, .05), { c: plate, mre: DARK, off: .012, th: .022 });
  g.plate(-1, p => rb(p.x, p.y, 0, ch.y + .04, .16, .19, .05), { c: plate, mre: DARK, off: .01, th: .02 });
  g.plate(1, p => rb(p.x, p.y, 0, ch.y - .16, .13, .05, .02), { c: plate, mre: DARK, off: .012, th: .014 });
  g.ring(hp.y + .045, .035, 'hips', { c: 0x101113, mre: LEATHER, off: .012, th: .012 });
  for (const x of [-.1, 0, .1]) g.add(box(.075, .1, .045), 'spine_001', V(x, ch.y - .15, .165 - abs(x) * .2), { c: 0x1d2023, mre: RUBBER });
  g.add(box(.03, .06, .012), 'spine_003', V(.1, ch.y + .12, .175), { c: accent, mre: [.1, .4, .6] });
  g.add(box(.24, .3, .1, .2), 'spine_003', V(0, ch.y + .03, -.18), { c: 0x1b1e21, mre: RUBBER }); g.add(cyl(.035, .22), 'spine_003', V(.09, ch.y + .05, -.24), { c: accent, mre: DARK });
  g.both(ball(1, Math.PI * 2, 1.7), 'upper_arm', g.j('upper_arm_L').add(V(.035, .03, 0)), { s: [.1, .075, .095], r: [0, 0, -.5], c: plate, mre: DARK });
  limbPlate(g, 'outfit', 'forearm', 'forearm', 'hand', .25, .88, (p, n) => n.y * .5 + .1, { c: plate, mre: DARK, off: .008, th: .012 }); limbPlate(g, 'outfit', 'thigh', 'thigh', 'shin', .3, .72, (p, n, s) => n.x * s * .5 + n.z * .25, { c: plate, mre: DARK, off: .008, th: .012 });
  g.both(ball(1, Math.PI * 2, 1.4), 'shin', g.j('shin_L').add(V(0, .01, .045)), { s: [.06, .05, .075], r: [1.5, 0, 0], c: 0x17191c, mre: RUBBER });
  g.shell('skin', p => abs(p.x) - (abs(g.j('hand_L').x) - .03), { c: 0x141517, mre: LEATHER, off: .001, th: .003 });
  helmet(g, { c: plate, trim: 0x15171a, visor }); if (gun) smg(g); return g;
}
export const LOOKS = {
  hero: {
    def: 'hero', id: 'hero', skin: 0xd8b69c, embers: 1, hair: 0x3b322e, hairTip: 0xff4a10, brow: 0x1c1512, eyeGlow: 0x331505, cloth: [0x34383f, 0x26282d, 0x4b1512, 0x4b1512], height: 1.9,
    blades: { len: .62, width: .058, thick: .009, curve: .085, hook: 1.05, gap: .042, edge: [1, .2, .03], body: [.16, .165, .19] },
    cape: { cols: 11, rows: 7, len: .72, arc: [-1.35, 1.35], r: [.19, .155], y: .04, flare: .05, color: 0x2c2f36 },
    gear(g) {
      boots(g, 0x1b1715); const ch = g.j('spine_003'), hp = g.j('hips'), BR = 0xa8672f, IR = 0x5d626c;
      // layered bronze chest harness with an ember core, one heavy left pauldron, sickle gauntlets
      for (const d of [1, -1]) g.plate(d, p => min(.026 - abs(p.x * .78 * d + (p.y - ch.y - .06) * .62), .2 - abs(p.x)), { c: 0x3a2418, mre: LEATHER, off: .006, th: .01 });
      g.plate(1, p => rb(p.x, p.y, -.085, ch.y + .1, .075, .075, .03), { c: BR, mre: STEEL, off: .012, th: .016 });
      g.plate(1, p => rb(p.x, p.y, .085, ch.y + .1, .075, .075, .03), { c: BR, mre: STEEL, off: .012, th: .016 });
      g.plate(1, p => rb(p.x, p.y, 0, ch.y - .05, .085, .045, .02), { c: IR, mre: STEEL, off: .01, th: .014 });
      g.plate(1, p => rb(p.x, p.y, 0, ch.y - .145, .072, .035, .02), { c: IR, mre: STEEL, off: .01, th: .012 });
      g.plate(-1, p => rb(p.x, p.y, 0, ch.y + .08, .05, .2, .03), { c: IR, mre: STEEL, off: .012, th: .016 });
      g.add(tor(.03, .008), 'spine_003', V(0, ch.y + .02, .178), { c: BR, mre: STEEL }); g.add(ball(.024), 'spine_003', V(0, ch.y + .02, .172), { c: 0xff5210, mre: [0, .3, .55] });
      g.ring(hp.y + .06, .03, 'hips', { c: 0x241610, mre: LEATHER, off: .014, th: .014 }); g.add(tor(.032, .009), 'hips', V(.03, hp.y + .065, .165), { c: BR, mre: STEEL });
      const s = g.j('upper_arm_L'); for (const [i, k] of [[0, 1], [1, .92], [2, .83]]) g.add(ball(1, Math.PI * 2, 1.5), 'upper_arm_L', V(s.x + .015 + i * .05, s.y + .045 - i * .012, s.z), { s: [.115 * k, .085 * k, .112 * k], r: [0, 0, -.55 - i * .16], c: i ? IR : BR, mre: STEEL });
      g.add(ball(1, Math.PI * 2, 1.45), 'upper_arm_R', g.j('upper_arm_R').add(V(-.005, .035, 0)), { s: [.09, .062, .092], r: [0, 0, .45], c: 0x2a1a12, mre: LEATHER });
      limbPlate(g, 'skin', 'forearm', 'forearm', 'hand', .2, 1.02, () => .1, { c: 0x201713, mre: LEATHER, off: .003, th: .008 }); limbPlate(g, 'skin', 'forearm', 'forearm', 'hand', .3, .97, (p, n) => n.y * .5 + .12, { c: IR, mre: STEEL, off: .014, th: .014 }); limbPlate(g, 'skin', 'forearm', 'forearm', 'hand', .3, .97, (p, n) => -n.y * .5 - .02, { c: IR, mre: STEEL, off: .014, th: .014 });
      const f = g.j('forearm_L'), h = g.j('hand_L'), mid = f.clone().lerp(h, .62); for (const y of [1, -1]) { g.both(box(.2, .026, .05, .25), 'forearm', V(mid.x, mid.y + y * .058, mid.z), { c: BR, mre: STEEL }); g.both(box(.13, .008, .014, .2), 'forearm', V(mid.x, mid.y + y * .073, mid.z), { c: 0xff4a0c, mre: [0, .3, .4] }); }
      limbPlate(g, 'outfit', 'shin', 'shin', 'foot', .16, .82, (p, n) => n.z * .5 - .02, { c: IR, mre: STEEL, off: .02, th: .014 }); limbPlate(g, 'outfit', 'thigh', 'thigh', 'shin', .34, .7, (p, n, sx) => n.x * sx * .5 + n.z * .3 - .1, { c: 0x2a1a12, mre: LEATHER, off: .01, th: .012 });
      g.both(ball(1, Math.PI * 2, 1.4), 'shin', g.j('shin_L').add(V(0, .01, .05)), { s: [.062, .055, .08], r: [1.5, 0, 0], c: BR, mre: STEEL });
      g.shell('skin', p => min(abs(p.x) - (abs(h.x) - .01), abs(h.x) + .085 - abs(p.x)), { c: 0x201713, mre: LEATHER, off: .002, th: .004 }); return g;
    },
  },
  trooper: { def: 'trooper', id: 'trooper', cloth: TROOP, noEyes: true, glow: 0xffffff, gear: g => trooperGear(g, {}) },
  raider: { def: 'trooper', id: 'raider', cloth: [0x4a3c30, 0x26231f, 0x191b1e], noEyes: true, gear: g => { trooperGear(g, { plate: 0x6d655a, visor: 0xffc23a, gun: false }); const t = rod(g, 'hand_R', { len: .78, back: .12, r: .015 }); g.add(cyl(.026, .34), 'hand_R', t(.72), { c: 0x3a4148, mre: STEEL, r: [1.5708, 0, 0] }); for (const k of [.58, .7, .82, .93]) g.add(tor(.029, .006), 'hand_R', t(k), { c: 0x5ac8ff, mre: [0, .3, .5] }); return g; } },
  snowtroop: { def: 'trooper', id: 'snowtroop', cloth: [0xb4bcc4, 0x6d767f, 0x30363c], noEyes: true, gear: g => trooperGear(g, { plate: 0x8d979f, visor: 0x58c8ff, accent: 0x2a6fa8 }) },
  snowraider: { def: 'trooper', id: 'snowraider', cloth: [0x8f979d, 0x4b5258, 0x30363c], noEyes: true, gear: g => { trooperGear(g, { plate: 0x5e676e, visor: 0x9fe6ff, gun: false, accent: 0x2a6fa8 }); const t = rod(g, 'hand_R', { len: .8, back: .12 }); g.add(box(.02, .17, .2), 'hand_R', t(.86).add(V(0, .07, 0)), { c: 0x9aa7b0, mre: STEEL }); return g; } },
  citytroop: { def: 'trooper', id: 'citytroop', cloth: [0x24262e, 0x1a1b21, 0x111216], noEyes: true, gear: g => trooperGear(g, { plate: 0x3b3f4e, visor: 0xff2d78, accent: 0xff2d78 }) },
  cityraider: { def: 'trooper', id: 'cityraider', cloth: [0x30243a, 0x1a1b21, 0x111216], noEyes: true, gear: g => { trooperGear(g, { plate: 0x51436a, visor: 0x3af0ff, gun: false, accent: 0x3af0ff }); const t = rod(g, 'hand_R', { len: .95, back: .2 }); g.add(box(.012, .035, .62), 'hand_R', t(.66), { c: 0x3af0ff, mre: [.2, .2, .55] }); return g; } },
  heavy: {
    def: 'heavy', id: 'heavy', scale: 1.12, cloth: [0x2d2a26, 0x2d2a26, 0x1a1a1a], skin: 0x9c7a66, noEyes: true, gear(g) {
      boots(g, 0x141416, { mre: LEATHER }); const ch = g.j('spine_003'), hp = g.j('hips'), P = 0x7d6a58, Y = 0xc98022; 
      g.shell('skin', (p, n) => min(.42 - abs(p.x), p.y - hp.y - .02, ch.y + .3 - p.y), { c: 0x1b1c1f, mre: RUBBER, off: .002, th: .006 });
      g.plate(1, p => rb(p.x, p.y, 0, ch.y - .02, .22, .2, .05), { c: P, mre: DARK, off: .02, th: .035 }); g.plate(-1, p => rb(p.x, p.y, 0, ch.y, .2, .24, .05), { c: P, mre: DARK, off: .02, th: .03 });
      g.ring(hp.y + .05, .05, 'hips', { c: 0x171310, mre: LEATHER, off: .016, th: .02 }); g.add(box(.13, .09, .04), 'hips', V(0, hp.y + .05, .21), { c: Y, mre: DARK });
      g.both(ball(1, Math.PI * 2, 1.6), 'upper_arm', g.j('upper_arm_L').add(V(.03, .05, 0)), { s: [.17, .125, .16], r: [0, 0, -.5], c: P, mre: DARK }); g.both(tor(.12, .014, Math.PI), 'upper_arm', g.j('upper_arm_L').add(V(.07, .06, 0)), { r: [0, 1.57, 0], c: Y, mre: DARK });
      limbPlate(g, 'skin', 'forearm', 'forearm', 'hand', .1, 1, () => .1, { c: P, mre: DARK, off: .02, th: .03 }); limbPlate(g, 'outfit', 'shin', 'shin', 'foot', .1, .85, (p, n) => n.z * .5 + .1, { c: P, mre: DARK, off: .02, th: .026 }); limbPlate(g, 'outfit', 'thigh', 'thigh', 'shin', .25, .8, (p, n, s) => n.z * .5 + n.x * s * .3, { c: P, mre: DARK, off: .02, th: .024 });
      const hj = g.j('head'), y = hj.y + .1, z = hj.z + .02; g.add(ball(1, Math.PI * 2, 2.1), 'head', V(0, y, z), { s: [.135, .17, .155], c: 0x3a332d, mre: DARK }); g.add(new THREE.CylinderGeometry(1, 1.05, .26, 18, 1, false, -1.15, 2.3), 'head', V(0, y - .04, z + .015), { s: [.145, 1, .165], c: 0x26221f, mre: STEEL }); g.add(box(.16, .035, .03, .3), 'head', V(0, y + .02, z + .172), { c: 0xffa02a, mre: [0, .2, .8] });
      pair(g, cyl(.05, .1), 'spine_003', V(.12, ch.y + .32, -.2), { c: Y, mre: DARK }); pair(g, cyl(.085, .42), 'spine_003', V(.11, ch.y + .06, -.27), { c: 0x3a3f44, mre: STEEL });
      const t = rod(g, 'hand_R', { len: 1.25, back: .4, r: .025, c: 0x26282b }); g.add(box(.2, .3, .2, .15), 'hand_R', t(.97), { c: 0x33373c, mre: STEEL }); g.add(cyl(.085, .1), 'hand_R', t(.97).add(V(0, -.19, 0)), { c: Y, mre: STEEL }); g.add(cyl(.085, .1), 'hand_R', t(.97).add(V(0, .19, 0)), { c: Y, mre: STEEL }); return g;
    },
  },
  stalker: {
    def: 'stalker', id: 'stalker', cloth: [0x1c1f26, 0x15171c, 0x101114], noEyes: true, glow: 0xffffff, blades: { len: .48, width: .036, thick: .007, curve: -.03, hook: .4, gap: .0, edge: [.1, .8, 1], body: [.12, .13, .15] }, gear(g) {
      boots(g, 0x111216); const ch = g.j('spine_003'), hp = g.j('hips'), P = 0x4c5468;
      g.shell('skin', p => min(abs(p.x) - .16, 1), { c: 0x14161b, mre: RUBBER, off: .001, th: .003 }); g.plate(1, p => rb(p.x, p.y, 0, ch.y + .05, .13, .12, .06), { c: P, mre: DARK, off: .008, th: .014 }); g.plate(-1, p => rb(p.x, p.y, 0, ch.y + .02, .05, .22, .03), { c: P, mre: DARK, off: .008, th: .02 });
      g.ring(hp.y + .05, .022, 'hips', { c: 0x0e0f12, mre: LEATHER, off: .01, th: .01 }); g.both(ball(1, Math.PI * 2, 1.4), 'upper_arm', g.j('upper_arm_L').add(V(.02, .03, 0)), { s: [.075, .06, .075], r: [0, 0, -.5], c: P, mre: DARK });
      limbPlate(g, 'skin', 'forearm', 'forearm', 'hand', .2, 1, () => .1, { c: P, mre: DARK, off: .006, th: .014 }); limbPlate(g, 'outfit', 'shin', 'shin', 'foot', .12, .8, (p, n) => n.z * .5, { c: P, mre: DARK, off: .01, th: .012 }); limbPlate(g, 'outfit', 'thigh', 'thigh', 'shin', .3, .75, (p, n, s) => n.x * s * .5 + .0, { c: P, mre: DARK, off: .008, th: .01 });
      const h = g.j('head'), y = h.y + .1, z = h.z + .02; g.add(ball(1, Math.PI * 2, 2.5), 'head', V(0, y, z - .012), { s: [.108, .155, .135], c: 0x14161b, mre: RUBBER }); g.add(lathe([[1.0, -.5], [1.25, -.2], [1.18, .5], [.7, .98], [.02, 1.12]], 20), 'head', V(0, y - .02, z - .04), { s: [.108, .15, .13], r: [-.25, 0, 0], c: 0x1c1f26, mre: RUBBER });
      g.add(ball(1, Math.PI, 2.6), 'head', V(0, y - .01, z + .02), { s: [.09, .125, .12], c: P, mre: [.8, .25, 0] }); for (const a of [0, 1, -1]) g.add(box(.02, .05, .02, .3), 'head', V(a * .036, y + .01 + abs(a) * .012, z + .132 - abs(a) * .012), { c: 0x35e0ff, mre: [0, .2, .9] }); return g;
    },
  },
  brask: { // Warden Brask, the furnace jailer: a walking boiler with a ram-hammer
    def: 'heavy', id: 'brask', scale: 1.34, cloth: [0x3b2016, 0x3b2016, 0x1a1a1a], skin: 0x8a6450, noEyes: true, gear(g) {
      LOOKS.heavy.gear(g); const ch = g.j('spine_003'), hp = g.j('hips'), C = 0xa85526; 
      const fz = .27; g.add(cyl(.15, .08, .13, 24), 'spine_003', V(0, ch.y, fz), { r: [1.57, 0, 0], c: C, mre: STEEL }); g.add(tor(.125, .022), 'spine_003', V(0, ch.y, fz + .045), { c: 0x55504c, mre: STEEL }); g.add(cyl(.11, .02, .11, 24), 'spine_003', V(0, ch.y, fz + .035), { c: 0xff5a10, mre: [0, .3, .5], r: [1.57, 0, 0] }); for (const x of [-.06, 0, .06]) g.add(box(.018, .22, .02), 'spine_003', V(x, ch.y, fz + .06), { c: 0x4a4542, mre: STEEL });
      pair(g, cyl(.055, .6, .04), 'spine_003', V(.17, ch.y + .42, -.25), { c: 0x2b2624, mre: STEEL, r: [-.25, 0, -.2] }); pair(g, cyl(.04, .02), 'spine_003', V(.23, ch.y + .7, -.325), { c: 0xff6a18, mre: [0, .3, .8], r: [-.25, 0, -.2] });
      g.both(lathe([[.05, 0], [.04, .05], [.004, .19]], 10), 'upper_arm', V(g.j('upper_arm_L').x + .05, g.j('upper_arm_L').y + .15, 0), { r: [0, 0, -.35], c: C, mre: STEEL }); const j = g.j('head'); g.add(tor(.17, .03), 'neck', V(0, j.y - .02, j.z), { r: [1.45, 0, 0], c: C, mre: STEEL }); pair(g, lathe([[.03, 0], [.034, .04], [.004, .2]], 10), 'head', V(.11, j.y + .17, j.z + .02), { r: [.3, 0, -.75], c: 0xbfb09a, mre: [0, .5, 0] });
      const h = g.j('hand_R'); g.add(box(.34, .42, .3, .12), 'hand_R', V(h.x - .1, h.y - .035, h.z + .84), { c: 0x2b2624, mre: STEEL }); for (const y of [-1, 1]) g.add(cyl(.12, .1, .1), 'hand_R', V(h.x - .1, h.y - .035 + y * .25, h.z + .84), { c: 0xff5a10, mre: [.2, .3, .3] }); return g;
    },
  },
  kray: { // Ysolde Kray, the Pale Huntress: fur mantle, frost spear
    def: 'kray', id: 'kray', scale: 1.06, skin: 0xe9dcd8, hair: 0x5a1420, brow: 0x3a1018, eyeGlow: 0x3080a0, cloth: [0xc9ced6, 0x3c444e, 0x20242a], cape: { cols: 13, rows: 7, len: 1.05, arc: [-1.5, 1.5], r: [.2, .17], y: .16, flare: .06, bone: 'spine_003', gap: false, color: 0xaeb6c2 }, gear(g) {
      boots(g, 0x2a2523); const ch = g.j('spine_003'), hp = g.j('hips'), P = 0x9fb0bf, K = 0x2c3540;
      g.plate(1, p => rb(p.x, p.y, 0, ch.y + .06, .15, .11, .05), { c: P, mre: STEEL, off: .01, th: .016 }); g.plate(1, p => rb(p.x, p.y, 0, ch.y - .1, .075, .07, .03), { c: K, mre: STEEL, off: .01, th: .012 }); g.ring(hp.y + .05, .03, 'hips', { c: 0x2a1c16, mre: LEATHER, off: .012, th: .014 });
      g.shell('skin', p => min(abs(p.x) - .17, 1), { c: K, mre: RUBBER, off: .001, th: .004 }); limbPlate(g, 'skin', 'forearm', 'forearm', 'hand', .2, .98, () => .1, { c: P, mre: STEEL, off: .008, th: .012 }); limbPlate(g, 'outfit', 'shin', 'shin', 'foot', .1, .85, (p, n) => n.z * .5, { c: P, mre: STEEL, off: .012, th: .014 }); limbPlate(g, 'outfit', 'thigh', 'thigh', 'shin', .2, .7, (p, n, s) => n.x * s * .5, { c: P, mre: STEEL, off: .012, th: .012 });
      const s = g.j('upper_arm_L'); for (let i = 0; i < 26; i++) { const a = Math.PI * (.1 + i / 25 * 1.8) + Math.PI, r = .17; const x = Math.sin(a) * (r + .05), z = Math.cos(a) * .13 - .02; for (const k of [0, 1]) g.add(new THREE.ConeGeometry(.034, .15, 5), 'spine_003', V(x * (1 + k * .16), s.y + .055 - k * .045 + Math.cos(a) * -.015, z * (1 + k * .16)), { c: k ? 0xb9c0c8 : 0xdfe4ea, mre: [0, .95, 0], r: [Math.cos(a) * 1.9, 0, -Math.sin(a) * 1.9] }); }
      const t = rod(g, 'hand_R', { len: 2.1, back: .8, r: .015, c: 0x3a2c26, mre: LEATHER }); g.add(new THREE.OctahedronGeometry(1, 0), 'hand_R', t(1.08), { s: [.022, .06, .26], c: 0x7fdcff, mre: [.2, .1, .4] }); g.add(tor(.035, .01), 'hand_R', t(.97), { c: P, mre: STEEL }); g.add(cyl(.02, .1, .004), 'hand_R', t(-.02), { c: P, mre: STEEL, r: [-1.57, 0, 0] }); return g;
    },
  },
  echo: { // ECHO-9: a soldier grown around raw cinderglass
    def: 'echo', id: 'echo', scale: 1.1, skin: 0x8f8a90, embers: 1.6, cloth: [0x17181d, 0x17181d], eyeGlow: 0xff2050, glow: 0xffffff, blades: { len: .8, width: .1, thick: .02, curve: -.05, hook: 1.1, gap: .0, edge: [1, .05, .22], body: [.05, .02, .035] }, gear(g) {
      boots(g, 0x0f1013); const ch = g.j('spine_003'), hp = g.j('hips'), K = 0x46404e; g.ring(hp.y + .05, .04, 'hips', { c: 0x0e0e11, mre: LEATHER, off: .012, th: .016 });
      const h = g.j('head'), y = h.y + .1, z = h.z + .03; g.add(ball(1, Math.PI * 2, 1.5), 'head', V(0, y - .06, z + .02), { s: [.095, .1, .115], r: [2.2, 0, 0], c: K, mre: STEEL }); for (const x of [-.045, -.015, .015, .045]) g.add(box(.008, .05, .02), 'head', V(x, y - .085, z + .12), { c: 0xff1c48, mre: [0, .3, .5] });
      const spike = (b, p, r, s) => g.add(new THREE.OctahedronGeometry(1, 0), b, p, { r, s: [.028 * s, .16 * s, .028 * s], c: 0x3a0512, mre: [.3, .12, .16] }); const s = g.j('upper_arm_L'), a = g.j('upper_arm_R'); for (let i = 0; i < 6; i++) { spike('upper_arm_L', V(s.x + i * .035 - .02, s.y + .09 - i * .006, (i % 2 - .5) * .08), [(i % 2 - .5) * .7, 0, -.5 - i * .12], 1.2 - i * .1); spike('spine_003', V((i % 2 - .5) * .16, ch.y + .26 - i * .07, -.15), [-1.1, 0, (i % 2 - .5) * -.7], 1.1 - i * .06); } for (let i = 0; i < 3; i++) spike('upper_arm_R', V(a.x - i * .05, a.y + .08, 0), [0, 0, .5 + i * .2], .8);
      limbPlate(g, 'skin', 'forearm', 'forearm', 'hand', .15, 1, () => .1, { c: K, mre: STEEL, off: .01, th: .02 }); limbPlate(g, 'outfit', 'shin', 'shin', 'foot', .1, .85, (p, n) => n.z * .5, { c: K, mre: STEEL, off: .014, th: .02 }); g.add(new THREE.OctahedronGeometry(1, 0), 'spine_003', V(.02, ch.y + .03, .13), { s: [.05, .085, .045], r: [0, 0, .3], c: 0xff1c48, mre: [.1, .1, .5] }); return g;
    },
  },
  vale: { // Director Oren Vale in the Crown Rig
    def: 'vale', id: 'vale', scale: 1.05, skin: 0xe8d2c4, hair: 0x9a9a9c, brow: 0x77777a, eyeGlow: 0x604010, cloth: [0x22242c, 0x1b1c22, 0x8a1626, 0xd8d8d8, 0x22242c], clothOpt: { rough: .7 }, grip: .35, gear(g) {
      g.part('shoes', { c: 0x0d0d0f, mre: [0, .3, 0] }); const ch = g.j('spine_003'), hp = g.j('hips'), K = 0x545866, Au = 0xb8862e; g.plate(-1, p => rb(p.x, p.y, 0, ch.y + .06, .07, .28, .04), { c: K, mre: STEEL, off: .01, th: .04 }); g.ring(hp.y + .07, .03, 'hips', { c: K, mre: STEEL, off: .014, th: .014 });
      g.add(tor(.17, .018), 'spine_003', V(0, ch.y + .1, -.2), { c: Au, mre: STEEL }); g.add(cyl(.12, .05), 'spine_003', V(0, ch.y + .1, -.2), { r: [1.57, 0, 0], c: K, mre: STEEL }); g.add(cyl(.075, .06), 'spine_003', V(0, ch.y + .1, -.21), { r: [1.57, 0, 0], c: 0xffc04a, mre: [0, .3, .8] });
      const h = g.j('head'); for (let i = 0; i < 7; i++) { const a = -.9 + i * .3; g.add(new THREE.OctahedronGeometry(1, 0), 'head', V(Math.sin(a) * .2, h.y + .16 + Math.cos(a) * .15, h.z - .09), { r: [-.2, 0, -a], s: [.012, .09 - abs(a) * .02, .012], c: 0xffb43a, mre: [.4, .2, .35] }); } g.add(tor(.15, .007, Math.PI * 1.1), 'head', V(0, h.y + .13, h.z - .09), { r: [0, 0, -.16], c: Au, mre: STEEL });
      limbPlate(g, 'outfit', 'forearm', 'forearm', 'hand', .3, .95, (p, n) => n.y * .5 + .05, { c: K, mre: STEEL, off: .01, th: .016 }); g.both(ball(1, Math.PI * 2, 1.4), 'upper_arm', g.j('upper_arm_L').add(V(.02, .035, 0)), { s: [.09, .065, .085], r: [0, 0, -.5], c: K, mre: STEEL }); return g;
    },
  },
  civ1: { def: 'civ1', id: 'civ1', skin: 0xffffff, hair: 0x2c2018, cloth: [0x4a5a6a, 0xb8b2a4, 0x333333], grip: .3, gear: g => { boots(g, 0x2a211a); return g; } },
  civ2: { def: 'civ2', id: 'civ2', skin: 0xffffff, hair: 0x1a1210, cloth: [0xa4742c, 0x35404c, 0x333333], grip: .3, gear: g => { boots(g, 0x20201f); return g; } },
};
