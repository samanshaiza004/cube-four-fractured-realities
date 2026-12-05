'use strict';

const CubeCompetition = require('../src/competition.js');
const CubeCompetitionAI = require('../src/competition-ai.js');

const PROFILES = Object.freeze({
  '3 Strikers': Object.freeze(['chie', 'ryuji', 'makoto']),
  '3 Medics': Object.freeze(['yukari', 'morgana', 'saeko']),
  Balanced: Object.freeze(['yukari', 'chie', 'yosuke'])
});
const FIXED_RIVAL_PARTIES = Object.freeze([
  Object.freeze(['ghost', 'ichiban', 'namba']),
  Object.freeze(['toriel', 'ikora', 'sans']),
  Object.freeze(['guardian', 'undyne'])
]);
const CIRCUIT_PLAYER_PARTIES = Object.freeze({
  Balanced: Object.freeze(['guardian', 'toriel', 'yosuke']),
  'Striker-heavy': Object.freeze(['guardian', 'ikora', 'sans']),
  'Medic-heavy': Object.freeze(['guardian', 'ghost', 'toriel'])
});
const CIRCUIT_RIVAL_PARTIES = Object.freeze([
  Object.freeze(['ryuji', 'yukari', 'makoto']),
  Object.freeze(['chie', 'morgana', 'ichiban']),
  Object.freeze(['undyne', 'saeko', 'namba'])
]);

function distance(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

function simulateMatch(seed, targetLead, targetParty) {
  let state = CubeCompetition.createCircuit(seed, {
    circuitTournaments: 1,
    preparationTicks: 3
  }).state;
  const otherLeads = state.contestants.filter(contestant => contestant.id !== targetLead);
  if (otherLeads.length !== FIXED_RIVAL_PARTIES.length) throw new Error('Expected four contestants.');

  const parties = { [targetLead]: targetParty };
  otherLeads.forEach((contestant, index) => { parties[contestant.id] = FIXED_RIVAL_PARTIES[index]; });

  // Use validated recruit claims at known nodes to hold preparation outcomes
  // constant and isolate the effect of the target squad's composition in combat.
  for (let tick = 0; tick < 3; tick++) {
    const actions = [];
    for (const contestant of state.contestants) {
      const companionId = parties[contestant.id][tick];
      if (!companionId) continue;
      const resource = state.resources.find(entry => entry.id === 'recruit:' + companionId);
      if (!resource) throw new Error('Missing companion resource: ' + companionId);
      contestant.location = { ...resource.location };
      actions.push({ contestantId: contestant.id, action: 'claim', resourceId: resource.id });
    }
    const advanced = CubeCompetition.advancePreparation(state, 1, [actions]);
    const rejected = advanced.events.find(event => event.type === 'ActionRejected');
    if (rejected) throw new Error('Composition setup was rejected: ' + rejected.reason);
    state = advanced.state;
  }

  const started = CubeCompetition.beginTournament(state);
  if (started.events[0]?.type !== 'TournamentStarted') throw new Error('Composition match did not start.');
  state = started.state;
  let rounds = 0;
  while (state.phase === 'tournament' && rounds < state.rules.roundsPerTournament) {
    const resolved = CubeCompetition.resolveTournament(state, CubeCompetitionAI.planTournamentActions(state));
    const rejected = resolved.events.find(event => event.type === 'ActionRejected');
    if (rejected) throw new Error('Tournament action was rejected: ' + rejected.reason);
    state = resolved.state;
    rounds++;
  }
  if (state.phase !== 'complete') throw new Error('Composition match did not settle within the configured round limit.');

  const result = state.lastTournament.results.find(entry => entry.contestantId === targetLead);
  return {
    seed: state.seed,
    targetLead,
    winner: state.lastTournament.winnerId === targetLead,
    survived: result.survived,
    rank: state.contestants.find(contestant => contestant.id === targetLead).standings.placements[0].rank,
    squadHealthRatio: result.ratio,
    leadHealthRatio: result.leadRatio,
    rounds
  };
}

function simulateCompositions({ seedStart = 1, seeds = 100 } = {}) {
  if (!Number.isInteger(seedStart) || !Number.isInteger(seeds) || seeds < 1) {
    throw new RangeError('Use an integer seed start and at least one seed.');
  }
  const results = [];
  const summary = {};

  for (const lead of CubeCompetition.leads) {
    summary[lead] = {};
    for (const [profile, party] of Object.entries(PROFILES)) {
      const runs = [];
      for (let offset = 0; offset < seeds; offset++) {
        const result = simulateMatch(seedStart + offset, lead, party);
        runs.push(result);
        results.push({ profile, ...result });
      }
      summary[lead][profile] = {
        tournaments: runs.length,
        wins: runs.filter(result => result.winner).length,
        winRate: runs.filter(result => result.winner).length / runs.length,
        survivalRate: runs.filter(result => result.survived).length / runs.length,
        meanSquadHealthRatio: runs.reduce((sum, result) => sum + result.squadHealthRatio, 0) / runs.length,
        meanLeadHealthRatio: runs.reduce((sum, result) => sum + result.leadHealthRatio, 0) / runs.length,
        meanRounds: runs.reduce((sum, result) => sum + result.rounds, 0) / runs.length
      };
    }
  }

  return {
    configuration: {
      seedStart,
      seeds,
      tournamentsPerRun: 1,
      roundsPerTournament: CubeCompetition.defaults.roundsPerTournament,
      profiles: PROFILES,
      fixedRivalParties: FIXED_RIVAL_PARTIES,
      policy: 'CubeCompetitionAI for every contestant; no player-specific strategy'
    },
    summary,
    results
  };
}

function simulateProfileCircuit(seed, profile) {
  let state = CubeCompetition.createCircuit(seed).state;
  const player = state.contestants.find(contestant => contestant.isPlayer);
  const rivals = state.contestants.filter(contestant => contestant.id !== player.id).map(contestant => contestant.id);
  const parties = { [player.id]: CIRCUIT_PLAYER_PARTIES[profile] };
  rivals.forEach((id, index) => { parties[id] = CIRCUIT_RIVAL_PARTIES[index]; });
  const recruited = Object.fromEntries(state.contestants.map(contestant => [contestant.id, 0]));
  const events = [];

  for (let tick = 0; tick < state.rules.preparationTicks; tick++) {
    const decisions = [];
    for (const contestantId of state.tieOrder) {
      const contestant = state.contestants.find(entry => entry.id === contestantId);
      if (contestant.status !== 'active' || recruited[contestantId] >= parties[contestantId].length) continue;
      const companionId = parties[contestantId][recruited[contestantId]];
      const resource = state.resources.find(entry => entry.id === 'recruit:' + companionId);
      if (!resource) throw new Error('Missing circuit recruit: ' + companionId);
      const remaining = distance(contestant.location, resource.location);
      if (remaining <= state.rules.interactionRange) {
        decisions.push({ contestantId, action: 'claim', resourceId: resource.id });
      } else {
        const stride = state.rules.walkSpeed;
        const scale = Math.min(1, stride / remaining);
        decisions.push({ contestantId, action: 'move', to: {
          x: contestant.location.x + (resource.location.x - contestant.location.x) * scale,
          z: contestant.location.z + (resource.location.z - contestant.location.z) * scale
        } });
      }
    }
    const advanced = CubeCompetition.advancePreparation(state, 1, [decisions]);
    const rejected = advanced.events.find(event => event.type === 'ActionRejected');
    if (rejected) throw new Error('Circuit party setup was rejected: ' + rejected.reason);
    advanced.events.forEach(event => {
      if (event.type === 'CompanionRecruited') recruited[event.contestantId]++;
    });
    events.push(...advanced.events);
    state = advanced.state;
  }

  for (const contestant of state.contestants) {
    if (recruited[contestant.id] !== 3) throw new Error('Incomplete roster for ' + contestant.id + ' in seed ' + seed + '.');
  }
  const firstTournament = CubeCompetition.beginTournament(state);
  if (firstTournament.events[0]?.type !== 'TournamentStarted') throw new Error('First circuit tournament did not start.');
  state = firstTournament.state;

  while (state.phase !== 'complete') {
    if (state.phase === 'preparation') {
      const advanced = CubeCompetition.advancePreparation(state, state.preparation.ticksRemaining);
      const rejected = advanced.events.find(event => event.type === 'ActionRejected');
      if (rejected) throw new Error('Failed to finish a circuit preparation phase: ' + rejected.reason);
      events.push(...advanced.events);
      state = CubeCompetition.beginTournament(advanced.state).state;
      continue;
    }
    if (state.phase !== 'tournament') throw new Error('Unexpected circuit phase: ' + state.phase);
    const resolved = CubeCompetition.resolveTournament(state, CubeCompetitionAI.planTournamentActions(state));
    const rejected = resolved.events.find(event => event.type === 'ActionRejected');
    if (rejected) throw new Error('Circuit tournament action was rejected: ' + rejected.reason);
    events.push(...resolved.events);
    state = resolved.state;
  }

  const finalPlayer = state.contestants.find(contestant => contestant.id === player.id);
  const placements = finalPlayer.standings.placements;
  return {
    seed: state.seed,
    profile,
    playerLead: player.lead,
    champion: state.championId === player.id,
    tournamentWins: finalPlayer.standings.tournamentWins,
    knockouts: finalPlayer.standings.knockouts,
    livesRemaining: finalPlayer.lives,
    tournamentSurvivals: placements.filter(placement => placement.survived).length,
    meanSquadHealthRatio: placements.length ? placements.reduce((sum, placement) => sum + placement.healthRatio, 0) / placements.length : 0,
    damageDealt: events.filter(event => event.type === 'DamageDealt' && event.contestantId === player.id)
      .reduce((sum, event) => sum + event.amount, 0),
    companionHeals: events.filter(event => event.type === 'CompanionHealed' && event.contestantId === player.id).length,
    placements
  };
}

function simulateFullCircuits({ seedStart = 1, seeds = 100 } = {}) {
  if (!Number.isInteger(seedStart) || !Number.isInteger(seeds) || seeds < 1) {
    throw new RangeError('Use an integer seed start and at least one seed.');
  }
  const results = [];
  const summary = {};
  for (const [profile, party] of Object.entries(CIRCUIT_PLAYER_PARTIES)) {
    const runs = [];
    for (let offset = 0; offset < seeds; offset++) {
      const result = simulateProfileCircuit(seedStart + offset, profile);
      runs.push(result);
      results.push(result);
    }
    const tournaments = runs.reduce((sum, result) => sum + result.placements.length, 0);
    summary[profile] = {
      circuits: runs.length,
      champions: runs.filter(result => result.champion).length,
      tournamentWins: runs.reduce((sum, result) => sum + result.tournamentWins, 0),
      meanTournamentWins: runs.reduce((sum, result) => sum + result.tournamentWins, 0) / runs.length,
      tournamentSurvivalRate: runs.reduce((sum, result) => sum + result.tournamentSurvivals, 0) / tournaments,
      knockoutsPerCircuit: runs.reduce((sum, result) => sum + result.knockouts, 0) / runs.length,
      livesRemaining: runs.reduce((sum, result) => sum + result.livesRemaining, 0) / runs.length,
      meanSquadHealthRatio: runs.reduce((sum, result) => sum + result.meanSquadHealthRatio, 0) / runs.length,
      damageDealt: runs.reduce((sum, result) => sum + result.damageDealt, 0) / runs.length,
      companionHeals: runs.reduce((sum, result) => sum + result.companionHeals, 0)
    };
  }

  const paired = {};
  const profiles = Object.keys(CIRCUIT_PLAYER_PARTIES);
  for (let i = 0; i < profiles.length; i++) {
    for (let j = i + 1; j < profiles.length; j++) {
      const first = profiles[i], second = profiles[j];
      const firstBySeed = new Map(results.filter(result => result.profile === first).map(result => [result.seed, result]));
      const secondBySeed = new Map(results.filter(result => result.profile === second).map(result => [result.seed, result]));
      let better = 0, tied = 0, worse = 0;
      for (let offset = 0; offset < seeds; offset++) {
        const seed = seedStart + offset;
        const a = firstBySeed.get(seed).tournamentWins;
        const b = secondBySeed.get(seed).tournamentWins;
        if (a > b) better++;
        else if (a < b) worse++;
        else tied++;
      }
      paired[first + ' vs ' + second] = { firstBetter: better, tied, firstWorse: worse };
    }
  }

  return {
    configuration: {
      seedStart,
      seeds,
      circuitTournaments: CubeCompetition.defaults.circuitTournaments,
      preparationTicks: CubeCompetition.defaults.preparationTicks,
      roundsPerTournament: CubeCompetition.defaults.roundsPerTournament,
      playerParties: CIRCUIT_PLAYER_PARTIES,
      fixedRivalParties: CIRCUIT_RIVAL_PARTIES,
      recruitment: 'rival rosters assigned in contestant order; legal claims after direct walking-speed movement; per-tick decisions in tie order',
      policy: 'CubeCompetitionAI for every contestant; no player-specific strategy'
    },
    summary,
    paired,
    results
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const readNumber = (flag, fallback) => {
    const index = args.indexOf(flag);
    return index < 0 ? fallback : Number(args[index + 1]);
  };
  const modeIndex = args.indexOf('--mode');
  const mode = modeIndex < 0 ? 'circuits' : args[modeIndex + 1];
  const options = { seedStart: readNumber('--start', 1), seeds: readNumber('--seeds', 100) };
  const report = mode === 'cross-check' ? simulateCompositions(options)
    : mode === 'circuits' ? simulateFullCircuits(options)
      : mode === 'both' ? { circuits: simulateFullCircuits(options), crossCheck: simulateCompositions(options) }
        : (() => { throw new RangeError('Choose --mode circuits, cross-check, or both.'); })();
  if (args.includes('--summary-only')) {
    if (report.results) delete report.results;
    else for (const section of Object.values(report)) if (section?.results) delete section.results;
  }
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}

module.exports = { simulateMatch, simulateCompositions, simulateProfileCircuit, simulateFullCircuits };
