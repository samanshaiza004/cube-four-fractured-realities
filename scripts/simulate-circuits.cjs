'use strict';

const CubeCompetition = require('../src/competition.js');
const CubeCompetitionAI = require('../src/competition-ai.js');

function simulateCircuit(seed, rules = {}) {
  let state = CubeCompetition.createCircuit(seed, rules).state;
  const tournamentRounds = [];
  let guard = 0;
  while (state.phase !== 'complete' && guard++ < 1000) {
    if (state.phase === 'preparation') {
      const prep = CubeCompetitionAI.advancePreparation(state, state.preparation.ticksRemaining, CubeCompetition, { includePlayer: true });
      state = CubeCompetition.beginTournament(prep.state).state;
    } else {
      const actions = CubeCompetitionAI.planTournamentActions(state);
      const round = state.tournamentState.round;
      const result = CubeCompetition.resolveTournament(state, actions);
      if (result.events.some(event => event.type === 'TournamentCompleted')) tournamentRounds.push(round);
      state = result.state;
    }
  }
  if (state.phase !== 'complete') throw new Error('Circuit did not settle for seed ' + seed + '.');
  state.simulationMetrics = { tournamentRounds };
  return state;
}

function simulateBatch({ seedStart = 1, seeds = 100, rules = {} } = {}) {
  if (!Number.isInteger(seedStart) || !Number.isInteger(seeds) || seeds < 1) throw new RangeError('Use an integer seed start and at least one seed.');
  const leads = CubeCompetition.leads;
  const championByLead = Object.fromEntries(leads.map(lead => [lead, 0]));
  const tournamentWinsByLead = Object.fromEntries(leads.map(lead => [lead, 0]));
  const contestantRunsByLead = Object.fromEntries(leads.map(lead => [lead, 0]));
  let tournaments = 0, knockouts = 0, companions = 0, lives = 0, equipment = 0, circuitsWithNoChampion = 0;
  const tournamentRoundCounts = {};
  const outcomes = [];

  for (let offset = 0; offset < seeds; offset++) {
    const state = simulateCircuit(seedStart + offset, rules);
    state.simulationMetrics.tournamentRounds.forEach(round => {
      tournamentRoundCounts[round] = (tournamentRoundCounts[round] || 0) + 1;
    });
    const champion = state.contestants.find(contestant => contestant.id === state.championId);
    if (champion) championByLead[champion.lead]++;
    else circuitsWithNoChampion++;
    tournaments += state.tournament;
    state.contestants.forEach(contestant => {
      contestantRunsByLead[contestant.lead]++;
      tournamentWinsByLead[contestant.lead] += contestant.standings.tournamentWins;
      knockouts += contestant.standings.knockouts;
      companions += contestant.companions.length;
      lives += contestant.lives;
      equipment += Object.values(contestant.equipment).filter(Boolean).length;
    });
    outcomes.push({
      seed: state.seed,
      playerLead: state.contestants.find(contestant => contestant.isPlayer)?.lead || null,
      champion: champion?.lead || null,
      tournaments: state.tournament,
      knockouts: state.contestants.reduce((sum, contestant) => sum + contestant.standings.knockouts, 0),
      livesRemaining: state.contestants.reduce((sum, contestant) => sum + contestant.lives, 0)
    });
  }

  const contestants = seeds * leads.length;
  return {
    configuration: { seedStart, seeds, rules },
    summary: {
      circuitsWithNoChampion,
      championByLead,
      tournamentWinRateByLead: Object.fromEntries(leads.map(lead => [lead, tournamentWinsByLead[lead] / Math.max(1, contestantRunsByLead[lead])])),
      tournamentsPerCircuit: tournaments / seeds,
      tournamentRoundCounts,
      knockoutsPerCircuit: knockouts / seeds,
      companionsPerContestant: companions / contestants,
      equippedItemsPerContestant: equipment / contestants,
      livesRemainingPerContestant: lives / contestants
    },
    outcomes
  };
}

function simulateRuleVariants({ seedStart = 1, seeds = 100 } = {}) {
  const variants = [
    ['default', {}],
    ['rounds-3', { roundsPerTournament: 3 }],
    ['rounds-7', { roundsPerTournament: 7 }],
    ['recovery-0', { survivorRecovery: 0 }],
    ['recovery-20', { survivorRecovery: .2 }]
  ];
  return {
    configuration: { seedStart, seeds, pairedSeedRange: [seedStart, seedStart + seeds - 1] },
    variants: Object.fromEntries(variants.map(([name, rules]) => [name, simulateBatch({ seedStart, seeds, rules })]))
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const readNumber = (flag, fallback) => {
    const index = args.indexOf(flag);
    return index < 0 ? fallback : Number(args[index + 1]);
  };
  const options = { seedStart: readNumber('--start', 1), seeds: readNumber('--seeds', 100) };
  const report = args.includes('--variants') ? simulateRuleVariants(options) : simulateBatch({
    ...options,
    rules: {
      ...(args.includes('--rounds') ? { roundsPerTournament: readNumber('--rounds', 5) } : {}),
      ...(args.includes('--survivor-recovery') ? { survivorRecovery: readNumber('--survivor-recovery', .1) } : {})
    }
  });
  if (args.includes('--summary-only')) {
    if (report.variants) Object.values(report.variants).forEach(variant => delete variant.outcomes);
    else delete report.outcomes;
  }
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}

module.exports = { simulateCircuit, simulateBatch, simulateRuleVariants };
