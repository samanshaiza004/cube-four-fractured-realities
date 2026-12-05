'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const CubeCompetition = require('../src/competition.js');
const CubeCompetitionAI = require('../src/competition-ai.js');
const { simulateBatch, simulateRuleVariants } = require('../scripts/simulate-circuits.cjs');
const { simulateCompositions, simulateFullCircuits } = require('../scripts/simulate-party-compositions.cjs');

function startTournament(seed, rules = {}) {
  const { state } = CubeCompetition.createCircuit(seed, { preparationTicks: 1, ...rules });
  return CubeCompetition.beginTournament(CubeCompetition.advancePreparation(state, 1).state).state;
}

function guardActions(state) {
  return Object.fromEntries(state.tournamentState.squads
    .filter(squad => squad.status === 'active')
    .map(squad => [squad.contestantId, { type: 'guard' }]));
}

test('identical seeds create identical, replayable circuits', () => {
  assert.deepEqual(CubeCompetition.createCircuit('frisco-001'), CubeCompetition.createCircuit('frisco-001'));
});

test('a circuit starts with four unique leads and exactly one player', () => {
  const { state } = CubeCompetition.createCircuit(1701);
  assert.equal(state.contestants.length, 4);
  assert.deepEqual(new Set(state.contestants.map(contestant => contestant.id)).size, 4);
  assert.deepEqual(new Set(state.contestants.map(contestant => contestant.lead)).size, 4);
  assert.equal(state.contestants.filter(contestant => contestant.isPlayer).length, 1);
  assert.ok(state.contestants.find(contestant => contestant.isPlayer));
});

test('a limited companion recruit can be claimed by only one contestant', () => {
  const { state } = CubeCompetition.createCircuit(1701);
  const recruit = state.resources.find(resource => resource.type === 'companion');
  const [first, second] = state.contestants;
  first.location = { ...recruit.location };
  second.location = { ...recruit.location };

  const claimed = CubeCompetition.applyPreparation(state, {
    contestantId: first.id, action: 'claim', resourceId: recruit.id
  });
  const denied = CubeCompetition.applyPreparation(claimed.state, {
    contestantId: second.id, action: 'claim', resourceId: recruit.id
  });

  assert.equal(claimed.state.contestants[0].companions.length, 1);
  assert.equal(claimed.state.resources.find(resource => resource.id === recruit.id).claimedBy, first.id);
  assert.equal(denied.state.contestants[1].companions.length, 0);
  assert.equal(denied.state, claimed.state, 'a rejected claim leaves the authoritative state untouched');
  assert.equal(denied.events[0].type, 'ActionRejected');
});

test('invalid preparation actions do not mutate state or consume an action', () => {
  const { state } = CubeCompetition.createCircuit(44);
  const contestant = state.contestants[0];
  const before = structuredClone(state);
  const result = CubeCompetition.applyPreparation(state, {
    contestantId: contestant.id, action: 'claim', resourceId: 'loot:phantom-mask'
  });

  assert.equal(result.state, state);
  assert.deepEqual(state, before);
  assert.equal(result.events[0].type, 'ActionRejected');
});

test('a unique loot claim is shared and rejected without duplicating the item', () => {
  const { state } = CubeCompetition.createCircuit(441);
  const loot = state.resources.find(resource => resource.id === 'loot:phantom-mask');
  const [claimant, challenger] = state.contestants;
  claimant.location = { ...loot.location };
  challenger.location = { ...loot.location };

  const claimed = CubeCompetition.applyPreparation(state, {
    contestantId: claimant.id, action: 'claim', resourceId: loot.id
  });
  const beforeRejectedAction = structuredClone(claimed.state);
  const denied = CubeCompetition.applyPreparation(claimed.state, {
    contestantId: challenger.id, action: 'claim', resourceId: loot.id
  });

  assert.equal(claimed.state.contestants.find(person => person.id === claimant.id).inventory.items.filter(item => item.id === 'phantom-mask').length, 1);
  assert.equal(denied.state, claimed.state);
  assert.deepEqual(denied.state, beforeRejectedAction);
  assert.equal(denied.state.contestants.find(person => person.id === challenger.id).inventory.items.some(item => item.id === 'phantom-mask'), false);
  assert.equal(denied.state.resources.find(resource => resource.id === loot.id).claimedBy, claimant.id);
  assert.equal(denied.events[0].type, 'ActionRejected');
});

test('the three-companion cap applies equally to player and rival contestants', () => {
  const { state } = CubeCompetition.createCircuit(45);
  const contestant = state.contestants.find(person => !person.isPlayer);
  contestant.companions = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const recruit = state.resources.find(resource => resource.type === 'companion');
  contestant.location = { ...recruit.location };
  const before = structuredClone(state);

  const result = CubeCompetition.applyPreparation(state, {
    contestantId: contestant.id, action: 'claim', resourceId: recruit.id
  });

  assert.equal(result.state, state);
  assert.deepEqual(state, before);
  assert.equal(result.events[0].type, 'ActionRejected');
});

test('preparation advances on its seeded clock and accepts shared contestant decisions', () => {
  const { state } = CubeCompetition.createCircuit(46, { preparationTicks: 2 });
  const recruit = state.resources.find(resource => resource.type === 'companion');
  const first = state.contestants[0];
  const rival = state.contestants[1];
  first.location = { ...recruit.location };
  rival.location = { ...recruit.location };

  const advanced = CubeCompetition.advancePreparation(state, 1, [[
    { contestantId: first.id, action: 'claim', resourceId: recruit.id },
    { contestantId: rival.id, action: 'claim', resourceId: recruit.id }
  ]]);

  assert.equal(advanced.state.tick, 1);
  assert.equal(advanced.state.preparation.ticksRemaining, 1);
  assert.equal(advanced.state.contestants[0].companions.length, 1);
  assert.equal(advanced.state.contestants[1].companions.length, 0);
  assert.deepEqual(advanced.events.map(event => event.type), ['CompanionRecruited', 'ActionRejected', 'PreparationAdvanced']);
});

test('tournament entry uses the four persistent squads and waits for preparation to end', () => {
  const { state } = CubeCompetition.createCircuit(47, { preparationTicks: 1 });
  const early = CubeCompetition.beginTournament(state);
  assert.equal(early.state, state);
  assert.equal(early.events[0].type, 'ActionRejected');

  const ready = CubeCompetition.advancePreparation(state, 1).state;
  const started = CubeCompetition.beginTournament(ready);
  assert.equal(started.state.phase, 'tournament');
  assert.equal(started.state.tournament, 1);
  assert.equal(started.state.tournamentState.squads.length, 4);
  assert.deepEqual(started.state.tournamentState.squads.map(squad => squad.fighters.length), [1, 1, 1, 1]);
});

test('claimed loot becomes persistent equipment used by the contestant squad', () => {
  const { state } = CubeCompetition.createCircuit(48, { preparationTicks: 2 });
  const contestant = state.contestants.find(person => person.isPlayer);
  const loot = state.resources.find(resource => resource.itemId === 'tartarus-plate');
  contestant.location = { ...loot.location };
  const claimed = CubeCompetition.applyPreparation(state, {
    contestantId: contestant.id, action: 'claim', resourceId: loot.id
  });
  const ready = CubeCompetition.advancePreparation(claimed.state, 1).state;
  const equipped = CubeCompetition.applyPreparation(ready, {
    contestantId: contestant.id, action: 'equip', itemId: 'tartarus-plate'
  });
  const combat = CubeCompetition.beginTournament(CubeCompetition.advancePreparation(equipped.state, 1).state);
  const lead = combat.state.tournamentState.squads.find(squad => squad.contestantId === contestant.id).fighters[0];

  assert.equal(equipped.state.contestants.find(person => person.id === contestant.id).equipment.armor.id, 'tartarus-plate');
  assert.equal(lead.defenseBonus, 4);
  assert.equal(equipped.state.contestants.find(person => person.id === contestant.id).inventory.items.length, 0);
});

test('a stolen vehicle has a shared claim and a measurable travel-speed advantage', () => {
  const { state } = CubeCompetition.createCircuit(49, { preparationTicks: 3 });
  const contestant = state.contestants.find(person => person.isPlayer);
  const taxi = state.resources.find(resource => resource.id === 'vehicle:taxi');
  contestant.location = { ...taxi.location };
  const stolen = CubeCompetition.applyPreparation(state, {
    contestantId: contestant.id, action: 'steal-vehicle', resourceId: taxi.id
  });
  assert.equal(stolen.state.contestants.find(person => person.id === contestant.id).inventory.wanted, 2);
  assert.equal(stolen.events[0].type, 'VehicleStolen');

  const passenger = stolen.state.contestants.find(person => person.id !== contestant.id);
  passenger.location = { ...taxi.location };
  const denied = CubeCompetition.applyPreparation(stolen.state, {
    contestantId: passenger.id, action: 'steal-vehicle', resourceId: taxi.id
  });
  assert.equal(denied.state, stolen.state);

  const moved = CubeCompetition.moveContestant(stolen.state, contestant.id, { x: taxi.location.x + 7, z: taxi.location.z }, .35);
  assert.equal(moved.events[0].type, 'ContestantMoved');
  assert.equal(moved.state.contestants.find(person => person.id === contestant.id).location.x, taxi.location.x + 7);
});

test('invalid or over-speed travel is rejected without moving the contestant', () => {
  const { state } = CubeCompetition.createCircuit(442);
  const contestant = state.contestants.find(person => person.isPlayer);
  const start = structuredClone(contestant.location);
  const before = structuredClone(state);

  const tooFar = CubeCompetition.moveContestant(state, contestant.id, { x: start.x + 20, z: start.z }, 1);
  const outside = CubeCompetition.moveContestant(state, contestant.id, { x: 100, z: start.z }, 10);

  assert.equal(tooFar.state, state);
  assert.equal(tooFar.events[0].type, 'ActionRejected');
  assert.equal(outside.state, state);
  assert.equal(outside.events[0].type, 'ActionRejected');
  assert.deepEqual(state, before);
  assert.deepEqual(state.contestants.find(person => person.id === contestant.id).location, start);
});

test('vehicle theft schedules a deterministic police response during preparation', () => {
  const { state } = CubeCompetition.createCircuit(504, { preparationTicks: 9 });
  const contestant = state.contestants.find(person => person.isPlayer);
  const taxi = state.resources.find(resource => resource.id === 'vehicle:taxi');
  contestant.location = { ...taxi.location };
  contestant.hp = 40;
  const theft = CubeCompetition.applyPreparation(state, { contestantId: contestant.id, action: 'steal-vehicle', resourceId: taxi.id });
  const result = CubeCompetition.advancePreparation(theft.state, 8);

  assert.ok(result.events.some(event => ['PoliceEncounter', 'PoliceEvaded'].includes(event.type)));
  assert.equal(result.state.contestants.find(person => person.id === contestant.id).nextPoliceCheckTick, 16);
});

test('shop purchases and training change the same persistent inventory and progression', () => {
  const { state } = CubeCompetition.createCircuit(50, { preparationTicks: 3 });
  const contestant = state.contestants.find(person => person.isPlayer);
  const shop = state.resources.find(resource => resource.type === 'shop');
  contestant.location = { ...shop.location };
  const purchase = CubeCompetition.applyPreparation(state, {
    contestantId: contestant.id, action: 'buy', resourceId: shop.id, itemId: 'field-kit'
  });
  const trainedReady = CubeCompetition.advancePreparation(purchase.state, 1).state;
  const dojo = trainedReady.resources.find(resource => resource.type === 'training');
  const owner = trainedReady.contestants.find(person => person.id === contestant.id);
  owner.location = { ...dojo.location };
  const trained = CubeCompetition.applyPreparation(trainedReady, {
    contestantId: contestant.id, action: 'train', resourceId: dojo.id, targetId: 'lead'
  });

  assert.equal(trained.state.contestants.find(person => person.id === contestant.id).inventory.items[0].id, 'field-kit');
  assert.equal(trained.state.contestants.find(person => person.id === contestant.id).inventory.currency, 0);
  assert.equal(trained.state.contestants.find(person => person.id === contestant.id).progression.level, 2);
  assert.equal(trained.state.contestants.find(person => person.id === contestant.id).maxHp, 108);
  const combat = CubeCompetition.beginTournament(CubeCompetition.advancePreparation(trained.state, 2).state);
  assert.equal(combat.state.tournamentState.squads.find(squad => squad.contestantId === contestant.id).fighters[0].attackBonus, 2);
});

test('shop stock is shared and finite across contestants', () => {
  const { state } = CubeCompetition.createCircuit(501, { preparationTicks: 4 });
  const shop = state.resources.find(resource => resource.type === 'shop');
  const buyer = state.contestants.find(person => person.isPlayer);
  buyer.location = { ...shop.location };
  buyer.inventory.currency = 100;

  const first = CubeCompetition.applyPreparation(state, { contestantId: buyer.id, action: 'buy', resourceId: shop.id, itemId: 'field-kit' });
  const ready = CubeCompetition.advancePreparation(first.state, 1).state;
  const second = CubeCompetition.applyPreparation(ready, { contestantId: buyer.id, action: 'buy', resourceId: shop.id, itemId: 'field-kit' });
  const readyAgain = CubeCompetition.advancePreparation(second.state, 1).state;
  const third = CubeCompetition.applyPreparation(readyAgain, { contestantId: buyer.id, action: 'buy', resourceId: shop.id, itemId: 'field-kit' });
  const afterThird = CubeCompetition.advancePreparation(third.state, 1).state;
  const fourth = CubeCompetition.applyPreparation(afterThird, { contestantId: buyer.id, action: 'buy', resourceId: shop.id, itemId: 'field-kit' });

  assert.equal(third.state.resources.find(resource => resource.id === shop.id).stock.find(item => item.itemId === 'field-kit').remaining, 0);
  assert.equal(fourth.state, afterThird);
  assert.equal(fourth.events[0].type, 'ActionRejected');
});

test('clinic healing is limited to once per squad per preparation phase', () => {
  const { state } = CubeCompetition.createCircuit(51, { preparationTicks: 2 });
  const contestant = state.contestants.find(person => person.isPlayer);
  const clinic = state.resources.find(resource => resource.type === 'clinic');
  contestant.location = { ...clinic.location };
  contestant.hp = 50;
  const rested = CubeCompetition.applyPreparation(state, {
    contestantId: contestant.id, action: 'rest', resourceId: clinic.id
  });
  const nextTick = CubeCompetition.advancePreparation(rested.state, 1).state;
  const repeated = CubeCompetition.applyPreparation(nextTick, {
    contestantId: contestant.id, action: 'rest', resourceId: clinic.id
  });

  assert.equal(rested.state.contestants.find(person => person.id === contestant.id).hp, 65);
  assert.equal(repeated.state, nextTick);
  assert.equal(repeated.events[0].type, 'ActionRejected');
});

test('a hostile encounter has seeded consequences and cannot be farmed in one phase', () => {
  const { state } = CubeCompetition.createCircuit(52, { preparationTicks: 2 });
  const contestant = state.contestants.find(person => person.isPlayer);
  const encounter = state.resources.find(resource => resource.id === 'hostile:street-crew');
  contestant.location = { ...encounter.location };
  const result = CubeCompetition.applyPreparation(state, {
    contestantId: contestant.id, action: 'engage', resourceId: encounter.id
  });
  const nextTick = CubeCompetition.advancePreparation(result.state, 1).state;
  const repeat = CubeCompetition.applyPreparation(nextTick, {
    contestantId: contestant.id, action: 'engage', resourceId: encounter.id
  });

  assert.ok(['EncounterWon', 'EncounterLost'].includes(result.events[0].type));
  assert.equal(repeat.state, nextTick);
  assert.equal(repeat.events[0].type, 'ActionRejected');
});

test('AI advances rivals through the same timed preparation rules deterministically', () => {
  const first = CubeCompetition.createCircuit(53, { preparationTicks: 20 }).state;
  const second = CubeCompetition.createCircuit(53, { preparationTicks: 20 }).state;
  const one = CubeCompetitionAI.advancePreparation(first, 20, CubeCompetition);
  const two = CubeCompetitionAI.advancePreparation(second, 20, CubeCompetition);

  assert.deepEqual(one, two);
  assert.equal(one.state.preparation.ticksRemaining, 0);
  assert.equal(one.state.contestants.filter(person => !person.isPlayer && person.companions.length > 0).length, 3);
  assert.ok(one.state.resources.filter(resource => resource.type === 'companion').some(resource => resource.claimedBy));
  assert.ok(one.events.some(event => event.type === 'CompanionRecruited'));
});

test('rivals equip contested loot instead of receiving hidden tournament bonuses', () => {
  const state = CubeCompetition.createCircuit(505, { preparationTicks: 60 }).state;
  const prepared = CubeCompetitionAI.advancePreparation(state, 60, CubeCompetition).state;
  const rivals = prepared.contestants.filter(person => !person.isPlayer);

  assert.ok(rivals.some(person => Object.values(person.equipment).some(Boolean)));
  assert.ok(rivals.every(person => person.equipment.weapon?.attack !== undefined || person.equipment.weapon === null));
});

test('tournament rounds require legal actions for every active squad', () => {
  const state = startTournament(54, { roundsPerTournament: 3 });
  const invalid = CubeCompetition.resolveTournament(state, {});
  assert.equal(invalid.state, state);
  assert.equal(invalid.events[0].type, 'ActionRejected');

  const valid = CubeCompetition.resolveTournament(state, guardActions(state));
  assert.equal(valid.state.tournamentState.round, 2);
  assert.equal(valid.state.phase, 'tournament');
  assert.deepEqual(valid.state.tournamentState.squads.map(squad => squad.fighters[0].hp), [100, 100, 100, 100]);
});

test('a friendly-fire target rejects the whole tournament round without spending Focus', () => {
  const state = startTournament(541);
  const player = state.contestants.find(person => person.isPlayer);
  const before = structuredClone(state);
  const actions = guardActions(state);
  actions[player.id] = { type: 'skill', targetId: player.id };

  const rejected = CubeCompetition.resolveTournament(state, actions);

  assert.equal(rejected.state, state);
  assert.deepEqual(state, before);
  assert.equal(state.contestants.find(person => person.id === player.id).combat.focus, 3);
  assert.equal(state.tournamentState.round, 1);
  assert.equal(rejected.events[0].type, 'ActionRejected');
});

test('reading a rival reveals their weakness without consuming Focus', () => {
  const state = startTournament(502);
  const player = state.contestants.find(person => person.isPlayer);
  const rival = state.tournamentState.squads.find(squad => squad.contestantId !== player.id);
  const actions = guardActions(state);
  actions[player.id] = { type: 'read', targetId: rival.contestantId };

  const result = CubeCompetition.resolveTournament(state, actions);

  assert.equal(result.state.contestants.find(person => person.id === player.id).combat.focus, 3);
  assert.equal(result.state.tournamentState.squads.find(squad => squad.contestantId === rival.contestantId).fighters[0].known, true);
  assert.ok(result.events.some(event => event.type === 'WeaknessRevealed' && event.targetContestantId === rival.contestantId));
});

test('three Medics have finite healing charges and cannot extend a match past its round cap', () => {
  const { state } = CubeCompetition.createCircuit(506, { preparationTicks: 1, roundsPerTournament: 5 });
  const contestant = state.contestants.find(person => person.isPlayer);
  contestant.hp = 20;
  contestant.companions = CubeCompetition.companions.filter(member => member.role === 'Medic').slice(0, 3)
    .map(member => ({ ...structuredClone(member), hp: member.maxHp, level: 1, xp: 0, knockedOut: false }));
  let match = CubeCompetition.beginTournament(CubeCompetition.advancePreparation(state, 1).state).state;
  const lead = match.tournamentState.squads.find(squad => squad.contestantId === contestant.id).fighters[0];
  lead.hp = 20;
  let medicHeals = 0;
  while (match.phase === 'tournament') {
    const result = CubeCompetition.resolveTournament(match, guardActions(match));
    medicHeals += result.events.filter(event => event.type === 'CompanionHealed').length;
    match = result.state;
  }

  assert.equal(match.phase, 'preparation');
  assert.equal(match.lastTournament.reason, 'round limit');
  assert.ok(medicHeals <= 6);
});

test('a recovery item is consumed once and cannot become an infinite defense loop', () => {
  const state = startTournament(507, { roundsPerTournament: 3 });
  const player = state.contestants.find(person => person.isPlayer);
  const playerSquad = state.tournamentState.squads.find(squad => squad.contestantId === player.id);
  player.inventory.items.push({ id: 'test-bento', name: 'First Aid Bento', slot: 'consumable', heal: 28 });
  player.hp = 50;
  playerSquad.fighters[0].hp = 50;
  const actions = guardActions(state);
  actions[player.id] = { type: 'heal', itemId: 'test-bento', targetId: player.id };

  const healed = CubeCompetition.resolveTournament(state, actions);
  assert.equal(healed.state.tournamentState.squads.find(squad => squad.contestantId === player.id).fighters[0].hp, 78);
  assert.equal(healed.state.contestants.find(person => person.id === player.id).inventory.items.length, 0);
  const repeated = { ...guardActions(healed.state), [player.id]: { type: 'heal', itemId: 'test-bento', targetId: player.id } };
  const rejected = CubeCompetition.resolveTournament(healed.state, repeated);
  assert.equal(rejected.state, healed.state);
  assert.equal(rejected.events[0].type, 'ActionRejected');
});

test('an accelerated seeded circuit is reproducible and runs all three tournaments', () => {
  function complete(seed) {
    let state = CubeCompetition.createCircuit(seed, { preparationTicks: 12, roundsPerTournament: 3 }).state;
    while (state.phase !== 'complete') {
      if (state.phase === 'preparation') {
        const preparation = CubeCompetitionAI.advancePreparation(state, state.preparation.ticksRemaining, CubeCompetition);
        state = CubeCompetition.beginTournament(preparation.state).state;
      } else {
        state = CubeCompetition.resolveTournament(state, CubeCompetitionAI.planTournamentActions(state)).state;
      }
    }
    return state;
  }

  const first = complete(503);
  assert.deepEqual(complete(503), first);
  assert.equal(first.tournament, 3);
  assert.equal(first.phase, 'complete');
  assert.equal(first.contestants.filter(person => person.standings.placements.length === 3).length, 4);
});

test('the shared-policy harness completes a reproducible batch of seeded circuits', () => {
  const rules = { preparationTicks: 10, roundsPerTournament: 3 };
  const first = simulateBatch({ seedStart: 600, seeds: 4, rules });
  const second = simulateBatch({ seedStart: 600, seeds: 4, rules });

  assert.deepEqual(second, first);
  assert.equal(first.outcomes.length, 4);
  assert.ok(first.outcomes.every(outcome => outcome.tournaments === 3));
  assert.deepEqual(Object.keys(first.summary.championByLead), CubeCompetition.leads);
});

test('rule-variant harness pairs the same seed window across all five configurations', () => {
  const report = simulateRuleVariants({ seedStart: 4, seeds: 2 });
  assert.deepEqual(Object.keys(report.variants), ['default', 'rounds-3', 'rounds-7', 'recovery-0', 'recovery-20']);
  assert.deepEqual(report.configuration.pairedSeedRange, [4, 5]);
  assert.ok(Object.values(report.variants).every(variant => variant.configuration.seeds === 2 && variant.summary.tournamentsPerCircuit === 3));
});

test('paired party-composition simulations are reproducible and change squad outcomes', () => {
  const first = simulateCompositions({ seedStart: 1, seeds: 12 });
  const second = simulateCompositions({ seedStart: 1, seeds: 12 });
  assert.deepEqual(first, second);
  assert.equal(Object.keys(first.summary).length, 4);
  const samanHealth = Object.values(first.summary.saman).map(entry => entry.meanSquadHealthRatio);
  assert.ok(new Set(samanHealth).size > 1, 'different Saman party compositions should change remaining squad health');
  const nathanWins = Object.values(first.summary.nathan).map(entry => entry.wins);
  assert.ok(new Set(nathanWins).size > 1, 'different Nathan party compositions should change tournament wins');
});

test('party-composition circuit harness builds legal parties and completes all three tournaments', () => {
  const report = simulateFullCircuits({ seedStart: 602, seeds: 1 });
  assert.equal(report.results.length, 3);
  assert.ok(report.results.every(result => result.placements.length === 3));
  assert.deepEqual(Object.keys(report.summary), ['Balanced', 'Striker-heavy', 'Medic-heavy']);
});

test('a full tournament field is four persistent squads of at most four combatants each', () => {
  const { state } = CubeCompetition.createCircuit(55, { preparationTicks: 1 });
  for (const contestant of state.contestants) {
    contestant.companions = CubeCompetition.companions.slice(0, 3).map(member => ({
      ...structuredClone(member), hp: member.maxHp, level: 1, xp: 0, knockedOut: false
    }));
  }
  const started = CubeCompetition.beginTournament(CubeCompetition.advancePreparation(state, 1).state);
  assert.equal(started.state.tournamentState.squads.reduce((sum, squad) => sum + squad.fighters.length, 0), 16);
  assert.ok(started.state.tournamentState.squads.every(squad => squad.fighters.length === 4));
});

test('knocking out the player costs one life and other squads keep resolving', () => {
  const state = startTournament(56, { roundsPerTournament: 2 });
  const player = state.contestants.find(person => person.isPlayer);
  player.hp = 12;
  const playerLead = state.tournamentState.squads.find(squad => squad.contestantId === player.id).fighters[0];
  playerLead.hp = 12;
  const actions = Object.fromEntries(state.tournamentState.squads.filter(squad => squad.contestantId !== player.id)
    .map(squad => [squad.contestantId, { type: 'skill', targetId: player.id }]));
  actions[player.id] = { type: 'guard' };
  const first = CubeCompetition.resolveTournament(state, actions);

  assert.equal(first.state.contestants.find(person => person.id === player.id).lives, 4);
  assert.equal(first.state.tournamentState.squads.find(squad => squad.contestantId === player.id).status, 'eliminated');
  assert.equal(first.state.phase, 'tournament');
  const nextRound = CubeCompetition.resolveTournament(first.state, guardActions(first.state));
  assert.equal(nextRound.state.lastTournament.results.filter(result => result.survived).length, 3);
  assert.equal(nextRound.state.phase, 'preparation');
});

test('a tournament knockout recovers the lead and companions at their configured rates', () => {
  const circuit = CubeCompetition.createCircuit(560, { preparationTicks: 1, roundsPerTournament: 2 }).state;
  const player = circuit.contestants.find(person => person.isPlayer);
  const medic = CubeCompetition.companions.find(member => member.id === 'yukari');
  player.hp = 12;
  player.companions = [{ ...structuredClone(medic), hp: 0, level: 1, xp: 0, knockedOut: true }];
  let state = CubeCompetition.beginTournament(CubeCompetition.advancePreparation(circuit, 1).state).state;
  const playerSquad = state.tournamentState.squads.find(squad => squad.contestantId === player.id);
  playerSquad.fighters.find(fighter => fighter.isLead).hp = 12;
  playerSquad.fighters.find(fighter => !fighter.isLead).hp = 0;
  const attacks = Object.fromEntries(state.tournamentState.squads.filter(squad => squad.contestantId !== player.id)
    .map(squad => [squad.contestantId, { type: 'skill', targetId: player.id }]));
  attacks[player.id] = { type: 'guard' };
  state = CubeCompetition.resolveTournament(state, attacks).state;
  while (state.phase === 'tournament') state = CubeCompetition.resolveTournament(state, guardActions(state)).state;

  const recovered = state.contestants.find(person => person.id === player.id);
  assert.equal(recovered.lives, 4);
  assert.equal(recovered.status, 'active');
  assert.equal(recovered.hp, Math.ceil(recovered.maxHp * state.rules.knockoutLeadRecovery));
  assert.equal(recovered.companions[0].hp, Math.ceil(recovered.companions[0].maxHp * state.rules.knockoutCompanionRecovery));
});

test('three tournaments alternate with preparation and produce a final circuit champion', () => {
  let state = startTournament(57, { roundsPerTournament: 1, circuitTournaments: 3 });
  for (let number = 1; number <= 3; number++) {
    assert.equal(state.tournament, number);
    const result = CubeCompetition.resolveTournament(state, guardActions(state));
    state = result.state;
    if (number < 3) {
      assert.equal(state.phase, 'preparation');
      state = CubeCompetition.beginTournament(CubeCompetition.advancePreparation(state, 1).state).state;
    }
  }
  assert.equal(state.phase, 'complete');
  assert.equal(CubeCompetition.chooseChampion(state).championId, state.championId);
});

test('tournament scoring prefers remaining-health ratio over raw squad HP', () => {
  const state = CubeCompetition.createCircuit(508, { preparationTicks: 1, roundsPerTournament: 1 }).state;
  const highHp = state.contestants.find(person => person.isPlayer);
  highHp.equipment.accessory = { id: 'test-charm', name: 'Dragonfish Charm', maxHp: 20 };
  highHp.maxHp = 120;
  highHp.hp = 110;
  const started = CubeCompetition.beginTournament(CubeCompetition.advancePreparation(state, 1).state).state;

  const result = CubeCompetition.resolveTournament(started, guardActions(started));

  assert.notEqual(result.state.lastTournament.winnerId, highHp.id);
  assert.equal(result.state.lastTournament.results.find(entry => entry.contestantId === result.state.lastTournament.winnerId).ratio, 1);
  assert.ok(result.state.lastTournament.results.find(entry => entry.contestantId === highHp.id).remainingHp > 100);
  assert.ok(result.state.lastTournament.results.find(entry => entry.contestantId === highHp.id).ratio < 1);
});

test('an exact tournament tie resolves by the circuit seeded order', () => {
  const state = startTournament(509, { roundsPerTournament: 1 });
  const result = CubeCompetition.resolveTournament(state, guardActions(state));

  assert.equal(result.state.lastTournament.winnerId, state.tieOrder[0]);
});

test('party identity, equipment, health, and progression persist through tournament recovery', () => {
  const state = CubeCompetition.createCircuit(511, { preparationTicks: 1, roundsPerTournament: 1 }).state;
  const contestant = state.contestants.find(person => person.isPlayer);
  const recruit = CubeCompetition.companions.find(member => member.role === 'Striker');
  contestant.companions = [{ ...structuredClone(recruit), hp: 35, level: 2, xp: 10, knockedOut: false }];
  contestant.equipment.weapon = { id: 'persistent-mask', name: 'Persistent Mask', slot: 'weapon', attack: 5 };
  contestant.progression.level = 2;
  contestant.progression.attackBonus = 2;
  const firstMatch = CubeCompetition.beginTournament(CubeCompetition.advancePreparation(state, 1).state).state;

  const afterMatch = CubeCompetition.resolveTournament(firstMatch, guardActions(firstMatch)).state;
  const recovered = afterMatch.contestants.find(person => person.id === contestant.id);
  const secondMatch = CubeCompetition.beginTournament(CubeCompetition.advancePreparation(afterMatch, 1).state).state;
  const secondSquad = secondMatch.tournamentState.squads.find(squad => squad.contestantId === contestant.id);

  assert.equal(recovered.companions[0].id, recruit.id);
  assert.ok(recovered.companions[0].hp > 35);
  assert.equal(recovered.equipment.weapon.id, 'persistent-mask');
  assert.equal(recovered.progression.attackBonus, 2);
  assert.equal(secondSquad.fighters[0].attackBonus, 7);
  assert.equal(secondSquad.fighters[1].characterId, recruit.id);
  assert.equal(secondSquad.fighters[1].level, 2);
});

test('a contestant who loses their last life is excluded from future tournaments', () => {
  const state = startTournament(510, { roundsPerTournament: 1 });
  const player = state.contestants.find(person => person.isPlayer);
  player.lives = 1;
  const playerSquad = state.tournamentState.squads.find(squad => squad.contestantId === player.id);
  playerSquad.fighters[0].hp = 1;
  const actions = Object.fromEntries(state.tournamentState.squads.filter(squad => squad.contestantId !== player.id)
    .map(squad => [squad.contestantId, { type: 'skill', targetId: player.id }]));
  actions[player.id] = { type: 'guard' };

  const completed = CubeCompetition.resolveTournament(state, actions).state;
  const next = CubeCompetition.beginTournament(CubeCompetition.advancePreparation(completed, 1).state);

  assert.equal(completed.contestants.find(person => person.id === player.id).status, 'eliminated');
  assert.ok(!next.state.tournamentState.squads.some(squad => squad.contestantId === player.id));
  assert.equal(next.events[0].type, 'TournamentStarted');
});
