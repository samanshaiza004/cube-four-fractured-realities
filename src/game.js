'use strict';
// CUBE: THE FOUR FRACTURED REALITIES — an open-world battle royale built on the Vice Reality city.
// Everything is generated offline; cash is fictional and only spent in-game.
(() => {
const T = THREE, $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[(Math.random() * arr.length) | 0];
const hyp = Math.hypot;
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);           // forward = (-sin yaw, 0, -cos yaw)
const fmtTime = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// ---------------------------------------------------------------- city layout
const ROAD_UNITS = [-32, -16, 0, 16, 32], ROADS = ROAD_UNITS.map(r => r * 3), BLOCKS = [-72, -24, 24, 72];
const MAP = { minX: -108.5, maxX: 115.5, minZ: -108.5, maxZ: 108.5 };
const BUILDING_NAMES = ['CUBE TOWER', 'BAKA MART', 'VOID FM', 'HOTEL NEIGH', 'PIXEL LAB', 'KAWAII CAFE', 'GREENHOUSE', 'NEON BANK'];
const cityBuildings = [];
for (let ix = 0; ix < 4; ix++) for (let iz = 0; iz < 4; iz++) {
  const n = ix * 4 + iz;
  if (n === 6 || n === 9) continue;
  cityBuildings.push({ n, x: -24 + ix * 16, z: -24 + iz * 16, w: 9 + (n % 2), d: 8 + (n % 3), h: 3 + (n * 7 % 11) * .7, name: BUILDING_NAMES[n % 8] });
}
const DISTRICTS = ['SUNFLOWER HEIGHTS', 'PURPLE QUARTER', 'BURRITO BAY', 'GLASS DISTRICT'];
const districtAt = (x, z) => x > 108 ? 'BOARDWALK' : DISTRICTS[(x < 0 ? 0 : 1) + (z < 0 ? 0 : 2)];
const CREW = [
  { name: 'ETHAN', tag: 'The Wandering Adventurer' }, { name: 'SAMAN', tag: 'The Reality Breaker' }, { name: 'KEVIN', tag: 'The Observer' },
  { name: 'NATHAN', tag: 'The Witness of the Void' }, { name: 'BRENDAN', tag: 'The contact' }
];
const BOT_NAMES = ['PalmPhantom', 'NeonViper', 'SunsetSlayer', 'VaporVandal', 'BayBandit', 'TideTerror', 'ChromeCobra', 'FlamingoFury',
  'MiamiMirage', 'StaticSaint', 'PixelPirate', 'DuskDealer', 'GlassGhost', 'RetroRogue', 'CoralCrook', 'BoulevardBoss', 'HazeHunter',
  'LaserLlama', 'VelvetVandal', 'SaltySiren', 'NightDriver', 'OceanOutlaw', 'BurritoBaron', 'ArcadeAce'];

// ---------------------------------------------------------------- renderer
const view = $('view');
let renderer;
try { renderer = new T.WebGLRenderer({ canvas: view, antialias: true, powerPreference: 'high-performance' }); }
catch (err) {
  $('menuNote').textContent = 'This game needs WebGL, which this browser could not start.';
  $('playBtn').disabled = true; return;
}
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.setPixelRatio(Math.min(1.6, window.devicePixelRatio || 1));
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(72, 1, .1, 1500);
camera.rotation.order = 'YXZ';
const streets = Streets.build(scene, cityBuildings, ROAD_UNITS);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- collision world
// Solids are axis-aligned boxes with a vertical range. You can stand on their tops.
const solids = [];
function addSolid(minX, maxX, minZ, maxZ, y0, y1, piece = null) {
  const s = { minX, maxX, minZ, maxZ, y0, y1, piece, box: new T.Box3(new T.Vector3(minX, y0, minZ), new T.Vector3(maxX, y1, maxZ)) };
  solids.push(s); return s;
}
for (const w of streets.walls) addSolid(w.x - w.w / 2, w.x + w.w / 2, w.z - w.d / 2, w.z + w.d / 2, 0, w.h > 5 ? w.h + .5 : w.h);
const buildingInfo = cityBuildings.map(b => {
  const bx = b.x * 3, bz = b.z * 3, xExt = b.w * 3, zExt = b.d * 3, h = Math.max(7.6, b.h * 3), open = b.n === 10 || b.n === 2;
  if (open) addSolid(bx - xExt / 2, bx + xExt / 2, bz - zExt / 2, bz + zExt / 2, 4.6, h + .5);
  return { bx, bz, xExt, zExt, h, open, n: b.n, name: b.name };
});
for (const [x, z] of [[-24, 24], [24, -24]]) { addSolid(x - 3.85, x + 3.85, z - 3.85, z + 3.85, 0, .74); addSolid(x - 1.1, x + 1.1, z - 1.1, z + 1.1, .74, 3.6); }
const STEP = .8, GRAV = 24;
const rampCells = new Map(), rampMeshes = [];

function groundAt(x, z, footY, r = .3) {
  let g = 0;
  for (const s of solids) {
    if (x + r < s.minX || x - r > s.maxX || z + r < s.minZ || z - r > s.maxZ) continue;
    if (s.y1 <= footY + STEP && s.y1 > g) g = s.y1;
  }
  const list = rampCells.get(Math.floor(x / 4) + ',' + Math.floor(z / 4));
  if (list) for (const p of list) { const h = rampHeight(p, x, z); if (h <= footY + STEP && h > g) g = h; }
  return g;
}
function hitsSolid(x, z, footY, r, height = 1.8) {
  for (const s of solids) {
    if (x + r <= s.minX || x - r >= s.maxX || z + r <= s.minZ || z - r >= s.maxZ) continue;
    if (s.y1 <= footY + STEP || s.y0 >= footY + height) continue;
    return true;
  }
  return false;
}
function insideStatic(x, y, z) {
  for (const s of solids) if (!s.piece && x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ && y > s.y0 && y < s.y1) return true;
  return false;
}
function moveBody(a, dx, dz) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / .3));
  let bx = false, bz = false;
  for (let i = 0; i < n; i++) {
    const nx = a.x + dx / n; if (!hitsSolid(nx, a.z, a.y, a.r)) a.x = nx; else bx = true;
    const nz = a.z + dz / n; if (!hitsSolid(a.x, nz, a.y, a.r)) a.z = nz; else bz = true;
  }
  a.x = clamp(a.x, MAP.minX, MAP.maxX); a.z = clamp(a.z, MAP.minZ, MAP.maxZ);
  return bx || bz;
}
function verticalStep(a, dt) {
  const g = groundAt(a.x, a.z, a.y, a.r * .8);
  if (a.onGround && a.vy <= 0 && a.y - g < .8) { a.y = g; a.vy = 0; return 0; }
  a.vy -= GRAV * dt;
  if (a.vy > 0) {           // bonk on ceilings
    const head = a.y + 1.85;
    for (const s of solids) if (a.x + a.r > s.minX && a.x - a.r < s.maxX && a.z + a.r > s.minZ && a.z - a.r < s.maxZ && s.y0 >= head && s.y0 < head + a.vy * dt + .05) { a.vy = 0; break; }
  }
  a.y += a.vy * dt;
  if (a.y <= g) { const impact = -a.vy; a.y = g; a.vy = 0; a.onGround = true; return impact; }
  a.onGround = false; return 0;
}

// ---------------------------------------------------------------- ray casting
const _ray = new T.Ray(), _hit = new T.Vector3(), _o = new T.Vector3(), _d = new T.Vector3(), _rc = new T.Raycaster();
function raySphere(o, d, cx, cy, cz, r) {
  const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz, b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r, h = b * b - c;
  if (h < 0) return -1; const t = -b - Math.sqrt(h); return t >= 0 ? t : -1;
}
// Static world + built pieces only. Returns {t, piece}.
function rayWorld(o, d, maxD, minD = 0) {
  let best = maxD, piece = null, world = false;
  _ray.set(o, d);
  for (const s of solids) {
    if (_ray.intersectBox(s.box, _hit)) { const t = _hit.distanceTo(o); if (t < best && t >= minD) { best = t; piece = s.piece; world = !s.piece; } }
  }
  if (rampMeshes.length) {
    _rc.set(o, d); _rc.near = minD; _rc.far = best;
    const h = _rc.intersectObjects(rampMeshes, false);
    if (h.length && h[0].distance < best) { best = h[0].distance; piece = h[0].object.userData.piece; world = false; }
  }
  return { t: best, piece, world: world && best < maxD };
}
function castShot(o, d, maxD, shooter, minD = 0) {
  const w = rayWorld(o, d, maxD, minD);
  let res = { t: w.t, type: w.piece ? 'piece' : w.world ? 'world' : null, piece: w.piece };
  for (const a of actors) {
    if (!a.alive || a === shooter || a.phase === 'bus' || a.car) continue;
    const vx = a.x - o.x, vy = a.y + 1 - o.y, vz = a.z - o.z, along = vx * d.x + vy * d.y + vz * d.z;
    if (along < 0 || along > res.t + 1.5) continue;
    const px = vx - d.x * along, py = vy - d.y * along, pz = vz - d.z * along;
    if (px * px + py * py + pz * pz > 2.2) continue;
    let t = raySphere(o, d, a.x, a.y + 1.64, a.z, .22);
    if (t >= minD && t < res.t) res = { t, type: 'actor', actor: a, head: true };
    for (const [y, r] of [[1.12, .38], [.5, .3]]) {
      t = raySphere(o, d, a.x, a.y + y, a.z, r);
      if (t >= minD && t < res.t) res = { t, type: 'actor', actor: a, head: false };
    }
  }
  for (const c of cars) {
    if (c.gone) continue;
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    for (const k of [-1.15, 0, 1.15]) {
      const t = raySphere(o, d, c.x + fx * k, .85, c.z + fz * k, 1.05);
      if (t >= minD && t < res.t) res = { t, type: 'car', car: c };
    }
  }
  if (d.y < -1e-4) { const t = -o.y / d.y; if (t >= minD && t < res.t) res = { t, type: 'ground' }; }
  res.point = new T.Vector3().copy(o).addScaledVector(d, res.t);
  return res;
}
function canSee(a, b, maxD = 999) {
  _o.set(a.x, a.y + 1.5, a.z); _d.set(b.x - a.x, (b.y || 0) + 1.2 - a.y - 1.5, b.z - a.z);
  const len = _d.length(); if (len > maxD) return false; _d.divideScalar(len || 1);
  return rayWorld(_o, _d, len - .4).t >= len - .41;
}
function clearPath(x0, z0, x1, z1) {
  _o.set(x0, 1, z0); _d.set(x1 - x0, 0, z1 - z0); const len = _d.length(); if (len < .01) return true; _d.divideScalar(len);
  _ray.set(_o, _d);
  for (const s of solids) if (!s.piece && s.y1 > 1.2 && _ray.intersectBox(s.box, _hit) && _hit.distanceTo(_o) < len) return false;
  return true;
}

// ---------------------------------------------------------------- shared art helpers
const shadowMat = new T.MeshBasicMaterial({
  map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), f = g.createRadialGradient(32, 32, 1, 32, 32, 31);
    f.addColorStop(0, 'rgba(20,11,28,.75)'); f.addColorStop(.6, 'rgba(26,16,30,.4)'); f.addColorStop(1, 'rgba(26,16,30,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64);
    const t = new T.CanvasTexture(c); return t; })(),
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
});
const shadowGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
function addShadow(obj, w, d) { const s = new T.Mesh(shadowGeo, shadowMat); s.position.y = .045; s.scale.set(w, 1, d); obj.add(s); return s; }
const tintCache = new Map();
function tintModel(model, color) {
  const c = new T.Color(color);
  model.traverse(m => {
    if (!m.isMesh || m.material === shadowMat) return;
    const k = m.material.uuid + color;
    if (!tintCache.has(k)) { const mm = m.material.clone(); mm.color.copy(c); tintCache.set(k, mm); }
    m.material = tintCache.get(k);
  });
}
const lambert = new Map();
const mat = color => { if (!lambert.has(color)) lambert.set(color, new T.MeshLambertMaterial({ color })); return lambert.get(color); };
const glowMat = new Map();
const gmat = color => { if (!glowMat.has(color)) glowMat.set(color, new T.MeshBasicMaterial({ color, toneMapped: false })); return glowMat.get(color); };
const BOX = new T.BoxGeometry(1, 1, 1), CYL = new T.CylinderGeometry(.5, .5, 1, 12);
function part(geo, color, x, y, z, sx, sy, sz, glow = false) { const m = new T.Mesh(geo, glow ? gmat(color) : mat(color)); m.position.set(x, y, z); m.scale.set(sx, sy, sz); return m; }

// ---------------------------------------------------------------- items
const RARITY = [
  { name: 'Common', color: '#b9bec7', mult: 1 }, { name: 'Uncommon', color: '#5fd35f', mult: 1.06 }, { name: 'Rare', color: '#45a6ff', mult: 1.12 },
  { name: 'Epic', color: '#c86bff', mult: 1.19 }, { name: 'Legendary', color: '#ffb53d', mult: 1.27 }
];
const WEAPONS = {
  pistol: { name: 'Pistol', short: 'PISTOL', dmg: 24, rate: 6.5, mag: 16, reload: 1.3, spread: .016, ammo: 'light', auto: false, pellets: 1, head: 2, range: 160, len: .3 },
  smg: { name: 'Vice SMG', short: 'SMG', dmg: 17, rate: 12, mag: 30, reload: 2, spread: .036, ammo: 'light', auto: true, pellets: 1, head: 1.75, range: 120, len: .5 },
  ar: { name: 'Assault Rifle', short: 'RIFLE', dmg: 31, rate: 5.5, mag: 30, reload: 2.2, spread: .02, ammo: 'medium', auto: true, pellets: 1, head: 1.6, range: 260, len: .75 },
  shotgun: { name: 'Pump Shotgun', short: 'PUMP', dmg: 10, rate: 1.1, mag: 5, reload: 3.8, spread: .085, ammo: 'shells', auto: false, pellets: 9, head: 1.6, range: 50, len: .72 },
  sniper: { name: 'Bolt Sniper', short: 'SNIPER', dmg: 105, rate: .55, mag: 1, reload: 2.5, spread: .003, ammo: 'heavy', auto: false, pellets: 1, head: 2.5, range: 500, len: 1.0, scope: true }
};
const AMMO_NAMES = { light: 'Light', medium: 'Medium', shells: 'Shells', heavy: 'Heavy' };
const AMMO_DROP = { light: 36, medium: 30, shells: 10, heavy: 6 };
const HEALS = {
  medkit: { name: 'Med Kit', short: 'MEDKIT', time: 4.5, hp: 100, shield: 0, stack: 3, color: '#ff5d6c' },
  soda: { name: 'Shield Soda', short: 'SHIELD', time: 2.5, hp: 0, shield: 50, stack: 4, color: '#59b4ff' }
};
const WEAPON_WEIGHTS = [['pistol', .22], ['smg', .22], ['ar', .28], ['shotgun', .2], ['sniper', .08]];
function weighted(list) { let r = Math.random() * list.reduce((s, x) => s + x[1], 0); for (const [v, w] of list) { if ((r -= w) <= 0) return v; } return list[0][0]; }
function rollRarity(bonus = 0) { const r = Math.random(); let tier = r < .34 ? 0 : r < .64 ? 1 : r < .86 ? 2 : r < .96 ? 3 : 4; return clamp(tier + bonus, 0, 4); }
function makeWeapon(type, rarity) { return { kind: 'weapon', type, rarity, mag: WEAPONS[type].mag }; }
function randomWeapon(bonus = 0) { return makeWeapon(weighted(WEAPON_WEIGHTS), rollRarity(bonus)); }
const itemName = it => it.kind === 'weapon' ? RARITY[it.rarity].name + ' ' + WEAPONS[it.type].name
  : it.kind === 'heal' ? HEALS[it.type].name + (it.count > 1 ? ' ×' + it.count : '')
  : it.kind === 'ammo' ? AMMO_NAMES[it.type] + ' ammo ×' + it.count
  : it.kind === 'mats' ? it.count + ' scrap' : it.kind === 'cash' ? '$' + it.count : 'item';
const itemColor = it => it.kind === 'weapon' ? RARITY[it.rarity].color : it.kind === 'heal' ? HEALS[it.type].color : it.kind === 'cash' ? '#8dffb0' : it.kind === 'mats' ? '#d09a64' : '#cfd6c2';
const dmgOf = it => WEAPONS[it.type].dmg * RARITY[it.rarity].mult;
const weaponScore = it => ({ pistol: 1, smg: 2.2, ar: 2.6, shotgun: 2.4, sniper: 2 })[it.type] * (1 + .18 * it.rarity);

// Held models
const gunCache = new Map();
function gunModel(type, rarity) {
  const k = type + rarity;
  if (!gunCache.has(k)) {
    const g = new T.Group(), w = WEAPONS[type], len = w.len;
    g.add(part(BOX, '#24242d', 0, -len / 2, .04, .075, len, .1));
    g.add(part(BOX, RARITY[rarity].color, 0, -len * .45, .1, .05, len * .55, .03, rarity >= 3));
    g.add(part(BOX, '#24242d', 0, -.06, -.06, .06, .1, .16));
    if (type === 'sniper') g.add(part(CYL, '#30303a', 0, -len * .45, .14, .06, .3, .06));
    if (type === 'shotgun') g.add(part(BOX, '#7b4a2c', 0, -len * .6, -.02, .08, .25, .08));
    gunCache.set(k, g);
  }
  return gunCache.get(k).clone();
}
const pickaxeProto = (() => { const g = new T.Group(); g.add(part(CYL, '#4a3b55', 0, -.3, .02, .05, .8, .05)); g.add(part(BOX, '#ff6fc8', 0, -.68, .02, .08, .1, .6, true)); g.add(part(BOX, '#ffe08a', 0, -.68, .3, .06, .06, .14)); return g; })();
function healModel(type) { const g = new T.Group(); g.add(type === 'medkit' ? part(BOX, '#f4f1ea', 0, -.1, .05, .2, .16, .22) : part(CYL, HEALS.soda.color, 0, -.1, .05, .12, .22, .12)); if (type === 'medkit') g.add(part(BOX, '#e8344c', 0, -.1, .17, .06, .06, .02)); return g; }

// ---------------------------------------------------------------- audio
const Sfx = (() => {
  let ac = null, master = null, noiseBuf = null, vol = .5, stormGain = null, engineOsc = null, engineGain = null, radioTimer = null, radioOn = false, step = 0;
  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    master = ac.createGain(); master.gain.value = vol; master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = ac.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 340;
    stormGain = ac.createGain(); stormGain.gain.value = 0; n.connect(f).connect(stormGain).connect(master); n.start();
    engineOsc = ac.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 40; const ef = ac.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 520;
    engineGain = ac.createGain(); engineGain.gain.value = 0; engineOsc.connect(ef).connect(engineGain).connect(master); engineOsc.start();
  }
  function noise(dur, freq, q, gain, type = 'bandpass', when = 0) {
    if (!ac || gain < .004) return; const t = ac.currentTime + when, s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ac.createGain();
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(f).connect(g).connect(master); s.start(t, Math.random() * .5); s.stop(t + dur + .02);
  }
  function tone(freq, dur, type = 'sine', gain = .06, when = 0, slide = 0) {
    if (!ac) return; const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.linearRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(master); o.start(t); o.stop(t + dur + .02);
  }
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);
  const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
  function tick() {
    if (!radioOn || !ac) return;
    const ch = chords[Math.floor(step / 16) % 4], s = step % 16;
    if (s % 4 === 0) { tone(midi(ch[0] - 24), .3, 'sawtooth', .045); noise(.12, 90, 1, .22, 'lowpass'); }
    if (s % 2 === 0) tone(midi(ch[(s / 2) % 3] + 12), .11, 'square', .018);
    if (s % 8 === 4) noise(.09, 2400, 1, .1);
    if (s === 14) tone(midi(ch[2] + 24), .25, 'triangle', .02);
    step++;
  }
  return {
    init, setVolume(v) { vol = v; if (master) master.gain.value = v; },
    shot(kind, d = 0) {
      const g = clamp(1 - d / 160, 0, 1) ** 1.5; const p = { pistol: [1500, .11], smg: [1900, .07], ar: [1100, .13], shotgun: [650, .3], sniper: [800, .5], pickaxe: [2800, .05] }[kind] || [1200, .1];
      noise(p[1], p[0], .9, .42 * g); noise(p[1] * .7, 170, .7, .32 * g, 'lowpass');
    },
    hit(head) { tone(head ? 1650 : 980, .06, 'square', .045); },
    shield() { tone(2100, .05, 'triangle', .05); },
    elim() { tone(660, .1, 'square', .05); tone(990, .18, 'square', .05, .09); },
    pickup() { tone(880, .05, 'triangle', .05); tone(1320, .08, 'triangle', .04, .05); },
    build() { noise(.12, 520, 1.2, .22); tone(210, .07, 'square', .035); },
    chest() { [523, 659, 784, 1046].forEach((f, i) => tone(f, .18, 'triangle', .045, i * .07)); },
    boom(d = 0) { const g = clamp(1 - d / 200, .05, 1); noise(1.1, 110, .5, .8 * g, 'lowpass'); noise(.45, 900, .6, .35 * g); },
    hurt() { tone(170, .14, 'sawtooth', .05, 0, -70); },
    cash() { tone(1320, .06, 'square', .035); tone(1760, .1, 'square', .035, .06); },
    siren() { tone(700, .35, 'square', .025, 0, 300); tone(1000, .35, 'square', .025, .35, -300); },
    click() { tone(1200, .03, 'square', .025); },
    storm(v) { if (stormGain) stormGain.gain.value = v * .2; },
    engine(on, spd) { if (!engineGain) return; engineGain.gain.value = on ? .03 + Math.min(.03, Math.abs(spd) * .0009) : 0; engineOsc.frequency.value = 36 + Math.abs(spd) * 2.4; },
    radio(on) { radioOn = on && !!ac; if (radioOn && !radioTimer) radioTimer = setInterval(tick, 125); if (!radioOn && radioTimer) { clearInterval(radioTimer); radioTimer = null; } }
  };
})();

// ---------------------------------------------------------------- settings & saved stats
const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('vrzh_' + k)); return v ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('vrzh_' + k, JSON.stringify(v)); } catch (e) {} } };
const settings = Object.assign({ sens: 1, volume: .5, radio: true, outfit: 0, diff: 1 }, store.get('settings', {}));
const career = Object.assign({ matches: 0, wins: 0, kills: 0, best: 0 }, store.get('career', {}));
Sfx.setVolume(settings.volume);
const DIFF = [{ spread: .07, react: [0.9, 1.5], dmg: .7, think: .35 }, { spread: .04, react: [.45, .9], dmg: 1, think: .25 }, { spread: .02, react: [.25, .5], dmg: 1.15, think: .15 }];

// ---------------------------------------------------------------- building pieces
const CELL = 4, PIECE_HP = 150, PIECE_COST = 10;
const pieces = new Map();
const pieceMat = new T.MeshLambertMaterial({ color: 0xc78a58 });
const pieceHurtMat = new T.MeshLambertMaterial({ color: 0xe9a07a, emissive: 0x401000 });
const pieceEdge = new T.LineBasicMaterial({ color: 0x5b3520 });
const PIECE_GEO = { wall: new T.BoxGeometry(4, 4, .24), floor: new T.BoxGeometry(4, .24, 4), ramp: new T.BoxGeometry(4, .24, 5.66) };
const PIECE_EDGES = Object.fromEntries(Object.entries(PIECE_GEO).map(([k, g]) => [k, new T.EdgesGeometry(g)]));
const braceGeo = new T.BoxGeometry(.16, 5.2, .3);
const holoOk = new T.MeshBasicMaterial({ color: 0x5fd8ff, transparent: true, opacity: .38, depthWrite: false });
const holoBad = new T.MeshBasicMaterial({ color: 0xff5a6e, transparent: true, opacity: .38, depthWrite: false });
const holo = Object.fromEntries(Object.keys(PIECE_GEO).map(k => { const m = new T.Mesh(PIECE_GEO[k], holoOk); m.rotation.order = 'YXZ'; m.visible = false; scene.add(m); return [k, m]; }));
function pieceKey(type, cx, cz, level, dir) {
  if (type === 'wall') { if (dir === 2) { cz += 1; dir = 0; } else if (dir === 1) { cx += 1; dir = 3; } return `w${cx},${cz},${level},${dir}`; }
  return `${type[0]}${cx},${cz},${level}`;
}
function placeTransform(type, cx, cz, level, dir, obj) {
  const x0 = cx * CELL, z0 = cz * CELL, y0 = level * CELL;
  obj.rotation.set(0, 0, 0);
  if (type === 'wall') {
    if (dir === 0 || dir === 2) obj.position.set(x0 + 2, y0 + 2, dir === 0 ? z0 : z0 + 4);
    else { obj.position.set(dir === 1 ? x0 + 4 : x0, y0 + 2, z0 + 2); obj.rotation.y = Math.PI / 2; }
  } else if (type === 'floor') obj.position.set(x0 + 2, y0, z0 + 2);
  else { obj.position.set(x0 + 2, y0 + 2, z0 + 2); obj.rotation.x = Math.PI / 4; obj.rotation.y = -dir * Math.PI / 2; }
}
function pieceCenterBlocked(type, cx, cz, level, dir) {
  const x0 = cx * CELL, z0 = cz * CELL, y0 = level * CELL;
  let x = x0 + 2, z = z0 + 2, y = y0 + 2;
  if (type === 'wall') { if (dir === 0) z = z0; else if (dir === 2) z = z0 + 4; else if (dir === 1) x = x0 + 4; else x = x0; }
  if (type === 'floor') y = y0 + .05;
  return insideStatic(x, y, z) || x < MAP.minX - 2 || x > MAP.maxX + 2 || z < MAP.minZ - 2 || z > MAP.maxZ + 2;
}
function placePiece(type, cx, cz, level, dir) {
  const key = pieceKey(type, cx, cz, level, dir);
  if (pieces.has(key) || pieceCenterBlocked(type, cx, cz, level, dir)) return null;
  const mesh = new T.Mesh(PIECE_GEO[type], pieceMat); mesh.rotation.order = 'YXZ';
  placeTransform(type, cx, cz, level, dir, mesh);
  mesh.add(new T.LineSegments(PIECE_EDGES[type], pieceEdge));
  if (type === 'wall') { const b = new T.Mesh(braceGeo, mat('#9b6a43')); b.rotation.z = Math.PI / 4; b.position.z = .1; mesh.add(b); }
  scene.add(mesh);
  const p = { key, type, cx, cz, level, dir, hp: PIECE_HP, mesh, solid: null, flash: 0 };
  mesh.userData.piece = p;
  const x0 = cx * CELL, z0 = cz * CELL, y0 = level * CELL;
  if (type === 'wall') {
    if (dir === 0 || dir === 2) { const z = dir === 0 ? z0 : z0 + 4; p.solid = addSolid(x0, x0 + 4, z - .14, z + .14, y0, y0 + 4, p); }
    else { const x = dir === 1 ? x0 + 4 : x0; p.solid = addSolid(x - .14, x + .14, z0, z0 + 4, y0, y0 + 4, p); }
  } else if (type === 'floor') p.solid = addSolid(x0, x0 + 4, z0, z0 + 4, y0 - .12, y0 + .12, p);
  else { const k = cx + ',' + cz; if (!rampCells.has(k)) rampCells.set(k, []); rampCells.get(k).push(p); rampMeshes.push(mesh); }
  pieces.set(key, p);
  return p;
}
function rampHeight(p, x, z) {
  const x0 = p.cx * 4, z0 = p.cz * 4; let t;
  switch (p.dir) { case 0: t = (z0 + 4 - z) / 4; break; case 1: t = (x - x0) / 4; break; case 2: t = (z - z0) / 4; break; default: t = (x0 + 4 - x) / 4; }
  return p.level * 4 + clamp(t, 0, 1) * 4 + .12;
}
function removePiece(p, fx = true) {
  scene.remove(p.mesh); pieces.delete(p.key);
  if (p.solid) { const i = solids.indexOf(p.solid); if (i >= 0) solids.splice(i, 1); }
  if (p.type === 'ramp') { const l = rampCells.get(p.cx + ',' + p.cz); if (l) l.splice(l.indexOf(p), 1); rampMeshes.splice(rampMeshes.indexOf(p.mesh), 1); }
  if (fx) burst(p.mesh.position, '#c78a58', 14, 6);
}
function damagePiece(p, amt) {
  if (!pieces.has(p.key)) return;
  p.hp -= amt; p.flash = .12; p.mesh.material = pieceHurtMat;
  if (p.hp <= 0) removePiece(p);
}
function clearPieces() { for (const p of [...pieces.values()]) removePiece(p, false); }

// ---------------------------------------------------------------- effects
const tracers = Array.from({ length: 28 }, () => {
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(6), 3));
  const l = new T.Line(g, new T.LineBasicMaterial({ color: 0xffe7a0, transparent: true, opacity: 0, toneMapped: false })); l.frustumCulled = false; scene.add(l);
  return { l, life: 0 };
});
let tracerIdx = 0;
function tracer(a, b, color = 0xffe7a0) {
  const tr = tracers[tracerIdx++ % tracers.length], p = tr.l.geometry.attributes.position;
  p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y, b.z); p.needsUpdate = true; tr.l.material.color.set(color); tr.life = .07;
}
const sparkGeo = new T.BoxGeometry(.12, .12, .12);
const sparks = Array.from({ length: 140 }, () => { const m = new T.Mesh(sparkGeo, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, toneMapped: false })); m.visible = false; scene.add(m); return { m, v: new T.Vector3(), life: 0, max: 1 }; });
let sparkIdx = 0;
function burst(pos, color, n = 6, speed = 4, life = .5) {
  for (let i = 0; i < n; i++) {
    const s = sparks[sparkIdx++ % sparks.length]; s.m.visible = true; s.m.position.copy(pos); s.m.material.color.set(color);
    s.v.set(rnd(-1, 1), rnd(.2, 1.4), rnd(-1, 1)).multiplyScalar(speed); s.life = s.max = life * rnd(.6, 1.2); s.m.scale.setScalar(rnd(.6, 1.6));
  }
}
const booms = Array.from({ length: 6 }, () => { const m = new T.Mesh(new T.SphereGeometry(1, 16, 10), new T.MeshBasicMaterial({ color: 0xffa040, transparent: true, toneMapped: false, depthWrite: false })); m.visible = false; scene.add(m); return { m, life: 0 }; });
let boomIdx = 0;
function explosionFx(pos) { const b = booms[boomIdx++ % booms.length]; b.m.position.copy(pos); b.life = .7; b.m.visible = true; burst(pos, '#ffb347', 20, 9, .9); burst(pos, '#55505e', 14, 5, 1.4); }
function updateFx(dt) {
  for (const t of tracers) if (t.life > 0) { t.life -= dt; t.l.material.opacity = Math.max(0, t.life / .07) * .9; }
  for (const s of sparks) if (s.life > 0) {
    s.life -= dt; s.v.y -= 14 * dt; s.m.position.addScaledVector(s.v, dt); s.m.material.opacity = clamp(s.life / s.max, 0, 1);
    if (s.life <= 0) s.m.visible = false;
  }
  for (const b of booms) if (b.life > 0) { b.life -= dt; const k = 1 - b.life / .7; b.m.scale.setScalar(1 + k * 7); b.m.material.opacity = (1 - k) * .85; b.m.material.color.setHSL(.08 - k * .06, 1, .6 - k * .3); if (b.life <= 0) b.m.visible = false; }
  for (const p of pieces.values()) if (p.flash > 0) { p.flash -= dt; if (p.flash <= 0) p.mesh.material = pieceMat; }
}
// Floating damage numbers
const dmgLayer = $('dmgLayer');
const dmgPool = Array.from({ length: 24 }, () => { const d = document.createElement('div'); d.className = 'dmg'; d.style.display = 'none'; dmgLayer.appendChild(d); return { d, life: 0, p: new T.Vector3() }; });
let dmgIdx = 0;
function dmgNumber(pos, amount, head, shield) {
  const n = dmgPool[dmgIdx++ % dmgPool.length]; n.p.copy(pos).add(new T.Vector3(rnd(-.3, .3), .3, rnd(-.3, .3))); n.life = .8;
  n.d.textContent = Math.round(amount); n.d.className = 'dmg' + (head ? ' head' : shield ? ' shield' : ''); n.d.style.display = 'block';
}
const _sp = new T.Vector3();
function updateDmgNumbers(dt) {
  for (const n of dmgPool) {
    if (n.life <= 0) continue; n.life -= dt; n.p.y += dt * 1.2;
    _sp.copy(n.p).project(camera);
    if (n.life <= 0 || _sp.z > 1) { n.d.style.display = 'none'; continue; }
    n.d.style.left = ((_sp.x * .5 + .5) * innerWidth) + 'px'; n.d.style.top = ((-_sp.y * .5 + .5) * innerHeight) + 'px'; n.d.style.opacity = clamp(n.life * 2.5, 0, 1);
  }
}

// ---------------------------------------------------------------- loot: chests and pickups
const chests = [], pickups = [];
const chestProto = (() => {
  const g = new T.Group();
  g.add(part(BOX, '#8a5a2f', 0, .3, 0, 1.1, .6, .7)); g.add(part(BOX, '#ffcf5a', 0, .3, .36, 1.14, .1, .04, true));
  const lid = new T.Group(); lid.name = 'lid'; lid.position.set(0, .6, -.35);
  lid.add(part(BOX, '#9b6835', 0, .1, .35, 1.12, .2, .72)); lid.add(part(BOX, '#ffd86b', 0, .05, .72, .2, .2, .05, true)); g.add(lid);
  addShadow(g, 1.8, 1.3); return g;
})();
const beamGeo = new T.CylinderGeometry(.08, .08, 3, 6, 1, true);
function spawnChest(x, y, z, bonus = 0) {
  const m = chestProto.clone(); m.position.set(x, y, z); m.rotation.y = rnd(0, TAU); scene.add(m);
  const glow = new T.Mesh(beamGeo, new T.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: .4, depthWrite: false, toneMapped: false })); glow.position.set(x, y + 1.6, z); glow.scale.set(3, 1, 3); scene.add(glow);
  chests.push({ x, y, z, bonus, opened: false, mesh: m, lid: m.getObjectByName('lid'), glow, open: 0 });
}
function pickupModel(it) {
  const g = new T.Group(); let held;
  if (it.kind === 'weapon') { held = gunModel(it.type, it.rarity); held.rotation.z = Math.PI / 2; held.position.set(WEAPONS[it.type].len / 2, .35, 0); g.add(held); }
  else if (it.kind === 'heal') { held = healModel(it.type); held.position.y = .45; held.scale.setScalar(1.6); g.add(held); }
  else if (it.kind === 'ammo') { g.add(part(BOX, '#5e6a4a', 0, .2, 0, .4, .28, .26)); g.add(part(BOX, '#e8d58a', 0, .36, 0, .3, .04, .18)); }
  else if (it.kind === 'mats') { for (let i = 0; i < 3; i++) g.add(part(BOX, '#b77a48', 0, .1 + i * .13, 0, .7, .1, .3)); }
  else if (it.kind === 'cash') { g.add(part(BOX, '#6ee68f', 0, .25, 0, .38, .1, .22, true)); }
  if (it.kind === 'weapon' || it.kind === 'heal') {
    const b = new T.Mesh(beamGeo, new T.MeshBasicMaterial({ color: itemColor(it), transparent: true, opacity: it.kind === 'weapon' ? .25 + it.rarity * .1 : .25, depthWrite: false, toneMapped: false }));
    b.position.y = 1.5; g.add(b);
  }
  return g;
}
function spawnPickup(it, x, y, z, toss = true) {
  const m = pickupModel(it); scene.add(m);
  const p = { item: it, x, y, z, vx: toss ? rnd(-2.5, 2.5) : 0, vz: toss ? rnd(-2.5, 2.5) : 0, vy: toss ? 4 : 0, mesh: m, spin: rnd(0, TAU), age: 0 };
  pickups.push(p); return p;
}
function removePickup(p) { scene.remove(p.mesh); const i = pickups.indexOf(p); if (i >= 0) pickups.splice(i, 1); }
function chestLoot(c) {
  const w = randomWeapon(c.bonus), out = [w, { kind: 'ammo', type: WEAPONS[w.type].ammo, count: AMMO_DROP[WEAPONS[w.type].ammo] }];
  if (Math.random() < .55) out.push({ kind: 'heal', type: Math.random() < .5 ? 'soda' : 'medkit', count: 1 });
  out.push({ kind: 'mats', count: 30 });
  if (Math.random() < .6) out.push({ kind: 'cash', count: 50 + (Math.random() * 10 | 0) * 15 });
  return out;
}
function openChest(c, who) {
  if (c.opened) return; c.opened = true; c.glow.visible = false;
  for (const it of chestLoot(c)) spawnPickup(it, c.x, c.y + .6, c.z);
  if (who === player) Sfx.chest();
  burst(new T.Vector3(c.x, c.y + .8, c.z), '#ffd36a', 10, 3);
}
function scatterLoot() {
  // Sidewalk corners of every block, garden plazas, hotel and garage lobbies, and a few rooftops.
  for (const bx of BLOCKS) for (const bz of BLOCKS) {
    const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].sort(() => Math.random() - .5).slice(0, 2);
    for (const [sx, sz] of corners) spawnChest(bx + sx * 15.7, .2, bz + sz * 15.7);
  }
  for (const [x, z] of [[-24, 24], [24, -24]]) { spawnChest(x, .2, z - 11); spawnChest(x - 11, .2, z + 4); spawnChest(x + 11, .2, z - 4); }
  for (const it of streets.interiors) spawnChest(lerp(it.x, it.doorX, -.15), .2, lerp(it.z, it.doorZ, -.15), 1);
  const roofs = buildingInfo.filter(b => !b.open).sort(() => Math.random() - .5).slice(0, 6);
  for (const b of roofs) { const sn = b.bx < 0 ? 1 : -1; spawnChest(b.bx + sn * .3 * b.xExt, b.h + .5, b.bz, 2); }
  for (let i = 0; i < 55; i++) {
    let x, z;
    if (Math.random() < .5) { const bx = pick(BLOCKS), bz = pick(BLOCKS), side = Math.random() * 4 | 0, f = rnd(-14, 14); [x, z] = [[bx + f, bz - 16], [bx + 16, bz + f], [bx + f, bz + 16], [bx - 16, bz + f]][side]; }
    else { const r = pick(ROADS); const along = rnd(-100, 100); if (Math.random() < .5) { x = r + rnd(-5, 5); z = along; } else { x = along; z = r + rnd(-5, 5); } }
    if (insideStatic(x, 1, z)) continue;
    const roll = Math.random();
    const it = roll < .55 ? randomWeapon(-1 + (Math.random() < .5 ? 1 : 0)) : roll < .8 ? (() => { const t = pick(['light', 'medium', 'shells', 'heavy']); return { kind: 'ammo', type: t, count: AMMO_DROP[t] }; })()
      : roll < .93 ? { kind: 'heal', type: Math.random() < .55 ? 'soda' : 'medkit', count: 1 } : { kind: 'cash', count: 40 + (Math.random() * 8 | 0) * 10 };
    if (it.kind === 'weapon') spawnPickup({ kind: 'ammo', type: WEAPONS[it.type].ammo, count: AMMO_DROP[WEAPONS[it.type].ammo] }, x + .6, .2, z, false);
    spawnPickup(it, x, .2, z, false);
  }
}
function updateLoot(dt, t) {
  for (const c of chests) {
    if (c.opened && c.open < 1) { c.open = Math.min(1, c.open + dt * 3); c.lid.rotation.x = -c.open * 1.9; }
    if (!c.opened) c.glow.material.opacity = .3 + Math.sin(t * 3 + c.x) * .12;
  }
  for (const p of pickups) {
    p.age += dt;
    if (p.vy !== 0 || p.vx !== 0) {
      p.vy -= GRAV * dt; const nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
      if (!hitsSolid(nx, nz, p.y, .2, .5)) { p.x = nx; p.z = nz; }
      p.y += p.vy * dt; const g = groundAt(p.x, p.z, p.y + .5, .1);
      if (p.y <= g) { p.y = g; p.vy = 0; p.vx *= .5; p.vz *= .5; if (Math.abs(p.vx) < .2) { p.vx = 0; p.vz = 0; } }
    }
    p.spin += dt * 1.4; p.mesh.position.set(p.x, p.y + .15 + Math.sin(p.age * 3) * .06, p.z); p.mesh.rotation.y = p.spin;
  }
}

// ---------------------------------------------------------------- actors
const actors = [];
let player = null;
const CIV_TINTS = ['#ffd9c9', '#d6ffe6', '#e3dcff', '#fff0c2', '#ffd0ec', '#cfefff'];
const BACKPACKS = ['#ff6fc8', '#6fe6ff', '#ffc861', '#8dffb0', '#b88cff', '#ff8a5c'];
function createActor(kind, opts = {}) {
  const outfit = opts.outfit ?? (Math.random() * 5 | 0);
  const model = Models.person(outfit);
  model.rotation.order = 'YXZ';
  if (kind === 'cop') {
    tintModel(model, '#b4c3ff');
    model.add(part(BOX, '#1b2550', 0, 1.82, 0, .38, .1, .38)); model.add(part(BOX, '#1b2550', 0, 1.78, -.2, .3, .04, .16)); model.add(part(BOX, '#ffd34d', 0, 1.84, -.19, .08, .07, .02, true));
  } else if (kind === 'civ') tintModel(model, pick(CIV_TINTS));
  else if (kind === 'bot') { model.add(part(BOX, opts.pack || pick(BACKPACKS), 0, 1.15, .24, .34, .42, .16)); }
  else model.add(part(BOX, '#ff6fc8', 0, 1.15, .24, .34, .42, .16));
  const shadow = addShadow(model, 1.3, 1.1);
  const holder = new T.Group(); model.userData.arms[1].add(holder); holder.position.set(.047, -.43, 0);
  const glider = new T.Group();
  glider.add(part(BOX, kind === 'player' ? '#ff6fc8' : pick(BACKPACKS), 0, 3.1, 0, 3.2, .08, 1.3));
  glider.add(part(BOX, '#ffffff', 0, 3.16, .2, 3.25, .03, .2, true));
  for (const s of [-1, 1]) { const r = part(CYL, '#333', s * .8, 2.3, 0, .03, 1.7, .03); r.rotation.z = s * .5; glider.add(r); }
  glider.visible = false; model.add(glider);
  scene.add(model);
  const a = {
    kind, name: opts.name || kind, model, show: true, holder, glider, shadow, outfit,
    x: opts.x ?? 0, y: opts.y ?? 0, z: opts.z ?? 0, vx: 0, vz: 0, vy: 0, yaw: rnd(-Math.PI, Math.PI), pitch: 0, r: .36,
    hp: opts.hp ?? 100, shield: 0, alive: true, onGround: true, phase: 'ground', car: null,
    inv: [{ kind: 'pickaxe' }, null, null, null, null, null], slot: 0, heldKey: '', ammo: { light: 0, medium: 0, shells: 0, heavy: 0 }, mats: 0,
    fireCD: 0, reloadT: 0, bloom: 0, using: null, stride: 0, speed: 0, swing: 0, kills: 0, deadT: 0, lastHitBy: null, hurtT: 0
  };
  actors.push(a); refreshHeld(a); return a;
}
function removeActor(a) { scene.remove(a.model); const i = actors.indexOf(a); if (i >= 0) actors.splice(i, 1); }
function refreshHeld(a) {
  const it = a.inv[a.slot], key = !it ? '' : it.kind === 'weapon' ? it.type + it.rarity : it.kind === 'heal' ? 'h' + it.type : it.kind;
  if (key === a.heldKey) return; a.heldKey = key;
  a.holder.clear();
  if (!it) return;
  if (it.kind === 'weapon') a.holder.add(gunModel(it.type, it.rarity));
  else if (it.kind === 'pickaxe') a.holder.add(pickaxeProto.clone());
  else if (it.kind === 'heal') a.holder.add(healModel(it.type));
}
const curItem = a => a.inv[a.slot];
function selectSlot(a, s) {
  if (s === a.slot) return;
  a.slot = s; a.reloadT = 0; a.using = null; a.fireCD = Math.max(a.fireCD, .2); refreshHeld(a);
}
// Inventory: returns true if item was stored.
function giveItem(a, it) {
  if (it.kind === 'ammo') { a.ammo[it.type] = Math.min(999, a.ammo[it.type] + it.count); return true; }
  if (it.kind === 'mats') { a.mats = Math.min(999, a.mats + it.count); return true; }
  if (it.kind === 'cash') { if (a === player) { match.cash += it.count; Sfx.cash(); } return true; }
  if (it.kind === 'heal') {
    const same = a.inv.find(s => s && s.kind === 'heal' && s.type === it.type && s.count < HEALS[it.type].stack);
    if (same) { const add = Math.min(it.count, HEALS[it.type].stack - same.count); same.count += add; it.count -= add; if (it.count <= 0) return true; }
  }
  const empty = a.inv.findIndex((s, i) => i > 0 && !s);
  if (empty < 0) return false;
  a.inv[empty] = it;
  if (a === player && a.slot === 0 && it.kind === 'weapon') selectSlot(a, empty);
  return true;
}
function dropAll(a) {
  for (let i = 1; i < 6; i++) if (a.inv[i]) { spawnPickup(a.inv[i], a.x, a.y + .5, a.z); a.inv[i] = null; }
  for (const k in a.ammo) if (a.ammo[k] > 0) spawnPickup({ kind: 'ammo', type: k, count: Math.min(a.ammo[k], 60) }, a.x, a.y + .5, a.z);
  if (a.mats > 0) spawnPickup({ kind: 'mats', count: Math.min(a.mats, 200) }, a.x, a.y + .5, a.z);
}

// ---------------------------------------------------------------- damage
const match = { time: 0, kills: 0, damage: 0, cash: 0, over: false, placement: 0, killer: '', startedAt: 0 };
function brActors() { return actors.filter(a => a.kind === 'bot' || a.kind === 'player'); }
function aliveCount() { return actors.filter(a => (a.kind === 'bot' || a.kind === 'player') && a.alive).length; }
function hurt(target, amount, attacker, info = {}) {
  if (!target.alive || match.over) return;
  if (attacker && attacker.kind !== 'player' && target === player) amount *= DIFF[settings.diff].dmg;
  if (attacker && attacker.kind === 'bot' && target.kind === 'bot') amount *= .55; // slower attrition between bots
  const toShield = Math.min(target.shield, amount); target.shield -= toShield;
  const rest = amount - toShield; target.hp -= rest;
  target.lastHitBy = attacker; target.hurtT = 0;
  if (attacker === player && target !== player) {
    if (target.kind === 'bot' || target.kind === 'cop') match.damage += amount;
    if (info.point) dmgNumber(info.point, amount, info.head, toShield > 0);
    hitMarker(target.hp <= 0); toShield > 0 && rest === 0 ? Sfx.shield() : Sfx.hit(info.head);
  }
  if (target === player) { ui.hurt = .5; Sfx.hurt(); if (attacker && attacker !== player) showHitDirection(attacker); }
  if (target.kind === 'bot' && attacker && attacker !== target && attacker.alive) { target.aggro = attacker; target.aggroT = 6; if (target.react > .25) target.react = .25; target.wantsCover = true; }
  if (target.kind === 'cop' && attacker === player) addWanted(wanted.stars === 0 ? 1 : 0);
  if (target.kind === 'civ') target.flee = 10;
  if (target.using) target.using = null;
  if (target.hp <= 0) kill(target, attacker, info);
}
function kill(a, by, info = {}) {
  a.alive = false; a.hp = 0; a.deadT = 0; a.using = null;
  if (a.car) exitCar(a, true);
  a.glider.visible = false;
  if (a.kind === 'bot' || a.kind === 'player') {
    dropAll(a);
    const how = info.how || (by && by.inv[by.slot]?.kind === 'weapon' ? WEAPONS[by.inv[by.slot].type].name : 'pickaxe');
    const byName = by ? by.name : 'the storm';
    feed(by ? `${byName} eliminated ${a.name} · ${how}` : info.how === 'storm' ? `${a.name} was lost to the storm` : `${a.name} didn't make it (${info.how || 'accident'})`, a === player || by === player);
    if (by && by !== a) by.kills++;
    if (by === player) { match.kills++; match.cash += 250; Sfx.elim(); }
  } else if (a.kind === 'cop') {
    for (const it of [makeWeapon(Math.random() < .6 ? 'pistol' : 'smg', Math.random() < .7 ? 0 : 1), { kind: 'ammo', type: 'light', count: 30 }]) spawnPickup(it, a.x, a.y + .5, a.z);
    if (by === player) { addWanted(1); match.cash += 100; feed(`You took down an officer`, true); }
  } else if (a.kind === 'civ') {
    spawnPickup({ kind: 'cash', count: 20 + (Math.random() * 7 | 0) * 10 }, a.x, a.y + .5, a.z);
    if (by === player) { match.civKills = (match.civKills || 0) + 1; addWanted(match.civKills % 2 === 1 ? 1 : 0); }
  }
  if (a === player) endMatch(false, by);
  else if ((a.kind === 'bot') && aliveCount() === 1 && player.alive) endMatch(true);
}

// ---------------------------------------------------------------- shooting
const _dir = new T.Vector3(), _org = new T.Vector3(), _mz = new T.Vector3();
function spreadDir(base, s, out) {
  out.copy(base);
  if (s > 0) { out.x += rnd(-s, s); out.y += rnd(-s, s); out.z += rnd(-s, s); }
  return out.normalize();
}
// origin/dir describe the aim ray; muzzle is where tracers start.
function fireWeapon(a, origin, aimDir, muzzle, minD = 0, extraSpread = 0) {
  const it = curItem(a);
  if (!it || it.kind !== 'weapon' || a.fireCD > 0 || a.reloadT > 0) return false;
  const w = WEAPONS[it.type];
  if (it.mag <= 0) { startReload(a); return false; }
  it.mag--; a.fireCD = 1 / w.rate;
  const moving = a.speed > 1, air = !a.onGround;
  const ads = a === player && input.ads;
  let s = w.spread * (ads ? (w.scope ? .05 : .5) : 1) * (moving ? 1.35 : 1) * (air ? 2 : 1) + a.bloom + extraSpread;
  if (w.scope && !ads) s += .06;
  const dist = a === player ? 0 : hyp(a.x - player.x, a.z - player.z);
  Sfx.shot(it.type, dist);
  if (w.auto) a.bloom = Math.min(.05, a.bloom + .006);
  const dmgBase = dmgOf(it);
  const hitPieces = new Map();
  for (let i = 0; i < w.pellets; i++) {
    spreadDir(aimDir, s, _dir);
    const hit = castShot(origin, _dir, w.range, a, minD);
    if (i < 3) tracer(muzzle, hit.point, a === player ? 0xfff1b8 : 0xffa0a0);
    let dmg = dmgBase;
    if (it.type === 'shotgun') dmg *= clamp(1 - (hit.t - 10) / 40, .3, 1);
    if (hit.type === 'actor') {
      const head = hit.head; dmg *= head ? w.head : 1;
      hurt(hit.actor, dmg, a, { head, point: hit.point });
      burst(hit.point, hit.actor.shield > 0 ? '#79c6ff' : '#ff6f8f', 3, 2.5, .3);
    } else if (hit.type === 'piece') { hitPieces.set(hit.piece, (hitPieces.get(hit.piece) || 0) + dmg); burst(hit.point, '#d09a64', 3, 3, .3); }
    else if (hit.type === 'car') { damageCar(hit.car, dmg, a); burst(hit.point, '#ffd080', 3, 3, .25); }
    else if (hit.type) burst(hit.point, '#e9dcc8', 2, 2.5, .25);
    if (hit.t < 30) alarmCivilians(hit.point.x, hit.point.z, 18);
  }
  for (const [p, d] of hitPieces) damagePiece(p, d);
  alarmCivilians(a.x, a.z, 26);
  if (it.mag <= 0 && a.ammo[w.ammo] > 0) startReload(a);
  return true;
}
function startReload(a) {
  const it = curItem(a); if (!it || it.kind !== 'weapon' || a.reloadT > 0) return;
  const w = WEAPONS[it.type]; if (it.mag >= w.mag || a.ammo[w.ammo] <= 0) return;
  a.reloadT = w.reload * (1 - .05 * it.rarity);
}
function tickWeapon(a, dt) {
  a.fireCD -= dt; a.bloom = Math.max(0, a.bloom - dt * .08); a.swing = Math.max(0, a.swing - dt * 3);
  if (a.reloadT > 0) {
    a.reloadT -= dt;
    if (a.reloadT <= 0) { const it = curItem(a); if (it && it.kind === 'weapon') { const w = WEAPONS[it.type], need = w.mag - it.mag, got = Math.min(need, a.ammo[w.ammo]); it.mag += got; a.ammo[w.ammo] -= got; } a.reloadT = 0; }
  }
  if (a.using) {
    a.using.t += dt;
    if (a.using.t >= a.using.dur) {
      const it = curItem(a), h = HEALS[a.using.type];
      if (it && it.kind === 'heal' && it.type === a.using.type) {
        a.hp = Math.min(100, a.hp + h.hp); a.shield = Math.min(100, a.shield + h.shield);
        if (--it.count <= 0) { a.inv[a.slot] = null; refreshHeld(a); }
        if (a === player) Sfx.pickup();
      }
      a.using = null;
    }
  }
}
function swingPickaxe(a, origin, dir, minD = 0) {
  if (a.fireCD > 0) return; a.fireCD = .45; a.swing = 1;
  const hit = castShot(origin, dir, minD + 2.6, a, minD);
  Sfx.shot('pickaxe', a === player ? 0 : hyp(a.x - player.x, a.z - player.z));
  if (hit.type === 'actor') { hurt(hit.actor, 20, a, { point: hit.point, how: 'pickaxe' }); }
  else if (hit.type === 'piece') { damagePiece(hit.piece, 50); burst(hit.point, '#d09a64', 5, 3, .4); if (a.kind !== 'player') return; }
  else if (hit.type === 'world') { a.mats = Math.min(999, a.mats + 12); burst(hit.point, '#e9dcc8', 6, 3, .4); if (a === player) ui.matPop = .4; }
  else if (hit.type === 'car') damageCar(hit.car, 30, a);
}
function useHeal(a) {
  const it = curItem(a); if (!it || it.kind !== 'heal' || a.using) return;
  const h = HEALS[it.type];
  if ((h.hp && a.hp >= 100) || (h.shield && a.shield >= 100)) { if (a === player) toast(h.hp ? 'Health is already full' : 'Shield is already full'); return; }
  a.using = { type: it.type, t: 0, dur: h.time };
}

// ---------------------------------------------------------------- vehicles
const cars = [];
const CAR_COLORS = ['#ff785b', '#65d3ef', '#e688eb', '#f4c95b', '#8192ed', '#75d5ac', '#ffffff', '#ff4f7a'];
const LANE = 3.2;
function makeCar(kind, x, z, yaw, color) {
  const model = Models.car(color || pick(CAR_COLORS), kind === 'police' ? 'police' : Math.random() < .45 ? 'sport' : 'sedan');
  scene.add(model); addShadow(model, 3, 5.1);
  const c = { kind, model, x, z, yaw, speed: 0, hp: kind === 'police' ? 600 : 400, maxHp: kind === 'police' ? 600 : 400, nav: null, navT: 0, dead: false, gone: false, driver: null, wheelSpin: 0, burnT: 0,
    axis: 0, dir: 1, road: 0, nextT: 0, rx: x, rz: z, ryaw: yaw, stuck: 0, reverseT: 0, parked: false, deployed: 0, sirenT: 0, color };
  model.position.set(x, 0, z); model.rotation.y = yaw; cars.push(c); return c;
}
function spawnTraffic(n) {
  for (let i = 0; i < n; i++) {
    const axis = Math.random() < .5 ? 0 : 1, dir = Math.random() < .5 ? 1 : -1, road = pick(ROADS), along = rnd(-90, 90);
    const x = axis === 0 ? road - dir * LANE : along, z = axis === 0 ? along : road + dir * LANE;
    const c = makeCar('traffic', x, z, 0); c.axis = axis; c.dir = dir; c.road = road; c.driver = 'npc';
    c.yaw = axis === 0 ? (dir > 0 ? Math.PI : 0) : (dir > 0 ? -Math.PI / 2 : Math.PI / 2); c.ryaw = c.yaw; c.speed = 11;
  }
  // A few parked cars at the curb, ready to steal.
  for (let i = 0; i < 7; i++) {
    const road = pick(ROADS), along = pick(BLOCKS) + rnd(-10, 10), side = Math.random() < .5 ? -1 : 1, axis = Math.random() < .5 ? 0 : 1;
    const x = axis === 0 ? road + side * 6.6 : along, z = axis === 0 ? along : road + side * 6.6;
    if (hitsSolid(x, z, 0, 1.4)) continue;
    makeCar('parked', x, z, axis === 0 ? 0 : Math.PI / 2);
  }
}
function carFront(c) { return [-Math.sin(c.yaw), -Math.cos(c.yaw)]; }
function carBlocked(c, x, z, yaw) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  for (const k of [-1.35, 0, 1.35]) { const px = x + fx * k, pz = z + fz * k; if (hitsSolid(px, pz, 0, 1.0, 1.5)) return true; if (px < MAP.minX || px > MAP.maxX || pz < MAP.minZ || pz > MAP.maxZ) return true; }
  return false;
}
function driveCar(c, dt, throttle, steer, brake) {
  const maxF = c.kind === 'police' ? 34 : 38, maxR = 11;
  if (throttle > 0) c.speed += (c.speed < 0 ? 34 : 17) * throttle * dt;
  else if (throttle < 0) c.speed += (c.speed > 0 ? -34 : -11) * -throttle * dt;
  else c.speed = damp(c.speed, 0, .8, dt);
  if (brake) c.speed = damp(c.speed, 0, 2.6, dt);
  c.speed = clamp(c.speed, -maxR, maxF) * (1 - .0025);
  const grip = clamp(Math.abs(c.speed) / 7, 0, 1) * Math.sign(c.speed);
  const yawRate = steer * grip * (brake ? 2.5 : 1.85) * (1 - Math.min(.45, Math.abs(c.speed) / 90));
  const ny = c.yaw + yawRate * dt;
  const fx = -Math.sin(ny), fz = -Math.cos(ny), nx = c.x + fx * c.speed * dt, nz = c.z + fz * c.speed * dt;
  if (!carBlocked(c, nx, nz, ny)) { c.x = nx; c.z = nz; c.yaw = ny; return false; }
  // Glance off walls: try each axis alone before stopping.
  if (!carBlocked(c, nx, c.z, ny)) { c.x = nx; c.yaw = ny; c.speed *= .85; return true; }
  if (!carBlocked(c, c.x, nz, ny)) { c.z = nz; c.yaw = ny; c.speed *= .85; return true; }
  const impact = Math.abs(c.speed);
  if (impact > 9) { damageCar(c, impact * 2.2, null); if (c.driver === player) { ui.shake = .4; Sfx.boom(60); } }
  c.speed *= -.25; return true;
}
function damageCar(c, amt, by) {
  if (c.dead) return; c.hp -= amt;
  if (c.kind === 'police' && by === player) addWanted(wanted.stars === 0 ? 1 : 0);
  if (c.hp <= 0) explodeCar(c, by);
}
function explodeCar(c, by) {
  c.dead = true; c.speed = 0; c.burnT = 0;
  const pos = new T.Vector3(c.x, 1, c.z); explosionFx(pos); Sfx.boom(hyp(c.x - player.x, c.z - player.z));
  tintModel(c.model, '#3a3036');
  if (c.driver && c.driver !== 'npc') { const d = c.driver; exitCar(d, true); hurt(d, 120, by, { how: 'explosion', point: pos }); }
  if (c.driver === 'npc') { c.driver = null; }
  for (const a of actors) if (a.alive && !a.car) { const d = hyp(a.x - c.x, a.z - c.z); if (d < 7) hurt(a, 75 * (1 - d / 7) + 10, by, { how: 'explosion', point: new T.Vector3(a.x, a.y + 1.5, a.z) }); }
  for (const o of cars) if (o !== c && !o.dead && hyp(o.x - c.x, o.z - c.z) < 6) damageCar(o, 150, by);
  for (const p of [...pieces.values()]) if (p.mesh.position.distanceTo(pos) < 6) damagePiece(p, 200);
  alarmCivilians(c.x, c.z, 40);
}
function enterCar(a, c) {
  if (c.driver === 'npc') { // carjack: the driver bails out and runs
    const fx = Math.cos(c.yaw), fz = -Math.sin(c.yaw);
    const civ = spawnCiv(c.x + fx * 2.2, c.z + fz * 2.2); civ.flee = 12; c.driver = null;
    if (a === player) toast('Car jacked · ' + (c.kind === 'police' ? 'that was a police cruiser!' : 'the driver bails'));
  }
  if (c.kind === 'police' && a === player) { addWanted(1); c.kind = 'parked'; }
  if (c.kind === 'traffic') c.kind = 'parked';
  c.driver = a; a.car = c; a.show = false; a.using = null; a.reloadT = 0; c.stuck = 0;
  if (a === player) { input.build = false; Sfx.radio(settings.radio); ui.carCam = a.yaw; ui.carOff = 0; ui.carLookT = 0; }
}
function exitCar(a, forced = false) {
  const c = a.car; if (!c) return;
  c.driver = null; a.car = null; a.show = true;
  const sx = Math.cos(c.yaw), sz = -Math.sin(c.yaw);
  const spots = [[-sx * 2.3, -sz * 2.3], [sx * 2.3, sz * 2.3], [Math.sin(c.yaw) * 3.4, Math.cos(c.yaw) * 3.4], [0, 0]];
  for (const [ox, oz] of spots) { if (!hitsSolid(c.x + ox, c.z + oz, 0, a.r)) { a.x = c.x + ox; a.z = c.z + oz; break; } }
  a.y = groundAt(a.x, a.z, 2); a.vy = 0; a.onGround = true; a.yaw = a === player ? ui.carCam + ui.carOff : c.yaw;
  if (a === player) { Sfx.radio(false); Sfx.engine(false, 0); if (!forced && Math.abs(c.speed) > 12) hurt(a, Math.abs(c.speed) * 1.2, null, { how: 'bail' }); }
}
function updateTraffic(c, dt) {
  // Blocked ahead? Then brake.
  const [fx, fz] = carFront(c);
  let blocked = false;
  const check = (x, z) => { const dx = x - c.x, dz = z - c.z, along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx); return along > 0 && along < 10 && side < 2.4; };
  for (const o of cars) if (o !== c && !o.gone && check(o.x, o.z)) { blocked = true; break; }
  if (!blocked) for (const a of actors) if (a.alive && !a.car && a.phase === 'ground' && check(a.x, a.z) && a.y < 2) { blocked = true; break; }
  c.waitT = blocked ? (c.waitT || 0) + dt : 0;
  if (c.waitT > 3) { blocked = false; if (c.waitT > 4.5) c.waitT = 0; }
  c.speed = damp(c.speed, blocked ? 0 : 11, blocked ? 6 : 1.5, dt);
  const along = c.axis === 0 ? 'z' : 'x';
  const before = c[along];
  c[along] += c.dir * c.speed * dt;
  // Intersection logic: pick a new heading as we cross a road center.
  for (const r of ROADS) {
    if ((before - r) * (c[along] - r) > 0 || before === r) continue;
    const straightOk = Math.abs(r + c.dir * 48) <= 96 + .1;
    const options = [];
    if (straightOk) options.push(['s', 0], ['s', 0], ['s', 0]);
    for (const nd of [-1, 1]) { if (Math.abs(c.road + nd * 48) <= 96 + .1) options.push(['t', nd]); }
    if (!options.length) { c.dir *= -1; break; }
    const [kind, nd] = pick(options);
    if (kind === 't') {
      c.axis = 1 - c.axis; c.road = r; c.dir = nd;
    }
    break;
  }
  if (c.axis === 0) c.x = c.road - c.dir * LANE; else c.z = c.road + c.dir * LANE;
  c.yaw = c.axis === 0 ? (c.dir > 0 ? Math.PI : 0) : (c.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
  // Edge of town: U-turn.
  if (Math.abs(c[along]) > 104) { c.dir *= -1; c[along] = Math.sign(c[along]) * 103.9; }
}
function carHitsPeople(c, dt) {
  if (Math.abs(c.speed) < 4 || c.dead) return;
  const [fx, fz] = carFront(c);
  for (const a of actors) {
    if (!a.alive || a.car || a.y > 1.5 || a === c.driver) continue;
    const dx = a.x - c.x, dz = a.z - c.z, along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
    if (Math.abs(along) < 2.6 && side < 1.3) {
      const by = c.driver && c.driver !== 'npc' ? c.driver : null;
      hurt(a, Math.abs(c.speed) * 3.2, by, { how: 'vehicle', point: new T.Vector3(a.x, a.y + 1.4, a.z) });
      a.vy = 6; a.onGround = false; a.x += fx * Math.sign(c.speed) * 2.5 + (dx * fz - dz * fx > 0 ? fz : -fz) * 1.2; a.z += fz * Math.sign(c.speed) * 2.5;
      if (a.kind === 'civ') a.flee = 10;
      c.speed *= .85;
    }
  }
  for (const o of cars) {
    if (o === c || o.gone) continue;
    const d = hyp(o.x - c.x, o.z - c.z);
    if (d < 3.3) {
      const nx = (c.x - o.x) / (d || 1), nz = (c.z - o.z) / (d || 1), push = 3.3 - d;
      if (!carBlocked(c, c.x + nx * push, c.z + nz * push, c.yaw)) { c.x += nx * push; c.z += nz * push; }
      const impact = Math.abs(c.speed);
      if (impact > 8) { damageCar(o, impact * 2.5, c.driver === player ? player : null); damageCar(c, impact * 1.2, null); if (c.driver === player) { ui.shake = .35; Sfx.boom(80); } }
      if (o.kind === 'traffic' || o.kind === 'parked') o.speed = 0;
      c.speed *= -.2;
    }
  }
}
function updateCars(dt) {
  for (const c of cars) {
    if (c.gone) continue;
    if (c.dead) { c.burnT += dt; if (c.burnT < 8 && Math.random() < dt * 14) burst(new T.Vector3(c.x + rnd(-1, 1), 1.2, c.z + rnd(-1, 1)), Math.random() < .5 ? '#ff8a3c' : '#4a4450', 1, 2.5, 1.1); }
    else if (c.driver === player) { /* handled by player controller */ }
    else if (c.kind === 'traffic' && c.driver === 'npc') updateTraffic(c, dt);
    else if (c.kind === 'police' && !c.driver) updatePoliceCar(c, dt);
    else c.speed = damp(c.speed, 0, 1.2, dt), (Math.abs(c.speed) > .3 && driveCar(c, dt, 0, 0, true));
    if (!c.dead) carHitsPeople(c, dt);
    // Smooth the visual position so lane changes glide.
    const smooth = c.kind === 'traffic' && c.driver === 'npc';
    c.rx = smooth ? damp(c.rx, c.x, 7, dt) : c.x; c.rz = smooth ? damp(c.rz, c.z, 7, dt) : c.z;
    c.ryaw = smooth ? c.ryaw + wrapA(c.yaw - c.ryaw) * (1 - Math.exp(-6 * dt)) : c.yaw;
    c.model.position.set(c.rx, 0, c.rz); c.model.rotation.y = c.ryaw;
    c.wheelSpin += c.speed * dt / .37;
    for (const w of c.model.userData.wheels) w.rotation.x = -c.wheelSpin;
  }
}

// ---------------------------------------------------------------- civilians
function spawnCiv(x, z) {
  const c = createActor('civ', { x, z, hp: 60, name: 'A local' });
  let best = null, bd = 1e9;
  for (const bx of BLOCKS) for (const bz of BLOCKS) { const d = hyp(bx - x, bz - z); if (d < bd) { bd = d; best = [bx, bz]; } }
  c.block = best; c.loop = Math.random() * 4; c.loopDir = Math.random() < .5 ? 1 : -1; c.flee = 0;
  return c;
}
function loopPoint(c, s) {
  const half = 16.3, side = Math.floor(((s % 4) + 4) % 4), f = (((s % 4) + 4) % 4) - side;
  const [bx, bz] = c.block, a = -half + f * half * 2;
  return [[bx + a, bz - half], [bx + half, bz + a], [bx - a, bz + half], [bx - half, bz - a]][side];
}
function alarmCivilians(x, z, r) { for (const a of actors) if (a.kind === 'civ' && a.alive && hyp(a.x - x, a.z - z) < r) a.flee = Math.max(a.flee, 7); }
function updateCiv(c, dt) {
  c.flee = Math.max(0, c.flee - dt);
  const spd = c.flee > 0 ? 5.5 : 1.4;
  c.loop += c.loopDir * spd * dt / 32.6;
  const [tx, tz] = loopPoint(c, c.loop);
  const dx = tx - c.x, dz = tz - c.z, d = hyp(dx, dz);
  if (d > .05) { const m = Math.min(d, spd * dt * (d > 3 ? 1.3 : 1)); moveBody(c, dx / d * m, dz / d * m); c.yaw = c.yaw + wrapA(yawTo(dx, dz) - c.yaw) * Math.min(1, dt * 8); }
  c.speed = spd;
  verticalStep(c, dt);
}

// ---------------------------------------------------------------- wanted level & police
const wanted = { stars: 0, cool: 0, spawnT: 0 };
function addWanted(n) {
  if (n <= 0 || !player || !player.alive) return;
  const prev = wanted.stars; wanted.stars = clamp(wanted.stars + n, 0, 5); wanted.cool = 0;
  if (wanted.stars > prev) { toast(`★ Wanted level ${wanted.stars} — Vice PD is on the way`); Sfx.siren(); if (prev === 0) wanted.spawnT = 2; }
}
function spawnPoliceCar() {
  const pts = [];
  for (const x of ROADS) for (const z of ROADS) { const d = hyp(x - player.x, z - player.z); if (d > 55 && d < 130) pts.push([x, z]); }
  if (!pts.length) return;
  const [x, z] = pick(pts); const c = makeCar('police', x + 2, z, yawTo(player.x - x, player.z - z), '#384967'); c.speed = 0;
}
function updatePoliceCar(c, dt) {
  const tgt = player.car || player, dx = tgt.x - c.x, dz = tgt.z - c.z, d = hyp(dx, dz);
  c.sirenT -= dt; if (c.sirenT <= 0 && d < 70 && wanted.stars > 0) { Sfx.siren(); c.sirenT = 2.2; }
  if (wanted.stars === 0 || !player.alive) { c.speed = damp(c.speed, 0, 2, dt); driveCar(c, dt, 0, 0, true); return; }
  if (c.parked) {
    c.speed = damp(c.speed, 0, 5, dt);
    const crew = actors.filter(a => a.kind === 'cop' && a.alive && a.unit === c);
    if (!crew.length && d > 30) { c.parked = false; c.deployed = 0; }
    return;
  }
  if (!player.car && d < 17 && c.deployed === 0 && actors.filter(a => a.kind === 'cop' && a.alive).length < 8) {
    c.parked = true; c.deployed = 1;
    const sx = Math.cos(c.yaw), sz = -Math.sin(c.yaw);
    for (const s of [-1, 1]) {
      let x = c.x + sx * s * 2.4, z = c.z + sz * s * 2.4; if (hitsSolid(x, z, 0, .4)) { x = c.x; z = c.z + 3; }
      const cop = createActor('cop', { x, z, name: 'Vice PD' });
      initAI(cop); cop.unit = c; cop.inv[1] = makeWeapon(Math.random() < .65 ? 'pistol' : 'smg', wanted.stars >= 3 ? 1 : 0); cop.slot = 1; cop.ammo.light = 200; refreshHeld(cop); cop.react = .6; cop.think = 0;
    }
    return;
  }
  // Steer toward the player, routing around blocks via road waypoints.
  c.navT -= dt;
  if (!c.nav || c.navT <= 0) { c.nav = navPoint(c.x, c.z, tgt.x, tgt.z); c.navT = .8; }
  const [gx, gz] = c.nav, want = yawTo(gx - c.x, gz - c.z);
  let steer = clamp(wrapA(want - c.yaw) * 2.2, -1, 1), throttle = d < 12 && !player.car ? -.2 : 1;
  if (c.reverseT > 0) { c.reverseT -= dt; throttle = -1; steer = -steer; }
  const bumped = driveCar(c, dt, throttle, steer, Math.abs(wrapA(want - c.yaw)) > 1.6 && Math.abs(c.speed) > 14);
  if (bumped || Math.abs(c.speed) < 1.5) c.stuck += dt; else c.stuck = Math.max(0, c.stuck - dt);
  if (c.stuck > 1.1) { c.reverseT = 1; c.stuck = 0; }
}
function updateWanted(dt) {
  if (wanted.stars === 0) {
    for (const a of [...actors]) if (a.kind === 'cop' && (!a.alive || hyp(a.x - player.x, a.z - player.z) > 45)) { if (!a.alive && a.deadT < 4) continue; removeActor(a); }
    for (const c of cars) if (c.kind === 'police' && !c.driver && !c.gone && hyp(c.x - player.x, c.z - player.z) > 70) { c.gone = true; scene.remove(c.model); }
    return;
  }
  const want = Math.min(4, wanted.stars), active = cars.filter(c => c.kind === 'police' && !c.dead && !c.gone && !c.driver).length;
  wanted.spawnT -= dt;
  if (active < want && wanted.spawnT <= 0) { spawnPoliceCar(); wanted.spawnT = 7; }
  const seen = actors.some(a => a.kind === 'cop' && a.alive && hyp(a.x - player.x, a.z - player.z) < 55 && canSee(a, player)) ||
    cars.some(c => c.kind === 'police' && !c.dead && !c.gone && !c.driver && hyp(c.x - player.x, c.z - player.z) < 40);
  if (seen) wanted.cool = 0;
  else { wanted.cool += dt; if (wanted.cool > 14) { wanted.stars--; wanted.cool = 0; toast(wanted.stars ? `Heat dropping · ${wanted.stars}★` : 'You lost the cops'); } }
}

// ---------------------------------------------------------------- navigation for bots and police
const NAV = [];
for (const x of ROADS) for (const z of ROADS) NAV.push([x, z]);
for (const r of ROADS) for (const b of BLOCKS) { NAV.push([r, b]); NAV.push([b, r]); }
for (const it of streets.interiors) NAV.push([it.doorX + (it.doorX - it.x) * .15, it.doorZ + (it.doorZ - it.z) * .15]);
for (const it of streets.interiors) NAV.push([it.x, it.z]);
function navPoint(x, z, gx, gz) {
  if (clearPath(x, z, gx, gz)) return [gx, gz];
  let best = null, bs = 1e9;
  for (const p of NAV) {
    const d1 = hyp(p[0] - x, p[1] - z); if (d1 < 2) continue;
    const s = d1 + hyp(gx - p[0], gz - p[1]) * 1.15;
    if (s < bs && clearPath(x, z, p[0], p[1])) { bs = s; best = p; }
  }
  return best || [gx, gz];
}

// ---------------------------------------------------------------- storm
const STORM = [[60, 40, 100, 1], [40, 32, 60, 2], [32, 28, 34, 4], [26, 24, 17, 6], [20, 22, 7, 9], [14, 30, 0, 14]];
const storm = { x: 0, z: 0, r: 190, fx: 0, fz: 0, fr: 190, tx: 0, tz: 0, tr: 100, phase: 0, t: 0, shrinking: false, dps: 1, tick: 0 };
const stormMat = new T.ShaderMaterial({
  uniforms: { time: { value: 0 } }, transparent: true, depthWrite: false, side: T.DoubleSide, fog: false,
  vertexShader: 'varying vec2 vUv;varying float wy;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);wy=w.y;gl_Position=projectionMatrix*viewMatrix*w;}',
  fragmentShader: `varying vec2 vUv;varying float wy;uniform float time;
  void main(){float s=sin(vUv.x*520.+time*1.6+sin(wy*.05+time)*3.)*.5+.5;float v=sin(wy*.12-time*1.4+vUv.x*90.)*.5+.5;
  vec3 c=mix(vec3(.38,.12,.78),vec3(.98,.42,.92),v*s);float a=(.28+.3*s*v)*(1.-smoothstep(80.,230.,wy));gl_FragColor=vec4(c,a);}`
});
const stormWall = new T.Mesh(new T.CylinderGeometry(1, 1, 300, 128, 1, true), stormMat);
stormWall.position.y = 100; stormWall.renderOrder = 5; scene.add(stormWall);
function resetStorm() {
  Object.assign(storm, { x: rnd(-20, 20), z: rnd(-20, 20), r: 190, phase: 0, t: STORM[0][0], shrinking: false, dps: STORM[0][3], tick: 0 });
  planStorm();
}
function planStorm() {
  const [, , tr] = STORM[storm.phase];
  const room = Math.max(0, storm.r - tr) * .75, a = rnd(0, TAU), d = Math.sqrt(Math.random()) * room;
  storm.tx = clamp(storm.x + Math.cos(a) * d, -85 + tr * .3, 85 - tr * .3); storm.tz = clamp(storm.z + Math.sin(a) * d, -85 + tr * .3, 85 - tr * .3); storm.tr = tr;
  if (hyp(storm.tx - storm.x, storm.tz - storm.z) + tr > storm.r) { storm.tx = storm.x; storm.tz = storm.z; }
}
function updateStorm(dt) {
  storm.t -= dt;
  if (!storm.shrinking && storm.t <= 0) {
    storm.shrinking = true; storm.t = STORM[storm.phase][1]; Object.assign(storm, { fx: storm.x, fz: storm.z, fr: storm.r });
    banner('THE STORM IS CLOSING', 'Get inside the white circle'); storm.dps = STORM[storm.phase][3];
  } else if (storm.shrinking) {
    const k = 1 - clamp(storm.t / STORM[storm.phase][1], 0, 1);
    storm.x = lerp(storm.fx, storm.tx, k); storm.z = lerp(storm.fz, storm.tz, k); storm.r = lerp(storm.fr, storm.tr, k);
    if (storm.t <= 0) {
      storm.shrinking = false;
      if (storm.phase < STORM.length - 1) { storm.phase++; storm.t = STORM[storm.phase][0]; planStorm(); toast('Storm paused · next circle marked on your map'); }
      else storm.t = 9999;
    }
  }
  stormWall.position.x = storm.x; stormWall.position.z = storm.z; stormWall.scale.set(Math.max(.5, storm.r), 1, Math.max(.5, storm.r));
  stormMat.uniforms.time.value += dt;
  storm.tick -= dt;
  if (storm.tick <= 0) {
    storm.tick = 1;
    for (const a of actors) {
      if (!a.alive || a.kind === 'civ' || a.phase === 'bus') continue;
      const x = a.car ? a.car.x : a.x, z = a.car ? a.car.z : a.z;
      if (hyp(x - storm.x, z - storm.z) > storm.r) {
        if (a.car && a.kind === 'player') damageCar(a.car, storm.dps * 2, null);
        hurt(a, storm.dps, null, { how: 'storm' });
      }
    }
  }
}
const outsideStorm = (x, z, margin = 0) => hyp(x - storm.x, z - storm.z) > storm.r - margin;

// ---------------------------------------------------------------- party blimp (the drop vehicle)
const blimp = (() => {
  const g = new T.Group();
  const env = new T.Mesh(new T.SphereGeometry(1, 28, 16), mat('#ff7fc4')); env.scale.set(7, 7, 22); g.add(env);
  const band = new T.Mesh(new T.CylinderGeometry(7.05, 7.05, 1.6, 28, 1, true), gmat('#6fe6ff')); band.rotation.x = Math.PI / 2; band.scale.set(1, 1, 1); g.add(band);
  g.add(part(BOX, '#2b1c40', 0, -7.6, 2, 4, 2.6, 9)); g.add(part(BOX, '#ffe39a', 0, -7.4, 2, 4.1, .6, 8, true));
  for (const [x, y, r] of [[0, 6, 0], [6, 0, Math.PI / 2], [-6, 0, Math.PI / 2]]) { const f = part(BOX, '#ffcf5a', x * .6, y * .6, 19, .5, 6, 5); f.rotation.z = r; g.add(f); }
  scene.add(g); g.visible = false; return g;
})();
const bus = { x: 0, z: 0, y: 120, dx: 1, dz: 0, t: 0, len: 300, speed: 21, active: false };
function startBus() {
  const a = rnd(0, TAU), cx = rnd(-30, 30), cz = rnd(-30, 30);
  bus.dx = Math.cos(a); bus.dz = Math.sin(a); bus.sx = cx - bus.dx * 150; bus.sz = cz - bus.dz * 150; bus.t = 0; bus.active = true;
  blimp.visible = true; blimp.rotation.y = yawTo(bus.dx, bus.dz);
}
function updateBus(dt) {
  if (!bus.active) return;
  bus.t += dt * bus.speed; bus.x = bus.sx + bus.dx * bus.t; bus.z = bus.sz + bus.dz * bus.t;
  blimp.position.set(bus.x, bus.y + Math.sin(match.time) * .5, bus.z);
  for (const a of actors) {
    if (a.phase !== 'bus') continue;
    a.x = bus.x; a.z = bus.z; a.y = bus.y - 9;
    if (a.kind === 'bot' && bus.t >= a.dropAt) jump(a);
  }
  if (bus.t >= bus.len) { for (const a of actors) if (a.phase === 'bus') jump(a); }
  if (bus.t > bus.len + 120) { bus.active = false; blimp.visible = false; }
}
function jump(a) {
  a.phase = 'fall'; a.vy = -4; a.y = bus.y - 9; a.x = bus.x + rnd(-2, 2); a.z = bus.z + rnd(-2, 2);
  a.show = true; a.vx = bus.dx * 10; a.vz = bus.dz * 10;
  if (a === player) { banner('', ''); toast('Skydiving · steer with WASD, Space opens the glider early'); }
}

// ---------------------------------------------------------------- player input
const input = { keys: new Set(), fireDown: false, firePressed: false, ads: false, lookX: 0, lookY: 0, build: false, piece: 'wall', wheel: 0, locked: false, everLocked: false, noLock: false };
let paused = false, shopOpen = false, mapOpen = false, mode = 'menu';
addEventListener('keydown', e => {
  if (mode !== 'play') return;
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.code === 'Escape') { if (shopOpen) closeShop(); else if (mapOpen) toggleMap(); else if (!input.locked) setPaused(!paused); return; }
  if (paused || shopOpen) return;
  if (e.repeat) return;
  input.keys.add(e.code);
  handleKey(e.code);
});
addEventListener('keyup', e => input.keys.delete(e.code));
addEventListener('blur', () => { input.keys.clear(); input.fireDown = false; input.ads = false; });
view.addEventListener('mousedown', e => {
  Sfx.init();
  if (mode !== 'play' || paused || shopOpen) return;
  if (!input.locked && !input.noLock) requestLock();
  if (e.button === 0) { input.fireDown = true; input.firePressed = true; }
  if (e.button === 2) input.ads = true;
});
addEventListener('mouseup', e => { if (e.button === 0) input.fireDown = false; if (e.button === 2) input.ads = false; });
addEventListener('contextmenu', e => { if (mode === 'play') e.preventDefault(); });
addEventListener('mousemove', e => {
  if (mode !== 'play' || paused || shopOpen || mapOpen) return;
  if (input.locked || input.noLock || (e.buttons & 2)) { input.lookX += e.movementX; input.lookY += e.movementY; }
});
view.addEventListener('wheel', e => { if (mode === 'play') { input.wheel += Math.sign(e.deltaY); e.preventDefault(); } }, { passive: false });
function requestLock() { try { const p = view.requestPointerLock(); if (p && p.catch) p.catch(() => { if (!input.everLocked) input.noLock = true; }); } catch (err) { if (!input.everLocked) input.noLock = true; } }
document.addEventListener('pointerlockchange', () => {
  input.locked = document.pointerLockElement === view;
  if (input.locked) input.everLocked = true;
  else if (mode === 'play' && !paused && !shopOpen && !mapOpen && input.everLocked) setPaused(true);
});
document.addEventListener('pointerlockerror', () => { if (!input.everLocked) input.noLock = true; });
function handleKey(code) {
  const p = player; if (!p || !p.alive) return;
  if (code === 'KeyM' || code === 'Tab') { toggleMap(); return; }
  if (p.car) {
    if (code === 'KeyF') exitCar(p);
    if (code === 'KeyR') { settings.radio = !settings.radio; store.set('settings', settings); Sfx.radio(settings.radio); toast(settings.radio ? 'Void FM 98.7 · on' : 'Radio off'); }
    return;
  }
  if (p.phase === 'bus' && code === 'Space') { jump(p); return; }
  if ((p.phase === 'fall') && code === 'Space' && p.y - groundAt(p.x, p.z, p.y) > 12) { p.phase = 'glide'; return; }
  if (p.phase !== 'ground') return;
  if (/^Digit[1-6]$/.test(code)) { input.build = false; selectSlot(p, +code[5] - 1); return; }
  if (code === 'KeyQ') { input.build = !input.build; return; }
  if (code === 'KeyZ' || code === 'KeyX' || code === 'KeyC') { input.piece = { KeyZ: 'wall', KeyX: 'floor', KeyC: 'ramp' }[code]; input.build = true; return; }
  if (code === 'KeyR') { startReload(p); return; }
  if (code === 'KeyE') { interact(); return; }
  if (code === 'KeyF') { const c = nearCar(); if (c) enterCar(p, c); return; }
  if (code === 'Space' && p.onGround) { p.vy = 8.4; p.onGround = false; }
}
function nearCar() {
  let best = null, bd = 3.8;
  for (const c of cars) { if (c.dead || c.gone || (c.driver && c.driver !== 'npc')) continue; const d = hyp(c.x - player.x, c.z - player.z); if (d < bd && Math.abs(player.y) < 2.5) { bd = d; best = c; } }
  return best;
}
function interactTarget() {
  const p = player, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  let best = null, bs = 1e9;
  const consider = (obj, x, y, z, r, type) => {
    const dx = x - p.x, dz = z - p.z, d = hyp(dx, dz); if (d > r || Math.abs(y - p.y) > 2.2) return;
    const facing = d < .01 ? 1 : (dx * fx + dz * fz) / d, s = d - facing * .8;
    if (s < bs) { bs = s; best = { obj, type }; }
  };
  for (const c of chests) if (!c.opened) consider(c, c.x, c.y, c.z, 2.6, 'chest');
  for (const k of pickups) consider(k, k.x, k.y, k.z, 2.1, 'pickup');
  if (shopSpot) consider(shopSpot, shopSpot.x, 0, shopSpot.z, 2.8, 'shop');
  return best;
}
function interact() {
  const t = interactTarget(); if (!t) return;
  if (t.type === 'chest') openChest(t.obj, player);
  else if (t.type === 'shop') openShop();
  else if (t.type === 'pickup') {
    const k = t.obj, it = k.item;
    if (giveItem(player, it)) { removePickup(k); if (it.kind !== 'cash') Sfx.pickup(); if (it.kind === 'weapon') toast('Picked up ' + itemName(it)); }
    else if (player.slot > 0) { const old = player.inv[player.slot]; player.inv[player.slot] = it; removePickup(k); spawnPickup(old, player.x, player.y + .5, player.z); refreshHeld(player); player.reloadT = 0; Sfx.pickup(); }
    else toast('Inventory full · select a slot (2–6) to swap');
  }
}

// ---------------------------------------------------------------- player controller
function buildTarget() {
  const p = player, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  const dir = Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? 1 : 3) : (fz > 0 ? 2 : 0);
  const step = [[0, -1], [1, 0], [0, 1], [-1, 0]][dir];
  let cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL), level;
  const type = input.piece;
  if (type === 'wall') level = Math.max(0, Math.floor((p.y + 1) / CELL) + (p.pitch > .55 ? 1 : 0));
  else if (type === 'floor') { level = Math.max(0, Math.floor((p.y + .5) / CELL) + (p.pitch > .3 ? 1 : 0)); cx += step[0]; cz += step[1]; }
  else {
    level = Math.max(0, Math.floor((p.y + 2) / CELL));
    // Standing on a ramp facing the same way: continue it one level up (ramp rush).
    const under = (rampCells.get(cx + ',' + cz) || []).find(r => Math.abs(rampHeight(r, p.x, p.z) - p.y) < .35);
    if (under && under.dir === dir) level = under.level + 1;
    cx += step[0]; cz += step[1];
  }
  return { type, cx, cz, level, dir };
}
function updateHolo() {
  for (const k in holo) holo[k].visible = false;
  if (!input.build || !player.alive || player.car || player.phase !== 'ground') return null;
  const b = buildTarget(), m = holo[b.type];
  placeTransform(b.type, b.cx, b.cz, b.level, b.dir, m);
  const ok = player.mats >= PIECE_COST && !pieces.has(pieceKey(b.type, b.cx, b.cz, b.level, b.dir)) && !pieceCenterBlocked(b.type, b.cx, b.cz, b.level, b.dir);
  m.material = ok ? holoOk : holoBad; m.visible = true; b.ok = ok; return b;
}
function playerBuild(b) {
  if (!b || !b.ok) { if (b && player.mats < PIECE_COST) toast('Not enough scrap · swing the pickaxe at buildings to harvest'); return; }
  const p = placePiece(b.type, b.cx, b.cz, b.level, b.dir);
  if (!p) return;
  player.mats -= PIECE_COST; Sfx.build();
  if (p.solid && hitsSolid(player.x, player.z, player.y, player.r)) { // step out of the way
    const back = [[0, 1], [-1, 0], [0, -1], [1, 0]][b.dir];
    for (let i = 0; i < 6 && hitsSolid(player.x, player.z, player.y, player.r); i++) { player.x += back[0] * .25; player.z += back[1] * .25; }
  }
}
function updatePlayer(dt) {
  const p = player, k = input.keys, sens = .0022 * settings.sens * (input.ads ? (curItem(p)?.kind === 'weapon' && WEAPONS[curItem(p).type].scope ? .3 : .65) : 1);
  // look
  const turnKeys = ((k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0)) * 600 * dt, pitchKeys = ((k.has('ArrowDown') ? 1 : 0) - (k.has('ArrowUp') ? 1 : 0)) * 400 * dt;
  const lookDX = input.lookX + turnKeys;
  if (p.car) { ui.carOff -= lookDX * sens; if (lookDX) ui.carLookT = 1.2; } else p.yaw -= lookDX * sens;
  p.pitch = clamp(p.pitch - (input.lookY + pitchKeys) * sens, -1.35, 1.3);
  input.lookX = input.lookY = 0;
  if (!p.alive) return;
  const fwd = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0), str = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
  if (p.car) {
    const c = p.car;
    if (!c.dead) driveCar(c, dt, fwd, -str, k.has('Space'));
    p.x = c.x; p.z = c.z; p.y = 0;
    Sfx.engine(true, c.speed);
    return;
  }
  Sfx.engine(false, 0);
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  let mx = fx * fwd + rx * str, mz = fz * fwd + rz * str; const ml = hyp(mx, mz); if (ml > 0) { mx /= ml; mz /= ml; }
  if (p.phase === 'bus') return;
  if (p.phase === 'fall' || p.phase === 'glide') {
    const g = groundAt(p.x, p.z, p.y), above = p.y - g;
    const hs = p.phase === 'fall' ? 17 : 12;
    p.vx = damp(p.vx, mx * hs, 2, dt); p.vz = damp(p.vz, mz * hs, 2, dt);
    p.vy = damp(p.vy, p.phase === 'fall' ? (fwd > 0 ? -38 : -28) : -6.5, 1.5, dt);
    if (p.phase === 'fall' && above < 34) p.phase = 'glide';
    moveBody(p, p.vx * dt, p.vz * dt); p.y += p.vy * dt;
    if (p.y <= g + .02) { p.y = g; p.vy = 0; p.phase = 'ground'; p.onGround = true; toast('Loot up! Chests glow gold · E to open'); }
    p.speed = hyp(p.vx, p.vz);
    return;
  }
  const scoped = input.ads && curItem(p)?.kind === 'weapon';
  const sprint = k.has('ShiftLeft') || k.has('ShiftRight');
  const spd = p.using ? 2.2 : scoped ? 3.4 : sprint && fwd > 0 ? 7.4 : 5.4;
  const accel = p.onGround ? 14 : 3.5;
  p.vx = damp(p.vx, mx * spd, accel, dt); p.vz = damp(p.vz, mz * spd, accel, dt);
  moveBody(p, p.vx * dt, p.vz * dt);
  const impact = verticalStep(p, dt);
  if (impact > 19) hurt(p, (impact - 19) * 3.5, null, { how: 'fall' });
  p.speed = hyp(p.vx, p.vz);
  // actions
  tickWeapon(p, dt);
  if (input.wheel) { const dir = Math.sign(input.wheel); input.wheel = 0; input.build = false; let s = p.slot; for (let i = 0; i < 6; i++) { s = (s + dir + 6) % 6; if (p.inv[s] || s === 0) break; } selectSlot(p, s); }
  const b = updateHolo();
  const it = curItem(p);
  _org.copy(camera.position); camera.getWorldDirection(_dir);
  const minD = camera.position.distanceTo(_mz.set(p.x, p.y + 1.5, p.z)) * .9;
  if (input.build) { if (input.firePressed || (input.fireDown && ui.buildHold > .12)) { playerBuild(b); ui.buildHold = 0; } ui.buildHold = input.fireDown ? ui.buildHold + dt : 0; }
  else if (it && it.kind === 'weapon' && (input.firePressed || (input.fireDown && WEAPONS[it.type].auto))) {
    p.using = null;
    const aim = _dir.clone();
    _mz.set(p.x, p.y + 1.45, p.z).addScaledVector(new T.Vector3(rx, 0, rz), .3).addScaledVector(aim, .8);
    fireWeapon(p, _org, aim, _mz, minD);
  } else if (it && it.kind === 'pickaxe' && input.fireDown) swingPickaxe(p, _org, _dir.clone(), minD);
  else if (it && it.kind === 'heal' && input.firePressed) useHeal(p);
  if (p.using && p.speed > 3) p.using = null;
  input.firePressed = false;
}

// ---------------------------------------------------------------- bots
const spreadFor = b => DIFF[settings.diff].spread + (b.kind === 'cop' ? .035 : 0) + (b.enemy && b.enemy.car ? .02 : 0);
function initAI(b) {
  Object.assign(b, { think: rnd(0, .3), react: 1, mode: 'loot', goal: null, nav: null, navT: 0, strafe: 1, strafeT: 0, burstT: 0, buildCD: 0,
    stuckT: 0, lastX: b.x, lastZ: b.z, unstick: 0, calmT: 0, aggroT: 0, enemy: null, aggro: null });
}
function makeBot(i) {
  const b = createActor('bot', { name: BOT_NAMES[i % BOT_NAMES.length], outfit: i % 5 });
  b.phase = 'bus'; b.show = false; initAI(b);
  // pick a landing spot on the street, near loot most of the time
  let target = Math.random() < .7 ? pick(chests.filter(c => c.y < 2)) : null;
  for (let i = 0; !target && i < 20; i++) { const x = rnd(-95, 95), z = rnd(-95, 95); if (!insideStatic(x, 1, z)) target = { x, z }; }
  target = target || { x: 0, z: 0 };
  b.landX = target.x + rnd(-6, 6); b.landZ = target.z + rnd(-6, 6);
  return b;
}
function planDrops() {
  for (const b of actors) if (b.kind === 'bot') {
    const along = (b.landX - bus.sx) * bus.dx + (b.landZ - bus.sz) * bus.dz;
    b.dropAt = clamp(along - 35 + rnd(-10, 10), 15, bus.len - 5);
  }
}
function botWeaponFor(b, d) {
  let best = -1, bs = -1;
  for (let i = 1; i < 6; i++) {
    const it = b.inv[i]; if (!it || it.kind !== 'weapon') continue;
    const w = WEAPONS[it.type]; if (it.mag <= 0 && b.ammo[w.ammo] <= 0) continue;
    const fit = ({ shotgun: d < 8 ? 3 : d < 14 ? 1.4 : .15, smg: d < 20 ? 2.4 : d < 35 ? 1.4 : .5, ar: d < 10 ? 1.6 : d < 70 ? 2.5 : 1.5, sniper: d < 20 ? .3 : d < 50 ? 1.6 : 3.2, pistol: d < 30 ? 1.2 : .6 })[it.type] * RARITY[it.rarity].mult;
    if (fit > bs) { bs = fit; best = i; }
  }
  return best;
}
function botLootValue(b, it) {
  if (it.kind === 'weapon') {
    const ws = b.inv.filter(s => s && s.kind === 'weapon'); if (ws.length < 3 || b.inv.some((s, i) => i > 0 && !s)) return 2;
    const worst = Math.min(...ws.map(weaponScore)); return weaponScore(it) > worst + .2 ? 1.5 : 0;
  }
  if (it.kind === 'ammo') return b.inv.some(s => s && s.kind === 'weapon' && WEAPONS[s.type].ammo === it.type) && b.ammo[it.type] < 120 ? 1 : 0;
  if (it.kind === 'heal') return b.inv.some((s, i) => i > 0 && (!s || (s.kind === 'heal' && s.type === it.type && s.count < HEALS[it.type].stack))) ? 1 : 0;
  if (it.kind === 'mats') return b.mats < 300 ? .6 : 0;
  return 0;
}
function botTake(b, k) {
  const it = k.item, v = botLootValue(b, it); if (v <= 0) return;
  if (it.kind === 'weapon' && !b.inv.some((s, i) => i > 0 && !s)) {
    let wi = -1, ws = 1e9; b.inv.forEach((s, i) => { if (i > 0 && s && s.kind === 'weapon' && weaponScore(s) < ws) { ws = weaponScore(s); wi = i; } });
    if (wi < 0) return; spawnPickup(b.inv[wi], b.x, b.y + .5, b.z); b.inv[wi] = it; removePickup(k); refreshHeld(b); return;
  }
  if (giveItem(b, it)) removePickup(k);
}
function botThink(b) {
  const D = DIFF[settings.diff];
  b.think = D.think + rnd(0, .1);
  // threats
  let enemy = null, ed = 1e9;
  const candidates = b.kind === 'cop' ? (wanted.stars > 0 && player.alive ? [player] : []) : actors.filter(o => o !== b && o.alive && (o.kind === 'bot' || o.kind === 'player') && o.phase === 'ground');
  const types = b.inv.map(s => s && s.kind === 'weapon' ? s.type : '');
  const reach = b.kind === 'cop' ? 60 : types.includes('sniper') ? 85 : types.includes('ar') ? 60 : 40;
  const ranked = candidates.map(o => [o, hyp(o.x - b.x, o.z - b.z) - (o === b.aggro ? 40 : 0)]).filter(([, d]) => d < reach).sort((a, c) => a[1] - c[1]).slice(0, 3);
  for (const [o, d] of ranked) { const src = o.car || o; if (canSee(b, src, 95)) { enemy = o; ed = hyp(o.x - b.x, o.z - b.z); break; } }
  if (!enemy && b.aggro && b.aggro.alive && b.aggroT > 0) { enemy = b.aggro; ed = hyp(enemy.x - b.x, enemy.z - b.z); b.enemyHidden = true; } else b.enemyHidden = false;
  if (enemy !== b.enemy) { b.enemy = enemy; if (enemy) b.react = rnd(...D.react); }
  if (enemy) b.calmT = 0;
  // weapon selection
  const wi = botWeaponFor(b, enemy ? ed : 30);
  if (wi > 0 && b.slot !== wi && !b.using) selectSlot(b, wi);
  else if (wi < 0 && b.slot !== 0 && curItem(b)?.kind === 'weapon') selectSlot(b, 0);
  // heal when calm
  if (!enemy && !b.using && b.calmT > 2) {
    const want = b.hp < 70 ? 'medkit' : b.shield < 50 ? 'soda' : null;
    const idx = want ? b.inv.findIndex(s => s && s.kind === 'heal' && s.type === want) : -1;
    if (idx > 0) { selectSlot(b, idx); useHeal(b); }
  }
  // goals
  const stormDanger = outsideStorm(b.x, b.z, 4) || (hyp(b.x - storm.tx, b.z - storm.tz) > storm.tr - 3 && (storm.shrinking || storm.t < 25));
  const hasGun = b.inv.some(s => s && s.kind === 'weapon');
  const inStorm = outsideStorm(b.x, b.z, 1);
  if (enemy && !b.enemyHidden && (b.kind === 'cop' || ((!inStorm || ed < 9) && (hasGun || ed < 7)))) { b.mode = 'fight'; }
  else if (stormDanger && b.kind !== 'cop') { b.mode = 'rotate'; b.goal = [storm.tx + rnd(-storm.tr * .4, storm.tr * .4), storm.tz + rnd(-storm.tr * .4, storm.tr * .4)]; }
  else if (enemy && b.enemyHidden) { b.mode = 'hunt'; b.goal = [enemy.x, enemy.z]; }
  else if (b.kind === 'cop') { b.mode = 'hunt'; b.goal = player.alive ? [player.x, player.z] : [b.x, b.z]; }
  else {
    let target = null, td = 70;
    for (const c of chests) { if (c.opened || c.y > 2) continue; const d = hyp(c.x - b.x, c.z - b.z) * (hasGun ? 1.4 : 1); if (d < td && !outsideStorm(c.x, c.z, 8)) { td = d; target = c; } }
    for (const k of pickups) { if (k.y > 2 || botLootValue(b, k.item) <= 0) continue; const d = hyp(k.x - b.x, k.z - b.z) / botLootValue(b, k.item); if (d < td) { td = d; target = k; } }
    if (target) { b.mode = 'loot'; b.goal = [target.x, target.z]; b.lootTarget = target; }
    else if (!b.goal || b.mode !== 'wander' || hyp(b.goal[0] - b.x, b.goal[1] - b.z) < 3) {
      b.mode = 'wander'; const a = rnd(0, TAU), r = Math.sqrt(Math.random()) * Math.max(8, storm.tr * .8);
      b.goal = [clamp(storm.tx + Math.cos(a) * r, -100, 100), clamp(storm.tz + Math.sin(a) * r, -100, 100)];
    }
  }
}
// Fire at a visible enemy once the bot has reacted and turned to face them.
function botShoot(b, e, dt) {
  const it = curItem(b); if (!it || b.react > 0 || b.using) return;
  const tx = (e.car || e).x, tz = (e.car || e).z, d = hyp(tx - b.x, tz - b.z);
  if (Math.abs(wrapA(yawTo(tx - b.x, tz - b.z) - b.yaw)) > .2) return;
  const aimY = e.car ? .9 : e.y + (Math.random() < .2 ? 1.6 : 1.15);
  _org.set(b.x, b.y + 1.5, b.z);
  const aim = new T.Vector3(tx - b.x, aimY - b.y - 1.5, tz - b.z).normalize();
  _mz.copy(_org).addScaledVector(aim, .8);
  if (it.kind === 'weapon') {
    const w = WEAPONS[it.type];
    if (d > w.range * .8) return;
    if (w.auto) { b.burstT -= dt; if (b.burstT < -.35) b.burstT = rnd(.4, .9); if (b.burstT > 0) fireWeapon(b, _org, aim, _mz, 0, spreadFor(b)); }
    else if (b.fireCD <= -rnd(0, .25)) fireWeapon(b, _org, aim, _mz, 0, spreadFor(b));
    if (it.mag <= 0) startReload(b);
  } else if (it.kind === 'pickaxe' && d < 2.4) swingPickaxe(b, _org, aim);
}
function updateBot(b, dt) {
  if (b.phase === 'bus') return;
  if (b.phase === 'fall' || b.phase === 'glide') {
    const dx = b.landX - b.x, dz = b.landZ - b.z, d = hyp(dx, dz) || 1, hs = b.phase === 'fall' ? 17 : 12;
    b.vx = damp(b.vx, dx / d * Math.min(hs, d * 1.5), 2, dt); b.vz = damp(b.vz, dz / d * Math.min(hs, d * 1.5), 2, dt);
    b.vy = damp(b.vy, b.phase === 'fall' ? -32 : -6.5, 1.5, dt);
    const g = groundAt(b.x, b.z, b.y); if (b.phase === 'fall' && b.y - g < 34) b.phase = 'glide';
    moveBody(b, b.vx * dt, b.vz * dt); b.y += b.vy * dt; b.yaw = yawTo(b.vx, b.vz);
    if (b.y <= g + .02) { b.y = g; b.vy = 0; b.phase = 'ground'; b.onGround = true; b.mats = 40; }
    b.speed = hyp(b.vx, b.vz); return;
  }
  b.think -= dt; b.react -= dt; b.buildCD -= dt; b.aggroT = (b.aggroT || 0) - dt; b.calmT += dt;
  if (b.think <= 0) botThink(b);
  tickWeapon(b, dt);
  const e = b.enemy && b.enemy.alive ? b.enemy : null;
  let mx = 0, mz = 0, spd = 5.4, wantYaw = b.yaw;
  if (b.mode === 'fight' && e) {
    const tx = (e.car || e).x, tz = (e.car || e).z, dx = tx - b.x, dz = tz - b.z, d = hyp(dx, dz) || 1;
    const it = curItem(b), pref = it && it.kind === 'weapon' ? ({ shotgun: 5, smg: 12, ar: 24, sniper: 45, pistol: 15 })[it.type] : 1.6;
    wantYaw = yawTo(dx, dz);
    b.strafeT -= dt; if (b.strafeT <= 0) { b.strafe = Math.random() < .5 ? -1 : 1; b.strafeT = rnd(.6, 1.6); if (Math.random() < .25 && b.onGround) b.vy = 8.4; }
    const ux = dx / d, uz = dz / d, approach = d > pref + 4 ? 1 : d < pref - 3 ? -.8 : 0;
    if (approach > 0 && !clearPath(b.x, b.z, tx, tz)) { b.navT -= dt; if (!b.nav || b.navT <= 0) { b.nav = navPoint(b.x, b.z, tx, tz); b.navT = .8; } const nx = b.nav[0] - b.x, nz = b.nav[1] - b.z, nl = hyp(nx, nz) || 1; mx = nx / nl; mz = nz / nl; }
    else { mx = ux * approach + -uz * b.strafe * .8; mz = uz * approach + ux * b.strafe * .8; }
    // Panic build: throw up a wall toward the attacker.
    if (b.wantsCover && b.buildCD <= 0 && b.mats >= PIECE_COST && b.kind === 'bot' && Math.random() < .5 && d > 6) {
      const dir = Math.abs(ux) > Math.abs(uz) ? (ux > 0 ? 1 : 3) : (uz > 0 ? 2 : 0);
      if (placePiece('wall', Math.floor(b.x / CELL), Math.floor(b.z / CELL), Math.max(0, Math.floor((b.y + 1) / CELL)), dir)) { b.mats -= PIECE_COST; b.buildCD = rnd(4, 7); }
      else b.buildCD = 1;
    }
    b.wantsCover = false;
  } else if (b.goal) {
    const [gx, gz] = b.goal; b.navT -= dt;
    if (!b.nav || b.navT <= 0) { b.nav = navPoint(b.x, b.z, gx, gz); b.navT = .9; }
    const nx = b.nav[0] - b.x, nz = b.nav[1] - b.z, nl = hyp(nx, nz);
    if (nl > .6) { mx = nx / nl; mz = nz / nl; } else b.navT = 0;
    if (b.mode === 'rotate' || b.mode === 'hunt') spd = 6.6;
    if (mx || mz) wantYaw = yawTo(mx, mz);
    if (b.mode === 'loot' && b.lootTarget) {
      const t = b.lootTarget, d = hyp(t.x - b.x, t.z - b.z);
      if (d < 2) { if (t.lid && !t.opened) openChest(t, b); b.think = Math.min(b.think, .2); }
    }
    if (e && !b.enemyHidden && curItem(b)?.kind === 'weapon') wantYaw = yawTo((e.car || e).x - b.x, (e.car || e).z - b.z);
  }
  if (e && !b.enemyHidden) botShoot(b, e, dt);
  if (b.using) spd = 2;
  if (b.unstick > 0) { b.unstick -= dt; mx = b.ux; mz = b.uz; }
  b.vx = damp(b.vx, mx * spd, 10, dt); b.vz = damp(b.vz, mz * spd, 10, dt);
  moveBody(b, b.vx * dt, b.vz * dt);
  verticalStep(b, dt);
  b.speed = hyp(b.vx, b.vz);
  b.yaw = b.yaw + clamp(wrapA(wantYaw - b.yaw), -9 * dt, 9 * dt);
  // stuck detection
  b.stuckT += dt;
  if (b.stuckT > 1) {
    if ((mx || mz) && hyp(b.x - b.lastX, b.z - b.lastZ) < .5 && b.unstick <= 0) { const a = rnd(0, TAU); b.ux = Math.cos(a); b.uz = Math.sin(a); b.unstick = .8; b.nav = null; if (b.onGround) b.vy = 8.4; }
    b.stuckT = 0; b.lastX = b.x; b.lastZ = b.z;
  }
  // auto-loot nearby pickups
  for (const k of pickups) if (hyp(k.x - b.x, k.z - b.z) < 1.8 && Math.abs(k.y - b.y) < 1.5) { botTake(b, k); break; }
}

// ---------------------------------------------------------------- animation
function animateActor(a, dt) {
  const m = a.model;
  if (!a.alive) {
    a.deadT += dt;
    m.rotation.x = damp(m.rotation.x, Math.PI / 2 * .98, 6, dt); m.position.set(a.x, a.y + .25, a.z);
    if (a.deadT > 5 && a !== player) a.show = false;
    return;
  }
  if (a.phase === 'bus' || a.car) return;
  m.position.set(a.x, a.y, a.z); m.rotation.y = a.yaw;
  const legs = m.userData.legs, arms = m.userData.arms;
  a.glider.visible = a.phase === 'glide';
  if (a.phase === 'fall') { m.rotation.x = damp(m.rotation.x, -1.25, 5, dt); for (let i = 0; i < 2; i++) { arms[i].rotation.set(0, 0, (i ? 1 : -1) * 1.9); legs[i].rotation.x = .2; } a.shadow.visible = false; return; }
  if (a.phase === 'glide') { m.rotation.x = damp(m.rotation.x, -.15, 5, dt); for (let i = 0; i < 2; i++) { arms[i].rotation.set(0, 0, (i ? 1 : -1) * 2.7); legs[i].rotation.x = Math.sin(match.time * 3 + i) * .15; } a.shadow.visible = false; return; }
  a.shadow.visible = true;
  m.rotation.x = damp(m.rotation.x, 0, 10, dt);
  a.stride += a.speed * dt * 1.9;
  const amp = clamp(a.speed / 6, 0, 1);
  for (let i = 0; i < 2; i++) legs[i].rotation.x = Math.sin(a.stride + i * Math.PI) * .7 * amp + (a.onGround ? 0 : (i ? .5 : -.3));
  const it = a.inv[a.slot], pitch = a === player ? clamp(a.pitch, -.9, .9) : 0;
  if (it && it.kind === 'weapon') { arms[1].rotation.set(Math.PI / 2 + pitch, 0, 0); arms[0].rotation.set(1.3 + pitch, 0, .55); }
  else if (it && it.kind === 'pickaxe') { const s = a.swing; arms[1].rotation.set(s > 0 ? 2.6 * Math.sin(s * Math.PI) - .4 : Math.sin(a.stride) * .5 * amp + .3, 0, 0); arms[0].rotation.set(-Math.sin(a.stride) * .5 * amp, 0, 0); }
  else if (a.using) { arms[1].rotation.set(1.6 + Math.sin(a.using.t * 8) * .2, 0, 0); arms[0].rotation.set(1.2, 0, .5); }
  else for (let i = 0; i < 2; i++) arms[i].rotation.set(-Math.sin(a.stride + i * Math.PI) * .5 * amp, 0, 0);
}

// ---------------------------------------------------------------- camera
const cam = { dist: 3.6, ready: false, deadYaw: 0 };
function updateCamera(dt) {
  const p = player; let ax, ay, az, dist, side, yaw = p.yaw, pitch = p.pitch;
  const it = curItem(p), scope = input.ads && it?.kind === 'weapon' && WEAPONS[it.type].scope && p.phase === 'ground' && !p.car && p.alive;
  if (p.phase === 'bus') { ax = bus.x; ay = bus.y - 4; az = bus.z; dist = 34; side = 0; }
  else if (p.car) {
    const c = p.car; ui.carCam += wrapA(c.yaw - ui.carCam) * (1 - Math.exp(-dt * 3));
    ui.carLookT -= dt; if (ui.carLookT <= 0) ui.carOff = damp(ui.carOff, 0, 2, dt);
    ax = c.x; ay = 1.6; az = c.z; dist = 8 + Math.abs(c.speed) * .05; side = 0; yaw = ui.carCam + ui.carOff; pitch = clamp(p.pitch, -.6, .5) - .12;
  }
  else if (!p.alive) { cam.deadYaw += dt * .25; ax = p.x; ay = p.y + 1; az = p.z; dist = 9; side = 0; yaw = cam.deadYaw; pitch = -.5; }
  else if (p.phase !== 'ground') { ax = p.x; ay = p.y + 1.2; az = p.z; dist = 7; side = 0; }
  else { ax = p.x; ay = p.y + 1.58; az = p.z; dist = scope ? 0 : input.ads ? 1.9 : 3.5; side = scope ? 0 : .72; }
  cam.dist = damp(cam.dist, dist, 12, dt);
  const cp = Math.cos(pitch), fx = -Math.sin(yaw) * cp, fy = Math.sin(pitch), fz = -Math.cos(yaw) * cp, rx = Math.cos(yaw), rz = -Math.sin(yaw);
  _o.set(ax + rx * side, ay + (p.phase === 'ground' && !p.car ? .1 : 0), az + rz * side);
  _d.set(-fx, -fy, -fz);
  let len = cam.dist;
  if (len > .05) { const w = rayWorld(_o, _d, len + .3); if (w.t < len + .3) len = Math.max(.25, w.t - .3); }
  camera.position.copy(_o).addScaledVector(_d, len);
  if (camera.position.y < .3) camera.position.y = .3;
  if (ui.shake > 0) { ui.shake -= dt; camera.position.x += rnd(-.15, .15) * ui.shake * 3; camera.position.y += rnd(-.15, .15) * ui.shake * 3; }
  camera.rotation.set(pitch, yaw, 0);
  const fov = scope ? 20 : input.ads && it?.kind === 'weapon' ? 55 : p.car ? 70 + Math.min(14, Math.abs(p.car.speed) * .35) : 72;
  if (Math.abs(camera.fov - fov) > .01) { camera.fov = damp(camera.fov, fov, 14, dt); camera.updateProjectionMatrix(); }
  p.show = p.alive ? !scope && !p.car && p.phase !== 'bus' : true;
  $('scope').style.opacity = scope ? 1 : 0;
  $('cross').className = it?.kind === 'weapon' && !input.build ? '' : 'dot';
  $('cross').style.display = scope || !p.alive || p.car || p.phase === 'bus' ? 'none' : 'block';
}

// ---------------------------------------------------------------- HUD
const ui = { carOff: 0, carLookT: 0, hurt: 0, shake: 0, hit: 0, matPop: 0, buildHold: 0, carCam: 0, toastT: 0, bannerT: 0, slotSig: '', hudT: 0 };
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); ui.toastT = 3.2; }
function banner(big, small) { const b = $('banner'); if (!big) { b.classList.remove('on'); return; } b.innerHTML = big + (small ? `<small>${small}</small>` : ''); b.classList.add('on'); ui.bannerT = 3; }
function feed(msg, mine) { const d = document.createElement('div'); d.textContent = msg; if (mine) d.className = 'me'; const f = $('feed'); f.prepend(d); while (f.children.length > 6) f.lastChild.remove(); setTimeout(() => d.remove(), 7000); }
function hitMarker(killed) { const h = $('hitmark'); h.className = killed ? 'kill' : ''; h.style.opacity = 1; ui.hit = .18; }
const dirHits = Array.from({ length: 4 }, () => { const d = document.createElement('div'); d.className = 'dirHit'; $('hud').appendChild(d); return { d, life: 0, src: null }; });
let dirIdx = 0;
function showHitDirection(src) { const h = dirHits[dirIdx++ % dirHits.length]; h.src = { x: src.x, z: src.z }; h.life = 1; }
function updateDirHits(dt) {
  for (const h of dirHits) {
    if (h.life <= 0) { h.d.style.opacity = 0; continue; }
    h.life -= dt; const ang = Math.atan2(h.src.x - player.x, h.src.z - player.z), rel = ang - (player.yaw + Math.PI);
    h.d.style.transform = `rotate(${-rel}rad)`; h.d.style.opacity = clamp(h.life, 0, 1);
  }
}
function renderHotbar() {
  const p = player, sig = p.inv.map(s => s ? (s.kind + s.type + s.rarity + s.mag + s.count) : '-').join('|') + p.slot + input.build;
  if (sig === ui.slotSig) return; ui.slotSig = sig;
  $('hotbar').innerHTML = p.inv.map((s, i) => {
    let label = '', color = '#3c2d57', n = '';
    if (s?.kind === 'pickaxe') { label = 'PICKAXE'; color = '#ff6fc8'; }
    else if (s?.kind === 'weapon') { label = WEAPONS[s.type].short; color = RARITY[s.rarity].color; n = s.mag; }
    else if (s?.kind === 'heal') { label = HEALS[s.type].short; color = HEALS[s.type].color; n = '×' + s.count; }
    return `<div class="slot${i === p.slot && !input.build ? ' sel' : ''}" style="border-color:${color};${s && s.kind === 'weapon' ? `background:linear-gradient(0deg,${color}44,#0f0a1dd9 70%)` : ''}"><span class="k">${i + 1}</span><span class="ic">${label}</span><span class="n">${n}</span></div>`;
  }).join('');
}
function updateHud(dt) {
  const p = player;
  ui.hudT -= dt;
  $('shieldBar').firstElementChild.style.width = p.shield + '%'; $('shieldNum').textContent = Math.ceil(p.shield);
  $('hpBar').firstElementChild.style.width = Math.max(0, p.hp) + '%'; $('hpNum').textContent = Math.max(0, Math.ceil(p.hp));
  $('matNum').textContent = p.mats;
  const it = curItem(p);
  if (it?.kind === 'weapon') { const w = WEAPONS[it.type]; $('ammoLine').innerHTML = p.reloadT > 0 ? 'RELOADING…' : `${it.mag} <small>/ ${p.ammo[w.ammo]} ${AMMO_NAMES[w.ammo].toUpperCase()}</small>`; }
  else $('ammoLine').innerHTML = '';
  $('ammoAll').textContent = `${p.ammo.light}·${p.ammo.medium}·${p.ammo.shells}·${p.ammo.heavy}`;
  renderHotbar();
  $('buildBar').classList.toggle('hidden', !input.build);
  for (const d of $('buildBar').children) d.classList.toggle('sel', d.dataset.p === input.piece);
  // prompts
  let prompt = '';
  if (p.alive && !p.car && p.phase === 'ground') {
    const t = interactTarget();
    if (t?.type === 'chest') prompt = '<kbd>E</kbd> Open chest';
    else if (t?.type === 'shop') prompt = '<kbd>E</kbd> Vice Vending';
    else if (t?.type === 'pickup') prompt = `<kbd>E</kbd> Pick up <b style="color:${itemColor(t.obj.item)}">${itemName(t.obj.item)}</b>`;
    const c = nearCar(); if (c && !prompt) prompt = `<kbd>F</kbd> ${c.driver === 'npc' ? 'Jack this car' : c.kind === 'police' ? 'Steal police cruiser' : 'Enter vehicle'}`;
    if (input.build && !prompt) prompt = `<kbd>Left click</kbd> place ${input.piece} · ${PIECE_COST} scrap · <kbd>Q</kbd> exit build`;
  } else if (p.phase === 'bus') prompt = '<kbd>Space</kbd> Jump from the Party Blimp';
  else if (p.phase === 'fall') prompt = '<kbd>Space</kbd> Open glider · hold <kbd>W</kbd> to dive faster';
  else if (p.car) prompt = '<kbd>F</kbd> Exit · <kbd>Space</kbd> handbrake · <kbd>R</kbd> radio';
  const pe = $('prompt'); if (pe.dataset.v !== prompt) { pe.dataset.v = prompt; pe.innerHTML = prompt; pe.classList.toggle('hidden', !prompt); }
  const prog = p.using ? p.using.t / p.using.dur : p.reloadT > 0 && it?.kind === 'weapon' ? 1 - p.reloadT / (WEAPONS[it.type].reload * (1 - .05 * it.rarity)) : 0;
  $('progress').classList.toggle('hidden', !prog); $('progress').firstElementChild.style.width = (prog * 100) + '%';
  // car
  $('carHud').classList.toggle('hidden', !p.car);
  $('hotbarWrap').style.visibility = p.car ? 'hidden' : 'visible';
  if (p.car) { $('mph').innerHTML = Math.round(Math.abs(p.car.speed) * 2.237) + ' <small>MPH</small>'; $('carHp').firstElementChild.style.width = clamp(p.car.hp / p.car.maxHp * 100, 0, 100) + '%'; $('radioLine').textContent = settings.radio ? '♪ VOID FM 98.7 · synth nights' : 'Radio off · R'; }
  // timers
  ui.hurt = Math.max(0, ui.hurt - dt); $('hurtFx').style.opacity = ui.hurt * 1.6 + (p.hp < 30 && p.alive ? .35 : 0);
  ui.hit = Math.max(0, ui.hit - dt); $('hitmark').style.opacity = ui.hit > 0 ? 1 : 0;
  ui.toastT -= dt; if (ui.toastT <= 0) $('toast').classList.remove('on');
  ui.bannerT -= dt; if (ui.bannerT <= 0) $('banner').classList.remove('on');
  const out = p.alive && p.phase !== 'bus' && outsideStorm(p.car ? p.car.x : p.x, p.car ? p.car.z : p.z);
  $('stormFx').style.opacity = out ? 1 : 0; Sfx.storm(out ? 1 : 0);
  updateDirHits(dt);
  if (ui.hudT > 0) return; ui.hudT = .2;
  $('alive').textContent = aliveCount(); $('elims').textContent = match.kills; $('cash').textContent = '$' + match.cash.toLocaleString();
  $('stormLabel').textContent = storm.t > 5000 ? 'FINAL CIRCLE' : storm.shrinking ? 'STORM SHRINKING' : storm.phase === 0 ? 'STORM FORMS IN' : 'STORM SHRINKS IN';
  $('stormTime').textContent = storm.t > 5000 ? '—' : fmtTime(storm.t);
  $('district').textContent = districtAt(p.x, p.z);
  $('stars').innerHTML = [1, 2, 3, 4, 5].map(i => `<i class="${i <= wanted.stars ? 'on' : ''}">★</i>`).join('');
  drawMap($('mini'), false);
  if (mapOpen) drawMap($('bigMap'), true);
}

// ---------------------------------------------------------------- maps
const MAP_SPAN = 240, mapBase = document.createElement('canvas'); mapBase.width = mapBase.height = 960;
(() => {
  const g = mapBase.getContext('2d'), s = 960 / MAP_SPAN, X = x => (x + 120) * s;
  g.fillStyle = '#2d7f86'; g.fillRect(0, 0, 960, 960);
  for (let i = 0; i < 40; i++) { g.strokeStyle = '#ffffff14'; g.beginPath(); g.arc(rnd(0, 960), rnd(0, 960), rnd(10, 60), 0, 3); g.stroke(); }
  g.fillStyle = '#d6b28c'; g.fillRect(X(-111), X(-111), 222 * s, 222 * s);
  g.fillStyle = '#5f5a69'; g.fillRect(X(-104), X(-104), 208 * s, 208 * s);
  g.fillStyle = '#b48a6d'; g.fillRect(X(109.5), X(-109), 7 * s, 218 * s);
  for (const bx of BLOCKS) for (const bz of BLOCKS) { g.fillStyle = '#cbb9a6'; g.fillRect(X(bx - 16.5), X(bz - 16.5), 33 * s, 33 * s); }
  for (const [x, z] of [[-24, 24], [24, -24]]) { g.fillStyle = '#86a57d'; g.fillRect(X(x - 12.5), X(z - 12), 25 * s, 24 * s); g.fillStyle = '#8fc0c3'; g.beginPath(); g.arc(X(x), X(z), 3.6 * s, 0, TAU); g.fill(); }
  for (const b of buildingInfo) {
    g.fillStyle = b.open ? '#b47ea9' : '#8a6a95'; g.fillRect(X(b.bx - b.xExt / 2), X(b.bz - b.zExt / 2), b.xExt * s, b.zExt * s);
    g.fillStyle = '#ffffffcc'; g.font = 'bold 19px system-ui'; g.textAlign = 'center'; g.fillText(b.open ? (b.n === 10 ? 'THE PALMS' : 'NEIGH AUTO') : b.name, X(b.bx), X(b.bz) + 6);
  }
  g.strokeStyle = '#e8c27a88'; g.lineWidth = 2; g.setLineDash([10, 10]);
  for (const r of ROADS) { g.beginPath(); g.moveTo(X(r), X(-104)); g.lineTo(X(r), X(104)); g.stroke(); g.beginPath(); g.moveTo(X(-104), X(r)); g.lineTo(X(104), X(r)); g.stroke(); }
  g.setLineDash([]);
})();
function drawMap(cv, full) {
  const g = cv.getContext('2d'), W = cv.width, p = player;
  const span = full ? MAP_SPAN : 110, cx = full ? 0 : clamp(p.x, -120 + span / 2, 120 - span / 2), cz = full ? 0 : clamp(p.z, -120 + span / 2, 120 - span / 2);
  const k = W / span, X = x => (x - cx) * k + W / 2, Z = z => (z - cz) * k + W / 2, bs = 960 / MAP_SPAN;
  g.drawImage(mapBase, (cx - span / 2 + 120) * bs, (cz - span / 2 + 120) * bs, span * bs, span * bs, 0, 0, W, W);
  // storm
  g.save(); g.beginPath(); g.rect(0, 0, W, W); g.arc(X(storm.x), Z(storm.z), Math.max(0, storm.r) * k, 0, TAU, true); g.fillStyle = '#8a2be2aa'; g.fill('evenodd'); g.restore();
  g.strokeStyle = '#fff'; g.lineWidth = full ? 3 : 2; g.setLineDash([]); g.beginPath(); g.arc(X(storm.tx), Z(storm.tz), Math.max(.5, storm.tr) * k, 0, TAU); g.stroke();
  if (!outsideStorm(p.x, p.z) || !p.alive) {} else { g.strokeStyle = '#ffffffaa'; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(X(p.x), Z(p.z)); g.lineTo(X(storm.tx), Z(storm.tz)); g.stroke(); g.setLineDash([]); }
  if (bus.active && player.phase === 'bus') { g.strokeStyle = '#ffcf5a'; g.lineWidth = 3; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(X(bus.sx), Z(bus.sz)); g.lineTo(X(bus.sx + bus.dx * bus.len), Z(bus.sz + bus.dz * bus.len)); g.stroke(); g.setLineDash([]); }
  if (full) for (const it of streets.interiors) { g.fillStyle = '#8dffb0'; g.font = `bold ${W / 40}px system-ui`; g.textAlign = 'center'; g.fillText(it.name === 'Neigh Auto' ? '$ PAY & SPRAY' : '$ VENDING', X(it.x), Z(it.z) - W / 30); }
  for (const c of cars) if (c.kind === 'police' && !c.gone && !c.dead) { g.fillStyle = Math.floor(match.time * 4) % 2 ? '#ff3b5c' : '#3ba4ff'; g.beginPath(); g.arc(X(c.x), Z(c.z), full ? 7 : 5, 0, TAU); g.fill(); }
  for (const a of actors) if (a.kind === 'cop' && a.alive) { g.fillStyle = '#5aa8ff'; g.beginPath(); g.arc(X(a.x), Z(a.z), 4, 0, TAU); g.fill(); }
  if (p.car) { g.fillStyle = '#fff'; }
  const px = p.car ? p.car.x : p.x, pz = p.car ? p.car.z : p.z, py = p.car ? p.car.yaw : p.yaw;
  g.save(); g.translate(X(px), Z(pz)); g.rotate(-py); g.fillStyle = '#fff'; g.strokeStyle = '#ff4fb3'; g.lineWidth = 3;
  const sz = full ? 14 : 11; g.beginPath(); g.moveTo(0, -sz); g.lineTo(sz * .7, sz * .8); g.lineTo(0, sz * .4); g.lineTo(-sz * .7, sz * .8); g.closePath(); g.stroke(); g.fill(); g.restore();
}
function toggleMap() { mapOpen = !mapOpen; $('bigMapWrap').classList.toggle('hidden', !mapOpen); if (mapOpen) drawMap($('bigMap'), true); }

// ---------------------------------------------------------------- shop and pay & spray
let shopSpot = null, sprayZone = null;
function setupShops() {
  const palms = streets.interiors.find(i => i.name === 'The Palms Hotel'), garage = streets.interiors.find(i => i.name === 'Neigh Auto');
  if (palms) {
    shopSpot = { x: lerp(palms.x, palms.doorX, .55), z: lerp(palms.z, palms.doorZ, .55) };
    const m = new T.Group(); m.add(part(BOX, '#2a1b44', 0, 1.1, 0, 1.3, 2.2, .9)); m.add(part(BOX, '#6fe6ff', 0, 1.45, -.46, 1, 1.1, .04, true)); m.add(part(BOX, '#ff6fc8', 0, 2.05, -.46, 1.1, .2, .05, true));
    m.position.set(shopSpot.x, .2, shopSpot.z); m.rotation.y = yawTo(palms.doorX - palms.x, palms.doorZ - palms.z); scene.add(m);
  }
  if (garage) {
    sprayZone = { x: garage.doorX + (garage.doorX - garage.x) * .25, z: garage.doorZ + (garage.doorZ - garage.z) * .25, cool: 0 };
    const ring = new T.Mesh(new T.RingGeometry(3.4, 3.8, 40), new T.MeshBasicMaterial({ color: 0x8dffb0, side: T.DoubleSide, transparent: true, opacity: .7, toneMapped: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(sprayZone.x, .08, sprayZone.z); scene.add(ring);
  }
}
const SHOP = [
  { name: 'Shield Soda', sub: '+50 shield, drink in 2.5s', price: 250, give: () => ({ kind: 'heal', type: 'soda', count: 1 }) },
  { name: 'Med Kit', sub: 'Restores full health', price: 300, give: () => ({ kind: 'heal', type: 'medkit', count: 1 }) },
  { name: 'Ammo crate', sub: 'Light, medium, shells and heavy', price: 150, give: () => 'ammo' },
  { name: '100 scrap', sub: 'Building material', price: 200, give: () => ({ kind: 'mats', count: 100 }) },
  { name: 'Epic weapon', sub: 'Random epic-tier gun', price: 1000, give: () => makeWeapon(weighted(WEAPON_WEIGHTS), 3) },
  { name: 'Legendary weapon', sub: 'Random legendary gun', price: 1800, give: () => makeWeapon(weighted(WEAPON_WEIGHTS), 4) }
];
function openShop() {
  shopOpen = true; $('shop').classList.remove('hidden'); if (document.pointerLockElement) document.exitPointerLock(); input.keys.clear(); input.fireDown = false; renderShop();
}
function renderShop() {
  $('shopCash').textContent = '$' + match.cash.toLocaleString();
  $('shopList').innerHTML = SHOP.map((s, i) => `<button data-i="${i}" ${match.cash < s.price ? 'disabled style="opacity:.45"' : ''}><span>${s.name}<small>${s.sub}</small></span><b>$${s.price}</b></button>`).join('');
}
$('shopList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const s = SHOP[+b.dataset.i]; if (match.cash < s.price) return;
  const it = s.give();
  if (it === 'ammo') { for (const k in AMMO_DROP) player.ammo[k] += AMMO_DROP[k]; }
  else if (!giveItem(player, it)) spawnPickup(it, player.x, player.y + .5, player.z);
  match.cash -= s.price; Sfx.cash(); renderShop();
});
function closeShop() { shopOpen = false; $('shop').classList.add('hidden'); requestLock(); }
$('shopClose').onclick = closeShop;
function updateSpray(dt) {
  if (!sprayZone) return; sprayZone.cool -= dt;
  const c = player.car; if (!c || sprayZone.cool > 0) return;
  if (hyp(c.x - sprayZone.x, c.z - sprayZone.z) < 4 && Math.abs(c.speed) < 6) {
    sprayZone.cool = 6;
    if (wanted.stars === 0 && c.hp >= c.maxHp) { toast('Pay & Spray · nothing to fix'); return; }
    if (match.cash < 300) { toast('Pay & Spray costs $300'); return; }
    match.cash -= 300; wanted.stars = 0; wanted.cool = 0; c.hp = c.maxHp;
    const color = pick(CAR_COLORS); const old = c.model; const model = Models.car(color, 'sport'); addShadow(model, 3, 5.1); scene.add(model); scene.remove(old); c.model = model; c.color = color; if (c.kind === 'police') c.kind = 'parked';
    toast('Pay & Spray · fresh paint, repaired, wanted level cleared ($300)'); Sfx.cash();
  }
}

// ---------------------------------------------------------------- match flow
function clearWorld() {
  for (const a of [...actors]) removeActor(a);
  for (const c of cars) scene.remove(c.model); cars.length = 0;
  for (const c of chests) { scene.remove(c.mesh); scene.remove(c.glow); } chests.length = 0;
  for (const k of [...pickups]) removePickup(k);
  clearPieces();
  wanted.stars = 0; wanted.cool = 0;
}
function newMatch() {
  clearWorld();
  Object.assign(match, { time: 0, kills: 0, damage: 0, cash: 0, over: false, placement: 0, killer: '', civKills: 0 });
  scatterLoot(); spawnTraffic(12);
  for (let i = 0; i < 22; i++) { const bx = pick(BLOCKS), bz = pick(BLOCKS); const c = spawnCiv(bx, bz); c.block = [bx, bz]; const [x, z] = loopPoint(c, c.loop); c.x = x; c.z = z; }
  player = createActor('player', { outfit: settings.outfit, name: CREW[settings.outfit].name });
  player.phase = 'bus'; player.show = false; player.pitch = -.25;
  const names = [...BOT_NAMES].sort(() => Math.random() - .5);
  for (let i = 0; i < 19; i++) { const b = makeBot(i); b.name = names[i]; }
  resetStorm(); startBus(); planDrops();
  player.yaw = yawTo(bus.dx, bus.dz);
  input.build = false; input.keys.clear(); mapOpen = false; $('bigMapWrap').classList.add('hidden');
  ui.slotSig = ''; $('feed').innerHTML = '';
  mode = 'play'; paused = false;
  $('menu').classList.add('hidden'); $('results').classList.add('hidden'); $('pause').classList.add('hidden'); $('hud').classList.remove('hidden');
  banner('WELCOME TO VICE', `${aliveCount()} players · press Space to jump`);
  Sfx.init(); requestLock();
}
function endMatch(won, by) {
  if (match.over) return; match.over = true;
  match.placement = won ? 1 : aliveCount() + 1;
  career.matches++; career.kills += match.kills; if (won) career.wins++; if (!career.best || match.placement < career.best) career.best = match.placement; store.set('career', career);
  Sfx.radio(false); Sfx.engine(false, 0); Sfx.storm(0);
  setTimeout(() => {
    if (document.pointerLockElement) document.exitPointerLock();
    mode = 'over';
    $('resHead').textContent = won ? 'VICTORY' : 'MATCH OVER';
    const rt = $('resTitle'); rt.textContent = won ? '#1 · VICE LEGEND' : `#${match.placement}`; rt.className = won ? 'win' : '';
    $('resSub').textContent = won ? `Last one standing in Vice. ${match.kills} elimination${match.kills === 1 ? '' : 's'}.` : by ? (by.kind === 'cop' ? 'Taken down by Vice PD.' : `Eliminated by ${by.name}.`) : 'The reality storm swallowed you.';
    $('rKills').textContent = match.kills; $('rDmg').textContent = Math.round(match.damage); $('rCash').textContent = '$' + match.cash.toLocaleString(); $('rTime').textContent = fmtTime(match.time);
    $('results').classList.remove('hidden');
  }, won ? 2200 : 2600);
  if (won) banner('#1 VICE LEGEND', 'The Cube is yours');
}
function setPaused(v) {
  if (mode !== 'play') return;
  paused = v; $('pause').classList.toggle('hidden', !v);
  if (v) { input.keys.clear(); input.fireDown = false; input.ads = false; Sfx.engine(false, 0); Sfx.storm(0); if (document.pointerLockElement) document.exitPointerLock(); }
  else requestLock();
}
function toMenu() {
  mode = 'menu'; paused = false; if (document.pointerLockElement) document.exitPointerLock();
  Sfx.radio(false); Sfx.engine(false, 0); Sfx.storm(0);
  for (const id of ['pause', 'results', 'shop']) $(id).classList.add('hidden');
  $('hud').classList.add('hidden'); $('menu').classList.remove('hidden'); renderMenu();
}

// ---------------------------------------------------------------- menu wiring
function renderMenu() {
  $('crew').innerHTML = CREW.map((c, i) => `<button data-o="${i}" title="${c.tag}" class="${i === settings.outfit ? 'sel' : ''}">${c.name}</button>`).join('');
  for (const b of $('diff').children) b.classList.toggle('sel', +b.dataset.d === settings.diff);
  $('statLine').textContent = career.matches ? `${career.wins} wins · ${career.kills} elims · best #${career.best || '—'} in ${career.matches} matches` : '';
}
$('crew').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; settings.outfit = +b.dataset.o; store.set('settings', settings); renderMenu(); });
$('diff').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; settings.diff = +b.dataset.d; store.set('settings', settings); renderMenu(); });
$('playBtn').onclick = () => newMatch();
$('againBtn').onclick = () => newMatch();
$('menuBtn').onclick = toMenu;
$('resumeBtn').onclick = () => setPaused(false);
$('quitBtn').onclick = toMenu;
$('sens').value = Math.round(settings.sens * 100); $('vol').value = Math.round(settings.volume * 100); $('radioToggle').checked = settings.radio;
$('sens').oninput = e => { settings.sens = e.target.value / 100; store.set('settings', settings); };
$('vol').oninput = e => { settings.volume = e.target.value / 100; Sfx.setVolume(settings.volume); store.set('settings', settings); };
$('radioToggle').onchange = e => { settings.radio = e.target.checked; store.set('settings', settings); };
if (matchMedia('(pointer: coarse)').matches) $('menuNote').textContent = 'Best played on a computer with a keyboard and mouse.';
renderMenu();

// ---------------------------------------------------------------- main loop
setupShops();
let last = performance.now(), clock = 0; const perf = { update: 0, render: 0, calls: 0 };
function update(dt) {
  match.time += dt;
  updateBus(dt);
  updatePlayer(dt);
  for (const a of [...actors]) {
    if (a === player) continue;
    if (!a.alive) continue;
    if (a.kind === 'bot' || a.kind === 'cop') updateBot(a, dt);
    else if (a.kind === 'civ') updateCiv(a, dt);
  }
  updateCars(dt);
  updateWanted(dt);
  updateSpray(dt);
  updateStorm(dt);
  updateLoot(dt, match.time);
  for (const a of actors) animateActor(a, dt);
  // tidy up long-dead NPCs
  for (const a of [...actors]) if (!a.alive && a.deadT > 6 && a !== player && (a.kind === 'civ' || a.kind === 'cop')) removeActor(a);
}
// Hide detail the fog would swallow anyway; keeps draw calls in check.
function cull() {
  const cx = camera.position.x, cz = camera.position.z, near = (x, z, r) => (x - cx) * (x - cx) + (z - cz) * (z - cz) < r * r;
  for (const a of actors) a.model.visible = a.show && near(a.x, a.z, a.kind === 'civ' ? 85 : 150);
  for (const c of chests) { c.mesh.visible = near(c.x, c.z, 110); c.glow.visible = !c.opened && near(c.x, c.z, 170); }
  for (const k of pickups) k.mesh.visible = near(k.x, k.z, 70);
  for (const c of cars) if (!c.gone) c.model.visible = near(c.rx, c.rz, 170);
}
const MAX_DPR = Math.min(1.6, window.devicePixelRatio || 1);
let dpr = MAX_DPR, slowT = 0, fastT = 0, avgDt = 1 / 60;
function adaptResolution(dt) {
  avgDt = avgDt * .95 + dt * .05;
  if (avgDt > .024) { slowT += dt; fastT = 0; } else if (avgDt < .0175) { fastT += dt; slowT = 0; } else { slowT = Math.max(0, slowT - dt); }
  if (slowT > 1.5 && dpr > .75) { dpr = Math.max(.75, dpr - .2); renderer.setPixelRatio(dpr); resize(); slowT = 0; }
  if (fastT > 6 && dpr < MAX_DPR) { dpr = Math.min(MAX_DPR, dpr + .1); renderer.setPixelRatio(dpr); resize(); fastT = 0; }
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
  if (mode === 'menu') return;
  clock += dt;
  const t0 = performance.now();
  if (mode === 'play' && !paused && !shopOpen) update(dt);
  else if (mode === 'over') { match.time += dt; for (const a of actors) if (a.kind === 'civ' && a.alive) updateCiv(a, dt); updateCars(dt); for (const a of actors) animateActor(a, dt); }
  const t1 = performance.now();
  if (!player) return;
  updateFx(dt);
  updateCamera(dt);
  cull();
  const wet = clamp(.08 + storm.phase * .13 + (storm.shrinking ? .05 : 0), 0, .8);
  streets.update(clock, wet, camera);
  renderer.render(scene, camera);
  const t2 = performance.now(); perf.update = perf.update * .9 + (t1 - t0) * .1; perf.render = perf.render * .9 + (t2 - t1) * .1; perf.calls = renderer.info.render.calls;
  updateDmgNumbers(dt);
  if (mode === 'play') { updateHud(dt); adaptResolution(dt); }
}
requestAnimationFrame(frame);
// Debug handle for automated checks.
window.__vice = { perf, camera, hurt, get shopSpot() { return shopSpot; }, get sprayZone() { return sprayZone; }, get dpr() { return dpr; }, get player() { return player; }, actors, cars, chests, pickups, pieces, storm, wanted, match, newMatch, placePiece, input };
})();
