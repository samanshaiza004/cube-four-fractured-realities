(function exposeCubeRoomSession(root, build) {
  const dependencies = typeof module === 'object' && module.exports
    ? { competition: require('./competition.js'), ai: require('./competition-ai.js') }
    : { competition: root?.CubeCompetition, ai: root?.CubeCompetitionAI };
  const api = build(dependencies);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CubeRoomSession = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function buildCubeRoomSession(moduleDependencies) {
  'use strict';

const DEFAULTS = Object.freeze({ seats: 4, protocolVersion: 1, stepMs: 100, prepStepsPerSecond: 10, tournamentDeadlineSteps: 300, commandHistory: 128 });

const clone = value => JSON.parse(JSON.stringify(value));
const MIN_RESUME_TOKEN_LENGTH = 32;
const MAX_MOVEMENT_COMPONENT = 1;
function stableStringify(value) {
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableStringify(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
function dependenciesOf(dependencies = {}) {
  return {
    competition: dependencies.competition || moduleDependencies.competition,
    ai: dependencies.ai || moduleDependencies.ai
  };
}
function event(type, data = {}) { return { type, ...data }; }
function failure(state, reason, type = 'CommandRejected') {
  return { state, events: [event(type, { reason })] };
}
function findSeat(state, connectionId) { return state.seats.find(seat => seat.connectionId === connectionId); }
function contestantFor(state, seat) {
  return state.competitionState?.contestants.find(person => person.id === seat.contestantId);
}

function createSession(config = {}, dependencies) {
  const seats = Math.max(2, Math.min(4, Number.isInteger(config.seats) ? config.seats : DEFAULTS.seats));
  if (config.hostConnectionId && String(config.hostResumeToken || '').length < MIN_RESUME_TOKEN_LENGTH) {
    throw new TypeError('hostResumeToken must be a caller-generated token of at least 32 characters.');
  }
  const state = {
    version: 1,
    revision: 0,
    phaseEpoch: 0,
    sessionId: String(config.sessionId || 'session'),
    roomCode: String(config.roomCode || ''),
    protocolVersion: Number.isInteger(config.protocolVersion) ? config.protocolVersion : DEFAULTS.protocolVersion,
    seed: config.seed ?? 'cube',
    rules: clone(config.rules || {}),
    phase: 'lobby',
    started: false,
    hostConnectionId: String(config.hostConnectionId || ''),
    hostResumeToken: String(config.hostResumeToken || ''),
    tick: 0,
    prepStepAccumulator: 0,
    deadlineTick: null,
    seats: Array.from({ length: seats }, (_, index) => ({
      seatId: 'seat-' + index,
      connectionId: index === 0 && config.hostConnectionId ? String(config.hostConnectionId) : null,
      resumeToken: index === 0 && config.hostConnectionId ? String(config.hostResumeToken || '') : null,
      humanOwner: index === 0 && Boolean(config.hostConnectionId),
      connected: index === 0 && Boolean(config.hostConnectionId),
      controller: index === 0 && config.hostConnectionId ? 'human' : 'ai',
      contestantId: null,
      lastSequence: 0,
      commands: [],
      movementSequence: 0,
      lastMovementTick: -1
    })),
    pendingIntents: {},
    pendingMovements: {},
    competitionState: null
  };
  return { state, events: [event('SessionCreated', { sessionId: state.sessionId, roomCode: state.roomCode })] };
}

function safePayload(type, payload = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  if (type === 'intent') {
    const source = payload.action && typeof payload.action === 'object' ? payload.action : payload;
    const action = source.action;
    if (typeof action === 'string' && ['claim', 'equip', 'buy', 'train', 'rest', 'steal-vehicle', 'engage'].includes(action)) {
      const result = { type: 'preparation', action };
      for (const key of ['resourceId', 'itemId', 'targetId']) if (typeof source[key] === 'string') result[key] = source[key];
      return result;
    }
    if (['guard', 'skill', 'shoot', 'strike', 'read', 'reload', 'heal'].includes(source.type)) {
      const result = { type: source.type };
      for (const key of ['targetId', 'positionId', 'attackType', 'itemId']) if (typeof source[key] === 'string') result[key] = source[key];
      return result;
    }
    return null;
  }
  if (type === 'reconnect') return typeof payload.resumeToken === 'string' ? { resumeToken: payload.resumeToken } : null;
  if (type === 'join') {
    if (typeof payload.roomCode !== 'string' || typeof payload.resumeToken !== 'string') return null;
    return { roomCode: payload.roomCode, resumeToken: payload.resumeToken };
  }
  return {};
}

function normalizeRoomCode(value) { return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function safeMovement(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      !payload.direction || typeof payload.direction !== 'object' || Array.isArray(payload.direction)) return null;
  const { x, z } = payload.direction;
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > MAX_MOVEMENT_COMPONENT || Math.abs(z) > MAX_MOVEMENT_COMPONENT) return null;
  const magnitude = Math.hypot(x, z);
  if (magnitude > 1) return null;
  return { direction: magnitude ? { x: x / magnitude, z: z / magnitude } : { x: 0, z: 0 } };
}
function receiveMovement(state, trustedConnectionId, envelope) {
  const seat = state.seats.find(entry => entry.connectionId === trustedConnectionId && entry.connected && entry.controller === 'human');
  if (!seat) return failure(state, 'Connection does not own a connected human seat.', 'OwnershipRejected');
  if (!state.started || state.phase !== 'preparation') return failure(state, 'Movement is only valid during preparation.', 'MovementRejected');
  if (!Number.isInteger(envelope.movementSequence) || envelope.movementSequence < 1 || envelope.movementSequence <= seat.movementSequence) {
    return failure(state, 'Movement sequence is stale.', 'MovementSequenceRejected');
  }
  const payload = safeMovement(envelope.payload);
  if (!payload) return failure(state, 'Movement direction is invalid or out of bounds.', 'MovementRejected');
  if (seat.lastMovementTick === state.tick) return failure(state, 'Movement rate limit exceeded.', 'MovementRateRejected');
  const next = clone(state);
  const nextSeat = next.seats.find(entry => entry.seatId === seat.seatId);
  nextSeat.movementSequence = envelope.movementSequence;
  nextSeat.lastMovementTick = state.tick;
  next.pendingMovements[seat.seatId] = { direction: payload.direction, expiresAtTick: state.tick + 1 };
  return { state: next, events: [event('MovementQueued', { seatId: seat.seatId, movementSequence: envelope.movementSequence })] };
}

function receive(state, trustedConnectionId, untrustedEnvelope, dependencies) {
  if (!state || !trustedConnectionId || !untrustedEnvelope || typeof untrustedEnvelope !== 'object') return failure(state, 'Invalid command envelope.');
  const envelope = untrustedEnvelope;
  if (envelope.protocolVersion !== state.protocolVersion) return failure(state, 'Protocol version mismatch.', 'ProtocolRejected');
  if (envelope.type === 'movement') return receiveMovement(state, trustedConnectionId, envelope);
  if (!Number.isInteger(envelope.sequence) || envelope.sequence < 1 || typeof envelope.commandId !== 'string' || !envelope.commandId ||
      typeof envelope.type !== 'string') return failure(state, 'Command metadata is invalid.');

  const next = clone(state);
  let seat = findSeat(next, trustedConnectionId);
  const fingerprint = stableStringify({ protocolVersion: envelope.protocolVersion, sequence: envelope.sequence, type: envelope.type,
    payload: envelope.payload, expectedRevision: envelope.expectedRevision, expectedEpoch: envelope.expectedEpoch });
  const priorCommand = seat?.commands.find(command => command.commandId === envelope.commandId);
  if (priorCommand) {
    if (priorCommand.fingerprint !== fingerprint) return failure(state, 'Command id was reused with a different request.', 'CommandIdConflict');
    return { state, events: clone(priorCommand.events) };
  }
  if (seat && envelope.sequence <= seat.lastSequence) return failure(state, 'Command sequence is stale.', 'SequenceRejected');
  if (['start', 'intent'].includes(envelope.type) && envelope.expectedEpoch !== state.phaseEpoch) {
    return failure(state, 'Expected phase epoch is stale or missing.', 'PhaseEpochRejected');
  }
  const payload = safePayload(envelope.type, envelope.payload);
  if (payload === null) return failure(state, 'Command payload is invalid.');
  const events = [];

  if (envelope.type === 'join') {
    if (next.started) return failure(state, 'The session has already started.');
    if (normalizeRoomCode(payload.roomCode) !== normalizeRoomCode(next.roomCode) || payload.resumeToken.length < MIN_RESUME_TOKEN_LENGTH) {
      return failure(state, 'Room code or resume token is invalid.', 'JoinRejected');
    }
    if (!seat) seat = next.seats.find(entry => !entry.humanOwner);
    if (!seat) return failure(state, 'The room is full.', 'JoinRejected');
    if (seat.connectionId && seat.connectionId !== trustedConnectionId) return failure(state, 'The seat is unavailable.', 'JoinRejected');
    seat.connectionId = String(trustedConnectionId);
    seat.humanOwner = true;
    seat.connected = true;
    seat.controller = 'human';
    if (!seat.resumeToken) seat.resumeToken = payload.resumeToken;
    events.push(event('SeatAssigned', { seatId: seat.seatId, audienceConnectionId: trustedConnectionId, resumeToken: seat.resumeToken }));
  } else if (envelope.type === 'reconnect') {
    if (findSeat(next, trustedConnectionId)) return failure(state, 'Connection already owns a seat.', 'ReconnectRejected');
    seat = next.seats.find(entry => entry.humanOwner && !entry.connected && entry.resumeToken === payload.resumeToken);
    if (!seat) return failure(state, 'Resume token is invalid or the seat is connected.', 'ReconnectRejected');
    seat.connectionId = String(trustedConnectionId);
    seat.connected = true;
    seat.controller = 'human';
    seat.lastSequence = 0;
    seat.commands = [];
    seat.movementSequence = 0;
    seat.lastMovementTick = -1;
    delete next.pendingMovements[seat.seatId];
    delete next.pendingIntents[seat.seatId];
    if (seat.seatId === next.seats[0].seatId) next.hostConnectionId = String(trustedConnectionId);
    events.push(event('SeatReconnected', { seatId: seat.seatId, audienceConnectionId: trustedConnectionId, resumeToken: seat.resumeToken }));
  } else {
    if (!seat || !seat.connected || seat.controller !== 'human') return failure(state, 'Connection does not own a connected human seat.', 'OwnershipRejected');
    if (envelope.type === 'start') {
      if (trustedConnectionId !== next.hostConnectionId) return failure(state, 'Only the host can start the session.', 'AuthorityRejected');
      if (next.started) return failure(state, 'The session has already started.');
      const { competition } = dependenciesOf(dependencies);
      const created = competition.createCircuit(next.seed, next.rules);
      next.competitionState = created.state;
      const order = [...(created.state.tieOrder || created.state.contestants.map(person => person.id))];
      const humanSeats = next.seats.filter(entry => entry.humanOwner && entry.connected);
      const used = new Set();
      for (const entry of humanSeats) {
        entry.contestantId = order.find(id => !used.has(id));
        used.add(entry.contestantId);
        entry.controller = 'human';
      }
      for (const entry of next.seats.filter(entry => !entry.contestantId)) {
        entry.contestantId = order.find(id => !used.has(id));
        used.add(entry.contestantId);
        entry.controller = 'ai';
      }
      for (const contestant of next.competitionState.contestants) {
        const assigned = next.seats.find(entry => entry.contestantId === contestant.id);
        contestant.isPlayer = assigned?.controller === 'human';
      }
      next.started = true;
      next.phase = next.competitionState.phase;
      next.phaseEpoch++;
      next.deadlineTick = next.tick + DEFAULTS.tournamentDeadlineSteps;
      events.push(event('CircuitCreated', { seed: next.competitionState.seed }), event('SessionStarted', { seed: next.competitionState.seed, phase: next.phase }));
    } else if (envelope.type === 'disconnect') {
      seat.controller = 'ai';
      seat.connectionId = null;
      seat.connected = false;
      delete next.pendingIntents[seat.seatId];
      delete next.pendingMovements[seat.seatId];
      events.push(event('SeatDisconnected', { seatId: seat.seatId }));
    } else if (envelope.type === 'leave') {
      seat.controller = 'ai';
      seat.connectionId = null;
      seat.resumeToken = null;
      seat.humanOwner = false;
      seat.connected = false;
      delete next.pendingIntents[seat.seatId];
      delete next.pendingMovements[seat.seatId];
      if (trustedConnectionId === next.hostConnectionId) next.hostConnectionId = '';
      events.push(event('SeatReleased', { seatId: seat.seatId }));
    } else if (envelope.type === 'intent') {
      if (!next.started) return failure(state, 'The session has not started.');
      if (seat.contestantId == null) return failure(state, 'Seat has no contestant assignment.');
      if (next.phase === 'tournament' && next.pendingIntents[seat.seatId]) {
        return failure(state, 'Your action for this round is already locked.', 'IntentRejected');
      }
      if (next.phase === 'preparation' && payload.type !== 'preparation') {
        return failure(state, 'Combat intents are only valid during a tournament.');
      }
      if (next.phase === 'tournament' && !['guard', 'skill', 'shoot', 'strike', 'read', 'reload', 'heal'].includes(payload.type)) {
        return failure(state, 'Preparation intents are only valid during preparation.');
      }
      next.pendingIntents[seat.seatId] = payload;
      events.push(event('IntentQueued', { seatId: seat.seatId }));
    } else return failure(state, 'Command type is unsupported.');
  }

  const touched = seat || findSeat(next, trustedConnectionId);
  if (touched) {
    if (envelope.type !== 'reconnect') touched.lastSequence = envelope.sequence;
    next.revision = state.revision + 1;
    touched.commands.push({ commandId: envelope.commandId, fingerprint, events: clone(events) });
    if (touched.commands.length > DEFAULTS.commandHistory) touched.commands.shift();
  }
  return { state: next, events };
}

function snapshotFor(state, connectionId) {
  if (!state) return null;
  const ownSeat = findSeat(state, connectionId);
  return {
    version: state.version,
    sessionId: state.sessionId,
    roomCode: state.roomCode,
    protocolVersion: state.protocolVersion,
    revision: state.revision,
    phase: state.phase,
    started: state.started,
    tick: state.tick,
    deadlineTick: state.deadlineTick,
    phaseEpoch: state.phaseEpoch,
    seats: state.seats.map(seat => ({
      seatId: seat.seatId,
      connected: seat.connected,
      controller: seat.controller,
      contestantId: seat.contestantId,
      isYou: seat.seatId === ownSeat?.seatId
    })),
    competitionState: state.competitionState ? clone(state.competitionState) : null
  };
}

function applyPreparationStep(state, dependencies) {
  const { competition, ai } = dependenciesOf(dependencies);
  const domain = state.competitionState;
  const humanIds = new Set(state.seats.filter(seat => seat.controller === 'human' && seat.connected).map(seat => seat.contestantId));
  const aiActions = ai.planPreparationTick(domain, { includePlayer: true }).filter(action => !humanIds.has(action.contestantId));
  const humanActions = [];
  for (const seat of state.seats) {
    if (!seat.contestantId || seat.controller !== 'human' || !seat.connected) continue;
    const intent = state.pendingIntents[seat.seatId];
    if (!intent) continue;
    if (intent.type === 'preparation') humanActions.push({ ...intent, contestantId: seat.contestantId });
  }
  const actionsByContestant = new Map([...humanActions, ...aiActions].map(action => [action.contestantId, action]));
  const tieOrder = state.competitionState.tieOrder || state.competitionState.contestants.map(person => person.id);
  const offset = state.tick % Math.max(1, tieOrder.length);
  const actionOrder = [...tieOrder.slice(offset), ...tieOrder.slice(0, offset)]
    .map(contestantId => actionsByContestant.get(contestantId)).filter(Boolean);
  const advanced = competition.advancePreparation(state.competitionState, 1, [actionOrder]);
  state.competitionState = advanced.state;
  state.phase = advanced.state.phase;
  for (const seat of state.seats) {
    const intent = state.pendingIntents[seat.seatId];
    if (intent?.type === 'preparation') delete state.pendingIntents[seat.seatId];
  }
  const events = [...advanced.events];
  if (state.competitionState.preparation.ticksRemaining === 0) {
    const started = competition.beginTournament(state.competitionState);
    state.competitionState = started.state;
    state.phase = started.state.phase;
    state.deadlineTick = state.tick + DEFAULTS.tournamentDeadlineSteps;
    events.push(...started.events);
  }
  return events;
}

function resolveRound(state, dependencies) {
  const { competition, ai } = dependenciesOf(dependencies);
  const supplied = {};
  const excluded = [];
  for (const seat of state.seats) {
    if (!seat.contestantId) continue;
    const intent = state.pendingIntents[seat.seatId];
    if (seat.controller === 'human' && seat.connected && intent && intent.type !== 'preparation') {
      supplied[seat.contestantId] = intent;
      excluded.push(seat.contestantId);
    }
  }
  const actions = { ...ai.planTournamentActions(state.competitionState, excluded), ...supplied };
  const result = competition.resolveTournament(state.competitionState, actions);
  state.competitionState = result.state;
  state.phase = result.state.phase;
  state.pendingIntents = {};
  state.deadlineTick = state.phase === 'tournament' ? state.tick + DEFAULTS.tournamentDeadlineSteps : null;
  return result.events;
}

function advance(state, trustedHostConnectionId, authoritativeTick, dependencies) {
  if (!state || !Number.isInteger(authoritativeTick) || authoritativeTick <= state.tick) return failure(state, 'Authoritative tick must increase.', 'TickRejected');
  const hostSeat = state.seats.find(seat => seat.connectionId === trustedHostConnectionId && seat.connected);
  if (trustedHostConnectionId !== state.hostConnectionId || !hostSeat) return failure(state, 'Only the current connected host may advance the session.', 'AuthorityRejected');
  const next = clone(state);
  const events = [];
  for (let tick = state.tick + 1; tick <= authoritativeTick; tick++) {
    const phaseBefore = next.phase;
    const roundBefore = next.competitionState?.tournamentState?.round ?? null;
    next.tick = tick;
    next.revision++;
    if (!next.started) continue;
    if (next.phase === 'preparation') {
      const { competition } = dependenciesOf(dependencies);
      for (const seat of next.seats) {
        const movement = next.pendingMovements[seat.seatId];
        if (!movement) continue;
        delete next.pendingMovements[seat.seatId];
        if (movement.expiresAtTick < tick || seat.controller !== 'human' || !seat.connected) continue;
        const contestant = contestantFor(next, seat);
        if (!contestant) continue;
        const vehicle = next.competitionState.resources.find(resource => resource.id === contestant.inventory.vehicleId && resource.stolenBy === contestant.id);
        const speed = vehicle ? Math.max(next.competitionState.rules.vehicleSpeed, vehicle.speed) : next.competitionState.rules.walkSpeed;
        const destination = {
          x: contestant.location.x + movement.direction.x * speed * DEFAULTS.stepMs / 1000,
          z: contestant.location.z + movement.direction.z * speed * DEFAULTS.stepMs / 1000
        };
        const moved = competition.moveContestant(next.competitionState, seat.contestantId, destination, DEFAULTS.stepMs / 1000);
        next.competitionState = moved.state;
        events.push(...moved.events);
      }
      next.prepStepAccumulator++;
      if (next.prepStepAccumulator >= DEFAULTS.prepStepsPerSecond) {
        next.prepStepAccumulator = 0;
        events.push(...applyPreparationStep(next, dependencies));
      }
    } else if (next.phase === 'tournament') {
      const requiredHumans = next.seats.filter(seat => seat.controller === 'human' && seat.connected &&
        next.competitionState.tournamentState?.squads.some(squad => squad.contestantId === seat.contestantId && squad.status === 'active'));
      const allActed = requiredHumans.every(seat => {
        const intent = next.pendingIntents[seat.seatId];
        return intent && !['move', 'preparation'].includes(intent.type);
      });
      if (allActed || tick >= next.deadlineTick) events.push(...resolveRound(next, dependencies));
    }
    const roundAfter = next.competitionState?.tournamentState?.round ?? null;
    if (next.phase !== phaseBefore || roundAfter !== roundBefore) next.phaseEpoch++;
  }
  return { state: next, events };
}

return Object.freeze({ createSession, receive, advance, snapshotFor });
});
