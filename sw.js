// Keeps a copy of Ashen Talon on the device, so that it can be installed and played without a connection.
//
// Online, files come from the network and the copies are refreshed. A new push shows up on the next launch, and
// there is no version number to change here. Offline, or when the connection hangs, the copies are used.
//
// All the sites on claudejatin1.github.io share one cache store. Only touch the cache named here.
const CACHE = 'ashen-talon';

// Saved on the first visit. A file missing from this list is still saved as soon as the game loads it.
const START = `
  ./ manifest.webmanifest icons/icon-192.png css/style.css assets/anims.js assets/chars/civ1.js
  assets/chars/civ2.js assets/chars/echo.js assets/chars/heavy.js assets/chars/hero.js assets/chars/kray.js
  assets/chars/stalker.js assets/chars/trooper.js assets/chars/vale.js assets/tex/eyebrows_eyebrow001.webp
  assets/tex/eyebrows_eyebrow004.webp assets/tex/eyes_brown.jpg assets/tex/eyes_grey.jpg assets/tex/eyes_ice.jpg
  assets/tex/hair_afro01_dye.webp assets/tex/hair_culturalibre_hair_01_dye.webp
  assets/tex/hair_elvs_double_mh_braid_dye.webp assets/tex/hair_short04_dye.webp
  assets/tex/outfit_female_sportsuit01_dye.jpg assets/tex/outfit_female_sportsuit01_normal.jpg
  assets/tex/outfit_male_casualsuit05_dye.jpg assets/tex/outfit_male_casualsuit05_normal.jpg
  assets/tex/outfit_male_elegantsuit01_dye.jpg assets/tex/outfit_male_worksuit01_dye.jpg
  assets/tex/outfit_male_worksuit01_normal.jpg assets/tex/outfit_shoes03.jpg
  assets/tex/skin_middleage_african_male_bare.jpg assets/tex/skin_middleage_caucasian_male.jpg
  assets/tex/skin_old_caucasian_male.jpg assets/tex/skin_young_african_female.jpg
  assets/tex/skin_young_asian_female_bare.jpg assets/tex/skin_young_asian_male.jpg
  assets/tex/skin_young_caucasian_female_bare.jpg assets/tex/skin_young_caucasian_male_bare.jpg
  src/AudioManager.js src/BossController.js src/CameraController.js src/Cast.js src/CharacterAnimation.js
  src/CharacterModel.js src/Effects.js src/EnemyAI.js src/GameEngine.js src/HealthSystem.js src/InputManager.js
  src/Materials.js src/MissionManager.js src/MobileControls.js src/Moves.js src/Physics.js src/PlayerCombat.js
  src/PlayerController.js src/PostProcessing.js src/ProgressionSystem.js src/Projectiles.js
  src/RegenerationSystem.js src/SaveManager.js src/Settings.js src/Story.js src/TitleScene.js src/UIManager.js
  src/WorldBuilder.js src/WorldManager.js src/levels/city.js src/levels/forest.js src/levels/foundry.js
  src/main.js src/util.js vendor/three.js
`.trim().split(/\s+/);

const HOME = new URL('./', self.location).href;
const KINDS = /(\/|\.(html|js|css|json|webmanifest|svg|png|jpg|webp|woff2?|mp3|glb|bin|gz|prop))$/;

// A copy is kept under its address without ?query, and a page under its folder instead of index.html.
const name = (address) => { const u = new URL(address, HOME); return u.origin === self.location.origin ? u.origin + u.pathname.replace(/\/index\.html$/, '/') : u.href; };
const ours = (key) => key.startsWith(HOME) && KINDS.test(key);
const get = (key, how) => fetch(key, how);
const same = (copy, res) => { const tag = res.headers.get('etag'); return !!copy && !!tag && copy.headers.get('etag') === tag; };
const size = (res) => res.headers.get('content-length') || res.headers.get('etag');
const keep = (e, cache, key, res) => e.waitUntil(cache.put(key, res.clone()).catch(() => {}));

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(save(START, 'start')); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const q = e.request, key = name(q.url);
  if (q.method !== 'GET' || q.cache === 'no-store' || q.headers.has('range') || !ours(key)) return; // live checks and other sites go straight out
  e.respondWith(q.mode === 'navigate' ? open(e, key) : load(e, key));
});

let onCopies = false; // this launch runs on the copies, because the page itself had to

async function open(e, key) {
  const cache = await caches.open(CACHE), own = await cache.match(key), copy = own || await cache.match(HOME);
  onCopies = false;
  try {
    // no-cache asks whether the file has changed; without it browsers reuse the old one for ten minutes
    const net = fetch(e.request.url, { cache: 'no-cache', redirect: 'manual' });
    const res = await (copy ? Promise.race([net, new Promise((_, no) => setTimeout(no, 5000, new Error('slow')))]) : net);
    if (res.status === 200) {
      if (!same(own, res)) { keep(e, cache, key, res); if (key === HOME) await cache.delete(HOME + '?start'); }
      e.waitUntil(save(START, 'start'));
      return res;
    }
    if (!copy || res.type === 'opaqueredirect') return res;
  } catch (err) { if (!copy) throw err; }
  onCopies = true;
  return copy;
}

// The rest of the files follow the page: all from the network, or all from the copies. Mixing an old file with a new
// one can stop the game from starting, so here only a failed download falls back to a copy.
async function load(e, key) {
  const q = e.request, cache = await caches.open(CACHE), copy = await cache.match(key);
  if (copy && onCopies) return copy;
  try {
    const res = await fetch(/\.(js|css|json)$/.test(key) && q.cache === 'default' ? new Request(q, { cache: 'no-cache' }) : q);
    if (res.status === 200 && !same(copy, res)) keep(e, cache, key, res);
    return res.ok || !copy ? res : copy;
  } catch (err) { if (copy) return copy; throw err; }
}

// Saves the files that have no copy yet, four at a time. After a push the copies are also checked, and those whose
// size changed are replaced. The mark remembers that a list is complete; whatever fails is tried again next launch.
async function save(list, mark) {
  const cache = await caches.open(CACHE), done = !mark || await cache.match(HOME + '?' + mark), left = [...new Set(list.map(name))].filter(ours); let ok = true;
  const work = async () => {
    for (let key; (key = left.shift());) try {
      const copy = await cache.match(key);
      if (copy && done) continue;
      if (copy) { const now = await get(key, { method: 'HEAD', cache: 'no-cache' }); if (now.ok && size(now) === size(copy)) continue; }
      const res = await get(key); if (res.status !== 200) continue;
      await cache.put(key, res);
    } catch { ok = false; }
  };
  await Promise.all([work(), work(), work(), work()]);
  if (mark && ok) await cache.put(HOME + '?' + mark, new Response());
}
