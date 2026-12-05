'use strict';
(function exposeCubeCompetition(root, build) {
  const api = build();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CubeCompetition = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function buildCubeCompetition() {
  const LEADS = Object.freeze(['ethan', 'saman', 'kevin', 'nathan']);
  const COMPANIONS = Object.freeze([
    ['yukari', 'Yukari Takeba', 'Persona 3', 'Fateful Wind', 'Medic', 'Pulse', 12, 68],
    ['chie', 'Chie Satonaka', 'Persona 4', 'Galactic Punt', 'Striker', 'Impact', 18, 82],
    ['yosuke', 'Yosuke Hanamura', 'Persona 4', 'Tentarafoo', 'Trickster', 'Mirror', 14, 72],
    ['ryuji', 'Ryuji Sakamoto', 'Persona 5', 'Skull Cracker', 'Striker', 'Impact', 19, 84],
    ['makoto', 'Makoto Niijima', 'Persona 5', 'Frei', 'Striker', 'Pulse', 17, 78],
    ['morgana', 'Morgana', 'Persona 5', 'Lucky Punch', 'Medic', 'Void', 11, 66],
    ['ichiban', 'Ichiban Kasuga', 'Like a Dragon', 'Peerless Resolve', 'Striker', 'Impact', 19, 88],
    ['saeko', 'Saeko Mukoda', 'Like a Dragon', 'Rose Stinger', 'Medic', 'Mirror', 12, 72],
    ['namba', 'Namba', 'Like a Dragon', 'Pigeon Storm', 'Trickster', 'Void', 15, 74],
    ['guardian', 'The Guardian', 'Destiny 2', 'Glimmer Shot', 'Striker', 'Gun', 17, 80],
    ['ikora', 'Ikora Rey', 'Destiny 2', 'Nova Burst', 'Striker', 'Pulse', 19, 76],
    ['ghost', 'Ghost', 'Destiny 2', 'Lightwell', 'Medic', 'Void', 10, 62],
    ['sans', 'Sans', 'Undertale', 'Gaster Blaster', 'Trickster', 'Void', 16, 64],
    ['undyne', 'Undyne', 'Undertale', 'Spear Barrage', 'Striker', 'Impact', 18, 82],
    ['toriel', 'Toriel', 'Undertale', 'Warm Hug', 'Medic', 'Mirror', 11, 86]
  ].map(([id, name, source, move, role, type, power, maxHp]) => Object.freeze({
    id, name, source, role, type, power, maxHp,
    skill: Object.freeze({ id: move.toLowerCase().replaceAll(' ', '-'), name: move, type, power }),
    resistances: Object.freeze(role === 'Medic' ? ['Void'] : role === 'Trickster' ? ['Mirror'] : ['Impact'])
  })));

  const LOOT = Object.freeze([
    { id: 'phantom-mask', name: 'Phantom Thief Mask', slot: 'accessory', attack: 5, detail: 'Gun attacks +5' },
    { id: 'tartarus-plate', name: 'Tartarus Plate', slot: 'armor', defense: 4, detail: 'Reduce hits by 4' },
    { id: 'ghost-shell', name: 'Ghost Shell', slot: 'accessory', support: 3, detail: 'Companion skills +3' },
    { id: 'dragonfish-charm', name: 'Dragonfish Charm', slot: 'accessory', maxHp: 20, detail: 'Lead +20 max HP' },
    { id: 'ammo-case', name: 'Spare Ammo Case', slot: 'weapon', reserve: 8, attack: 1, detail: '+8 rounds, +1 attack' },
    { id: 'first-aid-bento', name: 'First Aid Bento', slot: 'consumable', heal: 28, detail: 'One squad recovery item' },
    { id: 'determination-heart', name: 'Determination Heart', slot: 'accessory', power: 5, detail: 'Cube powers +5' },
    { id: 'ghost-ward', name: 'Ghost’s Ward', slot: 'armor', defense: 2, support: 1, detail: 'Reduce hits by 2; skills +1' }
  ].map(item => Object.freeze(item)));
  const LEAD_SPECS = Object.freeze({
    ethan: { name: 'Ethan', type: 'Impact', weakness: 'Gun', role: 'Reality Breaker', skill: { name: 'Corner Swap', type: 'Impact', power: 23 } },
    saman: { name: 'Saman', type: 'Mirror', weakness: 'Pulse', role: 'Reality Breaker', skill: { name: 'Glass Double', type: 'Mirror', power: 20 } },
    kevin: { name: 'Kevin', type: 'Pulse', weakness: 'Void', role: 'Observer', skill: { name: 'Field Pulse', type: 'Pulse', power: 22 } },
    nathan: { name: 'Nathan', type: 'Void', weakness: 'Impact', role: 'Witness of the Void', skill: { name: 'Borrowed Turn', type: 'Void', power: 19 } }
  });
  const ARENA_POSITIONS = Object.freeze([
    { id: 'west', name: 'West approach', x: 42, z: 0, cover: false },
    { id: 'cube', name: 'Below the Cube', x: 48, z: -2.7, cover: false },
    { id: 'glass', name: 'Glass barrier', x: 52.5, z: 3.45, cover: true },
    { id: 'north', name: 'North approach', x: 47, z: 3.5, cover: false }
  ]);

  const RECRUIT_LOCATIONS = Object.freeze([
    [-44, 43], [-44, 24], [-44, 4], [-44, -16], [0, 43], [0, 24], [0, 8], [0, -8],
    [0, -24], [48, 43], [48, 24], [48, 8], [48, -8], [48, -24], [-44, -4]
  ]);
  const LOOT_LOCATIONS = Object.freeze([
    [-44, 34], [-44, 14], [-44, -10], [0, 34], [0, 14], [0, -10], [48, 34], [48, -14]
  ]);
  const DEFAULT_RULES = Object.freeze({
    circuitTournaments: 3,
    maxLives: 5,
    maxCompanions: 3,
    preparationTicks: 60,
    roundsPerTournament: 5,
    maxHp: 100,
    interactionRange: 4.5,
    walkSpeed: 6,
    vehicleSpeed: 20,
    survivorRecovery: .1,
    knockoutLeadRecovery: .5,
    knockoutCompanionRecovery: .3,
    restRecovery: .15
  });
  const WORLD_BOUNDS = Object.freeze({ minX: -49, maxX: 57, minZ: -25, maxZ: 52 });

  function normalizeSeed(seed) {
    if (typeof seed === 'number' && Number.isFinite(seed)) return seed >>> 0;
    const value = String(seed ?? 'cube');
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function random(state) {
    let value = state.rngState = (state.rngState + 0x6D2B79F5) >>> 0;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  }
  function shuffled(state, values) {
    const result = [...values];
    for (let index = result.length - 1; index > 0; index--) {
      const other = Math.floor(random(state) * (index + 1));
      [result[index], result[other]] = [result[other], result[index]];
    }
    return result;
  }

  function createCircuit(seed, rules = {}) {
    const configuredRules = { ...DEFAULT_RULES, ...rules };
    for (const key of Object.keys(DEFAULT_RULES)) {
      const fraction = ['survivorRecovery', 'knockoutLeadRecovery', 'knockoutCompanionRecovery', 'restRecovery'].includes(key);
      if ((['interactionRange', 'walkSpeed', 'vehicleSpeed'].includes(key) && (!Number.isFinite(configuredRules[key]) || configuredRules[key] <= 0)) ||
          (fraction && (!Number.isFinite(configuredRules[key]) || configuredRules[key] < 0 || configuredRules[key] > 1)) ||
          (!fraction && !['interactionRange', 'walkSpeed', 'vehicleSpeed'].includes(key) && (!Number.isInteger(configuredRules[key]) || configuredRules[key] < 1))) {
        throw new RangeError('Rule ' + key + ' must be a positive integer.');
      }
    }
    const normalizedSeed = normalizeSeed(seed);
    const state = {
      version: 1,
      seed: normalizedSeed,
      rngState: normalizedSeed,
      rules: configuredRules,
      phase: 'preparation',
      tournament: 0,
      tick: 0,
      preparation: { ticksRemaining: configuredRules.preparationTicks },
      contestants: [],
      resources: COMPANIONS.map((member, index) => ({
        id: 'recruit:' + member.id, type: 'companion', unique: true,
        itemId: member.id, name: member.name, location: { x: RECRUIT_LOCATIONS[index][0], z: RECRUIT_LOCATIONS[index][1] },
        claimedBy: null
      })).concat(LOOT.map((item, index) => ({
        id: 'loot:' + item.id, type: 'loot', unique: true,
        itemId: item.id, name: item.name, location: { x: LOOT_LOCATIONS[index][0], z: LOOT_LOCATIONS[index][1] },
        claimedBy: null
      })), [
        { id: 'training:dojo', type: 'training', name: 'Frisco Dojo', location: { x: 0, z: 12 }, trainedBy: [] },
        { id: 'clinic:urgent-care', type: 'clinic', name: 'Vice Urgent Care', location: { x: -44, z: -12 }, restedBy: [] },
        { id: 'shop:mara', type: 'shop', name: 'Mara’s Corner Shop', location: { x: -6, z: 36 }, claimedBy: null,
          stock: [{ itemId: 'field-kit', name: 'Field Kit', slot: 'consumable', cost: 20, heal: 24, remaining: 3 }, { itemId: 'ammo-box', name: 'Ammo Box', slot: 'consumable', cost: 12, reserve: 6, remaining: 4 }] },
        { id: 'vehicle:taxi', type: 'vehicle', name: 'Yellow Taxi', location: { x: 2.8, z: 37 }, stolenBy: null,
          speed: 20, risk: 2 },
        { id: 'vehicle:coupe', type: 'vehicle', name: 'Parked Coupe', location: { x: 31, z: 5.5 }, stolenBy: null,
          speed: 25, risk: 2 },
        { id: 'vehicle:sedan', type: 'vehicle', name: 'Parked Sedan', location: { x: 52, z: -15 }, stolenBy: null,
          speed: 18, risk: 1 },
        { id: 'hostile:street-crew', type: 'hostile', name: 'Street Crew', location: { x: -44, z: 8 }, rating: 44, cooldownUntil: 0 },
        { id: 'hostile:patrol', type: 'hostile', name: 'Vice Patrol', location: { x: -3.9, z: -19 }, rating: 52, cooldownUntil: 0 }
      ]),
      worldEvents: [],
      tournamentState: null,
      championId: null
    };
    const playerIndex = Math.floor(random(state) * LEADS.length);
    state.tieOrder = shuffled(state, LEADS);
    state.contestants = LEADS.map((lead, index) => ({
      id: lead,
      lead,
      isPlayer: index === playerIndex,
      status: 'active',
      hp: configuredRules.maxHp,
      maxHp: configuredRules.maxHp,
      lives: configuredRules.maxLives,
      location: { x: [-44, 48, 0, 0][index], z: [43, 28, -20, 18][index], zone: ['rail-yard', 'stadium', 'preston-road', 'frisco-square'][index] },
      inventory: { items: [], currency: 30, vehicleId: null, wanted: 0 },
      equipment: { weapon: null, armor: null, accessory: null },
      companions: [],
      progression: { level: 1, xp: 0, upgrades: [] },
      standings: {
        tournamentWins: 0,
        points: 0,
        cumulativeRemainingHp: 0,
        cumulativeHealthRatio: 0,
        knockouts: 0,
        placements: []
      },
      combat: { ammo: 5, reserve: 8, focus: 3, guard: false, knockedOutThisTournament: false },
      nextPrepActionTick: 0,
      restUsed: false
    }));
    return {
      state,
      events: [{ type: 'CircuitCreated', seed: normalizedSeed, playerId: state.contestants[playerIndex].id }]
    };
  }

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function reject(state, message) {
    return { state, events: [{ type: 'ActionRejected', reason: message }] };
  }
  function distance(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  function gearMaxHp(contestant) {
    return Object.values(contestant.equipment).filter(Boolean).reduce((sum, item) => sum + (item.maxHp || 0), 0);
  }
  function rejectAction(state, message) { return reject(state, message); }
  function prepKnockout(state, contestant, cause) {
    contestant.lives = Math.max(0, contestant.lives - 1);
    contestant.standings.knockouts++;
    contestant.combat.knockedOutThisTournament = true;
    if (contestant.lives === 0) {
      contestant.status = 'eliminated';
      contestant.hp = 0;
      for (const member of contestant.companions) member.hp = 0;
    } else {
      contestant.hp = Math.ceil(contestant.maxHp * state.rules.knockoutLeadRecovery);
      for (const member of contestant.companions) member.hp = Math.ceil(member.maxHp * state.rules.knockoutCompanionRecovery);
    }
    return { type: 'ContestantKnockedOut', contestantId: contestant.id, cause, livesRemaining: contestant.lives, permanentlyEliminated: contestant.status === 'eliminated' };
  }
  function applyPreparation(state, choice) {
    if (!choice || !choice.contestantId || !choice.action) return reject(state, 'Choose a contestant and preparation action.');
    if (state.phase !== 'preparation' || state.preparation.ticksRemaining <= 0) return reject(state, 'Preparation is closed.');
    const contestant = state.contestants.find(person => person.id === choice.contestantId);
    if (!contestant || contestant.status !== 'active' || contestant.lives <= 0) return reject(state, 'Contestant is eliminated.');
    if (contestant.nextPrepActionTick > state.tick) return reject(state, 'Contestant needs time before another preparation action.');
    if (choice.action === 'equip') {
      const index = contestant.inventory.items.findIndex(item => item.id === choice.itemId);
      if (index < 0) return reject(state, 'That item is not in the contestant inventory.');
      const item = contestant.inventory.items[index];
      if (!contestant.equipment[item.slot] && !['weapon', 'armor', 'accessory'].includes(item.slot)) {
        return reject(state, 'That item cannot be equipped.');
      }
      const next = clone(state);
      const owner = next.contestants.find(person => person.id === contestant.id);
      const [equipped] = owner.inventory.items.splice(index, 1);
      const priorMaxHp = owner.maxHp;
      const replaced = owner.equipment[equipped.slot];
      owner.equipment[equipped.slot] = equipped;
      if (replaced) owner.inventory.items.push(replaced);
      owner.maxHp = next.rules.maxHp + (owner.progression.maxHpBonus || 0) + gearMaxHp(owner);
      owner.hp = Math.min(owner.maxHp, owner.hp + Math.max(0, owner.maxHp - priorMaxHp));
      owner.nextPrepActionTick = next.tick + 1;
      return { state: next, events: [{ type: 'EquipmentChanged', contestantId: owner.id, itemId: equipped.id, previousItemId: replaced?.id || null }] };
    }
    const resource = state.resources.find(node => node.id === choice.resourceId);
    if (!resource || distance(contestant.location, resource.location) > state.rules.interactionRange) {
      return reject(state, 'Resource is unavailable or out of reach.');
    }
    if (choice.action === 'claim' && resource.claimedBy) return reject(state, 'That limited resource has already been claimed.');
    if (choice.action === 'claim' && resource.type === 'companion' && contestant.companions.length >= state.rules.maxCompanions) {
      return reject(state, 'Squad is already at its companion limit.');
    }
    if (choice.action === 'claim' && resource.type !== 'companion' && resource.type !== 'loot') {
      return reject(state, 'That resource requires a different action.');
    }
    if (choice.action === 'buy') {
      if (resource.type !== 'shop') return reject(state, 'That is not a shop.');
      const stock = resource.stock.find(item => item.itemId === choice.itemId);
      if (!stock || stock.remaining <= 0) return reject(state, 'That item is not in stock.');
      if (contestant.inventory.currency < stock.cost) return reject(state, 'Not enough cash.');
    } else if (choice.action === 'train') {
      if (resource.type !== 'training') return reject(state, 'That is not a training location.');
      const key = contestant.id + ':' + state.tournament;
      if (resource.trainedBy.includes(key)) return reject(state, 'This contestant already trained during the current preparation period.');
      if (contestant.inventory.currency < 10) return reject(state, 'Training costs $10.');
      const member = contestant.companions.find(person => person.id === choice.targetId);
      if (choice.targetId !== 'lead' && (!member || member.level >= 5)) return reject(state, 'Choose a trainable lead or companion.');
    } else if (choice.action === 'rest') {
      if (resource.type !== 'clinic') return reject(state, 'That is not a clinic.');
      if (resource.restedBy.includes(contestant.id + ':' + state.tournament)) return reject(state, 'This contestant already used the clinic this preparation period.');
      if (contestant.inventory.currency < 10) return reject(state, 'Clinic recovery costs $10.');
    } else if (choice.action === 'steal-vehicle') {
      if (resource.type !== 'vehicle') return reject(state, 'That is not a vehicle.');
      if (resource.stolenBy) return reject(state, 'That vehicle is already claimed.');
    } else if (choice.action === 'engage') {
      if (resource.type !== 'hostile') return reject(state, 'That is not an encounter.');
      if (resource.cooldownUntil > state.tick) return reject(state, 'The encounter is not ready yet.');
      if ((resource.engagedBy || []).includes(contestant.id + ':' + state.tournament)) return reject(state, 'This contestant already handled that encounter this preparation period.');
    } else if (!['claim'].includes(choice.action)) {
      return reject(state, 'Unknown preparation action.');
    }

    const next = clone(state);
    const owner = next.contestants.find(person => person.id === contestant.id);
    const node = next.resources.find(item => item.id === resource.id);
    owner.nextPrepActionTick = next.tick + 1;
    if (choice.action === 'buy') {
      const stock = node.stock.find(item => item.itemId === choice.itemId);
      stock.remaining--;
      owner.inventory.currency -= stock.cost;
      owner.inventory.items.push({ ...clone(stock), id: stock.itemId });
      return { state: next, events: [{ type: 'ItemPurchased', contestantId: owner.id, itemId: stock.itemId, cost: stock.cost, currency: owner.inventory.currency }] };
    }
    if (choice.action === 'train') {
      const target = choice.targetId === 'lead' ? owner : owner.companions.find(person => person.id === choice.targetId);
      owner.inventory.currency -= 10;
      owner.progression.xp += 25;
      if (target === owner) {
        owner.progression.level++;
        owner.progression.maxHpBonus = (owner.progression.maxHpBonus || 0) + 8;
        owner.progression.attackBonus = (owner.progression.attackBonus || 0) + 2;
        owner.maxHp += 8; owner.hp = Math.min(owner.maxHp, owner.hp + 8);
      } else {
        target.level++; target.power += 2; target.maxHp += 6; target.hp = Math.min(target.maxHp, target.hp + 6); target.xp += 25;
      }
      node.trainedBy.push(owner.id + ':' + next.tournament);
      return { state: next, events: [{ type: 'TrainingCompleted', contestantId: owner.id, targetId: choice.targetId, level: target === owner ? owner.progression.level : target.level }] };
    }
    if (choice.action === 'rest') {
      owner.inventory.currency -= 10;
      const healed = [];
      const recoverUnit = (unit, maxHp) => {
        const amount = Math.min(maxHp - unit.hp, Math.ceil(maxHp * next.rules.restRecovery));
        if (amount > 0) { unit.hp += amount; healed.push({ id: unit.id || owner.id + ':lead', amount }); }
      };
      recoverUnit(owner, owner.maxHp);
      owner.companions.forEach(member => recoverUnit(member, member.maxHp));
      node.restedBy.push(owner.id + ':' + next.tournament);
      return { state: next, events: [{ type: 'SquadRecovered', contestantId: owner.id, source: 'clinic', healed }] };
    }
    if (choice.action === 'steal-vehicle') {
      node.stolenBy = owner.id;
      owner.inventory.vehicleId = node.id;
      owner.inventory.wanted += node.risk;
      owner.nextPoliceCheckTick = next.tick + 8;
      return { state: next, events: [
        { type: 'VehicleStolen', contestantId: owner.id, vehicleId: node.id, speed: node.speed },
        { type: 'PoliceAlerted', contestantId: owner.id, wanted: owner.inventory.wanted }
      ] };
    }
    if (choice.action === 'engage') {
      const partyPower = 16 + owner.progression.level * 2 + owner.companions.reduce((sum, member) => sum + member.power + (member.level - 1) * 2, 0) +
        Object.values(owner.equipment).filter(Boolean).reduce((sum, item) => sum + (item.attack || 0) + (item.power || 0), 0);
      const roll = Math.floor(random(next) * 16);
      const won = partyPower + roll >= node.rating + owner.inventory.wanted * 3;
      node.engagedBy = [...(node.engagedBy || []), owner.id + ':' + next.tournament];
      node.cooldownUntil = next.tick + 8;
      if (won) {
        owner.inventory.currency += 12;
        owner.progression.xp += 12;
        if (resource.type === 'hostile' && resource.id === 'hostile:patrol') owner.inventory.wanted = Math.max(0, owner.inventory.wanted - 1);
        return { state: next, events: [{ type: 'EncounterWon', contestantId: owner.id, encounterId: node.id, reward: 12 }] };
      }
      owner.hp = Math.max(0, owner.hp - 18);
      owner.combat.ammo = Math.max(0, owner.combat.ammo - 1);
      owner.inventory.currency = Math.max(0, owner.inventory.currency - 8);
      if (node.id === 'hostile:patrol') owner.inventory.wanted++;
      const events = [{ type: 'EncounterLost', contestantId: owner.id, encounterId: node.id, damage: 18, currency: -8 }];
      if (owner.hp === 0) events.push(prepKnockout(next, owner, node.name));
      return { state: next, events };
    }
    if (resource.type === 'companion') {
      const member = COMPANIONS.find(person => person.id === resource.itemId);
      owner.companions.push({ ...clone(member), hp: member.maxHp, level: 1, xp: 0, knockedOut: false });
      node.claimedBy = owner.id;
      return { state: next, events: [{ type: 'CompanionRecruited', contestantId: owner.id, companionId: member.id, resourceId: node.id }] };
    }
    const item = LOOT.find(loot => loot.id === resource.itemId);
    owner.inventory.items.push(clone(item));
    node.claimedBy = owner.id;
    return { state: next, events: [{ type: 'LootClaimed', contestantId: owner.id, itemId: item.id, resourceId: node.id }] };
  }

  function moveContestant(state, contestantId, destination, elapsedSeconds) {
    if (state.phase !== 'preparation') return reject(state, 'Contestants can only travel during preparation.');
    const contestant = state.contestants.find(person => person.id === contestantId && person.status === 'active' && person.lives > 0);
    if (!contestant) return reject(state, 'Contestant is eliminated.');
    if (!destination || !Number.isFinite(destination.x) || !Number.isFinite(destination.z) || !Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) {
      return reject(state, 'Travel needs a valid destination and elapsed time.');
    }
    if (destination.x < WORLD_BOUNDS.minX || destination.x > WORLD_BOUNDS.maxX || destination.z < WORLD_BOUNDS.minZ || destination.z > WORLD_BOUNDS.maxZ) {
      return reject(state, 'Destination is outside Vice.');
    }
    const vehicle = state.resources.find(resource => resource.id === contestant.inventory.vehicleId && resource.stolenBy === contestantId);
    const maxDistance = (vehicle ? Math.max(state.rules.vehicleSpeed, vehicle.speed) : state.rules.walkSpeed) * elapsedSeconds + .2;
    if (distance(contestant.location, destination) > maxDistance) return reject(state, 'Travel exceeds the contestant movement speed.');
    if (distance(contestant.location, destination) < .01) return { state, events: [] };
    const next = clone(state);
    const owner = next.contestants.find(person => person.id === contestantId);
    owner.location = { ...owner.location, x: destination.x, z: destination.z };
    return { state: next, events: [{ type: 'ContestantMoved', contestantId, location: clone(owner.location), vehicleId: vehicle?.id || null }] };
  }

  function advancePreparation(state, ticks, decisionsByTick = []) {
    if (state.phase !== 'preparation') return reject(state, 'Preparation is not active.');
    if (!Number.isInteger(ticks) || ticks < 1) return reject(state, 'Advance by a positive number of ticks.');
    const count = Math.min(ticks, state.preparation.ticksRemaining);
    if (!count) return reject(state, 'Preparation has ended.');
    let next = clone(state);
    const events = [];
    for (let tickIndex = 0; tickIndex < count; tickIndex++) {
      next.tick++;
      for (const contestant of next.contestants) {
        if (contestant.status !== 'active' || contestant.lives <= 0 || contestant.inventory.wanted <= 0 || contestant.nextPoliceCheckTick > next.tick) continue;
        const risk = Math.min(.72, .18 + contestant.inventory.wanted * .14);
        if (random(next) < risk) {
          const damage = Math.min(contestant.hp, 8 + contestant.inventory.wanted * 3);
          const ticket = Math.min(contestant.inventory.currency, 5 + contestant.inventory.wanted * 4);
          contestant.hp -= damage;
          contestant.inventory.currency -= ticket;
          contestant.inventory.wanted = Math.min(5, contestant.inventory.wanted + 1);
          events.push({ type: 'PoliceEncounter', contestantId: contestant.id, damage, ticket, wanted: contestant.inventory.wanted });
          if (contestant.hp <= 0) events.push(prepKnockout(next, contestant, 'Vice police'));
        } else {
          contestant.inventory.wanted = Math.max(0, contestant.inventory.wanted - 1);
          events.push({ type: 'PoliceEvaded', contestantId: contestant.id, wanted: contestant.inventory.wanted });
        }
        contestant.nextPoliceCheckTick = contestant.inventory.wanted ? next.tick + 8 : null;
      }
      const decisions = Array.isArray(decisionsByTick[tickIndex]) ? decisionsByTick[tickIndex] : [];
      for (const decision of decisions) {
        const result = decision.action === 'move'
          ? moveContestant(next, decision.contestantId, decision.to, 1)
          : applyPreparation(next, decision);
        next = result.state;
        events.push(...result.events);
      }
      next.preparation.ticksRemaining--;
    }
    events.push({ type: 'PreparationAdvanced', ticks: count, tick: next.tick, ticksRemaining: next.preparation.ticksRemaining });
    return { state: next, events };
  }

  function leadFighter(contestant) {
    const spec = LEAD_SPECS[contestant.lead];
    const gear = Object.values(contestant.equipment).filter(Boolean);
    return {
      id: contestant.id + ':lead', contestantId: contestant.id, characterId: contestant.lead,
      name: spec.name, role: spec.role, isLead: true, hp: contestant.hp, maxHp: contestant.maxHp,
      type: spec.type, weakness: spec.weakness, resistances: [],
      skill: clone(spec.skill), skillUses: null,
      attackBonus: (contestant.progression.attackBonus || 0) + gear.reduce((sum, item) => sum + (item.attack || 0), 0),
      defenseBonus: gear.reduce((sum, item) => sum + (item.defense || 0), 0),
      supportBonus: gear.reduce((sum, item) => sum + (item.support || 0), 0),
      knockedOut: false
    };
  }
  function companionFighter(contestant, member) {
    return {
      ...clone(member), id: contestant.id + ':' + member.id, characterId: member.id,
      contestantId: contestant.id, isLead: false,
      weakness: member.type === 'Impact' ? 'Void' : member.type === 'Gun' ? 'Mirror' : 'Impact',
      skill: clone(member.skill), skillUses: member.role === 'Medic' ? 2 : 3,
      knockedOut: member.hp <= 0
    };
  }

  function beginTournament(state) {
    if (state.phase !== 'preparation' || state.preparation.ticksRemaining > 0) return reject(state, 'Wait for the preparation period to end.');
    const active = state.contestants.filter(contestant => contestant.status === 'active' && contestant.lives > 0);
    if (!active.length) {
      const next = clone(state);
      next.phase = 'complete';
      return { state: next, events: [{ type: 'CircuitCompleted', reason: 'No contestants remain.' }] };
    }
    const next = clone(state);
    next.tournament++;
    next.phase = 'tournament';
    next.tournamentState = {
      number: next.tournament,
      round: 1,
      maxRounds: next.rules.roundsPerTournament,
      actionsResolved: 0,
      positions: clone(ARENA_POSITIONS),
      squads: active.map((contestant, index) => ({
        contestantId: contestant.id,
        status: 'active',
        positionId: ARENA_POSITIONS[index % ARENA_POSITIONS.length].id,
        fighters: [leadFighter(contestant), ...contestant.companions.map(member => companionFighter(contestant, member))],
        eliminatedRound: null,
        damageDealt: 0,
        intents: null
      }))
    };
    return {
      state: next,
      events: [{ type: 'TournamentStarted', tournament: next.tournament, contestants: active.map(person => person.id), maxRounds: next.rules.roundsPerTournament }]
    };
  }

  function squadById(state, contestantId) {
    return state.tournamentState.squads.find(squad => squad.contestantId === contestantId);
  }
  function leadOf(squad) { return squad.fighters.find(fighter => fighter.isLead); }
  function fighterById(squad, fighterId) {
    if (fighterId === squad.contestantId || fighterId === squad.contestantId + ':lead' || fighterId === 'lead') return leadOf(squad);
    return squad.fighters.find(fighter => fighter.id === fighterId || fighter.characterId === fighterId);
  }
  function actionTarget(state, actorSquad, action) {
    const targetSquad = state.tournamentState.squads.find(squad => squad.contestantId === action.targetId || squad.fighters.some(fighter => fighter.id === action.targetId));
    if (!targetSquad || targetSquad.status !== 'active' || targetSquad.contestantId === actorSquad.contestantId) return null;
    const target = fighterById(targetSquad, action.targetId) || leadOf(targetSquad);
    return target?.hp > 0 ? { squad: targetSquad, fighter: target } : null;
  }
  function positionFor(state, squad, positionId = squad.positionId) {
    return state.tournamentState.positions.find(position => position.id === positionId);
  }
  function validateTournamentActions(state, actions) {
    if (!actions || typeof actions !== 'object' || Array.isArray(actions)) return 'Submit one action for every active squad.';
    const active = state.tournamentState.squads.filter(squad => squad.status === 'active');
    for (const squad of active) {
      const action = actions[squad.contestantId];
      const contestant = state.contestants.find(person => person.id === squad.contestantId);
      if (!action || !['shoot', 'strike', 'skill', 'read', 'guard', 'heal', 'reload'].includes(action.type)) return 'Every active squad needs one legal command.';
      if (action.positionId && !positionFor(state, squad, action.positionId)) return 'Choose a valid battle position.';
      if (action.type === 'shoot' && contestant.combat.ammo <= 0) return contestant.id + ' is out of ammunition.';
      if (action.type === 'skill' && contestant.combat.focus <= 0) return contestant.id + ' is out of Focus.';
      if (action.type === 'reload' && (contestant.combat.ammo >= 5 || contestant.combat.reserve <= 0)) return contestant.id + ' cannot reload.';
      if (action.type === 'heal') {
        const item = contestant.inventory.items.find(entry => entry.id === action.itemId && entry.heal > 0);
        const target = fighterById(squad, action.targetId || squad.contestantId);
        if (!item || !target || target.hp <= 0 || target.hp >= target.maxHp) return contestant.id + ' cannot use that recovery item.';
      }
      if (['shoot', 'strike', 'skill', 'read'].includes(action.type)) {
        const target = actionTarget(state, squad, action);
        if (!target) return contestant.id + ' needs a living rival target.';
        if (action.type === 'strike') {
          const from = positionFor(state, squad, action.positionId);
          const to = positionFor(state, target.squad);
          if (distance(from, to) > 8.5) return contestant.id + ' is too far away to strike.';
        }
      }
    }
    for (const contestantId of Object.keys(actions)) {
      if (!active.some(squad => squad.contestantId === contestantId)) return 'A knocked-out or missing contestant cannot act.';
    }
    return null;
  }
  function knockoutSquad(state, squad, cause, events) {
    if (squad.status !== 'active') return;
    squad.status = 'eliminated';
    squad.eliminatedRound = state.tournamentState.round;
    const contestant = state.contestants.find(person => person.id === squad.contestantId);
    const knockout = prepKnockout(state, contestant, cause);
    knockout.tournament = state.tournament;
    events.push(knockout);
  }
  function applyDamage(state, sourceSquad, targetSquad, targetFighter, baseDamage, attackType, events) {
    if (targetSquad.status !== 'active' || targetFighter.hp <= 0) return 0;
    if (targetSquad.decoy) {
      targetSquad.decoy = false;
      events.push({ type: 'DecoyAbsorbed', contestantId: targetSquad.contestantId, sourceId: sourceSquad.contestantId });
      return 0;
    }
    let damage = Math.max(1, Math.floor(baseDamage));
    const weakness = targetFighter.weakness === attackType;
    const resistance = targetFighter.resistances.includes(attackType);
    if (weakness) damage += 8;
    if (resistance) damage = Math.ceil(damage * .55);
    if (attackType === 'Gun' && targetSquad.positionId === 'glass') damage = Math.ceil(damage * .55);
    if (targetSquad.guarding) damage = Math.ceil(damage * .5);
    if (targetFighter.isLead) damage = Math.max(1, damage - targetFighter.defenseBonus);
    damage = Math.min(targetFighter.hp, damage);
    targetFighter.hp = Math.max(0, targetFighter.hp - damage);
    targetFighter.knockedOut = targetFighter.hp === 0;
    sourceSquad.damageDealt += damage;
    events.push({ type: 'DamageDealt', contestantId: sourceSquad.contestantId, targetContestantId: targetSquad.contestantId,
      fighterId: targetFighter.id, amount: damage, attackType, weakness, resistance });
    if (weakness) events.push({ type: 'WeaknessExploited', contestantId: sourceSquad.contestantId, targetContestantId: targetSquad.contestantId, attackType });
    if (targetFighter.hp === 0) {
      events.push({ type: 'FighterKnockedOut', contestantId: targetSquad.contestantId, fighterId: targetFighter.id, name: targetFighter.name });
      if (targetFighter.isLead) knockoutSquad(state, targetSquad, sourceSquad.contestantId, events);
    }
    return damage;
  }
  function resolveLeadAction(state, squad, action, events) {
    if (squad.status !== 'active') return;
    const contestant = state.contestants.find(person => person.id === squad.contestantId);
    const lead = leadOf(squad);
    if (squad.suppressed) {
      squad.suppressed = false;
      events.push({ type: 'ActionCanceled', contestantId: contestant.id, reason: 'Borrowed Turn' });
      return;
    }
    if (action.type === 'guard') {
      squad.guarding = true;
      events.push({ type: 'SquadGuarded', contestantId: contestant.id });
      return;
    }
    if (action.type === 'reload') {
      const amount = Math.min(5 - contestant.combat.ammo, contestant.combat.reserve);
      contestant.combat.ammo += amount;
      contestant.combat.reserve -= amount;
      events.push({ type: 'AmmoReloaded', contestantId: contestant.id, amount });
      return;
    }
    if (action.type === 'read') {
      const target = actionTarget(state, squad, action);
      if (!target) {
        events.push({ type: 'ActionCanceled', contestantId: contestant.id, reason: 'The selected rival is no longer active.' });
        return;
      }
      leadOf(target.squad).known = true;
      events.push({ type: 'WeaknessRevealed', contestantId: contestant.id, targetContestantId: target.squad.contestantId,
        weakness: leadOf(target.squad).weakness });
      return;
    }
    if (action.type === 'heal') {
      const target = fighterById(squad, action.targetId || contestant.id);
      const itemIndex = contestant.inventory.items.findIndex(item => item.id === action.itemId && item.heal > 0);
      const item = contestant.inventory.items.splice(itemIndex, 1)[0];
      const amount = Math.min(target.maxHp - target.hp, item.heal);
      target.hp += amount;
      target.knockedOut = false;
      events.push({ type: 'SquadHealed', contestantId: contestant.id, fighterId: target.id, amount, itemId: item.id });
      return;
    }
    const target = actionTarget(state, squad, action);
    if (!target) {
      events.push({ type: 'AttackMissed', contestantId: contestant.id, reason: 'Target was knocked out earlier in the round.' });
      return;
    }
    let attackType, damage;
    if (action.type === 'shoot') {
      contestant.combat.ammo--;
      attackType = action.attackType || 'Gun';
      damage = 18 + lead.attackBonus;
    } else if (action.type === 'strike') {
      attackType = action.attackType || 'Impact';
      damage = 20 + lead.attackBonus;
    } else {
      contestant.combat.focus--;
      attackType = lead.skill.type;
      damage = lead.skill.power + lead.attackBonus + Object.values(contestant.equipment).filter(Boolean).reduce((sum, item) => sum + (item.power || 0), 0);
    }
    applyDamage(state, squad, target.squad, target.fighter, damage, attackType, events);
    events.push({ type: 'LeadActionResolved', contestantId: contestant.id, action: action.type, targetId: target.fighter.id, attackType });
    if (action.type === 'skill') {
      const targetLead = leadOf(target.squad);
      if (contestant.lead === 'ethan' && target.squad.status === 'active') {
        const prior = squad.positionId; squad.positionId = target.squad.positionId; target.squad.positionId = prior;
        events.push({ type: 'PositionSwap', contestantId: contestant.id, targetContestantId: target.squad.contestantId });
      } else if (contestant.lead === 'saman' && squad.status === 'active') {
        squad.decoy = true;
        events.push({ type: 'CubePowerActivated', contestantId: contestant.id, power: lead.skill.name });
      } else if (contestant.lead === 'kevin' && target.squad.status === 'active') {
        targetLead.known = true;
      } else if (contestant.lead === 'nathan' && target.squad.status === 'active') {
        target.squad.suppressed = true;
        events.push({ type: 'EnemyTurnDelayed', contestantId: target.squad.contestantId, sourceContestantId: contestant.id });
      }
    }
  }
  function companionTarget(state, ownSquad, preferredSquadId, preferredFighterId) {
    if (preferredSquadId) {
      const preferredSquad = squadById(state, preferredSquadId) || state.tournamentState.squads.find(squad => squad.fighters.some(fighter => fighter.id === preferredSquadId));
      if (preferredSquad && preferredSquad.status === 'active') {
        const preferred = preferredFighterId && fighterById(preferredSquad, preferredFighterId);
        if (preferred?.hp > 0) return { squad: preferredSquad, fighter: preferred };
        const lead = leadOf(preferredSquad);
        if (lead.hp > 0) return { squad: preferredSquad, fighter: lead };
      }
    }
    const targetSquad = state.tournamentState.squads.filter(squad => squad.status === 'active' && squad.contestantId !== ownSquad.contestantId)
      .sort((a, b) => {
        const leadA = leadOf(a), leadB = leadOf(b);
        return leadA.hp / leadA.maxHp - leadB.hp / leadB.maxHp || a.contestantId.localeCompare(b.contestantId);
      })[0];
    return targetSquad ? { squad: targetSquad, fighter: leadOf(targetSquad) } : null;
  }
  function resolveCompanions(state, squad, command, events) {
    if (squad.status !== 'active') return;
    const contestant = state.contestants.find(person => person.id === squad.contestantId);
    const lead = leadOf(squad);
    for (const fighter of squad.fighters.filter(unit => !unit.isLead && unit.hp > 0)) {
      if (squad.status !== 'active') break;
      if (fighter.role === 'Medic' && fighter.skillUses > 0) {
        const wounded = squad.fighters.filter(unit => unit.hp > 0 && unit.hp / unit.maxHp < .82)
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.hp - b.hp)[0];
        if (wounded) {
          const amount = Math.min(wounded.maxHp - wounded.hp, 9 + fighter.level * 2 + Math.floor(lead.supportBonus / 2));
          if (amount > 0) {
            fighter.skillUses--;
            wounded.hp += amount;
            events.push({ type: 'CompanionHealed', contestantId: contestant.id, companionId: fighter.characterId, targetId: wounded.id, amount, usesRemaining: fighter.skillUses });
            continue;
          }
        }
      }
      const target = companionTarget(state, squad, command.targetId, command.targetId);
      if (!target) break;
      const skillReady = fighter.skillUses > 0;
      const attackType = skillReady ? fighter.skill.type : fighter.type;
      const power = skillReady ? fighter.skill.power + (fighter.level - 1) * 2 : Math.ceil(fighter.power * .65);
      if (skillReady) fighter.skillUses--;
      applyDamage(state, squad, target.squad, target.fighter, power + lead.supportBonus, attackType, events);
      events.push({ type: 'CompanionActionResolved', contestantId: contestant.id, companionId: fighter.characterId, skill: skillReady ? fighter.skill.name : 'Basic attack',
        targetId: target.fighter.id, attackType });
    }
  }
  function squadScore(squad) {
    const remainingHp = squad.fighters.reduce((sum, fighter) => sum + fighter.hp, 0);
    const maxHp = squad.fighters.reduce((sum, fighter) => sum + fighter.maxHp, 0);
    const lead = leadOf(squad);
    return { remainingHp, maxHp, ratio: maxHp ? remainingHp / maxHp : 0, leadRatio: lead.maxHp ? lead.hp / lead.maxHp : 0 };
  }
  function tieRank(state, contestantId) { return Math.max(0, state.tieOrder.indexOf(contestantId)); }
  function orderTournament(state, scored) {
    return scored.sort((a, b) => Number(b.squad.status === 'active') - Number(a.squad.status === 'active') ||
      b.score.ratio - a.score.ratio || b.score.leadRatio - a.score.leadRatio || b.squad.damageDealt - a.squad.damageDealt ||
      tieRank(state, a.squad.contestantId) - tieRank(state, b.squad.contestantId));
  }
  function championLeaderboard(state) {
    const eligible = state.contestants.filter(contestant => contestant.status === 'active' && contestant.lives > 0);
    return eligible.sort((a, b) => b.standings.tournamentWins - a.standings.tournamentWins ||
      b.standings.points - a.standings.points || b.standings.cumulativeHealthRatio - a.standings.cumulativeHealthRatio ||
      b.lives - a.lives || tieRank(state, a.id) - tieRank(state, b.id));
  }
  function chooseChampion(state) {
    const leaderboard = championLeaderboard(state).map((contestant, index) => ({
      rank: index + 1, contestantId: contestant.id, lead: contestant.lead, lives: contestant.lives,
      wins: contestant.standings.tournamentWins, points: contestant.standings.points,
      healthRatio: contestant.standings.cumulativeHealthRatio
    }));
    return {
      championId: leaderboard[0]?.contestantId || null,
      leaderboard,
      reason: leaderboard.length ? 'tournament wins, points, cumulative squad health, lives, seeded tie order' : 'no contestant retained a life'
    };
  }
  function recoverContestant(state, contestant, knockedOut) {
    if (contestant.status !== 'active' || contestant.lives <= 0) return;
    const leadRate = knockedOut ? state.rules.knockoutLeadRecovery : state.rules.survivorRecovery;
    const memberRate = knockedOut ? state.rules.knockoutCompanionRecovery : state.rules.survivorRecovery;
    const heal = (unit, rate, knockedOutRate) => {
      const recovery = Math.ceil(unit.maxHp * (unit.hp <= 0 ? knockedOutRate : rate));
      unit.hp = Math.min(unit.maxHp, unit.hp + recovery);
      if (unit.hp > 0) unit.knockedOut = false;
    };
    heal(contestant, leadRate, state.rules.knockoutLeadRecovery);
    contestant.companions.forEach(member => heal(member, memberRate, state.rules.knockoutCompanionRecovery));
    contestant.combat.focus = Math.min(3, contestant.combat.focus + 1);
    contestant.combat.guard = false;
    contestant.combat.knockedOutThisTournament = false;
    contestant.restUsed = false;
  }
  function settleTournament(state, events, reason) {
    const tournament = state.tournamentState;
    const scored = orderTournament(state, tournament.squads.map(squad => ({ squad, score: squadScore(squad) })));
    const active = scored.filter(entry => entry.squad.status === 'active');
    const winner = active.length ? active[0].squad : null;
    if (winner) {
      const contestant = state.contestants.find(person => person.id === winner.contestantId);
      contestant.standings.tournamentWins++;
    }
    scored.forEach((entry, index) => {
      const contestant = state.contestants.find(person => person.id === entry.squad.contestantId);
      if (!contestant) return;
      const survived = entry.squad.status === 'active';
      const points = (entry.squad === winner ? 3 : 0) + (survived ? 1 : 0);
      contestant.standings.points += points;
      contestant.standings.cumulativeRemainingHp += entry.score.remainingHp;
      contestant.standings.cumulativeHealthRatio += entry.score.ratio;
      contestant.standings.placements.push({ tournament: tournament.number, rank: index + 1, remainingHp: entry.score.remainingHp,
        maxHp: entry.score.maxHp, healthRatio: entry.score.ratio, survived, winner: entry.squad === winner, points });
      events.push({ type: 'ContestantTournamentResult', contestantId: contestant.id, tournament: tournament.number, rank: index + 1,
        remainingHp: entry.score.remainingHp, maxHp: entry.score.maxHp, healthRatio: entry.score.ratio, survived, winner: entry.squad === winner, points });
    });
    const winnerId = winner?.contestantId || null;
    tournament.winnerId = winnerId;
    state.lastTournament = { number: tournament.number, winnerId, reason, results: scored.map(entry => ({ contestantId: entry.squad.contestantId, ...entry.score, survived: entry.squad.status === 'active' })) };
    events.push({ type: 'TournamentCompleted', tournament: tournament.number, winnerId, reason });

    state.contestants.forEach(contestant => {
      const squad = tournament.squads.find(entry => entry.contestantId === contestant.id);
      if (!squad) return;
      const lead = leadOf(squad);
      contestant.hp = lead.hp;
      contestant.companions.forEach(member => {
        const fighter = squad.fighters.find(unit => unit.characterId === member.id);
        if (fighter) member.hp = fighter.hp;
      });
      if (contestant.lives <= 0) contestant.status = 'eliminated';
      recoverContestant(state, contestant, squad.status === 'eliminated' && contestant.status === 'active');
    });

    const survivors = state.contestants.filter(contestant => contestant.status === 'active' && contestant.lives > 0);
    if (tournament.number >= state.rules.circuitTournaments || !survivors.length) {
      state.phase = 'complete';
      const winnerChoice = chooseChampion(state);
      state.championId = winnerChoice.championId;
      events.push({ type: 'CircuitCompleted', championId: state.championId, reason: winnerChoice.reason });
      return;
    }
    state.phase = 'preparation';
    state.preparation = { ticksRemaining: state.rules.preparationTicks };
    for (const contestant of survivors) contestant.nextPrepActionTick = state.tick;
    state.tournamentState = null;
    events.push({ type: 'PreparationStarted', tournament: tournament.number + 1, ticks: state.rules.preparationTicks });
  }

  function resolveTournament(state, actions) {
    if (state.phase !== 'tournament' || !state.tournamentState) return reject(state, 'Tournament is not active.');
    const invalid = validateTournamentActions(state, actions);
    if (invalid) return reject(state, invalid);
    const next = clone(state);
    const events = [];
    const roundNumber = next.tournamentState.round;
    const active = next.tournamentState.squads.filter(squad => squad.status === 'active');
    const order = active.slice().sort((a, b) => tieRank(next, a.contestantId) - tieRank(next, b.contestantId));
    if (order.length > 1) {
      const shift = (roundNumber - 1) % order.length;
      order.push(...order.splice(0, shift));
    }
    for (const squad of order) {
      const requested = actions[squad.contestantId].positionId;
      if (requested && requested !== squad.positionId) {
        const from = squad.positionId;
        squad.positionId = requested;
        events.push({ type: 'SquadMoved', contestantId: squad.contestantId, from, to: requested });
      }
    }
    for (const squad of order) {
      if (squad.status !== 'active') continue;
      resolveLeadAction(next, squad, actions[squad.contestantId], events);
      if (next.tournamentState.squads.filter(entry => entry.status === 'active').length <= 1) break;
    }
    if (next.tournamentState.squads.filter(entry => entry.status === 'active').length > 1) {
      for (const squad of order) {
        if (squad.status === 'active') resolveCompanions(next, squad, actions[squad.contestantId], events);
      }
    }
    for (const squad of next.tournamentState.squads) {
      const contestant = next.contestants.find(person => person.id === squad.contestantId);
      const lead = leadOf(squad);
      contestant.hp = lead.hp;
      contestant.combat.guard = squad.guarding;
      contestant.companions.forEach(member => {
        const fighter = squad.fighters.find(unit => unit.characterId === member.id);
        if (fighter) member.hp = fighter.hp;
      });
    }
    next.tournamentState.actionsResolved++;
    events.push({ type: 'TournamentRoundResolved', tournament: next.tournament, round: roundNumber });
    const remaining = next.tournamentState.squads.filter(squad => squad.status === 'active');
    if (remaining.length <= 1) settleTournament(next, events, 'last squad standing');
    else if (roundNumber >= next.tournamentState.maxRounds) settleTournament(next, events, 'round limit');
    else {
      next.tournamentState.round++;
      for (const squad of next.tournamentState.squads) {
        squad.guarding = false;
        squad.decoy = false;
      }
    }
    return { state: next, events };
  }

  return Object.freeze({
    leads: LEADS,
    companions: COMPANIONS,
    loot: LOOT,
    defaults: DEFAULT_RULES,
    createCircuit,
    applyPreparation,
    moveContestant,
    advancePreparation,
    beginTournament,
    resolveTournament,
    chooseChampion
  });
});
