'use strict';
function createRoomHandshakePump({ send, makeEnvelope, onTimeout = () => {}, intervalMs = 200,
  maxAttempts = 60, timeoutMs = 15000,
  setInterval: setRepeating = globalThis.setInterval, clearInterval: clearRepeating = globalThis.clearInterval,
  setTimeout: setOnce = globalThis.setTimeout, clearTimeout: clearOnce = globalThis.clearTimeout } = {}) {
  if (typeof send !== 'function' || typeof makeEnvelope !== 'function') throw new TypeError('send and makeEnvelope callbacks are required');
  let timer = null, timeout = null, attempts = 0, active = false, sent = false;
  function stop() {
    if (timer !== null) clearRepeating(timer);
    if (timeout !== null) clearOnce(timeout);
    timer = null; timeout = null; active = false;
  }
  function fail() {
    if (!active) return;
    const count = attempts;
    stop(); onTimeout(count, sent);
  }
  function tick() {
    if (!active || sent) return;
    attempts++;
    if (send(makeEnvelope())) {
      sent = true;
      if (timer !== null) clearRepeating(timer);
      timer = null;
      return;
    }
    if (attempts >= maxAttempts) fail();
  }
  return {
    start() {
      if (active) return;
      attempts = 0; sent = false; active = true;
      timer = setRepeating(tick, intervalMs);
      timeout = setOnce(fail, timeoutMs);
    },
    stop,
    ack: stop,
    get active() { return active; },
    get attempts() { return attempts; },
    get sent() { return sent; }
  };
}
if (typeof module === 'object' && module.exports) module.exports = { createRoomHandshakePump };
else {
(() => {
const T = THREE, $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
const hyp = Math.hypot;
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);           // forward = (-sin yaw, 0, -cos yaw)
const fmtTime = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// ---------------------------------------------------------------- city layout
const ROAD_UNITS = [-32, -16, 0, 16, 32], ROADS = ROAD_UNITS.map(r => r * 3);
const MAP = { minX: -49, maxX: 57, minZ: -25, maxZ: 52 };
const BUILDING_NAMES = ['RAIL DISTRICT', 'THE STAR', 'STONEBRIAR', 'PRESTON ROAD', 'FRISCO COMMONS', 'TOYOTA STADIUM', 'CUBE LAB', 'RAIL YARD'];
const cityBuildings = [];
for (let ix = 0; ix < 4; ix++) for (let iz = 0; iz < 4; iz++) {
  const n = ix * 4 + iz;
  if (n === 6 || n === 9) continue;
  cityBuildings.push({ n, x: -24 + ix * 16, z: -24 + iz * 16, w: 9 + (n % 2), d: 8 + (n % 3), h: 3 + (n * 7 % 11) * .7, name: BUILDING_NAMES[n % 8] });
}
const view = $('view');
const touchDevice = matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0;
let renderer;
try { renderer = new T.WebGLRenderer({ canvas: view, antialias: !touchDevice, powerPreference: 'high-performance' }); }
catch (err) {
  $('menuNote').textContent = 'This game needs WebGL, which this browser could not start.';
  $('playBtn').disabled = true; return;
}
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.setPixelRatio(Math.min(touchDevice ? 1.25 : 1.6, window.devicePixelRatio || 1));
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(72, 1, .1, 1500);
camera.rotation.order = 'YXZ';
const streets = Streets.build(scene, cityBuildings, ROAD_UNITS);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- collision world
// Solids are axis-aligned boxes with a vertical range. You can stand on their tops.
const solids = [];
function addSolid(minX, maxX, minZ, maxZ, y0, y1) {
  const s = { minX, maxX, minZ, maxZ, y0, y1, box: new T.Box3(new T.Vector3(minX, y0, minZ), new T.Vector3(maxX, y1, maxZ)) };
  solids.push(s); return s;
}
for (const w of streets.walls) addSolid(w.x - w.w / 2, w.x + w.w / 2, w.z - w.d / 2, w.z + w.d / 2, 0, w.h > 5 ? w.h + .5 : w.h);
for (const b of cityBuildings) {
  const bx = b.x * 3, bz = b.z * 3, xExt = b.w * 3, zExt = b.d * 3, h = Math.max(7.6, b.h * 3), open = b.n === 10 || b.n === 2;
  if (open) addSolid(bx - xExt / 2, bx + xExt / 2, bz - zExt / 2, bz + zExt / 2, 4.6, h + .5);
}
// Keep the tower plaza open; only its four structural legs block movement.
for (const x of [-16.35, -7.65]) for (const z of [19.65, 28.35]) addSolid(x - .25, x + .25, z - .25, z + .25, 0, 18.6);
// The second green keeps its low fountain basin as a solid landmark.
addSolid(20.15, 27.85, -27.85, -20.15, 0, .74);
addSolid(22.9, 25.1, -25.1, -22.9, .74, 3.6);
const STEP = .8;

function groundAt(x, z, footY, r = .3) {
  let g = 0;
  for (const s of solids) {
    if (x + r < s.minX || x - r > s.maxX || z + r < s.minZ || z - r > s.maxZ) continue;
    if (s.y1 <= footY + STEP && s.y1 > g) g = s.y1;
  }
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
const shadowMat = new T.MeshBasicMaterial({
  map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), f = g.createRadialGradient(32, 32, 1, 32, 32, 31);
    f.addColorStop(0, 'rgba(20,11,28,.75)'); f.addColorStop(.6, 'rgba(26,16,30,.4)'); f.addColorStop(1, 'rgba(26,16,30,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64);
    const t = new T.CanvasTexture(c); return t; })(),
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
});
const shadowGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
function addShadow(obj, w, d) { const s = new T.Mesh(shadowGeo, shadowMat); s.position.y = .045; s.scale.set(w, 1, d); obj.add(s); return s; }
const lambert = new Map();
const mat = color => { if (!lambert.has(color)) lambert.set(color, new T.MeshLambertMaterial({ color })); return lambert.get(color); };
const glowMat = new Map();
const gmat = color => { if (!glowMat.has(color)) glowMat.set(color, new T.MeshBasicMaterial({ color, toneMapped: false })); return glowMat.get(color); };
const BOX = new T.BoxGeometry(1, 1, 1);
function part(geo, color, x, y, z, sx, sy, sz, glow = false) { const m = new T.Mesh(geo, glow ? gmat(color) : mat(color)); m.position.set(x, y, z); m.scale.set(sx, sy, sz); return m; }

function makeFriscoTower() {
  const tower = new T.Group();
  tower.position.set(-12, 0, 24);
  const enamel = new T.MeshStandardMaterial({ color: '#e7e4d9', roughness: .58, metalness: .16 });
  const trim = new T.MeshStandardMaterial({ color: '#bac0b6', roughness: .55, metalness: .28 });
  const red = new T.MeshStandardMaterial({ color: '#bf3f43', roughness: .48, metalness: .08 });
  const makeRod = (from, to, radius, material) => {
    const direction = to.clone().sub(from);
    const rod = new T.Mesh(new T.CylinderGeometry(radius * .82, radius, direction.length(), 8), material);
    rod.position.copy(from).add(to).multiplyScalar(.5);
    rod.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), direction.normalize());
    tower.add(rod);
  };
  for (const x of [-4.35, 4.35]) for (const z of [-4.35, 4.35]) {
    makeRod(new T.Vector3(x, .4, z), new T.Vector3(x * .78, 18.6, z * .78), .24, enamel);
    const footing = new T.Mesh(new T.BoxGeometry(1.05, .4, 1.05), trim);
    footing.position.set(x, .2, z); tower.add(footing);
  }
  for (const y of [4.8, 9.5, 14.2, 18.6]) {
    const radius = 4.35 - (y / 18.6) * .95;
    const brace = new T.Mesh(new T.TorusGeometry(radius, .075, 6, 32), trim);
    brace.rotation.x = Math.PI / 2; brace.position.y = y; tower.add(brace);
  }
  for (const z of [-4.1, 4.1]) {
    makeRod(new T.Vector3(-4.1, 1, z), new T.Vector3(3.55, 9.4, z * .78), .095, trim);
    makeRod(new T.Vector3(4.1, 1, z), new T.Vector3(-3.55, 9.4, z * .78), .095, trim);
    makeRod(new T.Vector3(-3.8, 9.5, z * .78), new T.Vector3(3.2, 18, z * .6), .085, trim);
    makeRod(new T.Vector3(3.8, 9.5, z * .78), new T.Vector3(-3.2, 18, z * .6), .085, trim);
  }
  const tank = new T.Mesh(new T.SphereGeometry(5.2, 24, 16), enamel);
  tank.scale.y = .68; tank.position.y = 22.4; tower.add(tank);
  const crown = new T.Mesh(new T.CylinderGeometry(3.7, 4.6, .8, 24), trim);
  crown.position.y = 25.4; tower.add(crown);
  const cap = new T.Mesh(new T.ConeGeometry(3.7, 1.05, 24), enamel);
  cap.position.y = 26.28; tower.add(cap);
  const topRail = new T.Mesh(new T.CylinderGeometry(.16, .16, 1.8, 10), trim);
  topRail.position.y = 27.5; tower.add(topRail);
  const plaque = document.createElement('canvas'); plaque.width = 768; plaque.height = 224;
  const ctx = plaque.getContext('2d');
  ctx.beginPath(); ctx.moveTo(58, 16); ctx.lineTo(710, 16); ctx.lineTo(664, 154); ctx.lineTo(384, 210); ctx.lineTo(104, 154); ctx.closePath();
  ctx.fillStyle = '#b7373d'; ctx.fill(); ctx.lineWidth = 12; ctx.strokeStyle = '#f8f1e3'; ctx.stroke();
  ctx.fillStyle = '#fff8ee'; ctx.font = '900 102px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('FRISCO', 384, 104);
  const signTexture = new T.CanvasTexture(plaque); signTexture.colorSpace = T.SRGBColorSpace;
  const sign = new T.Mesh(new T.PlaneGeometry(7.2, 2.1), new T.MeshBasicMaterial({ map: signTexture, transparent: true, side: T.DoubleSide }));
  sign.position.set(0, 22.5, 4.66); tower.add(sign);
  return tower;
}
scene.add(makeFriscoTower());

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
    elim() { tone(660, .1, 'square', .05); tone(990, .18, 'square', .05, .09); },
    pickup() { tone(880, .05, 'triangle', .05); tone(1320, .08, 'triangle', .04, .05); },
    hurt() { tone(170, .14, 'sawtooth', .05, 0, -70); },
    siren() { tone(700, .35, 'square', .025, 0, 300); tone(1000, .35, 'square', .025, .35, -300); },
    click() { tone(1200, .03, 'square', .025); },
    storm(v) { if (stormGain) stormGain.gain.value = v * .2; },
    engine(on, spd) { if (!engineGain) return; engineGain.gain.value = on ? .03 + Math.min(.03, Math.abs(spd) * .0009) : 0; engineOsc.frequency.value = 36 + Math.abs(spd) * 2.4; },
    radio(on) { radioOn = on && !!ac; if (radioOn && !radioTimer) radioTimer = setInterval(tick, 125); if (!radioOn && radioTimer) { clearInterval(radioTimer); radioTimer = null; } }
  };
})();


// The playable district uses the existing Vice streets and original character models.
const LEADS = [
  { name: 'Ethan', title: 'The Wandering Adventurer', color: '#ffd181', skill: 'Corner Swap', type: 'Impact',
    help: 'Swap places with a rival and hit them for 23.', desert: 'A pocket cube, a yellow ladder, a brown horse and a bouquet of sunflowers. Ethan turns one square. The horizon turns with it.',
    radio: 'You came back for me? That is a terrible survival strategy. I love it.', memory: 'Ethan turning the first square, certain somebody would be waiting on the other side.' },
  { name: 'Saman', title: 'The Reality Breaker', color: '#69eaff', skill: 'Glass Double', type: 'Mirror',
    help: 'Hit for 22 and make a decoy that takes the next hit.', desert: 'A glass cube twice as tall as a house. A ladder too short to climb it. The horse beside the oasis looks at Saman like it has been expecting him.',
    radio: 'My horse says you made the right call. He has strong opinions about all of us.', memory: 'Saman laughing as his impossible horse found a road through the storm.' },
  { name: 'Kevin', title: 'The Observer', color: '#f9a1d9', skill: 'Field Pulse', type: 'Pulse',
    help: 'Reveal a weakness and hit for 24. Every third pulse costs 8 HP.', desert: 'The metallic cube sends out a pulse. The flowers lean toward it. Kevin writes down a measurement and catches himself taking one more breath.',
    radio: 'The flowers are research. You coming back for me is harder to explain.', memory: 'Kevin putting his notebook down for once and saying what he meant.' },
  { name: 'Nathan', title: 'The Witness of the Void', color: '#c398ff', skill: 'Borrowed Turn', type: 'Void',
    help: 'Hit for 20 and cancel the target’s next action.', desert: 'An engraved purple cube hums under an endless silver ladder. The black horse waits among the white flowers. Nathan thinks he can hear three voices in the hum.',
    radio: 'I saw plenty of endings. I was hoping you would pick this one.', memory: 'Nathan hearing three voices in the purple light and waiting for all of them.' }
];
const PARTY_POOL = [
  { name: 'Yukari Takeba', source: 'Persona 3', move: 'Fateful Wind', role: 'Medic', type: 'Pulse', power: 5, color: '#ff9bb4' },
  { name: 'Chie Satonaka', source: 'Persona 4', move: 'Galactic Punt', role: 'Striker', type: 'Impact', power: 11, color: '#9bdf83' },
  { name: 'Yosuke Hanamura', source: 'Persona 4', move: 'Tentarafoo', role: 'Trickster', type: 'Mirror', power: 8, color: '#ff9f49' },
  { name: 'Ryuji Sakamoto', source: 'Persona 5', move: 'Skull Cracker', role: 'Striker', type: 'Impact', power: 12, color: '#f3c74f' },
  { name: 'Makoto Niijima', source: 'Persona 5', move: 'Frei', role: 'Striker', type: 'Pulse', power: 10, color: '#d7d8e9' },
  { name: 'Morgana', source: 'Persona 5', move: 'Lucky Punch', role: 'Medic', type: 'Void', power: 6, color: '#e8e7fa' },
  { name: 'Ichiban Kasuga', source: 'Like a Dragon', move: 'Peerless Resolve', role: 'Striker', type: 'Impact', power: 12, color: '#e95555' },
  { name: 'Saeko Mukoda', source: 'Like a Dragon', move: 'Rose Stinger', role: 'Medic', type: 'Mirror', power: 6, color: '#f38bb1' },
  { name: 'Namba', source: 'Like a Dragon', move: 'Pigeon Storm', role: 'Trickster', type: 'Void', power: 9, color: '#bca2e9' },
  { name: 'The Guardian', source: 'Destiny 2', move: 'Glimmer Shot', role: 'Striker', type: 'Gun', power: 11, color: '#f5dc75' },
  { name: 'Ikora Rey', source: 'Destiny 2', move: 'Nova Burst', role: 'Striker', type: 'Pulse', power: 12, color: '#9da8df' },
  { name: 'Ghost', source: 'Destiny 2', move: 'Lightwell', role: 'Medic', type: 'Void', power: 5, color: '#cffaff' },
  { name: 'Sans', source: 'Undertale', move: 'Gaster Blaster', role: 'Trickster', type: 'Void', power: 10, color: '#e8e7fa' },
  { name: 'Undyne', source: 'Undertale', move: 'Spear Barrage', role: 'Striker', type: 'Impact', power: 12, color: '#5a9bf5' },
  { name: 'Toriel', source: 'Undertale', move: 'Warm Hug', role: 'Medic', type: 'Mirror', power: 5, color: '#c89cff' }
];
const LOOT_POOL = [
  { name: 'Phantom Thief Mask', detail: 'Gun attacks deal +5 damage', attack: 5 },
  { name: 'Tartarus Plate', detail: 'Reduce each hit by 4', defense: 4 },
  { name: 'Ghost Shell', detail: 'Party attacks deal +3 damage', support: 3 },
  { name: 'Dragonfish Charm', detail: 'Start each tournament with +20 HP', maxHp: 20 },
  { name: 'Spare Ammo Case', detail: 'Gain 8 reserve rounds', reserve: 8 },
  { name: 'First Aid Bento', detail: 'Gain one first aid kit', medkits: 1 },
  { name: 'Determination Heart', detail: 'Cube powers deal +5 damage', power: 5 },
  { name: 'Ghost’s Ward', detail: 'Reduce each hit by 2 and party attacks +1', defense: 2, support: 1 }
];
const MAX_TOURNAMENTS = 3, TOURNAMENT_TURNS = 5, MAX_LIVES = 5, MAX_PARTY = 3;
function shuffled(items) { return [...items].sort(() => Math.random() - .5); }
function drawParty(count, exclude = []) {
  return shuffled(PARTY_POOL.filter(member => !exclude.includes(member.name))).slice(0, count)
    .map(member => ({ ...member, level: 1 }));
}
function tournamentLootOffers() { return shuffled(LOOT_POOL).slice(0, 3); }
const ENGINE = { x: 48, z: 0 };
const CHECKPOINT = { x: 0, z: 3 };
const MEETING = { x: 20, z: -3 };
const SPAWN = { x: 2.8, z: 43 };
const TAXI_START = { x: 2.8, z: 37 };
const keys = new Set();
const stick = { x: 0, y: 0, id: null };
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let useTouch = touchDevice, lookPointer = null, brake = false, sprint = false;
let mode = 'menu', paused = false, selectedLead = 0, player, run, battle, taxi, patrol, friend, prepDraft;
let actors = [], vehicles = [], props = [], effectsInScene = [], resourceMarkers = [];
let competitionState = null, playerContestantId = null, prepFraction = 0;
let room = null, roomSdkPromise = null, roomStarting = false;
const ROOM_PROTOCOL_VERSION = 1;
const ROOM_MOVEMENT_INTERVAL = .1;
const contestantActors = new Map(), companionActors = new Map();
const devMode = new URLSearchParams(location.search).get('dev') === '1';
let devPanelHidden = false;
let camYaw = 0, camPitch = -.2, needsCamera = true, toastTime = 0, hudTime = 0, clock = 0;
let volume = .45, radio = true;
const gap = (a, b) => hyp(a.x - b.x, a.z - b.z);
const setVisible = (id, visible) => $(id).classList.toggle('hidden', !visible);
const forward = yaw => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });
const capPoint = p => ({ x: clamp(p.x, MAP.minX, MAP.maxX), z: clamp(p.z, MAP.minZ, MAP.maxZ) });

function saveSettings() {
  try { localStorage.setItem('cube-vice-settings', JSON.stringify({ volume, radio })); } catch {}
}
try {
  const saved = JSON.parse(localStorage.getItem('cube-vice-settings'));
  if (saved && Number.isFinite(saved.volume)) volume = clamp(saved.volume, 0, 1);
  if (saved && typeof saved.radio === 'boolean') radio = saved.radio;
} catch {}
$('volume').value = volume * 100;
$('radioToggle').checked = radio;
$('volume').oninput = e => { volume = e.target.value / 100; Sfx.setVolume(volume); saveSettings(); };
$('radioToggle').onchange = e => { radio = e.target.checked; syncAudio(); saveSettings(); };

function worldProp(model, x, z) {
  model.position.set(x, 0, z);
  scene.add(model);
  props.push(model);
  return model;
}
function actor(name, kind, outfit, pos, hp, intentType = 'Impact', weakness = 'Gun') {
  const model = Models.person(outfit);
  if (kind === 'police') model.add(part(BOX, '#232b61', 0, 1.81, 0, .37, .12, .36));
  if (kind === 'rival') model.add(part(BOX, '#e86fa6', 0, 1.15, .24, .33, .37, .16));
  addShadow(model, 1.3, 1.1);
  worldProp(model, pos.x, pos.z);
  const a = { name, kind, outfit, model, x: pos.x, z: pos.z, y: 0, hp, maxHp: hp, yaw: 0,
    speed: 0, stride: 0, r: .36, intentType, weakness, known: false, postponed: false, windup: 0 };
  actors.push(a);
  return a;
}
function car(name, pos, yaw, color, style) {
  const model = worldProp(Models.car(color, style), pos.x, pos.z);
  addShadow(model, 3, 5);
  model.rotation.y = yaw;
  const c = { name, x: pos.x, z: pos.z, yaw, model, speed: 0, spin: 0 };
  vehicles.push(c);
  return c;
}

const taxiSign = () => part(BOX, '#ffd181', 0, 1.6, 0, .8, .24, .37, true);
const beacon = new T.Mesh(new T.CylinderGeometry(.075, .075, 12, 6),
  new T.MeshBasicMaterial({ color: '#ffd181', transparent: true, opacity: .45, depthWrite: false }));
const beaconRing = new T.Mesh(new T.RingGeometry(1.1, 1.26, 40), gmat('#ffd181'));
beaconRing.rotation.x = -Math.PI / 2;
scene.add(beacon, beaconRing);
const laneRingGeometry = new T.RingGeometry(.75, .88, 28).rotateX(-Math.PI / 2);
const laneRings = Array.from({ length: 4 }, () => new T.Mesh(laneRingGeometry, gmat('#69eaff')));
const enemyRing = new T.Mesh(laneRingGeometry, gmat('#ff70bd'));
scene.add(...laneRings, enemyRing);
const engineCore = new T.Group();
const engineGlass = new T.Mesh(new T.BoxGeometry(3, 3, 3),
  new T.MeshBasicMaterial({ color: '#8e47e4', transparent: true, opacity: .4, depthWrite: false }));
const engineEdges = new T.LineSegments(new T.EdgesGeometry(engineGlass.geometry), new T.LineBasicMaterial({ color: '#ff9de9' }));
engineCore.add(engineGlass, engineEdges);
engineCore.position.set(ENGINE.x, 3.9, ENGINE.z);
scene.add(engineCore);
const stormWall = new T.Mesh(new T.CylinderGeometry(1, 1, 55, 88, 1, true),
  new T.ShaderMaterial({
    uniforms: { time: { value: 0 } }, transparent: true, depthWrite: false, side: T.DoubleSide, fog: false,
    vertexShader: 'varying vec2 uv0;void main(){uv0=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 uv0;uniform float time;void main(){float stripe=sin(uv0.x*300.0-time*2.0+uv0.y*22.0);gl_FragColor=vec4(.63,.22,.92,(.23+.13*stripe)*(1.0-uv0.y));}'
  }));
stormWall.position.set(ENGINE.x, 27.5, ENGINE.z);
scene.add(stormWall);

function storyScreen(label, title, body, choices) {
  mode = 'story';
  clearInput();
  unlock();
  syncAudio();
  $('storyLabel').textContent = label;
  $('storyTitle').textContent = title;
  $('storyText').textContent = body;
  $('storyButtons').replaceChildren(...choices.map(([name, action], i) => {
    const button = document.createElement('button');
    button.textContent = name;
    button.onclick = action;
    if (i === 0) button.className = 'primary';
    return button;
  }));
  updateVisibility();
  $('storyButtons').firstElementChild.focus();
}

function prologue(index = 0) {
  const lead = LEADS[index];
  const next = index === 3 ? ['Follow the signal to Vice', startRun] : ['Next perspective', () => prologue(index + 1)];
  storyScreen('Act I · The same desert', lead.name, lead.desert, [next, ['Skip to Vice', startRun]]);
}

function randomRunSeed() {
  const value = new Uint32Array(1);
  crypto.getRandomValues(value);
  return value[0] || 1;
}
function randomRoomCode() {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = new Uint8Array(8); crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('');
}
function randomResumeToken() {
  const bytes = new Uint8Array(32); crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}
function ensurePeerJS() {
  if (window.Peer) return Promise.resolve(window.Peer);
  if (roomSdkPromise) return roomSdkPromise;
  roomSdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = setTimeout(() => reject(new Error('PeerJS is taking too long to load. Check your connection and try again.')), 15000);
    script.src = 'https://unpkg.com/peerjs@1.5.5/dist/peerjs.min.js';
    script.async = true;
    script.onload = () => { clearTimeout(timeout); window.Peer ? resolve(window.Peer) : reject(new Error('PeerJS did not load.')); };
    script.onerror = () => { clearTimeout(timeout); reject(new Error('Could not load PeerJS. Check your connection and try again.')); };
    document.head.append(script);
  });
  return roomSdkPromise;
}
function roomCodeFromLocation() { return new URLSearchParams(location.search).get('room')?.toUpperCase().replace(/[^A-Z0-9]/g, '') || ''; }
function persistRoomLink(code) {
  const url = new URL(location.href); url.searchParams.set('room', code);
  history.replaceState(null, '', url);
}
function roomStatus(message, connection = null) {
  $('roomStatus').textContent = message;
  if (connection) $('roomConnectionStatus').textContent = connection;
}
function renderRoomLobby() {
  if (!room) return;
  $('roomCode').textContent = room.code;
  $('roomCopyCodeBtn').textContent = 'Copy invite';
  $('roomCopyCodeBtn').disabled = false;
  const seats = room.session?.seats || room.snapshot?.seats || [];
  const count = seats.filter(seat => seat.controller === 'human' && seat.connected).length;
  $('roomPlayersLabel').textContent = !seats.length && room.role === 'guest'
    ? 'Players · waiting for host' : 'Players · ' + count + '/4';
  for (let index = 0; index < 4; index++) {
    const seat = seats[index];
    const n = index + 1;
    if (!seat) {
      $('roomSlot' + n + 'Name').textContent = room.connectionFailed
        ? (index === 0 ? 'Host not reached' : 'Roster unavailable')
        : (index === 0 ? 'Waiting for host' : 'Waiting for room roster');
      $('roomSlot' + n + 'Role').textContent = 'No room confirmation yet';
      $('roomSlot' + n + 'State').textContent = room.connectionFailed ? 'Offline' : 'Connecting';
      $('roomSlot' + n + 'Contestant').textContent = 'Not assigned';
      $('roomSlot' + n + 'Controller').textContent = 'Pending';
      continue;
    }
    const human = seat.controller === 'human' && seat.connected;
    const assigned = seat.contestantId && (room.snapshot?.competitionState?.contestants || room.session?.competitionState?.contestants || [])
      .find(person => person.id === seat.contestantId);
    $('roomSlot' + n + 'Name').textContent = human ? (seat.isYou ? 'You' : index === 0 ? 'Host' : 'Guest ' + (index)) : 'AI contestant';
    $('roomSlot' + n + 'Role').textContent = index === 0 ? 'Room host' : human ? 'Human player' : 'AI fills open seat';
    $('roomSlot' + n + 'State').textContent = human ? 'Here' : seat.humanOwner ? 'Reconnecting' : 'AI';
    $('roomSlot' + n + 'Contestant').textContent = assigned?.lead ? assigned.lead[0].toUpperCase() + assigned.lead.slice(1) : room.snapshot?.started ? 'Assigned at start' : 'Random at start';
    $('roomSlot' + n + 'Controller').textContent = human ? 'Human' : 'AI';
  }
  $('roomLeaveBtn').textContent = room.role === 'guest' && room.connectionFailed ? 'Retry connection' : 'Leave room';
  $('roomStartBtn').disabled = room.role !== 'host' || room.snapshot?.started === true || room.session?.started === true;
  $('roomStartBtn').textContent = room.snapshot?.started || room.session?.started ? 'Match in progress' : 'Start Match';
}
function failGuestRoomConnection(sent) {
  if (!room || room.role !== 'guest' || room.snapshot || room.connectionFailed) return;
  room.connectionFailed = true;
  clearTimeout(room.connectionTimer); room.connectionTimer = null;
  room.handshakePump?.stop();
  const message = sent
    ? 'No room confirmation arrived. Check the code and that the host is still in the room, then retry.'
    : 'Could not open the room command channel. Check the code and network, then retry.';
  roomStatus(message, 'Connection timed out');
  if (!run) { mode = 'roomLobby'; updateVisibility(); }
  renderRoomLobby();
}
function armGuestRoomDeadline() {
  if (!room || room.role !== 'guest') return;
  clearTimeout(room.connectionTimer);
  room.connectionTimer = setTimeout(() => failGuestRoomConnection(Boolean(room.handshakePump?.sent)), 20000);
}
function startGuestHandshake(peerId, type, payload) {
  if (!room || room.role !== 'guest') return;
  room.handshakePump?.stop();
  room.joinSent = false; room.connectionFailed = false;
  roomStatus('Requesting the room roster…', 'Connecting');
  renderRoomLobby();
  const activeRoom = room;
  room.handshakePump = createRoomHandshakePump({
    send: envelope => {
      const sent = activeRoom.transport.sendProtocol(peerId, envelope);
      if (sent) activeRoom.joinSent = true;
      return sent;
    },
    makeEnvelope: () => room === activeRoom ? roomEnvelope(type, payload) : {},
    onTimeout: (_attempts, sent) => failGuestRoomConnection(sent),
    intervalMs: 200,
    maxAttempts: 60,
    timeoutMs: 15000
  });
  room.handshakePump.start();
}
function retryGuestRoom() {
  if (!room || room.role !== 'guest') return;
  room.handshakePump?.stop();
  room.connectionFailed = false; room.snapshot = null; room.joinSent = false; room.peerId = ''; room.reconnectAttempts = 0;
  armGuestRoomDeadline();
  room.remoteTargets = new Map(); room.ignoreClose = true;
  mode = 'roomLobby'; updateVisibility(); renderRoomLobby();
  roomStatus('Retrying the host connection…', 'Connecting');
  room.transport.close();
  room.transport.connect();
  setTimeout(() => { if (room) room.ignoreClose = false; }, 1000);
}
function roomEnvelope(type, payload = {}) {
  return { protocolVersion: ROOM_PROTOCOL_VERSION, sequence: ++room.sequence,
    commandId: 'c-' + room.sequence + '-' + randomResumeToken().slice(0, 12), type, payload,
    expectedEpoch: room.session?.phaseEpoch ?? room.snapshot?.phaseEpoch ?? 0 };
}
function emitRoomState(events = [], reliable = true) {
  if (!room || room.role !== 'host' || !room.session) return;
  room.snapshot = CubeRoomSession.snapshotFor(room.session, room.peerId);
  renderRoomLobby();
  if (room.snapshot.started) applyRoomSnapshot({ snapshot: room.snapshot, events });
  if (!reliable) return;
  for (const peerId of room.peers) {
    const snapshot = CubeRoomSession.snapshotFor(room.session, peerId);
    const privateEvents = events.filter(event => !event.audienceConnectionId || event.audienceConnectionId === peerId);
    room.transport.sendProtocol(peerId, { kind: 'snapshot', snapshot, events: privateEvents });
  }
}
function roomMovementSnapshot() {
  if (!room || room.role !== 'host' || !room.session?.started || room.session.phase !== 'preparation' || !room.session.competitionState) return;
  const positions = room.session.competitionState.contestants.map(person => ({ id: person.id, x: person.location.x, z: person.location.z,
    vehicleId: person.inventory.vehicleId || null }));
  for (const peerId of room.peers) room.transport.sendMovement(peerId, { kind: 'positions', tick: room.session.tick, positions });
}
function sendRoomIntent(payload) {
  if (!room?.snapshot?.started && !room?.session?.started) return false;
  if (payload?.action === 'steal-vehicle') room.boardOnClaim = payload.resourceId;
  const envelope = roomEnvelope('intent', payload);
  if (room.role === 'host') {
    const result = CubeRoomSession.receive(room.session, room.peerId, envelope);
    room.session = result.state; emitRoomState(result.events, false);
    if (result.events[0]?.type?.endsWith('Rejected')) { say(result.events[0].reason); return false; }
  } else if (!room.transport.sendProtocol(room.hostId, envelope)) {
    say('Room connection paused. Your command is not submitted.'); return false;
  }
  return true;
}
function processHostMessage(connectionId, message) {
  if (!room || room.role !== 'host') return;
  let result;
  if (message?.kind === 'protocol' && message.envelope) message = message.envelope;
  if (message?.type === 'snapshot') return;
  result = CubeRoomSession.receive(room.session, connectionId, message);
  room.session = result.state;
  emitRoomState(result.events, true);
  const rejected = result.events.find(event => /Rejected$/.test(event.type));
  if (rejected) room.transport.sendProtocol(connectionId, { kind: 'rejected', events: result.events });
}
function handleRoomClose(connectionId) {
  if (!room || room.role !== 'host' || !room.session) return;
  const seat = room.session.seats.find(entry => entry.connectionId === connectionId && entry.connected);
  if (!seat) return;
  room.peers.delete(connectionId);
  const result = CubeRoomSession.receive(room.session, connectionId, roomEnvelopeForSeat(seat, 'disconnect'));
  room.session = result.state; emitRoomState(result.events, true);
}
function roomEnvelopeForSeat(seat, type) {
  return { protocolVersion: ROOM_PROTOCOL_VERSION, sequence: seat.lastSequence + 1,
    commandId: 'disconnect-' + seat.seatId + '-' + room.session.tick, type, payload: {} };
}
function applyRoomSnapshot(packet) {
  if (!room || !packet?.snapshot) return;
  const previousPhase = room.appliedPhase;
  room.snapshot = packet.snapshot;
  room.lastEvents = packet.events || [];
  room.reconnectAttempts = 0;
  if (room.role === 'guest') {
    room.handshakePump?.ack();
    clearTimeout(room.connectionTimer); room.connectionTimer = null;
    const rejection = (packet.events || []).find(event => /Rejected$/.test(event.type));
    room.connectionFailed = Boolean(rejection && ['JoinRejected', 'ReconnectRejected', 'ProtocolRejected'].includes(rejection.type));
    room.joinSent = true;
    roomStatus(rejection?.reason || 'Room roster received from host.', rejection ? 'Room responded' : 'Connected');
  }
  const ownSeat = room.snapshot.seats.find(seat => seat.isYou);
  if (room.role === 'guest' && packet.events) {
    const assignment = packet.events.find(event => event.type === 'SeatAssigned' || event.type === 'SeatReconnected');
    if (assignment?.resumeToken) {
      room.resumeToken = assignment.resumeToken;
      try { sessionStorage.setItem('cube-room-resume-' + room.code, room.resumeToken); } catch {}
    }
  }
  if (!room.snapshot.started) { renderRoomLobby(); return; }
  if (!ownSeat?.contestantId) return;
  const nextState = room.snapshot.competitionState;
  if (!nextState) return;
  if (!run) {
    room.startTick = room.snapshot.tick;
    startRun(null, true, { competitionState: nextState, contestantId: ownSeat.contestantId });
    room.appliedPhase = nextState.phase;
    roomStatus('Match started. You control ' + nextState.contestants.find(person => person.id === ownSeat.contestantId)?.lead + '.', 'Connected');
    return;
  }
  const wasPhase = competitionState?.phase || previousPhase;
  competitionState = nextState;
  playerContestantId = ownSeat.contestantId;
  if (run && Number.isFinite(room.startTick)) run.time = Math.max(0, (room.snapshot.tick - room.startTick) / 10);
  const rejection = (packet.events || []).find(event => /Rejected$/.test(event.type));
  if (rejection) {
    say(rejection.reason);
    if (battle?.domain) { battle.resolving = false; battle.resolveIn = undefined; }
  }
  if (wasPhase === 'preparation' && nextState.phase === 'tournament') presentCompetitionTournament();
  else if (wasPhase === 'tournament' && nextState.phase === 'preparation') finishCompetitionMatch();
  else if (nextState.phase === 'complete' && wasPhase !== 'complete') finishCompetitionCircuit();
  else {
    if (mode === 'explore') { syncCompetitionActors(); updateHud(); }
    if (mode === 'battle') syncCompetitionBattleScene();
    renderDevPanel();
  }
  room.appliedPhase = nextState.phase;
  for (const event of packet.events || []) {
    if (event.type === 'ContestantKnockedOut' && event.contestantId === playerContestantId) say('You lost one life. Vice continues.');
    if (event.type === 'CompanionRecruited' || event.type === 'LootClaimed') say(event.name || 'Resource claimed.');
  }
  if (mode === 'battle' && packet.events?.length) applyCompetitionEventVisuals(packet.events);
  renderRoomLobby();
}
function applyRoomPositions(packet) {
  if (!room || packet?.kind !== 'positions' || !Array.isArray(packet.positions)) return;
  room.remoteTargets ||= new Map();
  for (const position of packet.positions) {
    const actorEntry = contestantActors.get(position.id);
    if (!actorEntry || !Number.isFinite(position.x) || !Number.isFinite(position.z)) continue;
    if (position.id === playerContestantId) { actorEntry.x = position.x; actorEntry.z = position.z; }
    else room.remoteTargets.set(position.id, { x: position.x, z: position.z });
    if (position.vehicleId) {
      const carEntry = vehicles.find(vehicle => vehicle.resourceId === position.vehicleId);
      if (carEntry) {
        carEntry.x = position.x; carEntry.z = position.z;
        carEntry.model.position.set(position.x, carEntry.model.position.y, position.z);
        if (position.id === playerContestantId && (room.inVehicle || room.boardOnClaim === position.vehicleId)) {
          room.inVehicle = true; room.boardOnClaim = null; player.car = carEntry;
        }
      }
    } else if (position.id === playerContestantId) player.car = null;
  }
}
function sendRoomMovement(dx, dz) {
  if (!room || (!room.snapshot?.started && !room.session?.started)) return;
  const magnitude = Math.hypot(dx, dz);
  const direction = magnitude > .002 ? { x: dx / magnitude, z: dz / magnitude } : { x: 0, z: 0 };
  const envelope = { protocolVersion: ROOM_PROTOCOL_VERSION, type: 'movement', movementSequence: ++room.movementSequence,
    payload: { direction } };
  if (room.role === 'host') {
    const result = CubeRoomSession.receive(room.session, room.peerId, envelope);
    if (result.state !== room.session) room.session = result.state;
  } else room.transport.sendMovement(room.hostId, envelope);
}
function roomHostTick() {
  if (!room || room.role !== 'host' || !room.session) return;
  const before = room.session.competitionState;
  const beforePhase = room.session.phase;
  const beforePrep = before?.preparation?.ticksRemaining;
  const result = CubeRoomSession.advance(room.session, room.peerId, room.session.tick + 1);
  if (result.events[0]?.type === 'AuthorityRejected') return;
  room.session = result.state;
  const domain = room.session.competitionState;
  const logicalUpdate = result.events.some(event => event.type !== 'ContestantMoved') || room.session.phase !== beforePhase ||
    beforePrep !== domain?.preparation?.ticksRemaining || before?.tournamentState?.round !== domain?.tournamentState?.round;
  if (logicalUpdate) emitRoomState(result.events, true);
  else emitRoomState([], false);
  roomMovementSnapshot();
}
function createOrJoinRoom(code, role) {
  if (room || roomStarting) return;
  roomStarting = true;
  ensurePeerJS().then(Peer => {
    roomStarting = false;
    code = String(code || randomRoomCode()).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (!code) throw new Error('Enter a room code.');
    const token = randomResumeToken();
    const roomPeerId = CubePeerJSTransport.roomPeerId(code);
    room = { role, code, peerId: role === 'host' ? roomPeerId : '', hostId: roomPeerId, token, resumeToken: token,
      sequence: 0, movementSequence: 0, peers: new Set(), transport: null, session: null, snapshot: null,
      movementElapsed: 0, lastMovement: { x: 0, z: 0 }, reconnecting: false, joinSent: false, appliedPhase: null, hostTimer: null };
    armGuestRoomDeadline();
    persistRoomLink(code);
    const transport = CubePeerJSTransport({ Peer, roomCode: code, role,
      onReady: id => {
        if (role === 'host') {
          room.peerId = id;
          const created = CubeRoomSession.createSession({ sessionId: code, roomCode: code, hostConnectionId: id,
            hostResumeToken: token, seed: randomRunSeed(), protocolVersion: ROOM_PROTOCOL_VERSION });
          room.session = created.state;
          room.snapshot = CubeRoomSession.snapshotFor(room.session, id);
          room.hostTimer = setInterval(roomHostTick, 100);
          mode = 'roomLobby'; updateVisibility(); renderRoomLobby();
          roomStatus('Share the invite link. Open seats will be filled by AI.', 'Room ready');
        } else {
          room.peerId = id; room.connectionFailed = false; mode = 'roomLobby'; updateVisibility(); renderRoomLobby();
          roomStatus('Requesting the room roster…', 'Connecting');
          const cached = (() => { try { return sessionStorage.getItem('cube-room-resume-' + code); } catch { return null; } })();
          room.reconnecting = Boolean(cached);
          const payload = cached ? { resumeToken: cached } : { roomCode: code, resumeToken: token };
          room.resumeToken = cached || token;
          if (!cached) { try { sessionStorage.setItem('cube-room-resume-' + code, token); } catch {} }
          startGuestHandshake(room.hostId, cached ? 'reconnect' : 'join', payload);
        }
      },
      onConnection: peerId => {
        if (!room) return;
        if (role === 'host') { room.peers.add(peerId); }
        else if (peerId === room.hostId) roomStatus('Reliable room channel open; waiting for host confirmation…', 'Connected');
      },
      onProtocol: (message, peerId) => {
        if (!room) return;
        if (role === 'host') processHostMessage(peerId, message);
        else if (peerId === room.hostId) {
          if (message?.kind === 'snapshot') applyRoomSnapshot(message);
          else if (message?.kind === 'rejected') {
            const reconnectRejected = message.events?.some(event => event.type === 'ReconnectRejected');
            if (reconnectRejected && room.resumeToken) {
              room.reconnecting = true;
              startGuestHandshake(room.hostId, 'join', { roomCode: code, resumeToken: room.resumeToken });
            } else {
              room.handshakePump?.ack();
              const joinFailure = message.events?.some(event => ['JoinRejected', 'ReconnectRejected', 'ProtocolRejected'].includes(event.type));
              room.connectionFailed = Boolean(joinFailure);
              if (battle?.domain) { battle.resolving = false; battle.resolveIn = undefined; renderBattle(); }
              roomStatus(message.events?.[0]?.reason || 'Room rejected the command.', 'Connected');
              renderRoomLobby();
            }
          }
        }
      },
      onMovement: (message, peerId) => {
        if (!room) return;
        if (role === 'host') {
          const envelope = message?.envelope || message;
          if (!envelope) return;
          const result = CubeRoomSession.receive(room.session, peerId, envelope);
          if (result.state !== room.session) room.session = result.state;
        } else if (peerId === room.hostId) applyRoomPositions(message);
      },
      onClose: peerId => {
        if (!room) return;
        if (room.ignoreClose) return;
        if (role === 'host') handleRoomClose(peerId);
        else {
          room.reconnectAttempts = (room.reconnectAttempts || 0) + 1;
          if (room.reconnectAttempts >= 3) {
            roomStatus('Host left or the network is unreachable. This room has ended.', 'Disconnected');
            mode = 'roomLobby'; updateVisibility(); renderRoomLobby(); return;
          }
          roomStatus('Room connection lost. Trying to reconnect…', 'Reconnecting');
          room.joinSent = false;
          setTimeout(() => {
            if (room?.role !== 'guest') return;
            room.reconnecting = true;
            room.ignoreClose = true;
            room.transport.close();
            room.transport.connect();
            setTimeout(() => { if (room) room.ignoreClose = false; }, 700);
          }, 800);
        }
      },
      onSignalingDisconnect: () => {
        if (room?.role === 'guest') setTimeout(() => room?.transport?.reconnect(), 500);
      },
      onError: error => {
        if (!room) return;
        const message = error?.message || 'Network connection error.';
        roomStatus(message, 'Connection issue');
        if (mode === 'menu') $('menuNote').textContent = message;
      }
    });
    room.transport = transport;
    if (role === 'host') transport.listen(); else transport.connect();
  }).catch(error => {
    roomStarting = false;
    roomSdkPromise = null;
    room = null;
    $('joinRoomStatus').textContent = error.message || 'Could not connect to the room.';
    $('menuNote').textContent = error.message || 'Could not connect to the room.';
    mode = 'menu'; updateVisibility();
  });
}
function leaveRoom() {
  if (!room) return;
  const wasHost = room.role === 'host';
  if (room.role === 'guest' && room.transport) {
    room.transport.sendProtocol(room.hostId, roomEnvelope('leave'));
  }
  clearInterval(room.hostTimer);
  room.transport?.close();
  room = null;
  if (wasHost) $('menuNote').textContent = 'Leaving ended the private room for every player.';
  competitionState = null; playerContestantId = null;
  for (const model of props) scene.remove(model);
  for (const effect of effectsInScene) removeEffect(effect);
  props = []; actors = []; vehicles = []; effectsInScene = []; resourceMarkers = [];
  contestantActors.clear(); companionActors.clear(); player = null; run = null; battle = null;
  mode = 'menu'; paused = false; updateVisibility();
}
function startRun(seed, devEnter = false, roomStart = null) {
  if (seed && typeof seed === 'object') seed = null;
  if (devMode && seed != null) $('devSeed').value = String(seed);
  for (const model of props) scene.remove(model);
  for (const effect of effectsInScene) removeEffect(effect);
  props = []; actors = []; vehicles = []; effectsInScene = []; resourceMarkers = [];
  contestantActors.clear(); companionActors.clear();
  competitionState = roomStart?.competitionState || CubeCompetition.createCircuit(seed ?? randomRunSeed()).state;
  const playerState = competitionState.contestants.find(contestant => contestant.id === roomStart?.contestantId) ||
    competitionState.contestants.find(contestant => contestant.isPlayer);
  playerContestantId = playerState.id;
  selectedLead = LEADS.findIndex(lead => lead.name.toLowerCase() === playerState.lead);
  player = actor(LEADS[selectedLead].name, 'player', selectedLead, playerState.location, playerState.hp);
  Object.assign(player, { competitorId: playerState.id, fighterId: playerState.id + ':lead', hp: playerState.hp,
    maxHp: playerState.maxHp, ammo: playerState.combat.ammo, reserve: playerState.combat.reserve,
    medkits: 0, focus: playerState.combat.focus, pulseCount: 0, car: null });
  contestantActors.set(playerState.id, player);
  taxi = car('Yellow taxi', TAXI_START, 0, '#ffd14c', 'sedan');
  taxi.resourceId = 'vehicle:taxi';
  taxi.model.add(taxiSign());
  patrol = car('Vice Patrol', { x: -3.9, z: -19 }, Math.PI, '#e8e7fc', 'police');
  const coupe = car('Parked coupe', { x: 31, z: 5.5 }, -Math.PI / 2, '#89e9f8', 'sport');
  coupe.resourceId = 'vehicle:coupe';
  const sedan = car('Parked sedan', { x: 52, z: -15 }, 0, '#ee73b9', 'sedan');
  sedan.resourceId = 'vehicle:sedan';
  friend = null;
  const local = actor('Mara, the corner vendor', 'civilian', 2, { x: -6.2, z: 36 }, 40);
  local.vendor = true;
  actor('Taxi driver', 'civilian', 4, { x: 4.9, z: 38 }, 40);
  actor('A local', 'civilian', 0, { x: 35, z: -6.8 }, 40);
  for (const contestant of competitionState.contestants.filter(entry => entry.id !== playerState.id)) {
    const outfit = LEADS.findIndex(lead => lead.name.toLowerCase() === contestant.lead);
    const rival = actor(LEADS[outfit].name, 'rival', outfit, contestant.location, contestant.hp,
      LEADS[outfit].type, ['Gun', 'Pulse', 'Void', 'Impact'][outfit]);
    Object.assign(rival, { competitorId: contestant.id, fighterId: contestant.id + ':lead' });
    contestantActors.set(contestant.id, rival);
  }
  createResourceMarkers();
  worldProp(part(BOX, '#66516e', 0, 0, 0, 2.5, 1.12, 1.1), 7, 3).position.y = .56;
  worldProp(part(BOX, '#66516e', 0, 0, 0, 1.1, 1.12, 2.5), 52.5, 2).position.y = .56;
  run = { stage: 'preparation', time: 0, radius: 110, wanted: playerState.inventory.wanted, elims: 0, ally: null, assist: 0,
    cooldown: 0, radio: 'Vice is open. Recruit a crew, claim gear, and watch the other three contestants contest the same district.',
    tournament: 0, lives: playerState.lives, party: playerState.companions, gear: { attack: 0, defense: 0, support: 0, power: 0, maxHp: 0, items: [] },
    prepElapsed: 0, lastTournamentSummary: '' };
  battle = null; paused = false; camYaw = 0; camPitch = -.2; needsCamera = true;
  toastTime = 0; prepFraction = 0;
  syncCompetitionActors();
  Sfx.init(); Sfx.setVolume(volume);
  renderDevPanel();
  if (devEnter) explore();
  else storyScreen('Henry the Goblin’s circuit', player.name + ' drew the lead',
    'Four contestants share Vice and its limited recruits, gear, shops, training, cars, and five lives. Explore for one minute, then fight a squad tournament. The circuit repeats three times; surviving contestants carry their people and health forward.',
    [['Drop into Vice', explore]]);
}

function outfitForId(id) {
  let value = 0;
  for (const character of String(id)) value = (value * 31 + character.charCodeAt(0)) >>> 0;
  return value % 4;
}
function createResourceMarkers() {
  const colors = { companion: '#ff70bd', loot: '#ffd181', vehicle: '#69eaff', shop: '#f6c85f',
    training: '#c398ff', clinic: '#8ee6a5', hostile: '#ff7b67' };
  resourceMarkers = competitionState.resources.map(resource => {
    const group = new T.Group();
    const color = colors[resource.type] || '#69eaff';
    const stone = new T.Mesh(new T.OctahedronGeometry(resource.type === 'companion' ? .65 : .48, 0), gmat(color));
    stone.position.y = 1.25;
    group.add(stone);
    const outline = new T.LineSegments(new T.EdgesGeometry(stone.geometry), new T.LineBasicMaterial({ color: '#fff4ff', transparent: true, opacity: .8 }));
    outline.position.copy(stone.position);
    group.add(outline);
    const ring = new T.Mesh(new T.RingGeometry(.78, .9, 24), gmat(color));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = .1;
    group.add(ring);
    worldProp(group, resource.location.x, resource.location.z);
    return { resourceId: resource.id, model: group, stone, ring };
  });
  updateResourceMarkers();
}
function updateResourceMarkers() {
  if (!competitionState) return;
  for (const marker of resourceMarkers) {
    const resource = competitionState.resources.find(entry => entry.id === marker.resourceId);
    if (!resource) continue;
    const exhausted = resource.type === 'companion' || resource.type === 'loot' ? Boolean(resource.claimedBy)
      : resource.type === 'vehicle' ? Boolean(resource.stolenBy)
        : resource.type === 'shop' ? resource.stock.every(item => item.remaining <= 0)
          : false;
    marker.model.visible = !exhausted;
    if (!marker.model.visible) continue;
    marker.stone.rotation.y = reducedMotion ? 0 : clock * .42;
    marker.stone.position.y = 1.15 + (reducedMotion ? 0 : Math.sin(clock * 1.7 + resource.location.x) * .13);
  }
}
function syncRunFromCompetition() {
  if (!competitionState || !run) return;
  const contestant = competitionState.contestants.find(entry => entry.id === playerContestantId);
  if (!contestant) return;
  run.tournament = competitionState.tournament;
  run.lives = contestant.lives;
  run.wanted = contestant.inventory.wanted;
  run.party = contestant.companions;
  run.gear = { attack: 0, defense: 0, support: 0, power: 0, maxHp: 0,
    items: Object.values(contestant.equipment).filter(Boolean).map(item => item.name) };
  for (const item of Object.values(contestant.equipment).filter(Boolean)) {
    for (const stat of ['attack', 'defense', 'support', 'power', 'maxHp']) run.gear[stat] += item[stat] || 0;
  }
  player.hp = contestant.hp;
  player.maxHp = contestant.maxHp;
  player.ammo = contestant.combat.ammo;
  player.reserve = contestant.combat.reserve;
  player.focus = contestant.combat.focus;
  player.medkits = contestant.inventory.items.filter(item => item.heal > 0).length;
}
function syncCompetitionActors({ battlePositions = false } = {}) {
  if (!competitionState || !player) return;
  syncRunFromCompetition();
  for (const contestant of competitionState.contestants) {
    let lead = contestantActors.get(contestant.id);
    if (!lead) {
      const outfit = LEADS.findIndex(entry => entry.name.toLowerCase() === contestant.lead);
      lead = actor(LEADS[outfit].name, contestant.id === playerContestantId ? 'player' : 'rival', outfit, contestant.location, contestant.hp);
      Object.assign(lead, { competitorId: contestant.id, fighterId: contestant.id + ':lead' });
      contestantActors.set(contestant.id, lead);
    }
    lead.hp = contestant.hp;
    lead.maxHp = contestant.maxHp;
    lead.model.visible = contestant.status === 'active' && contestant.lives > 0;
    if (!battlePositions && mode !== 'battle' && !room) {
      lead.x = contestant.location.x; lead.z = contestant.location.z;
    }
    const offsets = [[-.7, .25], [.7, .25], [0, 1.05]];
    contestant.companions.forEach((member, index) => {
      let companion = companionActors.get(contestant.id + ':' + member.id);
      if (!companion) {
        companion = actor(member.name, 'companion', outfitForId(member.id), { x: lead.x, z: lead.z }, member.hp, member.type, member.type === 'Impact' ? 'Void' : 'Impact');
        Object.assign(companion, { competitorId: contestant.id, fighterId: contestant.id + ':' + member.id, companionId: member.id });
        companionActors.set(contestant.id + ':' + member.id, companion);
      }
      companion.hp = member.hp; companion.maxHp = member.maxHp;
      companion.model.visible = lead.model.visible && member.hp > 0;
      const [dx, dz] = offsets[index] || [0, 0];
      if (!battlePositions && mode !== 'battle') { companion.x = lead.x + dx; companion.z = lead.z + dz; }
    });
  }
  for (const [key, companion] of companionActors) {
    const [ownerId, companionId] = key.split(':');
    if (!competitionState.contestants.find(person => person.id === ownerId)?.companions.some(member => member.id === companionId)) companion.model.visible = false;
  }
  updateResourceMarkers();
}

const OBJECTIVES = {
  preparation: ['VICE · PREPARATION', 'Build your squad before the clock runs out'],
  tournament: ['Henry the Goblin’s circuit', 'Win the remaining-health match']
};
function resourceAvailable(resource) {
  if (resource.type === 'companion' || resource.type === 'loot') return !resource.claimedBy;
  if (resource.type === 'vehicle') return !resource.stolenBy || resource.stolenBy === playerContestantId;
  if (resource.type === 'shop') return resource.stock.some(item => item.remaining > 0);
  if (resource.type === 'clinic') return !resource.restedBy.includes(playerContestantId + ':' + competitionState.tournament);
  if (resource.type === 'training') return !resource.trainedBy.includes(playerContestantId + ':' + competitionState.tournament);
  if (resource.type === 'hostile') return resource.cooldownUntil <= competitionState.tick && !(resource.engagedBy || []).includes(playerContestantId + ':' + competitionState.tournament);
  return false;
}
function nearestResource(maxDistance = Infinity) {
  return competitionState?.resources.filter(resourceAvailable)
    .map(resource => ({ resource, distance: gap(player, resource.location) }))
    .filter(entry => entry.distance <= maxDistance)
    .sort((a, b) => a.distance - b.distance || a.resource.id.localeCompare(b.resource.id))[0]?.resource || null;
}
function objectivePoint() {
  if (run.stage === 'preparation') return nearestResource()?.location || ENGINE;
  return ENGINE;
}
function explore() {
  mode = 'explore';
  clearInput();
  updateVisibility();
  updateHud();
  syncAudio();
}
function renderDevPanel() {
  if (!devMode || !competitionState || !playerContestantId) return;
  setVisible('devPanel', !devPanelHidden);
  setVisible('devRestore', devPanelHidden);
  const contestant = competitionState.contestants.find(entry => entry.id === playerContestantId);
  $('devPhase').textContent = competitionState.phase.toUpperCase();
  $('devState').textContent = JSON.stringify({ seed: competitionState.seed, tick: competitionState.tick,
    phase: competitionState.phase, tournament: competitionState.tournament,
    preparationTicks: competitionState.preparation?.ticksRemaining,
    player: contestant?.id, lives: contestant?.lives,
    contestants: competitionState.contestants.map(entry => ({ lead: entry.lead, hp: entry.hp, lives: entry.lives, companions: entry.companions.map(member => member.id), items: entry.inventory.items.map(item => item.id) }))
  }, null, 1);
  if (window.__CUBE_DEV__) window.__CUBE_DEV__.state = JSON.parse(JSON.stringify(competitionState));
}
function devAdvanceTime(ticks = 60) {
  if (competitionState?.phase !== 'preparation') return;
  const count = Math.max(1, Math.floor(ticks));
  const result = CubeCompetitionAI.advancePreparation(competitionState, count, CubeCompetition);
  competitionState = result.state;
  run.time += count;
  prepFraction = 0;
  syncCompetitionActors();
  if (competitionState.preparation.ticksRemaining === 0) beginCompetitionTournament();
  else updateHud();
  renderDevPanel();
}
function devInteractNearest() {
  if (competitionState?.phase !== 'preparation') return;
  const resource = nearestResource();
  if (!resource) return;
  const contestant = competitionState.contestants.find(entry => entry.id === playerContestantId);
  const speed = contestant.inventory.vehicleId ? competitionState.rules.vehicleSpeed : competitionState.rules.walkSpeed;
  const elapsed = gap(contestant.location, resource.location) / speed + .1;
  const travel = CubeCompetition.moveContestant(competitionState, playerContestantId, resource.location, elapsed);
  if (travel.events[0]?.type === 'ActionRejected') { say(travel.events[0].reason); return; }
  competitionState = travel.state;
  player.x = resource.location.x; player.z = resource.location.z;
  syncCompetitionActors();
  interactResource(resource);
}
function devResolveRound() {
  if (battle?.domain && battle.resolving) battle.resolving = false;
  resolveCompetitionRound();
  renderDevPanel();
  return { phase: competitionState?.phase, tournament: competitionState?.tournament,
    round: competitionState?.tournamentState?.round, championId: competitionState?.championId };
}
if (devMode) {
  window.__CUBE_DEV__ = {
    getState: () => JSON.parse(JSON.stringify(competitionState)),
    start: seed => startRun(seed, true),
    advanceTime: devAdvanceTime,
    resolveRound: devResolveRound,
    interactNearest: devInteractNearest,
    get playerId() { return playerContestantId; }
  };
}
function updateVisibility() {
  const playable = mode === 'explore' || mode === 'battle';
  document.body.classList.toggle('touch', useTouch);
  document.body.classList.toggle('combat', mode === 'battle' && !paused);
  setVisible('menu', mode === 'menu');
  setVisible('roomLobby', mode === 'roomLobby');
  setVisible('story', mode === 'story');
  setVisible('prep', mode === 'prep');
  setVisible('hud', playable && !paused);
  setVisible('battle', mode === 'battle' && !paused);
  setVisible('pause', paused);
  setVisible('results', mode === 'results');
  setVisible('touch', useTouch && mode === 'explore' && !paused);
  setVisible('devPanel', devMode && !devPanelHidden);
  setVisible('devRestore', devMode && devPanelHidden);
  setVisible('brakeTouch', Boolean(player?.car));
  setVisible('sprintTouch', !player?.car);
  $('touchToggle').setAttribute('aria-pressed', useTouch);
  $('controlsHelp').textContent = useTouch
    ? 'Move with the left stick. Drag the street to look. Follow the gold marker and tap prompts.'
    : 'WASD to move and drive · mouse (click street) or arrow keys to look · E interact · F vehicles · Shift sprint · Space brake · Esc pause';
  $('pauseHelp').textContent = useTouch ? 'Drag the street to look. Use the left stick to walk, steer, or reverse.' : 'Click the street to use mouse look. Arrow keys also turn the camera.';
}
function syncAudio() {
  const driving = mode === 'explore' && !paused && player?.car;
  Sfx.radio(Boolean(driving && radio));
  Sfx.engine(Boolean(driving), driving ? player.car.speed : 0);
  Sfx.storm(!paused && (mode === 'explore' || mode === 'battle') && run && gap(player, ENGINE) > run.radius ? .75 : 0);
}
function say(text) {
  $('toast').textContent = text;
  toastTime = 3.2;
  setVisible('toast', true);
}
function stopCar() {
  const c = player.car;
  if (!c) return;
  c.speed = 0;
  const direction = forward(c.yaw);
  const side = { x: -direction.z, z: direction.x };
  const exits = [2, -2].map(d => capPoint({ x: c.x + side.x * d, z: c.z + side.z * d }));
  const exit = exits.find(p => !hitsSolid(p.x, p.z, 0, player.r)) || c;
  if (!room) {
    const travel = CubeCompetition.moveContestant(competitionState, playerContestantId, exit, 1);
    if (travel.events.some(event => event.type === 'ContestantMoved')) competitionState = travel.state;
  }
  if (room) room.inVehicle = false;
  Object.assign(player, { x: exit.x, z: exit.z, car: null, yaw: c.yaw });
  camYaw = c.yaw;
  syncAudio();
}
function eligibleCar() {
  return vehicles.find(c => c !== patrol && gap(player, c) < 3.8 &&
    (!c.resourceId || !competitionState.resources.find(resource => resource.id === c.resourceId)?.stolenBy ||
      competitionState.resources.find(resource => resource.id === c.resourceId)?.stolenBy === playerContestantId));
}
function boardVehicle(vehicle) {
  if (!room) {
    const travel = CubeCompetition.moveContestant(competitionState, playerContestantId, { x: vehicle.x, z: vehicle.z }, 1);
    if (travel.events.some(event => event.type === 'ActionRejected')) { say(travel.events[0].reason); return false; }
    competitionState = travel.state;
  }
  vehicle.stolen = true;
  if (room) room.inVehicle = true;
  player.car = vehicle;
  player.x = vehicle.x; player.z = vehicle.z;
  camYaw = vehicle.yaw;
  syncCompetitionActors();
  return true;
}
function useVehicle() {
  if (mode !== 'explore' || paused) return;
  if (player.car) {
    stopCar();
    updateVisibility(); updateHud();
    return;
  }
  const c = eligibleCar();
  if (!c) { say('Get closer to a parked car.'); return; }
  const resource = competitionState.resources.find(entry => entry.id === c.resourceId);
  if (resource && !resource.stolenBy) {
    applyPlayerPreparationAction({ action: 'steal-vehicle', resourceId: resource.id });
    if (competitionState.contestants.find(entry => entry.id === playerContestantId).inventory.vehicleId === resource.id) {
      boardVehicle(c);
    }
    return;
  }
  if (resource?.stolenBy !== playerContestantId) { say('Another contestant already claimed that car.'); return; }
  boardVehicle(c);
  say(c.name + ' is your ride.');
  updateVisibility(); updateHud(); syncAudio();
}

function drive(c, dt, throttle, steer) {
  c.speed += throttle * dt * (throttle > 0 ? 15 : 10);
  if (Math.abs(throttle) < .1) c.speed = damp(c.speed, 0, 2, dt);
  if (brake || keys.has('Space')) c.speed = damp(c.speed, 0, 9, dt);
  c.speed = clamp(c.speed, -8, 22);
  c.yaw += steer * Math.sign(c.speed) * clamp(Math.abs(c.speed) / 5, 0, 1) * dt * 1.65;
  const f = forward(c.yaw), dest = capPoint({ x: c.x + f.x * c.speed * dt, z: c.z + f.z * c.speed * dt });
  const blocked = [-1.6, 0, 1.6].some(d => hitsSolid(dest.x + f.x * d, dest.z + f.z * d, 0, 1.02, 1.5));
  const otherCar = vehicles.some(o => o !== c && gap(dest, o) < 3 && gap(dest, o) < gap(c, o));
  if (blocked || otherCar) c.speed *= -.22;
  else { c.x = dest.x; c.z = dest.z; }
  c.model.position.set(c.x, .06, c.z);
  c.model.rotation.y = c.yaw;
  c.spin += c.speed * dt / .37;
  for (const w of c.model.userData.wheels) w.rotation.x = -c.spin;
  player.x = c.x; player.z = c.z;
  camYaw += wrapA(c.yaw - camYaw) * Math.min(1, dt * 6);
  Sfx.engine(true, c.speed);
}
function walk(a, dx, dz, speed, dt) {
  const length = hyp(dx, dz);
  a.speed = speed * Math.min(1, length);
  if (length < .05) return;
  a.yaw = yawTo(dx, dz);
  moveBody(a, dx / length * a.speed * dt, dz / length * a.speed * dt);
}
function animateActor(a, dt) {
  if (a === player) a.model.visible = !a.car;
  if (!a.model.visible) return;
  a.y = groundAt(a.x, a.z, .8, a.r);
  a.model.position.set(a.x, a.y, a.z);
  a.model.rotation.set(a.hp <= 0 ? 1.5 : 0, a.yaw, 0);
  a.stride += a.speed * dt * 1.7;
  const amp = clamp(a.speed / 5, 0, 1);
  a.model.userData.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(a.stride + i * Math.PI) * amp * .72; });
  a.model.userData.arms.forEach((arm, i) => {
    arm.rotation.x = a.windup > 0 && i === 1 ? 1.4 : -Math.sin(a.stride + i * Math.PI) * amp * .45;
  });
  a.windup = Math.max(0, a.windup - dt);
}

function advanceStorm(dt) {
  if (!room) run.time += dt;
  run.cooldown = Math.max(0, run.cooldown - dt);
  run.radius = lerp(110, 16, clamp((run.time - 32) / 175, 0, 1));
  for (const a of actors) {
    if (!a.route || a.hp <= 0 || battle?.enemies.includes(a)) continue;
    if (run.stage === 'taxi' || run.stage === 'drive') continue;
    const [x, z] = a.route[a.routeIndex];
    if (hyp(a.x - x, a.z - z) < 2 && a.routeIndex < a.route.length - 1) a.routeIndex++;
    walk(a, (x - a.x) / 4, (z - a.z) / 4, 1.1, dt);
    if (gap(a, ENGINE) > run.radius) a.hp = Math.max(0, a.hp - dt * 2.6);
  }
  if (run.time >= run.nextSkirmish) {
    run.nextSkirmish += 33;
    const roaming = actors.filter(a => a.route && a.hp > 0 && !battle?.enemies.includes(a));
    if (roaming.length > 1) {
      const [a, b] = roaming;
      a.hp = Math.max(0, a.hp - 18);
      b.hp = Math.max(0, b.hp - 10);
      run.radio = 'Brendan: ' + a.name + (a.hp > 0 ? ' and ' + b.name + ' traded blows near the storm.' : ' has fallen out of the race.');
    }
  }
  if (gap(player, ENGINE) <= run.radius) return 0;
  const harm = Math.min(player.hp, (run.time > 150 ? 6 : 3) * dt);
  player.hp -= harm;
  return harm;
}

function interaction() {
  if (!run || run.stage !== 'preparation' || player.car) return null;
  const resource = nearestResource(competitionState.rules.interactionRange);
  if (!resource) return null;
  const action = () => interactResource(resource);
  if (resource.type === 'companion') return { label: 'Recruit ' + resource.name, act: action };
  if (resource.type === 'loot') return { label: 'Claim ' + resource.name, act: action };
  if (resource.type === 'shop') return { label: 'Shop with Mara', act: action };
  if (resource.type === 'training') return { label: 'Train at the Frisco Dojo', act: action };
  if (resource.type === 'clinic') return { label: 'Rest at Vice Urgent Care', act: action };
  if (resource.type === 'vehicle') return { label: resource.stolenBy === playerContestantId ? 'Enter your ' + resource.name : 'Steal ' + resource.name, act: () => resource.stolenBy === playerContestantId ? useVehicle() : action() };
  if (resource.type === 'hostile') return { label: 'Challenge ' + resource.name, act: action };
  return null;
}
function interact() {
  if (mode === 'explore' && !paused) interaction()?.act();
}
function applyPlayerPreparationAction(choice) {
  if (competitionState.phase !== 'preparation') return;
  if (room) {
    if (!sendRoomIntent(choice)) return;
    say('Preparation action submitted.');
    return;
  }
  const result = CubeCompetition.applyPreparation(competitionState, { contestantId: playerContestantId, ...choice });
  competitionState = result.state;
  const event = result.events[0];
  if (event?.type === 'ActionRejected') { say(event.reason); return; }
  syncCompetitionActors();
  updateHud();
  if (event?.type === 'VehicleStolen') { Sfx.siren(); say('Police alerted. Keep moving.'); }
  else if (event?.type === 'CompanionRecruited') say('Recruited ' + competitionState.contestants.find(person => person.id === playerContestantId).companions.at(-1).name + '.');
  else if (event?.type === 'LootClaimed') say('Claimed ' + competitionState.resources.find(resource => resource.id === event.resourceId).name + '.');
  else if (event?.type === 'ItemPurchased') say('Bought a field item for $' + event.cost + '.');
  else if (event?.type === 'TrainingCompleted') say('Training complete. Lead is now Lv.' + event.level + '.');
  else if (event?.type === 'SquadRecovered') say('The clinic treated your squad.');
  else if (event?.type === 'EncounterWon') say('Street encounter won. +$' + event.reward + '.');
  else if (event?.type === 'EncounterLost') say('The encounter cost HP, ammo, and cash.');
  renderDevPanel();
}
function interactResource(resource) {
  if (resource.type === 'companion' || resource.type === 'loot') {
    applyPlayerPreparationAction({ action: 'claim', resourceId: resource.id });
  } else if (resource.type === 'vehicle') {
    if (resource.stolenBy === playerContestantId) { useVehicle(); return; }
    applyPlayerPreparationAction({ action: 'steal-vehicle', resourceId: resource.id });
    if (competitionState.contestants.find(entry => entry.id === playerContestantId).inventory.vehicleId === resource.id) {
      const vehicle = vehicles.find(entry => entry.resourceId === resource.id);
      boardVehicle(vehicle);
    }
  } else if (resource.type === 'training') {
    applyPlayerPreparationAction({ action: 'train', resourceId: resource.id, targetId: 'lead' });
  } else if (resource.type === 'clinic') {
    applyPlayerPreparationAction({ action: 'rest', resourceId: resource.id });
  } else if (resource.type === 'hostile') {
    applyPlayerPreparationAction({ action: 'engage', resourceId: resource.id });
  } else if (resource.type === 'shop') {
    const contestant = competitionState.contestants.find(entry => entry.id === playerContestantId);
    const fieldKit = resource.stock.find(item => item.itemId === 'field-kit' && item.remaining > 0);
    const ammoBox = resource.stock.find(item => item.itemId === 'ammo-box' && item.remaining > 0);
    const itemId = contestant.hp / contestant.maxHp < .72 && fieldKit && contestant.inventory.currency >= fieldKit.cost
      ? 'field-kit' : 'ammo-box';
    applyPlayerPreparationAction({ action: 'buy', resourceId: resource.id, itemId });
  }
}
function advancePreparationClock(dt) {
  if (room) return;
  prepFraction += dt;
  while (prepFraction >= 1 && competitionState.phase === 'preparation') {
    prepFraction -= 1;
    const result = CubeCompetitionAI.advancePreparation(competitionState, 1, CubeCompetition);
    competitionState = result.state;
    run.time++;
    if (result.events.some(event => event.type === 'PoliceEncounter')) say('Vice Patrol caught a rival on the stolen ride.');
    syncCompetitionActors();
    if (competitionState.preparation.ticksRemaining === 0) {
      beginCompetitionTournament();
      return;
    }
  }
}

function beginCompetitionTournament() {
  if (competitionState.phase !== 'preparation') return;
  const started = CubeCompetition.beginTournament(competitionState);
  competitionState = started.state;
  if (competitionState.phase === 'complete') { finishCompetitionCircuit(); return; }
  presentCompetitionTournament();
}
function presentCompetitionTournament() {
  if (competitionState?.phase !== 'tournament') return;
  run.stage = 'tournament';
  run.radio = 'One lead command per squad. Companions act automatically. Lowest remaining squad health is the target; the last squad standing wins.';
  const positions = competitionState.tournamentState.positions;
  const opponents = competitionState.tournamentState.squads.filter(squad => squad.contestantId !== playerContestantId)
    .map(squad => contestantActors.get(squad.contestantId)).filter(Boolean);
  const firstPosition = competitionState.tournamentState.squads.find(squad => squad.contestantId === playerContestantId)?.positionId;
  const startIndex = Math.max(0, positions.findIndex(position => position.id === firstPosition));
  beginBattle('Henry’s Goblet · Tournament ' + competitionState.tournament, opponents, positions, () => {},
    'Four persistent squads enter. Every command advances one shared round.', false, true);
  battle.domain = true;
  battle.place = startIndex;
  battle.positions = positions;
  battle.round = 1;
  syncCompetitionBattleScene();
  const playerActive = battle.playerActive;
  if (!playerActive) scheduleCompetitionSpectatorRound();
  if (devMode) renderDevPanel();
}

function syncCompetitionBattleScene() {
  if (!battle?.tournament || !competitionState?.tournamentState) return;
  syncRunFromCompetition();
  const tournament = competitionState.tournamentState;
  const activeIds = new Set(tournament.squads.map(squad => squad.contestantId));
  for (const companion of companionActors.values()) companion.model.visible = false;
  for (const contestant of competitionState.contestants) {
    const lead = contestantActors.get(contestant.id);
    if (lead) lead.model.visible = activeIds.has(contestant.id);
  }
  for (const actorEntry of actors) {
    if (actorEntry.kind === 'civilian' || actorEntry === patrol) actorEntry.model.visible = false;
  }
  for (const squad of tournament.squads) {
    const position = tournament.positions.find(entry => entry.id === squad.positionId) || tournament.positions[0];
    const lead = contestantActors.get(squad.contestantId);
    if (!lead) continue;
    const contestant = competitionState.contestants.find(entry => entry.id === squad.contestantId);
    const fighter = squad.fighters.find(entry => entry.isLead);
    lead.x = position.x; lead.z = position.z; lead.hp = fighter.hp; lead.maxHp = fighter.maxHp;
    lead.weakness = fighter.weakness; lead.known = Boolean(fighter.known);
    lead.model.visible = contestant.status === 'active' || squad.status === 'eliminated';
    const offsets = [[-.72, .22], [.72, .22], [0, 1.08]];
    squad.fighters.filter(entry => !entry.isLead).forEach((member, index) => {
      let companion = companionActors.get(squad.contestantId + ':' + member.characterId);
      if (!companion) {
        companion = actor(member.name, 'companion', outfitForId(member.characterId), { x: lead.x, z: lead.z }, member.hp, member.type, member.weakness);
        Object.assign(companion, { competitorId: squad.contestantId, fighterId: member.id, companionId: member.characterId });
        companionActors.set(squad.contestantId + ':' + member.characterId, companion);
      }
      companion.x = position.x + offsets[index][0]; companion.z = position.z + offsets[index][1];
      companion.hp = member.hp; companion.maxHp = member.maxHp; companion.weakness = member.weakness;
      companion.model.visible = member.hp > 0 || squad.status === 'eliminated';
    });
    const equipment = Object.values(contestant.equipment).filter(Boolean);
    lead.party = contestant.companions;
    lead.gear = {
      attack: equipment.reduce((sum, item) => sum + (item.attack || 0), 0) + (contestant.progression.attackBonus || 0),
      defense: equipment.reduce((sum, item) => sum + (item.defense || 0), 0),
      support: equipment.reduce((sum, item) => sum + (item.support || 0), 0)
    };
  }
  battle.enemies = tournament.squads.filter(squad => squad.contestantId !== playerContestantId)
    .map(squad => contestantActors.get(squad.contestantId)).filter(Boolean);
  battle.target = battle.enemies.includes(battle.target) && battle.target.hp > 0 ? battle.target : liveTargets()[0];
  const playerSquad = tournament.squads.find(squad => squad.contestantId === playerContestantId);
  battle.playerActive = playerSquad?.status === 'active';
  battle.spectating = !battle.playerActive;
  battle.round = tournament.round;
  if (playerSquad) {
    const position = tournament.positions.find(entry => entry.id === playerSquad.positionId);
    battle.place = Math.max(0, tournament.positions.indexOf(position));
  }
  if (room) {
    for (const squad of tournament.squads) {
      if (squad.contestantId === playerContestantId) continue;
      const rival = contestantActors.get(squad.contestantId);
      if (rival) { rival.intentType = 'Waiting'; rival.intentDamage = 0; rival.target = null; }
    }
    if (battle && room.lastRound !== tournament.round) {
      battle.resolving = false; battle.resolveIn = undefined; battle.actions = 1; battle.moved = false;
      room.lastRound = tournament.round;
      const resolved = room.lastEvents?.filter(event => event.type === 'DamageDealt' || event.type === 'ContestantKnockedOut') || [];
      battle.log = resolved.slice(0, 4).map(event => event.type === 'DamageDealt'
        ? event.targetContestantId.toUpperCase() + ' −' + event.amount + (event.weakness ? ' · WEAKNESS' : '')
        : event.contestantId.toUpperCase() + ' LOST A LIFE').join('  ·  ') || 'Round resolved.';
    }
  } else {
    const aiActions = CubeCompetitionAI.planTournamentActions(competitionState, [playerContestantId]);
    for (const squad of tournament.squads) {
      if (squad.contestantId === playerContestantId) continue;
      const rival = contestantActors.get(squad.contestantId);
      const intent = aiActions[squad.contestantId];
      if (!rival || !intent) continue;
      const contestant = competitionState.contestants.find(entry => entry.id === squad.contestantId);
      const leadFighter = squad.fighters.find(entry => entry.isLead);
      const powerBonus = Object.values(contestant?.equipment || {}).filter(Boolean)
        .reduce((sum, item) => sum + (item.power || 0), 0);
      rival.intentType = intent.type === 'guard' ? 'Guard' : intent.type === 'skill' ? leadFighter?.skill?.type || 'Impact'
        : intent.type === 'shoot' ? 'Gun' : intent.attackType || 'Impact';
      rival.intentDamage = intent.type === 'skill' ? (leadFighter?.skill?.power || 0) + (leadFighter?.attackBonus || 0) + powerBonus
        : intent.type === 'shoot' ? 18 + (leadFighter?.attackBonus || 0)
          : intent.type === 'strike' ? 20 + (leadFighter?.attackBonus || 0) : 0;
      const targetSquad = tournament.squads.find(entry => entry.contestantId === intent.targetId);
      rival.target = targetSquad ? contestantActors.get(targetSquad.contestantId) : rival;
      squad.intents = { ...intent };
    }
  }
  if (battle.target && battle.playerActive) {
    battle.cameraFocusActor = player;
    battle.cameraTargetActor = battle.target;
    battle.cameraState = 'command';
  } else {
    battle.cameraFocusActor = liveTargets()[0] || player;
    battle.cameraTargetActor = battle.cameraFocusActor?.target || battle.cameraFocusActor;
    battle.cameraState = 'enemy';
  }
  updateResourceMarkers();
  renderBattle();
  updateHud();
}

function applyCompetitionEventVisuals(events) {
  for (const event of events) {
    if (event.type === 'DamageDealt') {
      const target = [...contestantActors.values(), ...companionActors.values()].find(entry => entry.fighterId === event.fighterId);
      const source = contestantActors.get(event.contestantId);
      if (target) showDamage(target, event.amount, target === player);
      if (source && target) attackFx(source, target, event.attackType === 'Gun' ? '#ffd181' : '#c398ff', event.attackType === 'Gun');
      if (event.weakness) { showBattleBanner('WEAKNESS!'); Sfx.hit(true); }
    } else if (event.type === 'CompanionHealed' || event.type === 'SquadHealed') {
      const target = [...contestantActors.values(), ...companionActors.values()].find(entry => entry.fighterId === event.targetId || entry.fighterId === event.fighterId);
      if (target) showDamage(target, -event.amount);
    } else if (event.type === 'FighterKnockedOut' || event.type === 'ContestantKnockedOut') {
      Sfx.elim();
      if (event.type === 'ContestantKnockedOut') showBattleBanner('SQUAD KNOCKED OUT · ' + event.livesRemaining + ' LIVES');
    } else if (event.type === 'CubePowerActivated') showBattleBanner('CUBE POWER');
  }
}

function resolveCompetitionRound(playerAction = null) {
  if (!battle?.domain || competitionState.phase !== 'tournament' || battle.resolving) return;
  if (room) {
    if (!playerAction) return;
    battle.resolving = true;
    battle.log = 'Command submitted · waiting for every squad';
    renderBattle();
    if (!sendRoomIntent(playerAction)) { battle.resolving = false; renderBattle(); }
    return;
  }
  const excluded = playerAction ? [playerContestantId] : [];
  const actions = CubeCompetitionAI.planTournamentActions(competitionState, excluded);
  if (playerAction) actions[playerContestantId] = playerAction;
  const result = CubeCompetition.resolveTournament(competitionState, actions);
  if (result.events[0]?.type === 'ActionRejected') {
    say(result.events[0].reason);
    battle.resolving = false;
    renderBattle();
    return;
  }
  competitionState = result.state;
  applyCompetitionEventVisuals(result.events);
  syncCompetitionBattleScene();
  if (competitionState.phase === 'preparation') { finishCompetitionMatch(); return; }
  if (competitionState.phase === 'complete') { finishCompetitionCircuit(); return; }
  const summary = result.events.filter(event => ['DamageDealt', 'WeaknessRevealed', 'ContestantKnockedOut', 'SquadGuarded', 'CompanionHealed'].includes(event.type));
  battle.log = summary.slice(0, 4).map(event => {
    if (event.type === 'DamageDealt') return event.targetContestantId.toUpperCase() + ' −' + event.amount + (event.weakness ? ' · WEAKNESS' : '');
    if (event.type === 'WeaknessRevealed') return event.targetContestantId.toUpperCase() + ' WEAK TO ' + event.weakness.toUpperCase();
    if (event.type === 'ContestantKnockedOut') return event.contestantId.toUpperCase() + ' LOST A LIFE';
    if (event.type === 'CompanionHealed') return event.companionId + ' healed ' + event.amount;
    return event.contestantId.toUpperCase() + ' GUARDED';
  }).join('  ·  ') || 'Squads repositioned.';
  battle.resolving = false;
  battle.actions = 1;
  battle.moved = false;
  if (!battle.playerActive) scheduleCompetitionSpectatorRound();
  else renderBattle();
  renderDevPanel();
}

function scheduleCompetitionSpectatorRound() {
  if (!battle?.domain) return;
  battle.resolving = true;
  battle.spectating = true;
  battle.cameraTimer = reducedMotion ? .08 : .35;
  battle.resolveIn = reducedMotion ? .08 : .35;
  battle.cameraState = 'enemy';
  battle.cameraFocusActor = liveTargets()[0] || player;
  battle.cameraTargetActor = battle.cameraFocusActor?.target || battle.cameraFocusActor;
  renderBattle();
}

function finishCompetitionMatch() {
  const result = competitionState.lastTournament;
  const winner = competitionState.contestants.find(entry => entry.id === result?.winnerId);
  run.lastTournamentSummary = 'Tournament ' + (result?.number || competitionState.tournament) + ': ' +
    (winner ? winner.lead[0].toUpperCase() + winner.lead.slice(1) + ' won.' : 'no squad survived.');
  battle = null;
  mode = 'explore';
  run.stage = 'preparation';
  const playerState = competitionState.contestants.find(entry => entry.id === playerContestantId);
  syncCompetitionActors();
  renderDevPanel();
  if (competitionState.phase === 'complete') { finishCompetitionCircuit(); return; }
  if (playerState.status !== 'active' || playerState.lives <= 0) {
    run.radio = 'You are out, but Vice continues. ' + run.lastTournamentSummary;
    say(run.radio);
    if (room) { updateVisibility(); updateHud(); return; }
    updateVisibility(); updateHud();
    clearTimeout(run.spectatorTimer);
    run.spectatorTimer = setTimeout(() => {
      if (!competitionState || competitionState.phase !== 'preparation') return;
      competitionState = CubeCompetitionAI.advancePreparation(competitionState, competitionState.preparation.ticksRemaining, CubeCompetition).state;
      syncCompetitionActors();
      beginCompetitionTournament();
    }, reducedMotion ? 120 : 900);
    return;
  }
  run.radio = run.lastTournamentSummary + ' Rebuild your squad in Vice before the next round.';
  explore(); say(run.radio);
}

function finishCompetitionCircuit() {
  const outcome = CubeCompetition.chooseChampion(competitionState);
  const champion = competitionState.contestants.find(entry => entry.id === outcome.championId);
  const playerState = competitionState.contestants.find(entry => entry.id === playerContestantId);
  battle = null; paused = false; mode = 'results'; run.stage = 'tournament';
  clearInput(); unlock(); syncAudio(); updateVisibility();
  const won = champion?.id === playerContestantId;
  $('resultLabel').textContent = won ? 'Circuit champion · 3 tournaments' : playerState.lives <= 0 ? 'Eliminated · Out of lives' : 'Circuit complete';
  $('resultTitle').textContent = champion ? champion.lead[0].toUpperCase() + champion.lead.slice(1) + (won ? ' wins Henry the Goblet' : ' takes Henry the Goblet') : 'Henry keeps the goblet';
  $('resultText').textContent = champion
    ? (won ? 'You survived Vice’s three tournaments. Henry the Goblin hands your squad the goblet.' : champion.lead[0].toUpperCase() + champion.lead.slice(1) + ' won by tournament results, circuit points, remaining health, and lives.')
    : 'No contestant retained a life. Henry the Goblin keeps Henry the Goblet.';
  $('resultStats').textContent = outcome.leaderboard.map(entry => entry.rank + '. ' + entry.lead[0].toUpperCase() + entry.lead.slice(1) +
    ' · ' + entry.wins + ' wins · ' + entry.points + ' pts · ' + entry.lives + ' lives').join('  /  ') || 'No surviving contestants';
  $('againBtn').textContent = 'Play again';
  $('againBtn').focus();
  renderDevPanel();
}

// Encounters share a round clock. Exploring advances it continuously, while choosing
// commands costs no time. A resolved round advances Vice and the storm by six seconds.
const lane = (name, x, z, cover = false) => ({ name, x, z, cover });
function checkpointBattle() {
  const arrivedInTaxi = player.car === taxi;
  stopCar();
  if (arrivedInTaxi || gap(taxi, CHECKPOINT) > 10) {
    Object.assign(taxi, { x: 2.7, z: 7, yaw: 0 });
    taxi.model.position.set(taxi.x, .06, taxi.z);
    taxi.model.rotation.y = taxi.yaw;
  }
  Object.assign(patrol, { x: -3, z: -4, yaw: Math.PI });
  patrol.model.position.set(patrol.x, .06, patrol.z);
  patrol.model.rotation.y = patrol.yaw;
  const officer = actor('Vice Patrol Officer', 'police', 4, { x: 2.4, z: -3.5 }, 48, 'Gun', 'Pulse');
  const partner = actor('Roadblock Officer', 'police', 4, { x: 6, z: -1.8 }, 33, 'Impact', 'Impact');
  Sfx.siren();
  beginBattle('Roadblock at the crossing', [officer, partner], [
    lane('Taxi cover', taxi.x, taxi.z + 3, true), lane('Open lane', 3, 2),
    lane('Street barrier', 7, 4.4, true), lane('Close in', 5.2, -.7)
  ], () => {
    run.wanted = 0;
    run.stage = 'meet';
    friend.model.visible = true;
    run.radio = 'Brendan: Patrol’s down. ' + friend.name + ' is at the crosswalk east of here.';
    recover(16, 2);
  }, 'The taxi stalls. Use its cover against shots, then step closer for a strike.');
}
function helpBattle() {
  const attacker = actor('Ladder Runner', 'rival', 1, { x: 24, z: -.4 }, 42, 'Gun', LEADS[player.outfit].type);
  beginBattle('Hold the crosswalk', [attacker], [
    lane('Crosswalk', 19, -3), lane('Traffic island', 23, 3), lane('Close in', 25, -1.6)
  ], () => {
    run.ally = friend;
    run.assist = 1;
    friend.model.visible = false;
    recover(28, 3);
    unlockEngine(friend.name + ': I owe you a turn. Call me when it counts.');
  }, friend.name + ' is behind you. Win the fight and leave together.');
}
function roamingBattle(enemy) {
  const origin = { x: player.x, z: player.z };
  const dx = enemy.x - origin.x, dz = enemy.z - origin.z, d = hyp(dx, dz) || 1;
  const near = capPoint({ x: enemy.x - dx / d * 1.8, z: enemy.z - dz / d * 1.8 });
  const positions = [lane('Street', player.x, player.z)];
  if (!hitsSolid(near.x, near.z, 0, player.r) && gap(origin, near) > 1) positions.push(lane('Close in', near.x, near.z));
  beginBattle('Rival encounter', [enemy], positions, () => {
    recover(10, 2); run.radio = 'Brendan: One fewer competitor. Follow the gold marker.';
  }, enemy.name + ' has spotted you.');
}
function finalBattle() {
  const spots = [{ x: 46, z: -5 }, { x: 53, z: -.1 }, { x: 47, z: 5.5 }];
  const weaknesses = ['Mirror', 'Pulse', 'Void', 'Impact'];
  const opponents = LEADS.flatMap((lead, i) => i === player.outfit ? [] : [{ lead, i }]).map(({ lead, i }, slot) =>
    actor(lead.name, 'lead', i, spots[slot], 48, lead.type, weaknesses[i]));
  for (const a of actors) { if (a.route && a.hp > 0) { a.hp = 0; a.model.visible = false; } }
  beginBattle('The final convergence', opponents, [
    lane('West approach', 42, 0), lane('Below the Cube', 48, 0),
    lane('Glass barrier', 52.5, 3.45, true), lane('North approach', 47, -3.1)
  ], () => finish(true), 'Only one can leave. Your friends will also fight each other.', true);
}
function completeTournament(winner, knockedOut = false, by = '') {
  if (!run) return;
  const contestants = run.contestants || [player, ...liveTargets()];
  winner ||= contestants.filter(contestant => contestant.hp > 0).sort((a, b) => b.hp - a.hp)[0];
  if (knockedOut) run.lives = Math.max(0, run.lives - 1);
  for (const contestant of contestants) {
    const standing = run.standings[contestant.outfit];
    standing.health += Math.max(0, contestant.hp);
  }
  if (winner) run.standings[winner.outfit].wins++;
  run.lastTournamentSummary = knockedOut
    ? 'You were knocked out by ' + by + ' and lost one life. ' + (winner ? winner.name + ' had the most health and won.' : 'No squad remained standing.')
    : (winner === player ? 'You won Tournament ' + run.tournament + ' with ' + Math.ceil(player.hp) + ' HP.'
      : (winner ? winner.name + ' had the most health and won Tournament ' + run.tournament + '.' : 'Tournament ' + run.tournament + ' ended in a draw.'));
  battle = null;
  if (run.lives <= 0 || run.tournament >= MAX_TOURNAMENTS) { finishTournamentCircuit(); return; }
  run.tournament++;
  prepareTournament();
}
function tournamentKnockout(by) {
  if (!battle?.tournament) { finish(false, by); return; }
  const winner = (run.contestants || []).filter(contestant => contestant !== player && contestant.hp > 0)
    .sort((a, b) => b.hp - a.hp)[0];
  completeTournament(winner || null, true, by);
}
function finishTournamentCircuit() {
  const leaderboard = run.standings.map((score, index) => ({ ...score, index, lead: LEADS[index] }))
    .sort((a, b) => b.wins - a.wins || b.health - a.health);
  const champion = leaderboard[0];
  const won = champion?.index === player.outfit && run.lives > 0;
  mode = 'results'; battle = null; paused = false;
  clearInput(); unlock(); syncAudio(); updateVisibility();
  $('resultLabel').textContent = won ? 'Circuit champion · 3 tournaments' : run.lives <= 0 ? 'Eliminated · Out of lives' : 'Circuit complete';
  $('resultTitle').textContent = won ? player.name + ' wins Henry the Goblet' : (champion?.lead.name || 'No one') + ' takes Henry the Goblet';
  $('resultText').textContent = won
    ? 'Henry the Goblin hands over the goblet. Your squad kept its nerve through all three Vice tournaments.'
    : run.lives <= 0
      ? 'Your five lives are gone. The tournament continues without you, and ' + (champion?.lead.name || 'the remaining squads') + ' claims Henry the Goblet.'
      : (champion?.lead.name || 'The squads') + ' won the most tournaments, with remaining health as the tiebreaker. Your run ends with ' + run.lives + ' lives.';
  $('resultStats').textContent = leaderboard.map(entry => entry.lead.name + ' ' + entry.wins + 'W').join(' · ') +
    ' · ' + run.lives + '/' + MAX_LIVES + ' lives left · Party: ' + run.party.map(member => member.name + ' Lv.' + member.level).join(', ');
  $('againBtn').textContent = 'Play again';
  $('againBtn').focus();
}
function recover(hp, focus) {
  player.hp = Math.min(player.maxHp, player.hp + hp);
  player.focus = Math.min(5, player.focus + focus);
  player.reserve += 2;
}
function moveTo(a, p) {
  a.x = p.x; a.z = p.z; a.speed = 0;
}
function beginBattle(title, enemies, positions, onWin, opening, final = false, tournament = false) {
  mode = 'battle';
  clearInput(); unlock(); syncAudio();
  setVisible('toast', false);
  battle = { title, enemies, positions, onWin, final, tournament, log: opening, round: 1, moved: false, bonusUsed: false,
    guarding: false, decoy: false, place: 0, actions: 1, target: enemies[0], resolving: false,
    cameraState: 'command', cameraTimer: 0 };
  moveTo(player, positions[0]);
  for (const a of enemies) a.model.visible = true;
  pickIntents();
  updateVisibility(); renderBattle(); updateHud();
  $('targets').querySelector('button')?.focus();
}
function liveTargets() { return battle.enemies.filter(a => a.hp > 0); }
function pickIntents() {
  const living = liveTargets();
  living.forEach((a, i) => {
    const targets = living.filter(other => other !== a);
    const duel = battle.final && targets.length && (battle.round + i) % 3 < 2;
    a.target = duel ? targets[(battle.round + i) % targets.length] : player;
    const squadBonus = a.kind === 'lead' ? Math.floor((a.gear?.support || 0) / 2) + Math.floor((a.party?.length || 0) / 2) : 0;
    a.intentDamage = (a.kind === 'lead' ? 13 : a.kind === 'police' ? 10 : 11) + (battle.round + i) % 3 * 2 + squadBonus;
  });
}
function isNear(a) { return Boolean(a && gap(player, a) <= (battle?.domain ? 8.5 : 4.4)); }
function moveInBattle(index) {
  if (battle.resolving || battle.moved || !battle.playerActive && battle.domain || index === battle.place) return;
  moveTo(player, battle.positions[index]);
  battle.place = index;
  battle.moved = true;
  battle.cameraState = 'position'; battle.cameraTimer = reducedMotion ? 0 : .68;
  battle.log = 'Moved to ' + battle.positions[index].name + (battle.positions[index].cover ? ' · cover active against gunfire.' : '.');
  renderBattle();
}
function projectPoint(x, y, z) {
  const p = new T.Vector3(x, y, z).project(camera);
  return { x: (p.x * .5 + .5) * innerWidth, y: (-p.y * .5 + .5) * innerHeight, visible: p.z > -1 && p.z < 1 };
}
function showBattleBanner(message) {
  const banner = $('battleBanner');
  banner.textContent = message;
  banner.classList.remove('show');
  void banner.offsetWidth;
  banner.classList.add('show');
  clearTimeout(battle.bannerTimer);
  battle.bannerTimer = setTimeout(() => banner.classList.remove('show'), reducedMotion ? 500 : 760);
}
function showDamage(target, amount, playerHit = false) {
  const point = projectPoint(target.x, target.y + 2.65, target.z);
  if (!point.visible) return;
  const floater = document.createElement('span');
  floater.className = 'damage-float' + (playerHit ? ' player-hit' : '') + (amount < 0 ? ' healing' : '');
  floater.textContent = amount < 0 ? '+' + Math.ceil(-amount) : '-' + Math.ceil(amount);
  floater.style.left = clamp(point.x, 28, innerWidth - 28) + 'px';
  floater.style.top = clamp(point.y, 28, innerHeight - 28) + 'px';
  document.body.append(floater);
  setTimeout(() => floater.remove(), reducedMotion ? 450 : 760);
}
function hitTarget(target, amount, type) {
  const exploited = type === target.weakness;
  const damage = Math.min(target.hp, amount + (exploited ? 8 : 0));
  target.hp -= damage;
  showDamage(target, damage);
  if (exploited) target.known = true;
  if (target.hp <= 0) {
    if (target.kind !== 'police') run.elims++;
    Sfx.elim();
  }
  if (exploited && !battle.bonusUsed) {
    battle.actions++;
    battle.bonusUsed = true;
    battle.log = target.name + ' takes ' + damage + '. Weakness hit: one extra action.';
    showBattleBanner('WEAKNESS! +1 ACTION');
  } else {
    battle.log = target.name + ' takes ' + damage + (target.hp <= 0 ? ' and is out.' : '.');
  }
  return exploited;
}
function shoot(target) {
  player.ammo--;
  hitTarget(target, 18 + run.gear.attack, 'Gun');
  attackFx(player, target, '#ffd181', true);
  Sfx.shot('pistol');
}
function strike(target) {
  hitTarget(target, 20, 'Impact');
  attackFx(player, target, '#ffd181');
  Sfx.hit(false);
}
function usePower(target) {
  const lead = LEADS[player.outfit];
  player.focus--;
  if (lead.name === 'Ethan') {
    const point = { x: target.x, z: target.z };
    moveTo(target, player);
    moveTo(player, point);
    battle.place = -1;
    hitTarget(target, 23 + run.gear.power, lead.type);
  } else if (lead.name === 'Saman') {
    hitTarget(target, 22 + run.gear.power, lead.type);
    battle.decoy = true;
    battle.log += ' A decoy is ready.';
  } else if (lead.name === 'Kevin') {
    target.known = true;
    hitTarget(target, 24 + run.gear.power, lead.type);
    if (++player.pulseCount % 3 === 0) {
      player.hp = Math.max(0, player.hp - 8);
      battle.log += ' Floral overload costs 8 HP.';
    }
  } else {
    target.postponed = true;
    hitTarget(target, 20 + run.gear.power, lead.type);
    if (target.hp > 0) battle.log += ' Their next action is canceled.';
  }
  attackFx(player, target, lead.color);
  Sfx.hit(true);
}
function useAssist(target) {
  const ally = run.ally;
  run.assist--;
  target.postponed = true;
  hitTarget(target, 18, LEADS[ally.outfit].type);
  battle.log = (battle.final ? 'A memory of ' + ally.name + ' answers. ' : ally.name + ' answers your call. ') + battle.log;
  attackFx(player, target, LEADS[ally.outfit].color);
  Sfx.hit(true);
}

function resolvePartyActions(notes) {
  if (!battle?.tournament || !run.party?.length) return;
  for (const member of run.party) {
    const healMove = member.role === 'Medic' && player.hp <= player.maxHp * .72;
    if (healMove) {
      const heal = Math.min(player.maxHp - player.hp, 9 + (member.level - 1) * 3 + run.gear.support);
      if (heal > 0) {
        player.hp += heal;
        showDamage(player, -heal);
        notes.push(member.name + ' used ' + member.move + ' and restored ' + heal + ' HP.');
      }
      continue;
    }
    const target = liveTargets().sort((a, b) => a.hp - b.hp)[0];
    if (!target) break;
    const weakness = target.weakness === member.type ? 4 : 0;
    const damage = Math.min(target.hp, member.power + (member.level - 1) * 3 + run.gear.support + weakness);
    target.hp -= damage;
    showDamage(target, damage);
    attackFx(player, target, member.color, member.type === 'Gun');
    notes.push(member.name + ' used ' + member.move + ' for ' + damage + '.');
    if (target.hp <= 0) { run.elims++; Sfx.elim(); notes.push(target.name + ' is out.'); }
  }
}

const COMMANDS = [
  { name: 'Shoot', help: () => (18 + run.gear.attack) + ' Gun · ' + player.ammo + '/5 rounds', use: shoot, can: () => player.ammo > 0 },
  { name: 'Strike', help: a => isNear(a) ? '20 Impact' : 'Move closer first', use: strike, can: isNear },
  { name: 'Read', help: () => 'Reveal target weakness', use: a => { a.known = true; battle.log = a.name + ' is weak to ' + a.weakness + '.'; },
    can: a => Boolean(a && !a.known) },
  { name: 'Cube power', label: () => LEADS[player.outfit].skill, help: () => LEADS[player.outfit].help + ' · +' + run.gear.power + ' gear damage · ' + player.focus + ' Focus',
    use: usePower, can: () => player.focus > 0 },
  { name: 'Reload', help: () => player.reserve + ' spare rounds', use: () => {
    const count = Math.min(5 - player.ammo, player.reserve); player.reserve -= count; player.ammo += count;
    battle.log = 'Reloaded ' + count + ' rounds.';
  }, can: () => player.ammo < 5 && player.reserve > 0 },
  { name: 'Guard', help: () => 'Halve damage this round', use: () => { battle.guarding = true; battle.log = 'Guard up.'; }, can: () => !battle.guarding },
  { name: 'First aid', help: () => 'Use a recovery item · ' + player.medkits + ' left', use: () => {
    player.medkits--; player.hp = Math.min(player.maxHp, player.hp + 40); battle.log = 'First aid used.';
  }, can: () => player.hp < player.maxHp && player.medkits > 0 },
  { name: 'Call friend', show: () => Boolean(run.assist), help: () => run.ally.name + ' hits and interrupts once', use: useAssist, can: target => target.outfit !== run.ally.outfit || target.kind !== 'lead' },
  { name: 'End turn', help: () => 'Resolve enemy actions', use: null, can: () => true }
];
function command(definition) {
  if (mode !== 'battle' || paused || battle.resolving) return;
  if (battle.domain) {
    if (!battle.playerActive) return;
    const type = { Shoot: 'shoot', Strike: 'strike', Read: 'read', 'Cube power': 'skill', Reload: 'reload', Guard: 'guard', 'First aid': 'heal' }[definition.name];
    if (!type || !definition.can(battle.target)) return;
    const playerState = competitionState.contestants.find(entry => entry.id === playerContestantId);
    const action = { type, positionId: battle.positions[battle.place]?.id };
    if (['shoot', 'strike', 'read', 'skill'].includes(type)) {
      if (!battle.target) return;
      action.targetId = battle.target.competitorId;
    }
    if (type === 'heal') {
      const item = playerState.inventory.items.find(entry => entry.heal > 0);
      if (!item) return;
      action.itemId = item.id;
      action.targetId = playerContestantId;
    }
    battle.cameraState = type === 'guard' ? 'command' : 'action';
    battle.cameraFocusActor = player;
    battle.cameraTargetActor = battle.target || player;
    battle.cameraTimer = reducedMotion ? .08 : .28;
    resolveCompetitionRound(action);
    return;
  }
  const target = battle.target;
  if (!target || target.hp <= 0 || !definition.can(target)) return;
  if (!definition.use) { enemyRound(); return; }
  battle.actions--;
  battle.cameraState = 'action'; battle.cameraFocusActor = player; battle.cameraTargetActor = target;
  battle.cameraTimer = reducedMotion ? 0 : .48;
  definition.use(target);
  updateHud();
  if (player.hp <= 0) { tournamentKnockout('Floral overload'); return; }
  if (!liveTargets().length) { winBattle(); return; }
  if (!liveTargets().includes(target)) battle.target = liveTargets()[0];
  if (battle.actions <= 0) enemyRound();
  else renderBattle();
}
function enemyRound() {
  const current = battle;
  current.resolving = true;
  current.cameraState = 'enemy'; current.cameraFocusActor = liveTargets()[0];
  current.cameraTargetActor = current.cameraFocusActor?.target || player;
  current.cameraTimer = reducedMotion ? .08 : .62;
  showBattleBanner('RIVALS’ TURN');
  renderBattle();
  current.resolveIn = reducedMotion ? .08 : .62;
}
function resolveRound() {
  if (battle?.domain) { resolveCompetitionRound(); return; }
  const notes = [];
  resolvePartyActions(notes);
  for (const a of liveTargets()) {
    if (a.hp <= 0) continue;
    if (a.postponed) { a.postponed = false; notes.push(a.name + ' lost their action.'); continue; }
    if (a.target.hp <= 0) continue;
    const target = a.target;
    const shooting = a.intentType === 'Gun';
    let damage = a.intentDamage;
    if (target === player) {
      if (battle.decoy) {
        battle.decoy = false;
        notes.push(a.name + ' hit the decoy.');
        attackFx(a, player, '#69eaff', shooting);
        continue;
      }
      if (shooting && battle.positions[battle.place]?.cover) damage = Math.ceil(damage * .45);
      if (battle.guarding) damage = Math.ceil(damage * .5);
      if (battle.tournament) damage = Math.max(1, damage - run.gear.defense);
    }
    target.hp = Math.max(0, target.hp - damage);
    showDamage(target, damage, target === player);
    attackFx(a, target, '#ff70bd', shooting);
    notes.push(a.name + ' hit ' + (target === player ? 'you' : target.name) + ' for ' + damage + '.');
    if (target.hp <= 0) {
      if (target === player) { tournamentKnockout(a.name); return; }
      notes.push(target.name + ' is out.');
    }
  }
  const stormDamage = advanceStorm(6);
  if (stormDamage > 0) notes.push('Storm damage: ' + Math.ceil(stormDamage) + '.');
  if (player.hp <= 0) { tournamentKnockout('The reality storm'); return; }
  if (battle.final && battle.round % 3 === 0) {
    const strain = Math.floor(battle.round / 3) * 5;
    for (const a of [player, ...liveTargets()]) a.hp = Math.max(0, a.hp - strain);
    notes.push('The Engine drains ' + strain + ' HP from everyone.');
    if (player.hp <= 0) { tournamentKnockout('The Reality Engine'); return; }
  }
  if (!liveTargets().length) { winBattle(); return; }
  if (battle.tournament && battle.round >= TOURNAMENT_TURNS) {
    const winner = [player, ...liveTargets()].filter(contestant => contestant.hp > 0).sort((a, b) => b.hp - a.hp)[0];
    completeTournament(winner || null, false);
    return;
  }
  Object.assign(battle, { round: battle.round + 1, moved: false, guarding: false, bonusUsed: false,
    actions: 1, resolving: false, log: notes.join(' ') || 'Your turn.', cameraState: 'enemy', cameraTimer: reducedMotion ? 0 : .34 });
  if (battle.target.hp <= 0) battle.target = liveTargets()[0];
  pickIntents(); renderBattle(); updateHud();
}
function winBattle() {
  const { onWin, final } = battle;
  battle = null;
  run.cooldown = 14;
  onWin();
  if (!final) { explore(); say('Encounter won. ' + (run.stage === 'engine' ? 'Head to the Engine.' : 'Follow Brendan’s marker.')); }
}
function finish(won, by) {
  const lastFriend = run.ally && LEADS[run.ally.outfit];
  mode = 'results';
  battle = null;
  clearInput(); unlock(); syncAudio(); updateVisibility();
  $('resultLabel').textContent = won ? 'Survivor · The same desert' : 'Eliminated';
  $('resultTitle').textContent = won ? player.name + ' carries the Cube' : by + ' ended your run';
  $('resultText').textContent = won
    ? player.name + ' wakes in the desert. Four cubes turn as one above the flowers. ' + (lastFriend
      ? 'One memory comes back first: ' + lastFriend.memory
      : 'The others are gone. Their voices are still there when the Cube turns.')
    : 'The storm closed over Vice. Choose a different lead or try the route again.';
  $('resultStats').textContent = run.elims + ' rival eliminations · ' + fmtTime(run.time) + ' survived';
  $('againBtn').focus();
}

function battleButton(name, detail, action) {
  const button = document.createElement('button');
  button.textContent = name;
  if (detail) {
    const small = document.createElement('small');
    small.textContent = detail; button.append(small);
  }
  button.onclick = action;
  return button;
}
const COMMAND_DIGITS = { Shoot: '1', Strike: '2', Read: '3', 'Cube power': '4', Reload: '5', Guard: '6', 'First aid': '7', 'Call friend': '8', 'End turn': '9' };
function commandUnavailable(definition, target) {
  if (definition.can(target)) return '';
  if (definition.name === 'Shoot') return 'No rounds left. Reload before shooting.';
  if (definition.name === 'Strike') return 'Out of range. Move closer to strike.';
  if (definition.name === 'Read') return 'Weakness already known.';
  if (definition.name === 'Cube power') return 'No Focus left.';
  if (definition.name === 'Reload') return player.ammo >= 5 ? 'Magazine is full.' : 'No spare rounds left.';
  if (definition.name === 'Guard') return 'Guard is already active this round.';
  if (definition.name === 'First aid') return player.medkits ? 'HP is already full.' : 'No first aid kits left.';
  return 'Unavailable right now.';
}
function setCommandHint(message) { $('commandHint').textContent = message || ''; }
function renderBattle() {
  const active = document.activeElement;
  const focusId = active?.dataset.battleControl || battle.focusId;
  battle.focusId = focusId;
  const setGroup = (id, buttons) => $(id).replaceChildren(...buttons);
  const waiting = battle.resolving;
  const playerActive = !battle.domain || battle.playerActive;
  $('battleTitle').textContent = battle.title;
  $('battleAct').textContent = battle.tournament
    ? 'HENRY CIRCUIT · ' + run.tournament + '/' + MAX_TOURNAMENTS
    : battle.final ? 'ACT IV · CONVERGENCE' : 'VICE · ENCOUNTER';
  $('round').textContent = battle.tournament
    ? 'TURN ' + battle.round + '/' + (competitionState?.tournamentState?.maxRounds || TOURNAMENT_TURNS) + ' · ' +
      (!playerActive ? 'SPECTATING' : waiting ? 'SQUADS ACTING' : '1 COMMAND')
    : 'ROUND ' + battle.round + ' · ' + (waiting ? 'RIVALS ACTING' : battle.actions + ' ACTION' + (battle.actions === 1 ? '' : 'S'));
  $('battleLog').textContent = battle.log;
  $('partyStatus').textContent = battle.tournament
    ? run.party.map(member => member.name + ' ' + member.hp + '/' + member.maxHp + ' · ' + (member.skill?.name || member.move || member.role)).join('  /  ') +
      (run.party.length ? '  ·  ' : '') + 'GEAR +' + run.gear.attack + ' ATK / ' + run.gear.defense + ' DEF'
    : run.ally ? 'CALL FRIEND · ' + run.ally.name : '';
  $('playerName').textContent = player.name;
  $('playerSkill').textContent = LEADS[player.outfit].skill;
  $('playerHp').textContent = Math.ceil(player.hp) + ' / ' + player.maxHp;
  const hpFill = $('playerHpFill');
  hpFill.style.width = clamp(player.hp / player.maxHp, 0, 1) * 100 + '%';
  hpFill.style.background = player.hp / player.maxHp < .28 ? 'var(--pink)' : 'var(--cyan)';
  $('resourceRow').replaceChildren(...[
    'FOCUS ' + player.focus, 'AMMO ' + player.ammo + '/5', 'AID ' + player.medkits,
    battle.tournament ? 'LIVES ' + run.lives + '/' + MAX_LIVES : ''
  ].filter(Boolean).map(label => { const span = document.createElement('span'); span.textContent = label; return span; }));
  $('stormCombat').textContent = gap(player, ENGINE) > run.radius
    ? 'VICE CIRCLE · ' + Math.ceil(run.radius) + ' M' : 'VICE CIRCLE · ' + Math.ceil(run.radius) + ' M';
  setGroup('targets', liveTargets().map((a, i) => {
    const intent = a.intentType === 'Guard' ? 'GUARDING' : a.postponed ? 'INTERRUPTED' :
      String(a.intentType || 'WAITING').toUpperCase() + (a.intentDamage ? ' ' + a.intentDamage : '') + ' → ' + (a.target === player ? 'YOU' : a.target?.name?.toUpperCase() || 'RIVAL');
    const button = document.createElement('button');
    button.dataset.battleControl = 'target-' + i;
    button.setAttribute('aria-label', a.name + ', ' + Math.ceil(a.hp) + ' HP. Intends ' + intent + (a.known ? '. Weak to ' + a.weakness : '. Weakness unknown'));
    button.setAttribute('aria-pressed', a === battle.target);
    const name = document.createElement('span'); name.className = 'enemy-name'; name.textContent = a.name;
    const meta = document.createElement('span'); meta.className = 'enemy-meta'; meta.textContent = Math.ceil(a.hp) + ' / ' + a.maxHp + ' HP';
    const health = document.createElement('span'); health.className = 'enemy-health';
    const fill = document.createElement('i'); fill.style.width = clamp(a.hp / a.maxHp, 0, 1) * 100 + '%'; health.append(fill);
    const attack = document.createElement('span'); attack.className = 'enemy-intent'; attack.textContent = intent;
    button.append(name, meta, health, attack);
    if (a.known) { const weakness = document.createElement('span'); weakness.className = 'enemy-intent enemy-weakness'; weakness.textContent = 'WEAK · ' + a.weakness.toUpperCase(); button.append(weakness); }
    const squadInfo = battle.tournament && a.party ? 'Squad: ' + a.party.map(member => member.name + ' ' + member.hp + '/' + member.maxHp + ' HP · ' + (member.skill?.name || member.move || member.role)).join(', ') + ' · Gear +' + (a.gear?.attack || 0) + ' ATK / ' + (a.gear?.defense || 0) + ' DEF' : '';
    if (squadInfo) button.title = squadInfo;
    button.onclick = () => {
      battle.target = a; battle.cameraState = 'target'; battle.cameraFocusActor = player; battle.cameraTargetActor = a;
      battle.cameraTimer = reducedMotion ? 0 : .82; renderBattle();
    };
    button.onfocus = button.onmouseenter = () => setCommandHint(a.name + ' plans ' + intent + (a.known ? ' · Weak to ' + a.weakness + '.' : ' · weakness unknown.') + (squadInfo ? ' ' + squadInfo : ''));
    button.disabled = waiting || !playerActive;
    return button;
  }));
  setGroup('positions', battle.positions.map((p, i) => {
    const button = document.createElement('button');
    const name = document.createElement('span'); name.className = 'position-name'; name.textContent = p.name;
    const cover = document.createElement('small'); cover.textContent = p.cover ? 'GUN COVER' : 'OPEN';
    button.append(name, cover);
    button.onclick = () => moveInBattle(i);
    button.onfocus = button.onmouseenter = () => {
      const description = p.cover ? 'Cover cuts incoming gun damage.' : 'Open ground; gunfire is unshielded.';
      $('positionHint').textContent = p.name.toUpperCase() + ' · ' + description + (battle.moved ? ' · MOVE USED' : '');
    };
    button.onblur = button.onmouseleave = () => { $('positionHint').textContent = ''; };
    button.title = p.name + (p.cover ? ': cover reduces incoming gun damage.' : ': no cover from gunfire.');
    button.dataset.battleControl = 'position-' + i;
    button.setAttribute('aria-current', battle.place === i);
    button.setAttribute('aria-label', p.name + (p.cover ? ', gun cover' : ', open ground') + (battle.place === i ? ', current position' : ''));
    button.disabled = waiting || !playerActive || battle.moved || battle.place === i;
    return button;
  }));
  const shownCommands = COMMANDS.filter(c => !c.show || c.show()).filter(c => !battle.domain || !['Call friend', 'End turn'].includes(c.name));
  setGroup('commands', shownCommands.map(c => {
    const button = document.createElement('button');
    const name = document.createElement('span'); name.className = 'command-name'; name.textContent = c.label?.() || c.name;
    const key = document.createElement('span'); key.className = 'command-key'; key.textContent = COMMAND_DIGITS[c.name];
    button.append(name, key);
    button.title = commandUnavailable(c, battle.target) || c.help(battle.target);
    button.onclick = () => command(c);
    button.onfocus = button.onmouseenter = () => setCommandHint(commandUnavailable(c, battle.target) || c.help(battle.target));
    button.dataset.battleControl = c.name;
    button.disabled = waiting || !playerActive || !c.can(battle.target);
    return button;
  }));
  $('commandHint').textContent = !playerActive ? 'Your squad is out. Rival squads continue until this match is scored.' : waiting ? 'All three rival squads resolve one command.' : battle.moved
    ? 'Movement used. Choose an action; enemy intent updates at turn end.'
    : (COMMANDS.find(c => c.name === 'Shoot')?.help(battle.target) || 'Choose a command.');
  $('positionHint').textContent = battle.moved ? 'POSITION · ' + battle.positions[battle.place]?.name.toUpperCase() + ' · MOVE USED' : '';
  if (focusId && !waiting) {
    const next = [...$('battle').querySelectorAll('button')].find(b => b.dataset.battleControl === focusId && !b.disabled);
    if (active?.dataset?.battleControl) (next || $('commands').querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
  }
}
function layoutBattleUi() {
  if (!battle) return;
  const small = innerWidth <= 760 || innerHeight <= 470;
  const portrait = innerHeight > innerWidth;
  const targets = [...$('targets').querySelectorAll('button')];
  const enemies = liveTargets();
  targets.forEach((button, i) => {
    const actor = enemies[i]; if (!actor) return;
    const point = projectPoint(actor.x, actor.y + 3.35, actor.z);
    if (portrait) {
      button.style.transform = 'translate(-100%,0)';
      button.style.left = (innerWidth - 8) + 'px';
      button.style.top = (146 + i * 88) + 'px';
    } else {
      button.style.transform = '';
      const spread = (i - (targets.length - 1) / 2) * (small ? Math.min(220, innerWidth * .44) : 24);
      const halfWidth = button.getBoundingClientRect().width / 2;
      const safeMargin = small ? 8 : 10;
      button.style.left = clamp(point.x + spread, halfWidth + safeMargin, innerWidth - halfWidth - safeMargin) + 'px';
      button.style.top = clamp(point.y, 132, innerHeight - (small ? 210 : 130)) + 'px';
    }
  });
  if (small && !portrait && targets.length > 1) {
    const margin = 8, gap = 10;
    const cards = targets.map(button => ({ button, rect: button.getBoundingClientRect() }))
      .sort((a, b) => a.rect.left - b.rect.left);
    for (let index = 1; index < cards.length; index++) {
      const current = cards[index];
      for (let previousIndex = 0; previousIndex < index; previousIndex++) {
        const previous = cards[previousIndex];
        const verticalOverlap = Math.min(current.rect.bottom, previous.rect.bottom) - Math.max(current.rect.top, previous.rect.top);
        const needed = previous.rect.right + gap - current.rect.left;
        if (verticalOverlap > 2 && needed > 0) {
          current.button.style.left = (parseFloat(current.button.style.left) + needed) + 'px';
          current.rect = current.button.getBoundingClientRect();
        }
      }
    }
    const rightmost = Math.max(...cards.map(card => card.rect.right));
    if (rightmost > innerWidth - margin) {
      const shift = rightmost - innerWidth + margin;
      cards.forEach(card => {
        card.button.style.left = (parseFloat(card.button.style.left) - shift) + 'px';
        card.rect = card.button.getBoundingClientRect();
      });
    }
    const leftmost = Math.min(...cards.map(card => card.rect.left));
    if (leftmost < margin) {
      const shift = margin - leftmost;
      cards.forEach(card => {
        card.button.style.left = (parseFloat(card.button.style.left) + shift) + 'px';
        card.rect = card.button.getBoundingClientRect();
      });
    }
  }
  const positions = [...$('positions').querySelectorAll('button')];
  positions.forEach((button, i) => {
    const p = battle.positions[i]; if (!p) return;
    const point = projectPoint(p.x, .25, p.z);
    button.style.left = clamp(point.x, 46, innerWidth - 46) + 'px';
    button.style.top = clamp(point.y, 125, innerHeight - (small ? 170 : 84)) + 'px';
  });
  const panel = $('activeCommands');
  if (small) { panel.style.left = ''; panel.style.top = ''; return; }
  const point = projectPoint(player.x, player.y + 1, player.z);
  const width = panel.offsetWidth || 300, height = panel.offsetHeight || 420;
  panel.style.left = clamp(point.x - width - 34, 18, innerWidth - width - 18) + 'px';
  panel.style.top = clamp(point.y - height * .5, 115, innerHeight - height - 18) + 'px';
}
function attackFx(from, to, color, shot = false) {
  from.yaw = yawTo(to.x - from.x, to.z - from.z);
  from.windup = .4;
  const start = new T.Vector3(from.x, 1.3, from.z), end = new T.Vector3(to.x, 1.3, to.z);
  const geometry = shot ? new T.BufferGeometry().setFromPoints([start, end]) : new T.RingGeometry(.75, .93, 22);
  const material = shot ? new T.LineBasicMaterial({ color, transparent: true }) :
    new T.MeshBasicMaterial({ color, transparent: true, side: T.DoubleSide, depthWrite: false });
  const model = shot ? new T.Line(geometry, material) : new T.Mesh(geometry, material);
  if (!shot) { model.position.copy(end); model.rotation.x = -Math.PI / 2; }
  scene.add(model);
  effectsInScene.push({ model, left: .46 });
}
function removeEffect(effect) {
  scene.remove(effect.model);
  effect.model.geometry.dispose(); effect.model.material.dispose();
}
function updateEffects(dt) {
  effectsInScene = effectsInScene.filter(effect => {
    effect.left -= dt;
    if (effect.left <= 0) { removeEffect(effect); return false; }
    effect.model.material.opacity = effect.left / .46;
    if (!reducedMotion && effect.model.isMesh) effect.model.scale.setScalar(2 - effect.left);
    return true;
  });
}

function clearInput() {
  keys.clear();
  stick.x = 0; stick.y = 0; stick.id = null;
  lookPointer = null; brake = false; sprint = false;
  $('stickKnob').style.transform = '';
}
function unlock() {
  if (document.pointerLockElement === view) document.exitPointerLock?.();
}
function setPaused(value) {
  if (mode !== 'explore' && mode !== 'battle') return;
  paused = value;
  clearInput();
  if (value) unlock();
  updateVisibility(); syncAudio();
  if (value) $('resumeBtn').focus();
}
function mainMenu() {
  if (room) leaveRoom();
  mode = 'menu'; paused = false; battle = null;
  clearInput(); unlock(); syncAudio(); updateVisibility();
  $('playBtn').focus();
}
$('playBtn').onclick = startRun;
$('createRoomBtn').onclick = () => createOrJoinRoom('', 'host');
$('showJoinRoomBtn').onclick = () => {
  $('joinRoomPanel').classList.remove('hidden');
  $('roomCodeInput').value = roomCodeFromLocation();
  $('roomCodeInput').focus();
};
$('joinRoomBtn').onclick = event => {
  event.preventDefault();
  createOrJoinRoom($('roomCodeInput').value, 'guest');
};
$('roomCopyCodeBtn').onclick = async () => {
  if (!room) return;
  const invite = new URL(location.href); invite.searchParams.set('room', room.code);
  try { await navigator.clipboard.writeText(invite.href); roomStatus('Invite link copied.', 'Room ready'); }
  catch { roomStatus('Invite code: ' + room.code, 'Room ready'); }
};
$('roomLeaveBtn').onclick = () => room?.role === 'guest' && room.connectionFailed ? retryGuestRoom() : leaveRoom();
$('roomStartBtn').onclick = () => {
  if (!room || room.role !== 'host' || !room.session) return;
  const result = CubeRoomSession.receive(room.session, room.peerId, roomEnvelope('start'));
  room.session = result.state;
  const rejected = result.events.find(event => /Rejected$/.test(event.type));
  if (rejected) roomStatus(rejected.reason, 'Room ready');
  else { roomStatus('Circuit started. Open seats are AI-controlled.', 'Connected'); emitRoomState(result.events, true); }
};
$('touchToggle').onclick = () => { useTouch = !useTouch; updateVisibility(); };
$('againBtn').onclick = () => { if (room) leaveRoom(); startRun(); };
$('pauseBtn').onclick = () => setPaused(true);
$('resumeBtn').onclick = () => setPaused(false);
$('quitBtn').onclick = $('menuBtn').onclick = mainMenu;
$('prompt').onclick = interact;
$('vehicleTouch').onclick = useVehicle;
if (devMode) {
  $('devHide').onclick = () => { devPanelHidden = true; updateVisibility(); };
  $('devRestore').onclick = () => { devPanelHidden = false; updateVisibility(); renderDevPanel(); };
  $('devStart').onclick = () => startRun($('devSeed').value || '1', true);
  $('devAdvance').onclick = () => devAdvanceTime(competitionState?.preparation?.ticksRemaining || 60);
  $('devResource').onclick = devInteractNearest;
  $('devRound').onclick = devResolveRound;
  $('devCopy').onclick = () => navigator.clipboard?.writeText(JSON.stringify(competitionState, null, 2));
}

function rotateLook(dx, dy, scale = .0038) {
  camYaw -= dx * scale;
  camPitch = clamp(camPitch - dy * scale, -.65, .12);
}
const preventDefault = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
const battleKeys = ['Shoot', 'Strike', 'Read', 'Cube power', 'Reload', 'Guard', 'First aid', 'Call friend', 'End turn'];
const battleRaycaster = new T.Raycaster(), battlePointer = new T.Vector2();
function selectBattleAt(event) {
  if (!battle || paused) return;
  const rect = view.getBoundingClientRect();
  battlePointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  battleRaycaster.setFromCamera(battlePointer, camera);
  const rings = laneRings.filter(ring => ring.visible);
  const models = liveTargets().map(a => a.model);
  const hits = battleRaycaster.intersectObjects([...rings, ...models], true);
  for (const hit of hits) {
    const ringIndex = rings.indexOf(hit.object);
    if (ringIndex >= 0) { moveInBattle(ringIndex); return; }
    let object = hit.object;
    while (object && !models.includes(object)) object = object.parent;
    const target = liveTargets().find(a => a.model === object);
    if (target) {
      battle.target = target; battle.cameraState = 'target'; battle.cameraFocusActor = player; battle.cameraTargetActor = target;
      battle.cameraTimer = reducedMotion ? 0 : .82; renderBattle(); return;
    }
  }
}
addEventListener('keydown', e => {
  if (!(mode === 'explore' || mode === 'battle')) return;
  if (e.code === 'Escape' && !e.repeat) { setPaused(!paused); return; }
  if (paused) return;
  if (mode === 'battle') {
    const keyIndex = /^Digit[1-9]$/.test(e.code) ? Number(e.code.slice(-1)) - 1 : -1;
    if (keyIndex >= 0 && !e.repeat) {
      const def = COMMANDS.find(c => c.name === battleKeys[keyIndex]);
      if (!def.show || def.show()) command(def);
    }
    return;
  }
  if (preventDefault.has(e.code) && !(e.code === 'Space' && e.target instanceof HTMLButtonElement && !player.car)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'KeyE') interact();
  if (e.code === 'KeyF') useVehicle();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', clearInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
document.addEventListener('mousemove', e => {
  if (document.pointerLockElement === view && mode === 'explore' && !paused) rotateLook(e.movementX, e.movementY);
});
view.addEventListener('pointerdown', e => {
  if (mode === 'battle' && !paused) { selectBattleAt(e); return; }
  if (mode !== 'explore' || paused) return;
  if (e.pointerType === 'mouse' && !useTouch) {
    try { view.requestPointerLock?.()?.catch?.(() => {}); } catch {}
    return;
  }
  if (!useTouch) { useTouch = true; updateVisibility(); }
  if (lookPointer) return;
  lookPointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
  view.setPointerCapture(e.pointerId);
});
view.addEventListener('pointermove', e => {
  if (mode === 'battle' && !paused) {
    const rect = view.getBoundingClientRect();
    battlePointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    battleRaycaster.setFromCamera(battlePointer, camera);
    const hits = battleRaycaster.intersectObjects([...laneRings.filter(r => r.visible), ...liveTargets().map(a => a.model)], true);
    view.style.cursor = hits.length ? 'pointer' : 'default';
    return;
  }
  if (lookPointer?.id !== e.pointerId || mode !== 'explore') return;
  rotateLook(e.clientX - lookPointer.x, e.clientY - lookPointer.y, .006);
  lookPointer.x = e.clientX; lookPointer.y = e.clientY;
});
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  view.addEventListener(event, e => { if (lookPointer?.id === e.pointerId) lookPointer = null; });
}
const joystick = $('stick');
function updateStick(e) {
  const rect = joystick.getBoundingClientRect();
  const limit = rect.width * .32;
  const dx = e.clientX - (rect.left + rect.width / 2), dy = e.clientY - (rect.top + rect.height / 2);
  const magnitude = Math.max(limit, hyp(dx, dy));
  stick.x = dx / magnitude; stick.y = -dy / magnitude;
  $('stickKnob').style.transform = 'translate(' + (stick.x * limit) + 'px,' + (-stick.y * limit) + 'px)';
}
joystick.addEventListener('pointerdown', e => {
  if (stick.id !== null || paused) return;
  stick.id = e.pointerId; joystick.setPointerCapture(e.pointerId); updateStick(e);
});
joystick.addEventListener('pointermove', e => { if (e.pointerId === stick.id) updateStick(e); });
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  joystick.addEventListener(event, e => {
    if (e.pointerId !== stick.id) return;
    stick.id = null; stick.x = 0; stick.y = 0; $('stickKnob').style.transform = '';
  });
}
function holdButton(id, set) {
  const button = $(id);
  let pointer = null;
  button.addEventListener('pointerdown', e => {
    if (pointer !== null) return;
    pointer = e.pointerId; button.setPointerCapture(pointer); set(true);
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(event, e => {
      if (pointer !== e.pointerId) return;
      pointer = null; set(false);
    });
  }
}
holdButton('brakeTouch', value => { brake = value; });
holdButton('sprintTouch', value => { sprint = value; });

function updateExploration(dt) {
  if (competitionState.phase !== 'preparation' || competitionState.contestants.find(entry => entry.id === playerContestantId)?.status !== 'active') return;
  const side = clamp(Number(keys.has('KeyD')) - Number(keys.has('KeyA')) + stick.x, -1, 1);
  const ahead = clamp(Number(keys.has('KeyW')) - Number(keys.has('KeyS')) + stick.y, -1, 1);
  camYaw += (Number(keys.has('ArrowLeft')) - Number(keys.has('ArrowRight'))) * dt * 1.75;
  camPitch = clamp(camPitch + (Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'))) * dt, -.65, .12);
  const priorX = player.x, priorZ = player.z;
  if (player.car) drive(player.car, dt, ahead, -side);
  else {
    const f = forward(camYaw);
    const speed = sprint || keys.has('ShiftLeft') || keys.has('ShiftRight') ? 8.4 : 5.4;
    walk(player, f.x * ahead - f.z * side, f.z * ahead + f.x * side, speed, dt);
  }

  const contestant = competitionState.contestants.find(entry => entry.id === playerContestantId);
  if (room) {
    room.movementElapsed += dt;
    if (room.movementElapsed >= ROOM_MOVEMENT_INTERVAL) {
      room.movementElapsed %= ROOM_MOVEMENT_INTERVAL;
      sendRoomMovement(player.x - priorX, player.z - priorZ);
    }
  } else if (gap(player, contestant.location) > .01) {
    const travel = CubeCompetition.moveContestant(competitionState, playerContestantId, { x: player.x, z: player.z }, dt);
    if (travel.events.some(event => event.type === 'ActionRejected')) {
      player.x = contestant.location.x; player.z = contestant.location.z;
      if (player.car) { player.car.x = player.x; player.car.z = player.z; }
    } else competitionState = travel.state;
  }
  const driver = actors.find(a => a.name === 'Taxi driver');
  const taxiNode = competitionState.resources.find(resource => resource.id === 'vehicle:taxi');
  if (taxiNode.stolenBy && driver.z < 45) walk(driver, 0, 1, 3, dt);
  else driver.speed = 0;
  const local = actors.find(a => a.name === 'A local');
  const direction = local.z < -7.4 ? 1 : local.z > -5.4 ? -1 : local.walkDirection || 1;
  local.walkDirection = direction; walk(local, 0, direction, .85, dt);

  run.time += dt;
  syncCompetitionActors();
  advancePreparationClock(dt);
}
function clearWalk(a, b) {
  const n = Math.ceil(gap(a, b));
  for (let i = 1; i < n; i++) {
    if (hitsSolid(lerp(a.x, b.x, i / n), lerp(a.z, b.z, i / n), 0, .36)) return false;
  }
  return true;
}

const map = $('map');
const mapCtx = map.getContext('2d');
const chartScale = map.width / 120;
const mx = x => (x + 56) * chartScale;
const mz = z => (z + 45) * chartScale;
function mapDot(x, z, r, color) {
  mapCtx.fillStyle = color;
  mapCtx.beginPath(); mapCtx.arc(mx(x), mz(z), r, 0, TAU); mapCtx.fill();
}
function drawMap() {
  mapCtx.fillStyle = '#271747'; mapCtx.fillRect(0, 0, map.width, map.height);
  mapCtx.fillStyle = '#51406d';
  for (const road of ROADS) {
    mapCtx.fillRect(mx(road - 5), 0, 10 * chartScale, map.height);
    mapCtx.fillRect(0, mz(road - 5), map.width, 10 * chartScale);
  }
  mapCtx.fillStyle = '#913adb55';
  mapCtx.beginPath();
  mapCtx.rect(0, 0, map.width, map.height);
  mapCtx.arc(mx(ENGINE.x), mz(ENGINE.z), run.radius * chartScale, 0, TAU);
  mapCtx.fill('evenodd');
  mapCtx.beginPath(); mapCtx.arc(mx(ENGINE.x), mz(ENGINE.z), run.radius * chartScale, 0, TAU);
  mapCtx.strokeStyle = '#cb91ff'; mapCtx.lineWidth = 2; mapCtx.stroke();
  const dest = objectivePoint();
  mapDot(dest.x, dest.z, 6.5, '#ffd181');
  if (dest !== ENGINE) mapDot(ENGINE.x, ENGINE.z, 4, '#dd9cff');
  if (competitionState && competitionState.phase === 'preparation') {
    const colors = { companion: '#ff70bd', loot: '#ffd181', vehicle: '#69eaff', shop: '#f6c85f', training: '#c398ff', clinic: '#8ee6a5', hostile: '#ff7b67' };
    for (const resource of competitionState.resources.filter(resourceAvailable)) mapDot(resource.location.x, resource.location.z, 2.3, colors[resource.type] || '#ffffff');
    for (const contestant of competitionState.contestants.filter(entry => entry.id !== playerContestantId && entry.status === 'active')) mapDot(contestant.location.x, contestant.location.z, 3.2, LEADS.find(lead => lead.name.toLowerCase() === contestant.lead)?.color || '#ffffff');
  }
  mapDot(player.x, player.z, 5.5, '#69eaff');
  mapCtx.fillStyle = '#f7f0ff'; mapCtx.font = 'bold 16px system-ui'; mapCtx.fillText('N', 8, 22);
}
function updateHud() {
  if (!run || (mode !== 'explore' && mode !== 'battle')) return;
  const [label, goal] = OBJECTIVES[run.stage];
  const point = objectivePoint();
  const outside = false;
  const living = competitionState?.contestants.filter(contestant => contestant.status === 'active' && contestant.lives > 0).length || 0;
  const contestant = competitionState?.contestants.find(entry => entry.id === playerContestantId);
  $('stageLabel').textContent = label;
  $('objective').textContent = mode === 'battle' ? player.name + ' · ' + battle.title :
    goal + (run.stage === 'preparation' ? ' · ' + Math.ceil(competitionState.preparation.ticksRemaining) + ' sec · ' + Math.round(gap(player, point)) + ' m' : '');
  $('radioText').textContent = mode === 'battle'
    ? (battle.playerActive ? 'One command advances all four squads. Click a rival or choose a battlefield position.' : 'Spectating the remaining squads; the match continues to its score.')
    : run.radio;
  $('numbers').textContent = Math.ceil(player.hp) + '/' + player.maxHp + ' HP · ' + player.focus + ' Focus · $' + (contestant?.inventory.currency || 0) +
    ' · ' + living + ' alive · T' + Math.max(1, run.tournament) + '/' + MAX_TOURNAMENTS + ' · ' + run.lives + '/' + MAX_LIVES + ' lives' +
    (run.wanted ? ' · Wanted ★' : '') + (player.car ? ' · ' + Math.round(Math.abs(player.car.speed) * 2.24) + ' mph' : '');
  $('stormTint').style.opacity = 0;
  const action = mode === 'explore' && interaction();
  setVisible('prompt', Boolean(action) && !(useTouch && action.act === useVehicle));
  if (action) $('prompt').textContent = (useTouch ? '' : '[E] ') + action.label;
  const nearby = mode === 'explore' && (player.car || eligibleCar());
  setVisible('vehicleTouch', Boolean(nearby));
  if (nearby) {
    const button = $('vehicleTouch');
    button.textContent = player.car ? 'Exit car' : nearby.stolen ? 'Enter car' : nearby === taxi ? 'Steal taxi' : 'Steal car';
  }
  drawMap();
}
const cameraAim = new T.Vector3(), cameraTarget = new T.Vector3(), cameraDir = new T.Vector3();
const cameraRay = new T.Ray(), cameraHit = new T.Vector3();
function updateCamera(dt) {
  if (battle) {
    const portrait = camera.aspect < 1;
    if (portrait && (!camera.view?.enabled || camera.view.fullWidth !== innerWidth || camera.view.fullHeight !== innerHeight)) {
      camera.setViewOffset(innerWidth, innerHeight, 0, 0, innerWidth, innerHeight);
    } else if (!portrait && camera.view?.enabled) camera.clearViewOffset();
    if (battle.cameraTimer > 0 && dt > 0) {
      battle.cameraTimer = Math.max(0, battle.cameraTimer - dt);
      if (!battle.cameraTimer && !battle.resolving) battle.cameraState = 'command';
    }
    const living = liveTargets();
    const state = battle.cameraState || 'command';
    if (state === 'position') {
      const group = [player, ...living];
      const x = group.reduce((sum, a) => sum + a.x, 0) / group.length;
      const z = group.reduce((sum, a) => sum + a.z, 0) / group.length;
      cameraAim.set(x, .6, z);
      cameraTarget.set(x + (portrait ? 0 : 2), portrait ? 28 : 19, z + (portrait ? 29 : 18));
    } else if (state === 'target' || state === 'action' || state === 'enemy') {
      const source = battle.cameraFocusActor || player;
      const target = battle.cameraTargetActor || battle.target || player;
      const dx = target.x - source.x, dz = target.z - source.z, length = Math.max(.1, hyp(dx, dz));
      const midX = (source.x + target.x) * .5, midZ = (source.z + target.z) * .5;
      const distance = portrait ? 20 : state === 'action' ? 12.5 : 13.5;
      const sideX = dz / length, sideZ = -dx / length;
      cameraAim.set(midX, .8, midZ);
      cameraTarget.set(midX - dx / length * distance * .6 + sideX * distance * .16,
        portrait ? 13.5 : 7.8, midZ - dz / length * distance * .6 + sideZ * distance * .16);
    } else {
      const target = battle.target || living[0] || player;
      const dx = target.x - player.x, dz = target.z - player.z, length = Math.max(.1, hyp(dx, dz));
      const sideX = dz / length, sideZ = -dx / length;
      const distance = portrait ? 20 : 12.5;
      const x = player.x * .8 + target.x * .2, z = player.z * .8 + target.z * .2;
      cameraAim.set(x, .9, z);
      cameraTarget.set(player.x - dx / length * distance * .6 + sideX * distance * .16,
        portrait ? 13.5 : 7.6, player.z - dz / length * distance * .6 + sideZ * distance * .16);
    }
  } else {
    if (camera.view?.enabled) camera.clearViewOffset();
    const f = forward(camYaw), distance = player.car ? 8 : 5.5;
    cameraAim.set(player.x + f.x * 1.8, player.y + 1.35 + Math.sin(camPitch) * 3, player.z + f.z * 1.8);
    cameraTarget.set(player.x - distance * f.x, player.y + 2.7 - Math.sin(camPitch) * 3.5, player.z - distance * f.z);
  }
  // Pull the camera in if a wall would hide the street.
  cameraDir.copy(cameraTarget).sub(cameraAim);
  let distance = cameraDir.length();
  cameraRay.set(cameraAim, cameraDir.normalize());
  for (const solid of solids) {
    if (solid.box.containsPoint(cameraAim)) continue;
    const hit = cameraRay.intersectBox(solid.box, cameraHit);
    if (hit) distance = Math.min(distance, Math.max(.65, hit.distanceTo(cameraAim) - .25));
  }
  cameraTarget.copy(cameraAim).addScaledVector(cameraDir, distance);
  if (needsCamera || reducedMotion) camera.position.copy(cameraTarget);
  else camera.position.lerp(cameraTarget, 1 - Math.exp(-dt * (battle ? 6.5 : 9)));
  needsCamera = false;
  camera.lookAt(cameraAim);
}
function placeBattleMarkers() {
  laneRings.forEach((ring, i) => {
    const p = battle?.positions[i];
    ring.visible = Boolean(p);
    if (!p) return;
    ring.material = gmat(battle.place === i ? '#ffd181' : '#69eaff');
    ring.position.set(p.x, groundAt(p.x, p.z, .8) + .19, p.z);
  });
  enemyRing.visible = Boolean(battle?.target);
  if (battle?.target) enemyRing.position.set(battle.target.x, battle.target.y + .19, battle.target.z);
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.055, (now - last) / 1000);
  last = now;
  if (!player || mode === 'menu') return;
  if (!paused) {
    if (mode === 'explore') updateExploration(dt);
    if (mode === 'battle' && battle.resolving && (battle.resolveIn -= dt) <= 0) resolveRound();
    hudTime -= dt;
    if (hudTime <= 0) { hudTime = .14; updateHud(); }
    if (toastTime > 0 && (toastTime -= dt) <= 0) setVisible('toast', false);
    for (const a of actors) animateActor(a, dt);
    if (room?.remoteTargets && mode === 'explore') {
      for (const [id, target] of room.remoteTargets) {
        const remote = contestantActors.get(id);
        if (!remote || remote === player) continue;
        remote.x = damp(remote.x, target.x, 12, dt);
        remote.z = damp(remote.z, target.z, 12, dt);
      }
    }
    updateEffects(dt);
    clock += dt;
  }
  engineCore.visible = run.stage === 'tournament';
  if (!reducedMotion) engineCore.rotation.set(.32, clock * .66, .26);
  stormWall.scale.set(run.radius, 1, run.radius);
  stormWall.material.uniforms.time.value = clock;
  const marker = objectivePoint();
  beacon.visible = beaconRing.visible = mode === 'explore';
  beacon.position.set(marker.x, 6.35, marker.z);
  beaconRing.position.set(marker.x, .22, marker.z);
  placeBattleMarkers();
  updateCamera(paused ? 0 : dt);
  layoutBattleUi();
  streets.update(clock, .12 + (110 - run.radius) / 200, camera);
  renderer.render(scene, camera);
}
updateVisibility();
const inviteCode = roomCodeFromLocation();
if (inviteCode) { $('joinRoomPanel').classList.remove('hidden'); $('roomCodeInput').value = inviteCode; createOrJoinRoom(inviteCode, 'guest'); }
if (devMode) startRun(new URLSearchParams(location.search).get('seed') || $('devSeed').value || '1', true);
requestAnimationFrame(frame);
})();
}
