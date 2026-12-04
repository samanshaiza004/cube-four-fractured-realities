'use strict';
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
const BUILDING_NAMES = ['CUBE TOWER', 'BAKA MART', 'VOID FM', 'HOTEL NEIGH', 'PIXEL LAB', 'KAWAII CAFE', 'GREENHOUSE', 'NEON BANK'];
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
for (const [x, z] of [[-24, 24], [24, -24]]) { addSolid(x - 3.85, x + 3.85, z - 3.85, z + 3.85, 0, .74); addSolid(x - 1.1, x + 1.1, z - 1.1, z + 1.1, .74, 3.6); }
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
const ENGINE = { x: 48, z: 0 };
const CHECKPOINT = { x: 0, z: 3 };
const MEETING = { x: 20, z: -3 };
const SPAWN = { x: 2.8, z: 43 };
const TAXI_START = { x: 2.8, z: 37 };
const keys = new Set();
const stick = { x: 0, y: 0, id: null };
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let useTouch = touchDevice, lookPointer = null, brake = false, sprint = false;
let mode = 'menu', paused = false, selectedLead = 0, player, run, battle, taxi, patrol, friend;
let actors = [], vehicles = [], props = [], effectsInScene = [];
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

function startRun() {
  for (const model of props) scene.remove(model);
  for (const effect of effectsInScene) removeEffect(effect);
  props = []; actors = []; vehicles = []; effectsInScene = [];
  player = actor(LEADS[selectedLead].name, 'player', selectedLead, SPAWN, 130);
  Object.assign(player, { ammo: 5, reserve: 12, medkits: 1, focus: 5, pulseCount: 0, car: null });
  taxi = car('Yellow taxi', TAXI_START, 0, '#ffd14c', 'sedan');
  taxi.model.add(taxiSign());
  patrol = car('Vice Patrol', { x: -3.9, z: -19 }, Math.PI, '#e8e7fc', 'police');
  car('Parked coupe', { x: 31, z: 5.5 }, -Math.PI / 2, '#89e9f8', 'sport');
  car('Parked sedan', { x: 52, z: -15 }, 0, '#ee73b9', 'sedan');
  const friendIndex = (selectedLead + 1) % LEADS.length;
  friend = actor(LEADS[friendIndex].name, 'friend', friendIndex, MEETING, 65);
  friend.model.visible = false;
  const local = actor('Mara, the corner vendor', 'civilian', 2, { x: -6.2, z: 36 }, 40);
  local.vendor = true;
  actor('Taxi driver', 'civilian', 4, { x: 4.9, z: 38 }, 40);
  actor('A local', 'civilian', 0, { x: 35, z: -6.8 }, 40);
  const rivals = [
    actor('Glass Jackal', 'rival', 1, { x: -18, z: 2 }, 42, 'Impact', 'Gun'),
    actor('Static Saint', 'rival', 3, { x: 48, z: 29 }, 46, 'Gun', 'Pulse'),
    actor('Neon Viper', 'rival', 0, { x: -29, z: -4 }, 38, 'Gun', 'Mirror')
  ];
  rivals.forEach((a, i) => {
    a.route = [[a.x, a.z], i === 1 ? [48, 3] : [-1, a.z], [42 - i * 4, i - 1]];
    a.routeIndex = 1;
  });
  worldProp(part(BOX, '#66516e', 0, 0, 0, 2.5, 1.12, 1.1), 7, 3).position.y = .56;
  worldProp(part(BOX, '#66516e', 0, 0, 0, 1.1, 1.12, 2.5), 52.5, 2).position.y = .56;
  run = { stage: 'taxi', time: 0, radius: 110, wanted: 0, elims: 0, ally: null, assist: 0,
    nextSkirmish: 72, cooldown: 0, radio: 'Brendan: Yellow cab. Follow that road north to the crossing.', vendorUsed: false };
  battle = null; paused = false; camYaw = 0; camPitch = -.2; needsCamera = true;
  toastTime = 0;
  Sfx.init(); Sfx.setVolume(volume);
  explore();
}

const OBJECTIVES = {
  taxi: ['Act II · Vice', 'Steal the yellow taxi'],
  drive: ['Act II · Vice', 'Drive north to the intersection'],
  meet: ['Act III · A familiar voice', 'Find your friend at the crosswalk'],
  engine: ['Act IV · Convergence', 'Reach the Reality Engine']
};
function objectivePoint() {
  if (run.stage === 'taxi') return taxi;
  if (run.stage === 'drive') return CHECKPOINT;
  if (run.stage === 'meet') return MEETING;
  return ENGINE;
}
function explore() {
  mode = 'explore';
  clearInput();
  updateVisibility();
  updateHud();
  syncAudio();
}
function updateVisibility() {
  const playable = mode === 'explore' || mode === 'battle';
  document.body.classList.toggle('touch', useTouch);
  setVisible('menu', mode === 'menu');
  setVisible('story', mode === 'story');
  setVisible('hud', playable && !paused);
  setVisible('battle', mode === 'battle' && !paused);
  setVisible('pause', paused);
  setVisible('results', mode === 'results');
  setVisible('touch', useTouch && mode === 'explore' && !paused);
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
  Object.assign(player, { x: exit.x, z: exit.z, car: null, yaw: c.yaw });
  camYaw = c.yaw;
  syncAudio();
}
function eligibleCar() {
  return vehicles.find(c => c !== patrol && gap(player, c) < 3.8 && (run.stage !== 'taxi' || c === taxi));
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
  player.car = c;
  player.x = c.x; player.z = c.z;
  camYaw = c.yaw;
  if (!c.stolen) {
    c.stolen = true;
    run.wanted = Math.max(1, run.wanted);
    if (c === taxi && run.stage === 'taxi') {
      run.stage = 'drive';
      run.radio = 'Brendan: Driver called it in. Keep north. Patrol’s coming from the other side.';
      Sfx.siren();
    }
    say(c.name + ' stolen. Police alerted.');
  }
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
  run.time += dt;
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
  if (!run || player.car && run.stage !== 'drive' && run.stage !== 'engine') return null;
  if (run.stage === 'drive' && gap(player, CHECKPOINT) < 14) return { label: 'Approach the crossing', act: checkpointBattle };
  if (run.stage === 'meet' && gap(player, MEETING) < 4.6) return { label: 'Talk to ' + friend.name, act: meetFriend };
  if (run.stage === 'engine' && gap(player, ENGINE) < 6) return { label: 'Enter the Reality Engine', act: convergence };
  const vendor = actors.find(a => a.vendor);
  if (!player.car && !run.vendorUsed && gap(player, vendor) < 4) return { label: 'Talk to Mara', act: vendorScene };
  const c = !player.car && eligibleCar();
  if (c && c === taxi && run.stage === 'taxi') return { label: 'Steal the taxi', act: useVehicle };
  return null;
}
function interact() {
  if (mode === 'explore' && !paused) interaction()?.act();
}
function vendorScene() {
  storyScreen('Vice · Corner shop', 'Mara', '“Take the first aid kit. Anyone borrowing my taxi can do me one favor and bring it back in one piece.”', [
    ['Take the kit and spare rounds', () => {
      player.medkits++; player.reserve += 4; run.vendorUsed = true; explore(); say('First aid kit and 4 rounds received.');
    }]
  ]);
}
function meetFriend() {
  storyScreen('Act III · A familiar voice', friend.name, LEADS[friend.outfit].radio + ' “That rival behind the barrier is between me and the ladder. Can you cover me?”', [
    ['Stay and help', helpBattle],
    ['Go ahead to the Engine', () => { friend.model.visible = false; unlockEngine('Brendan: Head east. The next safe circle is centered on that purple light.'); explore(); }]
  ]);
}
function unlockEngine(text) {
  run.stage = 'engine';
  run.radio = text;
}
function convergence() {
  stopCar();
  storyScreen('Act IV · The final circle', 'The Reality Engine', 'The four cubes lock into place. Beyond the glass, each of you sees the others disappear. Nathan understands first. The storm is what happens when all four of you try to keep each other. The Engine can send one person home carrying everyone’s memories.', [
    ['Face the others', finalBattle]
  ]);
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
function recover(hp, focus) {
  player.hp = Math.min(player.maxHp, player.hp + hp);
  player.focus = Math.min(5, player.focus + focus);
  player.reserve += 2;
}
function moveTo(a, p) {
  a.x = p.x; a.z = p.z; a.speed = 0;
}
function beginBattle(title, enemies, positions, onWin, opening, final = false) {
  mode = 'battle';
  clearInput(); unlock(); syncAudio();
  setVisible('toast', false);
  battle = { title, enemies, positions, onWin, final, log: opening, round: 1, moved: false, bonusUsed: false,
    guarding: false, decoy: false, place: 0, actions: 1, target: enemies[0], resolving: false };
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
    a.intentDamage = (a.kind === 'lead' ? 13 : a.kind === 'police' ? 10 : 11) + (battle.round + i) % 3 * 2;
  });
}
function isNear(a) { return gap(player, a) <= 4.4; }
function moveInBattle(index) {
  if (battle.resolving || battle.moved || index === battle.place) return;
  moveTo(player, battle.positions[index]);
  battle.place = index;
  battle.moved = true;
  renderBattle();
}
function hitTarget(target, amount, type) {
  const exploited = type === target.weakness;
  const damage = Math.min(target.hp, amount + (exploited ? 8 : 0));
  target.hp -= damage;
  if (exploited) target.known = true;
  if (target.hp <= 0) {
    if (target.kind !== 'police') run.elims++;
    Sfx.elim();
  }
  if (exploited && !battle.bonusUsed) {
    battle.actions++;
    battle.bonusUsed = true;
    battle.log = target.name + ' takes ' + damage + '. Weakness hit: one extra action.';
  } else {
    battle.log = target.name + ' takes ' + damage + (target.hp <= 0 ? ' and is out.' : '.');
  }
  return exploited;
}
function shoot(target) {
  player.ammo--;
  hitTarget(target, 18, 'Gun');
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
    hitTarget(target, 23, lead.type);
  } else if (lead.name === 'Saman') {
    hitTarget(target, 22, lead.type);
    battle.decoy = true;
    battle.log += ' A decoy is ready.';
  } else if (lead.name === 'Kevin') {
    target.known = true;
    hitTarget(target, 24, lead.type);
    if (++player.pulseCount % 3 === 0) {
      player.hp = Math.max(0, player.hp - 8);
      battle.log += ' Floral overload costs 8 HP.';
    }
  } else {
    target.postponed = true;
    hitTarget(target, 20, lead.type);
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

const COMMANDS = [
  { name: 'Shoot', help: () => '18 Gun · ' + player.ammo + '/5 rounds', use: shoot, can: () => player.ammo > 0 },
  { name: 'Strike', help: a => isNear(a) ? '20 Impact' : 'Move closer first', use: strike, can: isNear },
  { name: 'Read', help: () => 'Reveal target weakness', use: a => { a.known = true; battle.log = a.name + ' is weak to ' + a.weakness + '.'; },
    can: a => !a.known },
  { name: 'Cube power', label: () => LEADS[player.outfit].skill, help: () => LEADS[player.outfit].help + ' · ' + player.focus + ' Focus',
    use: usePower, can: () => player.focus > 0 },
  { name: 'Reload', help: () => player.reserve + ' spare rounds', use: () => {
    const count = Math.min(5 - player.ammo, player.reserve); player.reserve -= count; player.ammo += count;
    battle.log = 'Reloaded ' + count + ' rounds.';
  }, can: () => player.ammo < 5 && player.reserve > 0 },
  { name: 'Guard', help: () => 'Halve damage this round', use: () => { battle.guarding = true; battle.log = 'Guard up.'; }, can: () => !battle.guarding },
  { name: 'First aid', help: () => 'Restore 40 HP · ' + player.medkits + ' left', use: () => {
    player.medkits--; player.hp = Math.min(player.maxHp, player.hp + 40); battle.log = 'First aid used.';
  }, can: () => player.hp < player.maxHp && player.medkits > 0 },
  { name: 'Call friend', show: () => Boolean(run.assist), help: () => run.ally.name + ' hits and interrupts once', use: useAssist, can: target => target.outfit !== run.ally.outfit || target.kind !== 'lead' },
  { name: 'End turn', help: () => 'Resolve enemy actions', use: null, can: () => true }
];
function command(definition) {
  if (mode !== 'battle' || paused || battle.resolving) return;
  const target = battle.target;
  if (!target || target.hp <= 0 || !definition.can(target)) return;
  if (!definition.use) { enemyRound(); return; }
  battle.actions--;
  definition.use(target);
  updateHud();
  if (player.hp <= 0) { finish(false, 'Floral overload'); return; }
  if (!liveTargets().length) { winBattle(); return; }
  if (!liveTargets().includes(target)) battle.target = liveTargets()[0];
  if (battle.actions <= 0) enemyRound();
  else renderBattle();
}
function enemyRound() {
  const current = battle;
  current.resolving = true;
  renderBattle();
  current.resolveIn = reducedMotion ? .08 : .62;
}
function resolveRound() {
  const notes = [];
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
    }
    target.hp = Math.max(0, target.hp - damage);
    attackFx(a, target, '#ff70bd', shooting);
    notes.push(a.name + ' hit ' + (target === player ? 'you' : target.name) + ' for ' + damage + '.');
    if (target.hp <= 0) {
      if (target === player) { finish(false, a.name); return; }
      notes.push(target.name + ' is out.');
    }
  }
  const stormDamage = advanceStorm(6);
  if (stormDamage > 0) notes.push('Storm damage: ' + Math.ceil(stormDamage) + '.');
  if (player.hp <= 0) { finish(false, 'The reality storm'); return; }
  if (battle.final && battle.round % 3 === 0) {
    const strain = Math.floor(battle.round / 3) * 5;
    for (const a of [player, ...liveTargets()]) a.hp = Math.max(0, a.hp - strain);
    notes.push('The Engine drains ' + strain + ' HP from everyone.');
    if (player.hp <= 0) { finish(false, 'The Reality Engine'); return; }
  }
  if (!liveTargets().length) { winBattle(); return; }
  Object.assign(battle, { round: battle.round + 1, moved: false, guarding: false, bonusUsed: false,
    actions: 1, resolving: false, log: notes.join(' ') || 'Your turn.' });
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
function renderBattle() {
  const active = document.activeElement;
  const focusId = active?.dataset.battleControl || battle.focusId;
  battle.focusId = focusId;
  const setGroup = (id, buttons) => $(id).replaceChildren(...buttons);
  const waiting = battle.resolving;
  $('battleTitle').textContent = battle.title;
  $('round').textContent = 'Round ' + battle.round + ' · ' + (waiting ? 'Enemy actions' : battle.actions + ' action' + (battle.actions === 1 ? '' : 's'));
  $('battleLog').textContent = battle.log;
  setGroup('targets', liveTargets().map((a, i) => {
    const intent = a.postponed ? 'Interrupted' : a.intentType + ' → ' + (a.target === player ? 'you' : a.target.name);
    const button = battleButton(a.name + ' · ' + a.hp + ' HP', intent + (a.known ? ' · Weak: ' + a.weakness : ''), () => {
      battle.target = a; renderBattle();
    });
    button.dataset.battleControl = 'target-' + i;
    button.setAttribute('aria-pressed', a === battle.target);
    button.disabled = waiting;
    return button;
  }));
  setGroup('positions', battle.positions.map((p, i) => {
    const button = battleButton(p.name, null, () => moveInBattle(i));
    button.dataset.battleControl = 'position-' + i;
    button.setAttribute('aria-current', battle.place === i);
    button.disabled = waiting || battle.moved || battle.place === i;
    return button;
  }));
  setGroup('commands', COMMANDS.filter(c => !c.show || c.show()).map(c => {
    const button = battleButton(c.label?.() || c.name, c.help(battle.target), () => command(c));
    button.dataset.battleControl = c.name;
    button.disabled = waiting || !c.can(battle.target);
    return button;
  }));
  if (focusId && !waiting) {
    const next = [...$('battle').querySelectorAll('button')].find(b => b.dataset.battleControl === focusId && !b.disabled);
    (next || $('commands').querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
  }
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
  mode = 'menu'; paused = false; battle = null;
  clearInput(); unlock(); syncAudio(); updateVisibility();
  $('playBtn').focus();
}
function chooseLead(index) {
  selectedLead = index;
  for (const [i, button] of [...$('crew').children].entries()) button.setAttribute('aria-pressed', i === index);
}
$('crew').replaceChildren(...LEADS.map((lead, i) => {
  const button = battleButton(lead.name, lead.skill, () => chooseLead(i));
  button.style.setProperty('--crew', lead.color);
  button.title = lead.title + ' · ' + lead.help;
  return button;
}));
chooseLead(0);
$('playBtn').onclick = () => prologue();
$('touchToggle').onclick = () => { useTouch = !useTouch; updateVisibility(); };
$('againBtn').onclick = startRun;
$('pauseBtn').onclick = () => setPaused(true);
$('resumeBtn').onclick = () => setPaused(false);
$('quitBtn').onclick = $('menuBtn').onclick = mainMenu;
$('prompt').onclick = interact;
$('vehicleTouch').onclick = useVehicle;

function rotateLook(dx, dy, scale = .0038) {
  camYaw -= dx * scale;
  camPitch = clamp(camPitch - dy * scale, -.65, .12);
}
const preventDefault = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
const battleKeys = ['Shoot', 'Strike', 'Read', 'Cube power', 'Reload', 'Guard', 'First aid', 'Call friend', 'End turn'];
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
  const side = clamp(Number(keys.has('KeyD')) - Number(keys.has('KeyA')) + stick.x, -1, 1);
  const ahead = clamp(Number(keys.has('KeyW')) - Number(keys.has('KeyS')) + stick.y, -1, 1);
  camYaw += (Number(keys.has('ArrowLeft')) - Number(keys.has('ArrowRight'))) * dt * 1.75;
  camPitch = clamp(camPitch + (Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'))) * dt, -.65, .12);
  if (player.car) drive(player.car, dt, ahead, -side);
  else {
    const f = forward(camYaw);
    const speed = sprint || keys.has('ShiftLeft') || keys.has('ShiftRight') ? 8.4 : 5.4;
    walk(player, f.x * ahead - f.z * side, f.z * ahead + f.x * side, speed, dt);
  }

  if (run.stage === 'drive') {
    // Let the patrol arrive from the far end of the street while the taxi approaches.
    patrol.z = Math.min(-4, patrol.z + dt * 6);
    patrol.model.position.z = patrol.z;
    if (player.car && gap(player, CHECKPOINT) <= 7.2) { checkpointBattle(); return; }
  }
  const driver = actors.find(a => a.name === 'Taxi driver');
  if (taxi.stolen && driver.z < 45) walk(driver, 0, 1, 3, dt);
  else driver.speed = 0;
  const local = actors.find(a => a.name === 'A local');
  const direction = local.z < -7.4 ? 1 : local.z > -5.4 ? -1 : local.walkDirection || 1;
  local.walkDirection = direction; walk(local, 0, direction, .85, dt);

  if (run.stage === 'engine' && run.cooldown <= 0 && !player.car && gap(player, ENGINE) > 8) {
    const enemy = actors.find(a => a.route && a.hp > 0 && gap(a, player) < 8 && clearWalk(a, player));
    if (enemy) { roamingBattle(enemy); return; }
  }
  advanceStorm(dt);
  if (player.hp <= 0) finish(false, 'The reality storm');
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
  mapDot(player.x, player.z, 5.5, '#69eaff');
  mapCtx.fillStyle = '#f7f0ff'; mapCtx.font = 'bold 16px system-ui'; mapCtx.fillText('N', 8, 22);
}
function updateHud() {
  if (!run || (mode !== 'explore' && mode !== 'battle')) return;
  const [label, goal] = OBJECTIVES[run.stage];
  const point = objectivePoint();
  const outside = gap(player, ENGINE) > run.radius;
  const living = actors.filter(a => a.hp > 0 && (a.route || a.kind === 'lead')).length + (battle?.final ? 1 : 4);
  $('stageLabel').textContent = label;
  $('objective').textContent = mode === 'battle' ? player.name + ' · ' + battle.title : goal + ' · ' + Math.round(gap(player, point)) + ' m';
  $('radioText').textContent = mode === 'battle'
    ? (outside ? 'Outside the safe circle. Rounds cost storm damage.' : 'Choose a position, then spend an action.')
    : run.radio;
  $('numbers').textContent = Math.ceil(player.hp) + '/' + player.maxHp + ' HP · ' + player.focus + ' Focus · ' + living + ' left · ' +
    (outside ? 'In storm' : run.time <= 32 ? 'Storm in ' + fmtTime(32 - run.time) : 'Circle ' + Math.ceil(run.radius) + ' m') +
    (run.wanted ? ' · Wanted ★' : '') + (player.car ? ' · ' + Math.round(Math.abs(player.car.speed) * 2.24) + ' mph' : '');
  $('stormTint').style.opacity = outside ? .8 : 0;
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
    const living = liveTargets();
    const x = (player.x + living.reduce((sum, a) => sum + a.x, 0)) / (living.length + 1);
    const z = (player.z + living.reduce((sum, a) => sum + a.z, 0)) / (living.length + 1);
    const portrait = camera.aspect < 1;
    if (portrait && (!camera.view?.enabled || camera.view.fullWidth !== innerWidth || camera.view.fullHeight !== innerHeight)) {
      camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * .11, innerWidth, innerHeight);
    } else if (!portrait && camera.view?.enabled) camera.clearViewOffset();
    cameraAim.set(x, .7, z + (portrait ? 7 : 6));
    cameraTarget.set(x + 2.8, portrait ? 19 : 13, z + (portrait ? 24 : 16));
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
  else camera.position.lerp(cameraTarget, 1 - Math.exp(-dt * 9));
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
  enemyRing.visible = Boolean(battle);
  if (battle) enemyRing.position.set(battle.target.x, battle.target.y + .19, battle.target.z);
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
    updateEffects(dt);
    clock += dt;
  }
  engineCore.visible = run.stage === 'engine';
  if (!reducedMotion) engineCore.rotation.set(.32, clock * .66, .26);
  stormWall.scale.set(run.radius, 1, run.radius);
  stormWall.material.uniforms.time.value = clock;
  const marker = objectivePoint();
  beacon.visible = beaconRing.visible = mode === 'explore';
  beacon.position.set(marker.x, 6.35, marker.z);
  beaconRing.position.set(marker.x, .22, marker.z);
  placeBattleMarkers();
  updateCamera(dt);
  streets.update(clock, .12 + (110 - run.radius) / 200, camera);
  renderer.render(scene, camera);
}
updateVisibility();
requestAnimationFrame(frame);
})();
