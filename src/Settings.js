// Graphics presets, control settings and key bindings.
export const PRESETS = {
  ultra: { label: 'Ultra', shadow: 4096, scale: 1, aa: 4, particles: 1.5, draw: 1.4, post: 3, texSize: 1024, fps: 0, aniso: 8 },
  high: { label: 'High', shadow: 2048, scale: 1, aa: 4, particles: 1, draw: 1.1, post: 2, texSize: 1024, fps: 0, aniso: 4 },
  medium: { label: 'Medium', shadow: 1536, scale: .85, aa: 2, particles: .7, draw: .85, post: 2, texSize: 512, fps: 60, aniso: 2 },
  low: { label: 'Low', shadow: 1024, scale: .7, aa: 0, particles: .45, draw: .65, post: 1, texSize: 512, fps: 60, aniso: 1 },
  verylow: { label: 'Very low', shadow: 0, scale: .55, aa: 0, particles: .25, draw: .5, post: 0, texSize: 256, fps: 30, aniso: 1 },
};
export const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window && navigator.maxTouchPoints > 0;
/** Best guess for this device, from its GPU name, memory and core count. */
export function recommend(gl) {
  let gpu = ''; try { const e = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch { }
  const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
  if (/swiftshader|llvmpipe|software/i.test(gpu)) return 'verylow';
  if (isTouch) { if (/Adreno.*(7[3-9]\d|8\d\d)|Apple|Mali-G7[1-9]\d|Immortalis|Xclipse/i.test(gpu)) return 'medium'; if (mem <= 3 || cores <= 4 || /Adreno.*[1-5]\d\d|Mali-[T4]|PowerVR/i.test(gpu)) return 'verylow'; return 'low'; }
  if (/RTX|RX [67]\d|M[1-9] (Pro|Max|Ultra)|GTX 1[06-9]/i.test(gpu)) return 'ultra'; if (/Intel|UHD|Iris/i.test(gpu)) return 'medium'; return 'high';
}
export const DEFAULT_KEYS = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', jump: 'Space', light: 'Mouse0', heavy: 'Mouse2', dodge: 'KeyQ', block: 'KeyE', rage: 'KeyR', finish: 'KeyF', crouch: 'KeyC', heal: 'KeyH', claws: 'KeyX', lock: 'Mouse1', pause: 'Tab' };
export const KEY_LABELS = { forward: 'Move forward', back: 'Move back', left: 'Move left', right: 'Move right', sprint: 'Sprint', jump: 'Jump', light: 'Light attack', heavy: 'Heavy attack', dodge: 'Dodge', block: 'Block', rage: 'Overburn', finish: 'Finisher / interact', crouch: 'Crouch', heal: 'Surge heal', claws: 'Extend or retract blades', lock: 'Lock on', pause: 'Pause' };
export const DEFAULTS = {
  preset: 'auto', gfx: {}, sens: 1, touchSens: 1, invertY: false, vol: { master: .8, music: .6, sfx: .9, voice: .8 }, mute: false, gore: 'full', shake: 1, keys: { ...DEFAULT_KEYS }, touch: { scale: 1, opacity: .75, pos: {} }, showFps: false, difficulty: 'normal',
};
export const keyName = c => ({ Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Space: 'Space', ShiftLeft: 'Shift', ControlLeft: 'Ctrl', Tab: 'Tab' })[c] || c.replace(/^(Key|Digit)/, '').replace('Arrow', 'Arrow ');
