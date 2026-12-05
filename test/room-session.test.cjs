'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const CubeCompetition = require('../src/competition.js');
const CubeCompetitionAI = require('../src/competition-ai.js');
const RoomSession = require('../src/room-session.js');

const dependencies = { competition: CubeCompetition, ai: CubeCompetitionAI };
const config = overrides => ({
  sessionId: 'session-a', roomCode: 'ABCD', hostConnectionId: 'host', hostResumeToken: 'host-token-012345678901234567890123456789',
  seed: 'room-1', protocolVersion: 1, ...overrides
});
const envelope = (type, sequence, commandId, payload = {}, options = {}) => ({
  protocolVersion: 1, sequence, commandId, type,
  ...(['start', 'intent'].includes(type) ? { expectedEpoch: type === 'start' ? 0 : 1 } : {}),
  ...options,
  payload: type === 'join' ? { roomCode: 'ABCD', resumeToken: 'guest-token-012345678901234567890123456789', ...payload } : payload
});
const movement = (movementSequence, direction, extra = {}) => ({
  protocolVersion: 1, type: 'movement', movementSequence, payload: { direction, ...extra }
});

test('room-session loads in a browser from global competition dependencies', () => {
  const context = { CubeCompetition, CubeCompetitionAI };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/room-session.js'), 'utf8'), context);
  assert.equal(typeof context.CubeRoomSession.createSession, 'function');
});

test('start assigns one randomized contestant to each human and AI to vacant seats', () => {
  const created = RoomSession.createSession(config(), dependencies);
  const joined = RoomSession.receive(created.state, 'guest', envelope('join', 1, 'join-guest'), dependencies);
  const started = RoomSession.receive(joined.state, 'host', envelope('start', 1, 'start', {}), dependencies);

  assert.equal(started.state.phase, 'preparation');
  assert.equal(started.state.seats.filter(seat => seat.controller === 'human').length, 2);
  assert.equal(started.state.seats.filter(seat => seat.controller === 'ai').length, 2);
  assert.equal(new Set(started.state.seats.map(seat => seat.contestantId)).size, 4);
  assert.equal(started.state.seats.find(seat => seat.connectionId === 'host').controller, 'human');
  assert.equal(started.state.seats.find(seat => seat.connectionId === 'guest').controller, 'human');
});

test('four connected humans receive four unique contestants with no AI seats', () => {
  const created = RoomSession.createSession(config(), dependencies);
  let state = created.state;
  for (let index = 1; index <= 3; index++) {
    const joined = RoomSession.receive(state, 'guest-' + index, envelope('join', 1, 'join-' + index, {
      resumeToken: `guest-token-${index}-012345678901234567890123456789`
    }), dependencies);
    assert.equal(joined.events[0].type, 'SeatAssigned');
    state = joined.state;
  }
  const started = RoomSession.receive(state, 'host', envelope('start', 1, 'start'), dependencies);

  assert.equal(started.state.seats.filter(seat => seat.controller === 'human').length, 4);
  assert.equal(started.state.seats.filter(seat => seat.controller === 'ai').length, 0);
  assert.equal(new Set(started.state.seats.map(seat => seat.contestantId)).size, 4);
});

test('the same connection cannot occupy two human seats', () => {
  const created = RoomSession.createSession(config(), dependencies);
  const duplicate = RoomSession.receive(created.state, 'host', envelope('join', 1, 'join-host'), dependencies);
  const started = RoomSession.receive(duplicate.state, 'host', envelope('start', 2, 'start'), dependencies);
  assert.equal(started.state.seats.filter(seat => seat.connectionId === 'host' && seat.controller === 'human').length, 1);
  assert.equal(started.state.seats.filter(seat => seat.controller === 'human').length, 1);
});

test('movement ordering is independent, normalized, bounded, and rate limited', () => {
  const created = RoomSession.createSession(config(), dependencies);
  const started = RoomSession.receive(created.state, 'host', envelope('start', 1, 'start'), dependencies);
  const contestantId = started.state.seats[0].contestantId;
  const initial = started.state.competitionState.contestants.find(person => person.id === contestantId).location;

  const moving = RoomSession.receive(started.state, 'host', movement(50, { x: .5, z: 0 }, { tick: -999 }), dependencies);
  const reliable = RoomSession.receive(moving.state, 'host', envelope('intent', 2, 'recruit', {
    action: { action: 'claim', resourceId: 'loot:phantom-mask' }
  }), dependencies);
  assert.equal(reliable.events[0].type, 'IntentQueued');
  const rateLimited = RoomSession.receive(reliable.state, 'host', movement(51, { x: 1, z: 0 }), dependencies);
  assert.equal(rateLimited.events[0].type, 'MovementRateRejected');

  const staleMovement = RoomSession.receive(rateLimited.state, 'host', movement(49, { x: 1, z: 0 }), dependencies);
  assert.equal(staleMovement.events[0].type, 'MovementSequenceRejected');
  const afterTick = RoomSession.advance(staleMovement.state, 'host', 1, dependencies);
  const moved = afterTick.state.competitionState.contestants.find(person => person.id === contestantId).location;
  assert.equal(moved.x, initial.x + .6, 'direction is normalized before the fixed-step movement');

  const outOfBounds = RoomSession.receive(afterTick.state, 'host', movement(51, { x: 1.01, z: 0 }), dependencies);
  const untrustedTick = RoomSession.receive(afterTick.state, 'host', movement(51, { x: 1, z: 0 }, { tick: -20 }), dependencies);
  assert.equal(outOfBounds.events[0].type, 'MovementRejected');
  assert.equal(untrustedTick.events[0].type, 'MovementQueued', 'client tick fields are ignored');
});

test('duplicate command ids replay matching acks and reject altered request bodies', () => {
  const created = RoomSession.createSession(config(), dependencies);
  const joined = RoomSession.receive(created.state, 'guest', envelope('join', 1, 'join-guest'), dependencies);
  const retry = RoomSession.receive(joined.state, 'guest', envelope('join', 1, 'join-guest'), dependencies);
  const collision = RoomSession.receive(joined.state, 'guest', envelope('join', 1, 'join-guest', {
    roomCode: 'WXYZ', resumeToken: 'other-token-012345678901234567890123456789'
  }), dependencies);

  assert.deepEqual(retry.events, joined.events);
  assert.equal(retry.events[0].resumeToken, 'guest-token-012345678901234567890123456789');
  assert.equal(collision.state, joined.state);
  assert.equal(collision.events[0].type, 'CommandIdConflict');
});

test('join checks room code and requires a caller-generated secure resume token', () => {
  const created = RoomSession.createSession(config(), dependencies);
  const wrongRoom = RoomSession.receive(created.state, 'guest', envelope('join', 1, 'wrong-room', {
    roomCode: 'WXYZ'
  }), dependencies);
  const shortToken = RoomSession.receive(created.state, 'guest', envelope('join', 1, 'short-token', {
    resumeToken: 'short'
  }), dependencies);

  assert.equal(wrongRoom.events[0].type, 'JoinRejected');
  assert.equal(shortToken.events[0].type, 'JoinRejected');
});

test('discrete actions reject stale phase epochs but tolerate revisions from ordinary ticks', () => {
  const created = RoomSession.createSession(config(), dependencies);
  const stale = RoomSession.receive(created.state, 'host', {
    ...envelope('start', 1, 'stale-start', {}, { expectedEpoch: 4 })
  }, dependencies);
  const accepted = RoomSession.receive(stale.state, 'host', {
    ...envelope('start', 1, 'current-start')
  }, dependencies);

  assert.equal(stale.events[0].type, 'PhaseEpochRejected');
  assert.equal(accepted.state.phase, 'preparation');
  assert.equal(RoomSession.snapshotFor(accepted.state, 'host').revision, accepted.state.revision);
  assert.equal(RoomSession.snapshotFor(accepted.state, 'host').phaseEpoch, 1);
  const ticked = RoomSession.advance(accepted.state, 'host', 1, dependencies);
  const delayed = RoomSession.receive(ticked.state, 'host', envelope('intent', 2, 'delayed-action', {
    action: { action: 'claim', resourceId: 'loot:phantom-mask' }
  }), dependencies);
  assert.equal(delayed.events[0].type, 'IntentQueued');
});

test('phase epoch changes on preparation and round transitions, not ordinary ticks', () => {
  const created = RoomSession.createSession(config({ rules: { preparationTicks: 1 } }), dependencies);
  const started = RoomSession.receive(created.state, 'host', envelope('start', 1, 'start'), dependencies);
  assert.equal(started.state.phaseEpoch, 1);

  const stalePreparationAction = RoomSession.receive(started.state, 'host', envelope('intent', 2, 'stale-prep', {
    action: { action: 'claim', resourceId: 'loot:phantom-mask' }
  }, { expectedEpoch: 0 }), dependencies);
  assert.equal(stalePreparationAction.events[0].type, 'PhaseEpochRejected');

  const tournament = RoomSession.advance(started.state, 'host', 10, dependencies);
  assert.equal(tournament.state.phase, 'tournament');
  assert.equal(tournament.state.phaseEpoch, 2);
  const staleRoundAction = RoomSession.receive(tournament.state, 'host', envelope('intent', 2, 'stale-round', {
    type: 'guard'
  }, { expectedEpoch: 1 }), dependencies);
  assert.equal(staleRoundAction.events[0].type, 'PhaseEpochRejected');

  const timedOut = RoomSession.advance(tournament.state, 'host', tournament.state.deadlineTick, dependencies);
  assert.equal(timedOut.state.phaseEpoch, 3);
  assert.equal(RoomSession.snapshotFor(timedOut.state, 'host').phaseEpoch, 3);
});

test('sequence numbers reject stale commands and command ids make retries idempotent', () => {
  const created = RoomSession.createSession(config(), dependencies);
  const joined = RoomSession.receive(created.state, 'guest', envelope('join', 1, 'join-guest'), dependencies);
  const retry = RoomSession.receive(joined.state, 'guest', envelope('join', 1, 'join-guest'), dependencies);
  const stale = RoomSession.receive(joined.state, 'guest', envelope('join', 1, 'different-id'), dependencies);

  assert.equal(retry.state, joined.state);
  assert.deepEqual(retry.events, joined.events);
  assert.equal(stale.state, joined.state);
  assert.equal(stale.events[0].type, 'SequenceRejected');
});

test('only the connected host may advance by a strictly increasing tick', () => {
  const created = RoomSession.createSession(config(), dependencies);
  const guestAttempt = RoomSession.advance(created.state, 'guest', 1, dependencies);
  const hostAttempt = RoomSession.advance(created.state, 'host', 1, dependencies);
  const duplicateTick = RoomSession.advance(hostAttempt.state, 'host', 1, dependencies);

  assert.equal(guestAttempt.state, created.state);
  assert.equal(guestAttempt.events[0].type, 'AuthorityRejected');
  assert.equal(hostAttempt.state.tick, 1);
  assert.equal(duplicateTick.state, hostAttempt.state);
  assert.equal(duplicateTick.events[0].type, 'TickRejected');
});

test('legacy movement coordinates and client elapsed time are rejected', () => {
  const created = RoomSession.createSession(config(), dependencies);
  const started = RoomSession.receive(created.state, 'host', envelope('start', 1, 'start'), dependencies);
  const contestantId = started.state.seats[0].contestantId;
  const before = started.state.competitionState.contestants.find(person => person.id === contestantId).location;
  const tooFar = RoomSession.receive(started.state, 'host', envelope('intent', 2, 'move-too-far', {
    contestantId: 'ethan', elapsedSeconds: 99, action: { type: 'move', to: { x: before.x + 1, z: before.z } }
  }), dependencies);
  assert.equal(tooFar.events[0].type, 'CommandRejected');
  assert.deepEqual(tooFar.state.competitionState.contestants.find(person => person.id === contestantId).location, before);
});

test('preparation claim ownership comes from the trusted connection, not payload contestantId', () => {
  const created = RoomSession.createSession(config({ rules: { preparationTicks: 3 } }), dependencies);
  const started = RoomSession.receive(created.state, 'host', envelope('start', 1, 'start'), dependencies);
  const seat = started.state.seats[0];
  const recruit = started.state.competitionState.resources.find(resource => resource.type === 'companion');
  const contestant = started.state.competitionState.contestants.find(person => person.id === seat.contestantId);
  contestant.location = { ...recruit.location };
  const claim = RoomSession.receive(started.state, 'host', envelope('intent', 2, 'claim', {
    contestantId: 'not-the-owner', action: { action: 'claim', resourceId: recruit.id }
  }), dependencies);
  const advanced = RoomSession.advance(claim.state, 'host', 10, dependencies);
  const resource = advanced.state.competitionState.resources.find(entry => entry.id === recruit.id);

  assert.equal(resource.claimedBy, seat.contestantId);
  assert.equal(advanced.state.competitionState.contestants.find(person => person.id === seat.contestantId).companions.length, 1);
});

test('simultaneous claims for a shared recruit resolve once with deterministic seat-order winner', () => {
  const created = RoomSession.createSession(config({ rules: { preparationTicks: 3 } }), dependencies);
  const joined = RoomSession.receive(created.state, 'guest', envelope('join', 1, 'join-guest'), dependencies);
  const started = RoomSession.receive(joined.state, 'host', envelope('start', 1, 'start'), dependencies);
  const [hostSeat, guestSeat] = started.state.seats;
  const recruit = started.state.competitionState.resources.find(resource => resource.type === 'companion');
  for (const seat of [hostSeat, guestSeat]) {
    const contestant = started.state.competitionState.contestants.find(person => person.id === seat.contestantId);
    contestant.location = { ...recruit.location };
  }

  const hostClaim = RoomSession.receive(started.state, 'host', envelope('intent', 2, 'host-claim', {
    action: { action: 'claim', resourceId: recruit.id }
  }), dependencies);
  const guestClaim = RoomSession.receive(hostClaim.state, 'guest', envelope('intent', 2, 'guest-claim', {
    contestantId: hostSeat.contestantId,
    action: { action: 'claim', resourceId: recruit.id }
  }), dependencies);
  const resolved = RoomSession.advance(guestClaim.state, 'host', 10, dependencies);
  const claimedResource = resolved.state.competitionState.resources.find(resource => resource.id === recruit.id);
  const host = resolved.state.competitionState.contestants.find(person => person.id === hostSeat.contestantId);
  const guest = resolved.state.competitionState.contestants.find(person => person.id === guestSeat.contestantId);

  assert.equal(claimedResource.claimedBy, hostSeat.contestantId);
  assert.equal(host.companions.filter(member => member.id === recruit.itemId).length, 1);
  assert.equal(guest.companions.filter(member => member.id === recruit.itemId).length, 0);
  assert.equal(resolved.events.filter(event => event.type === 'CompanionRecruited').length, 1);
  assert.equal(resolved.events.filter(event => event.type === 'ActionRejected').length, 1);
});

test('host deadline resolves a tournament round with AI fallback', () => {
  const created = RoomSession.createSession(config({ rules: { preparationTicks: 1 } }), dependencies);
  const started = RoomSession.receive(created.state, 'host', envelope('start', 1, 'start'), dependencies);
  const prepDone = RoomSession.advance(started.state, 'host', 10, dependencies);
  assert.equal(prepDone.state.phase, 'tournament');
  const timedOut = RoomSession.advance(prepDone.state, 'host', prepDone.state.deadlineTick, dependencies);

  assert.ok(timedOut.events.some(event => event.type === 'TournamentRoundResolved'));
  assert.ok(timedOut.state.competitionState.tournamentState.round > 1 || timedOut.state.phase !== 'tournament');
});

test('disconnect switches a seat to AI and a token reconnect restores its owner', () => {
  const created = RoomSession.createSession(config(), dependencies);
  const disconnected = RoomSession.receive(created.state, 'host', envelope('disconnect', 1, 'disconnect'), dependencies);
  const token = disconnected.state.seats[0].resumeToken;
  assert.equal(disconnected.state.seats[0].controller, 'ai');
  const reconnected = RoomSession.receive(disconnected.state, 'host-new', envelope('reconnect', 1, 'reconnect', {
    resumeToken: token
  }), dependencies);

  assert.equal(reconnected.state.seats[0].controller, 'human');
  assert.equal(reconnected.state.seats[0].connectionId, 'host-new');
  assert.equal(reconnected.state.hostConnectionId, 'host-new');
  assert.equal(reconnected.events[0].resumeToken, token);
});

test('a connected guest disconnects to AI and token reconnect restores the same contestant without changing host', () => {
  const created = RoomSession.createSession(config(), dependencies);
  const guestToken = 'guest-token-012345678901234567890123456789';
  const joined = RoomSession.receive(created.state, 'guest', envelope('join', 1, 'join-guest', {
    resumeToken: guestToken
  }), dependencies);
  const started = RoomSession.receive(joined.state, 'host', envelope('start', 1, 'start'), dependencies);
  const guestSeat = started.state.seats.find(seat => seat.connectionId === 'guest');
  const contestantId = guestSeat.contestantId;
  const hostConnectionId = started.state.hostConnectionId;
  const disconnected = RoomSession.receive(started.state, 'guest', envelope('disconnect', 2, 'guest-disconnect'), dependencies);

  assert.equal(disconnected.state.seats.find(seat => seat.seatId === guestSeat.seatId).controller, 'ai');
  const reconnected = RoomSession.receive(disconnected.state, 'guest-new', envelope('reconnect', 1, 'guest-reconnect', {
    resumeToken: guestToken
  }), dependencies);
  const restoredSeat = reconnected.state.seats.find(seat => seat.seatId === guestSeat.seatId);

  assert.equal(restoredSeat.controller, 'human');
  assert.equal(restoredSeat.contestantId, contestantId);
  assert.equal(restoredSeat.connectionId, 'guest-new');
  assert.equal(reconnected.state.hostConnectionId, hostConnectionId);
});

test('reconnect resets independent reliable and movement sequence cursors', () => {
  const created = RoomSession.createSession(config(), dependencies);
  const started = RoomSession.receive(created.state, 'host', envelope('start', 1, 'start'), dependencies);
  const contestantId = started.state.seats[0].contestantId;
  const initial = started.state.competitionState.contestants.find(person => person.id === contestantId).location;
  const moving = RoomSession.receive(started.state, 'host', movement(99, { x: 0, z: 1 }), dependencies);
  const disconnected = RoomSession.receive(moving.state, 'host', envelope('disconnect', 2, 'disconnect'), dependencies);
  const reconnected = RoomSession.receive(disconnected.state, 'host-new', envelope('reconnect', 1, 'reconnect', {
    resumeToken: config().hostResumeToken
  }), dependencies);
  const movementAfterReconnect = RoomSession.receive(reconnected.state, 'host-new', movement(1, { x: 1, z: 0 }), dependencies);
  const commandAfterReconnect = RoomSession.receive(movementAfterReconnect.state, 'host-new', envelope('intent', 1, 'first-command', {
    action: { action: 'claim', resourceId: 'loot:phantom-mask' }
  }), dependencies);
  const advanced = RoomSession.advance(commandAfterReconnect.state, 'host-new', 1, dependencies);

  assert.equal(movementAfterReconnect.events[0].type, 'MovementQueued');
  assert.equal(commandAfterReconnect.events[0].type, 'IntentQueued');
  const afterReconnect = advanced.state.competitionState.contestants.find(person => person.id === contestantId).location;
  assert.equal(afterReconnect.x, initial.x + .6);
  assert.equal(afterReconnect.z, initial.z, 'the disconnected seat’s old movement was discarded');
});

test('snapshots expose committed state and omit queued intents and resume tokens', () => {
  const created = RoomSession.createSession(config({ rules: { preparationTicks: 1 } }), dependencies);
  const started = RoomSession.receive(created.state, 'host', envelope('start', 1, 'start'), dependencies);
  const tournament = RoomSession.advance(started.state, 'host', 10, dependencies);
  const queued = RoomSession.receive(tournament.state, 'host', envelope('intent', 2, 'queued', {
    action: { type: 'strike', targetId: 'ethan' }
  }, { expectedEpoch: 2 }), dependencies);
  const snapshot = RoomSession.snapshotFor(queued.state, 'host');

  assert.equal('pendingIntents' in snapshot, false);
  assert.equal(JSON.stringify(snapshot).includes('host-token'), false);
  assert.equal(snapshot.competitionState.tournamentState.actionsResolved, 0);
  assert.equal(snapshot.seats[0].isYou, true);
});

test('pending tournament commands stay private until all humans act, and deadline fallback commits them', () => {
  const created = RoomSession.createSession(config({ rules: { preparationTicks: 1 } }), dependencies);
  const joined = RoomSession.receive(created.state, 'guest', envelope('join', 1, 'join-guest'), dependencies);
  const started = RoomSession.receive(joined.state, 'host', envelope('start', 1, 'start'), dependencies);
  const tournament = RoomSession.advance(started.state, 'host', 10, dependencies);
  const hostSeat = tournament.state.seats.find(seat => seat.connectionId === 'host');
  const guestSeat = tournament.state.seats.find(seat => seat.connectionId === 'guest');

  const hostAction = RoomSession.receive(tournament.state, 'host', envelope('intent', 2, 'host-guard', {
    contestantId: guestSeat.contestantId,
    type: 'guard'
  }, { expectedEpoch: tournament.state.phaseEpoch }), dependencies);
  const beforeGuestActs = RoomSession.snapshotFor(hostAction.state, 'guest');
  assert.equal(beforeGuestActs.competitionState.tournamentState.actionsResolved, 0);
  assert.equal('pendingIntents' in beforeGuestActs, false);
  assert.equal(JSON.stringify(beforeGuestActs).includes('host-guard'), false);

  const guestAction = RoomSession.receive(hostAction.state, 'guest', envelope('intent', 2, 'guest-guard', {
    type: 'guard'
  }, { expectedEpoch: tournament.state.phaseEpoch }), dependencies);
  const bothActed = RoomSession.advance(guestAction.state, 'host', tournament.state.tick + 1, dependencies);
  assert.equal(bothActed.state.competitionState.tournamentState.actionsResolved, 1);
  assert.ok(bothActed.events.some(event => event.type === 'SquadGuarded' && event.contestantId === hostSeat.contestantId));

  const nextEpoch = bothActed.state.phaseEpoch;
  const nextRoundHostAction = RoomSession.receive(bothActed.state, 'host', envelope('intent', 3, 'host-next-guard', {
    contestantId: guestSeat.contestantId,
    type: 'guard'
  }, { expectedEpoch: nextEpoch }), dependencies);
  const beforeDeadline = RoomSession.snapshotFor(nextRoundHostAction.state, 'guest');
  assert.equal(beforeDeadline.competitionState.tournamentState.actionsResolved, 1);
  assert.equal(JSON.stringify(beforeDeadline).includes('host-next-guard'), false);

  const deadline = nextRoundHostAction.state.deadlineTick;
  const fallback = RoomSession.advance(nextRoundHostAction.state, 'host', deadline, dependencies);
  assert.equal(fallback.state.competitionState.tournamentState.actionsResolved, 2);
  assert.ok(fallback.events.some(event => event.type === 'SquadGuarded' && event.contestantId === hostSeat.contestantId));
});

test('the room seam queues every supported tournament UI command using only safe action fields', () => {
  const commands = [
    { type: 'read', targetId: 'saman' },
    { type: 'reload', positionId: 'north' },
    { type: 'heal', itemId: 'field-kit', targetId: 'ethan', positionId: 'west' }
  ];
  for (const action of commands) {
    const created = RoomSession.createSession(config({ rules: { preparationTicks: 1 } }), dependencies);
    const started = RoomSession.receive(created.state, 'host', envelope('start', 1, 'start'), dependencies);
    const tournament = RoomSession.advance(started.state, 'host', 10, dependencies);
    const result = RoomSession.receive(tournament.state, 'host', envelope('intent', 2, 'ui-action-' + action.type, action, {
      expectedEpoch: tournament.state.phaseEpoch
    }), dependencies);
    assert.equal(result.events[0].type, 'IntentQueued', action.type + ' should be accepted');
  }
});

test('a contestant cannot replace a submitted action within the same tournament round', () => {
  const created = RoomSession.createSession(config({ rules: { preparationTicks: 1 } }), dependencies);
  const joined = RoomSession.receive(created.state, 'guest', envelope('join', 1, 'join-guest'), dependencies);
  const started = RoomSession.receive(joined.state, 'host', envelope('start', 1, 'start'), dependencies);
  const tournament = RoomSession.advance(started.state, 'host', 10, dependencies);
  const epoch = tournament.state.phaseEpoch;

  const first = RoomSession.receive(tournament.state, 'host', envelope('intent', 2, 'host-round-action', {
    type: 'guard'
  }, { expectedEpoch: epoch }), dependencies);
  const replacement = RoomSession.receive(first.state, 'host', envelope('intent', 3, 'host-replacement-action', {
    type: 'strike', targetId: 'saman'
  }, { expectedEpoch: epoch }), dependencies);

  assert.equal(first.events[0].type, 'IntentQueued');
  assert.notEqual(replacement.events[0].type, 'IntentQueued');
  assert.equal(replacement.state, first.state, 'rejected replacement must preserve queued state and sequence');
  assert.equal(replacement.state.pendingIntents['seat-0'].type, 'guard');
});

test('the AI fills vacant seats and can complete the seeded three tournament circuit', () => {
  const created = RoomSession.createSession(config({ rules: { preparationTicks: 1 } }), dependencies);
  const started = RoomSession.receive(created.state, 'host', envelope('start', 1, 'start'), dependencies);
  const completed = RoomSession.advance(started.state, 'host', 20000, dependencies);

  assert.equal(completed.state.phase, 'complete');
  assert.ok(completed.state.competitionState.championId);
  assert.equal(completed.state.competitionState.tournament, 3);
});

test('simultaneous human and AI resource claims use the circuit tie order instead of human-first order', () => {
  const created = RoomSession.createSession(config(), dependencies);
  const started = RoomSession.receive(created.state, 'host', envelope('start', 1, 'start'), dependencies);
  const state = started.state;
  const hostSeat = state.seats.find(seat => seat.connectionId === 'host');
  const tiedAI = state.competitionState.tieOrder[(state.tick + 10) % 4];
  const aiSeat = state.seats.find(seat => seat.contestantId === tiedAI && seat.controller === 'ai');
  assert.ok(aiSeat, 'seeded priority must select a vacant AI seat for this scenario');
  const recruit = state.competitionState.resources.find(resource => resource.type === 'companion');
  for (const contestant of state.competitionState.contestants) contestant.location = { ...recruit.location };

  const queued = RoomSession.receive(state, 'host', envelope('intent', 2, 'human-recruit-claim', {
    action: 'claim', resourceId: recruit.id
  }, { expectedEpoch: state.phaseEpoch }), dependencies);
  assert.equal(queued.events[0].type, 'IntentQueued');

  const contestedAI = {
    planPreparationTick: () => [{ contestantId: aiSeat.contestantId, action: 'claim', resourceId: recruit.id }]
  };
  const advanced = RoomSession.advance(queued.state, 'host', 10, {
    competition: CubeCompetition, ai: contestedAI
  });

  const claimed = advanced.state.competitionState.resources.find(resource => resource.id === recruit.id);
  assert.equal(claimed.claimedBy, aiSeat.contestantId,
    'the action priority rotates through seeded contestants even when a human and AI claim simultaneously');
  assert.notEqual(claimed.claimedBy, hostSeat.contestantId);
});
