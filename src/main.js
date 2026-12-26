// Entry point: checks the browser, boots the engine and shows the title screen.
import { GameEngine } from './GameEngine.js';
import { TitleScene } from './TitleScene.js';
const fail = t => { const f = document.getElementById('fatal'); f.querySelector('p').textContent = t; f.classList.add('on'); };
addEventListener('error', e => { if (e.message && !window.__ok && !/ResizeObserver/.test(e.message)) fail('The game could not start: ' + e.message); });
addEventListener('unhandledrejection', e => { if (!window.__ok) fail('The game could not start: ' + (e.reason && e.reason.message || e.reason)); });
for (const n of ['touchmove', 'gesturestart', 'dblclick']) document.addEventListener(n, e => { if (!e.target.closest('.scroll,input')) e.preventDefault(); }, { passive: false });
let G; try { const t = document.createElement('canvas').getContext('webgl2'); if (!t) throw new Error('this browser does not support WebGL 2'); G = window.G = new GameEngine(document.getElementById('c')); } catch (e) { console.error(e); fail('The game could not start: ' + e.message + '. Try a current version of Chrome, Edge, Firefox or Safari.'); }
if (G) { await G.boot(); G.title = new TitleScene(G); await G.ui.progress('Ready', 1); G.start(); G.ui.loading(false); G.state = 'menu'; G.audio.music('menu'); G.title.show(true); G.ui.open('main'); window.__ok = true; addEventListener('pointerdown', () => G.audio.start(), { once: true }); addEventListener('keydown', () => G.audio.start(), { once: true }); }
