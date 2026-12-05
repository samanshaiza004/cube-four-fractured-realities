'use strict';

const PROTOCOL_LABEL = 'protocol';
const MOVEMENT_LABEL = 'movement';
const DEFAULT_MAX_MOVEMENT_BYTES = 2048;

function normalizedRoomCode(roomCode) {
  const normalized = String(roomCode ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!normalized) throw new TypeError('roomCode must contain at least one letter or number');
  return normalized;
}

function byteLength(value) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value).byteLength;
  return Buffer.byteLength(value, 'utf8');
}

function createLocalTransportHub() {
  return { rooms: new Map(), nextPeerNumber: 1 };
}

function createLocalTransport(options = {}) {
  const {
    hub,
    roomCode,
    role,
    peerId: requestedPeerId,
    onConnection = () => {},
    onReady = () => {},
    onProtocol = () => {},
    onMovement = () => {},
    onClose = () => {},
    onChannelClose = () => {},
    onSignalingDisconnect = () => {},
    onReconnect = () => {},
    onError = () => {},
    maxMovementBytes = DEFAULT_MAX_MOVEMENT_BYTES,
    maxMovementHz = 30,
    now = () => Date.now()
  } = options;

  if (!hub || !(hub.rooms instanceof Map) || !Number.isSafeInteger(hub.nextPeerNumber)) throw new TypeError('hub must be created by createLocalTransportHub');
  if (role !== 'host' && role !== 'guest') throw new TypeError("role must be 'host' or 'guest'");
  const room = normalizedRoomCode(roomCode);
  if (!Number.isSafeInteger(maxMovementBytes) || maxMovementBytes < 1) throw new TypeError('maxMovementBytes must be a positive integer');
  if (typeof maxMovementHz !== 'number' || !Number.isFinite(maxMovementHz) || maxMovementHz <= 0) throw new TypeError('maxMovementHz must be a positive number');
  if (typeof now !== 'function') throw new TypeError('now must be a function');
  if (requestedPeerId !== undefined && (typeof requestedPeerId !== 'string' || !requestedPeerId)) throw new TypeError('peerId must be a non-empty string');

  const id = requestedPeerId || (role === 'host' ? `cube-room-${room}` : `local-peer-${hub.nextPeerNumber++}`);
  const connections = new Map();
  const lastMovementSentAt = new Map();
  const announcedPeers = new Set();
  let listening = false;
  let connected = false;
  let reconnectPending = false;
  const endpoint = {
    id,
    closed: false,
    connections,
    lastMovementSentAt,
    getChannels(peer) {
      let channels = connections.get(peer);
      if (!channels) connections.set(peer, channels = new Map());
      return channels;
    },
    onProtocol,
    onMovement,
    announce(peer, channel) {
      if (!announcedPeers.has(peer)) {
        announcedPeers.add(peer);
        onConnection(peer, channel);
      }
    },
    removeChannel(peer, label, channel, reason = 'channels-closed') {
      const channels = connections.get(peer);
      if (!channels || channels.get(label) !== channel) return;
      channels.delete(label);
      lastMovementSentAt.delete(peer);
      onChannelClose(peer, channel);
      if (channels.size === 0) {
        connections.delete(peer);
        announcedPeers.delete(peer);
        if (role === 'guest') {
          connected = false;
          if (channel.remote?.owner.closed) onSignalingDisconnect(peer, channel.remote.owner);
        }
        onClose(peer, channel, reason);
      }
    }
  };

  function getChannels(peer) {
    let channels = connections.get(peer);
    if (!channels) connections.set(peer, channels = new Map());
    return channels;
  }

  function makeChannelPair(other) {
    const ownProtocol = makeChannel(endpoint, other, PROTOCOL_LABEL);
    const ownMovement = makeChannel(endpoint, other, MOVEMENT_LABEL);
    const otherProtocol = makeChannel(other, endpoint, PROTOCOL_LABEL);
    const otherMovement = makeChannel(other, endpoint, MOVEMENT_LABEL);
    ownProtocol.remote = otherProtocol;
    ownMovement.remote = otherMovement;
    otherProtocol.remote = ownProtocol;
    otherMovement.remote = ownMovement;
    getChannels(other.id).set(PROTOCOL_LABEL, ownProtocol);
    getChannels(other.id).set(MOVEMENT_LABEL, ownMovement);
    other.getChannels(id).set(PROTOCOL_LABEL, otherProtocol);
    other.getChannels(id).set(MOVEMENT_LABEL, otherMovement);
    ownProtocol.open = ownMovement.open = otherProtocol.open = otherMovement.open = true;
    endpoint.announce(other.id, ownProtocol);
    other.announce(id, otherProtocol);
  }

  function makeChannel(owner, remote, label) {
    const channel = {
      owner,
      peer: remote.id,
      label,
      open: false,
      remote: null,
      send(payload) {
        if (!channel.open || !channel.remote?.open) return false;
        const recipientChannel = remote.connections.get(owner.id)?.get(label);
        if (label === MOVEMENT_LABEL) remote.onMovement(payload, owner.id, recipientChannel);
        else remote.onProtocol(payload, owner.id, recipientChannel);
        return true;
      },
      close() {
        closeChannelPair(channel);
      }
    };
    return channel;
  }

  function closeChannelPair(channel) {
    if (!channel.open) return;
    const remote = channel.remote;
    channel.open = false;
    if (remote) remote.open = false;
    channel.owner.removeChannel(channel.peer, channel.label, channel);
    if (remote) remote.owner.removeChannel(remote.peer, remote.label, remote);
  }

  function listen() {
    if (role !== 'host') throw new Error('Only a host can listen');
    const current = hub.rooms.get(room);
    if (current && current !== endpoint && !current.closed) throw new Error('A host is already listening for this room code');
    endpoint.closed = false;
    if (listening) return transport;
    listening = true;
    hub.rooms.set(room, endpoint);
    onReady(id, transport);
    if (reconnectPending) {
      reconnectPending = false;
      onReconnect(id, transport);
    }
    return transport;
  }

  function connect() {
    if (role !== 'guest') throw new Error('Only a guest can connect');
    if (connected) return transport;
    endpoint.closed = false;
    const host = hub.rooms.get(room);
    if (!host || host.closed) {
      onSignalingDisconnect(host?.id || `cube-room-${room}`, host || null);
      return transport;
    }
    connected = true;
    makeChannelPair(host);
    onReady(id, transport);
    if (reconnectPending) {
      reconnectPending = false;
      onReconnect(id, transport);
    }
    return transport;
  }

  function send(peer, label, payload) {
    const channel = connections.get(peer)?.get(label);
    if (!channel?.open) return false;
    let serialized;
    try {
      serialized = JSON.stringify(payload);
    } catch (error) {
      throw new TypeError(`payload must be JSON serializable: ${error.message}`);
    }
    if (typeof serialized !== 'string') throw new TypeError('payload must be JSON serializable');
    if (label === MOVEMENT_LABEL) {
      if (byteLength(serialized) > maxMovementBytes) return false;
      const currentAt = now();
      const previousAt = lastMovementSentAt.get(peer);
      if (previousAt !== undefined && currentAt - previousAt < 1000 / maxMovementHz) return false;
      lastMovementSentAt.set(peer, currentAt);
    }
    return channel.send(payload);
  }

  function close() {
    endpoint.closed = true;
    for (const channels of [...connections.values()]) {
      for (const channel of [...channels.values()]) channel.close();
    }
    if (role === 'host') {
      if (hub.rooms.get(room) === endpoint) hub.rooms.delete(room);
      listening = false;
    } else connected = false;
    lastMovementSentAt.clear();
  }

  function reconnect() {
    reconnectPending = true;
    if (role === 'host') return listen();
    close();
    reconnectPending = true;
    return connect();
  }

  const transport = {
    roomId: `cube-room-${room}`,
    role,
    listen,
    connect,
    sendProtocol(peer, payload) { return send(peer, PROTOCOL_LABEL, payload); },
    sendMovement(peer, payload) { return send(peer, MOVEMENT_LABEL, payload); },
    close,
    reconnect,
    get peerId() { return id; },
    get peer() { return endpoint; }
  };
  return transport;
}

const CubeLocalTransport = { createLocalTransportHub, createLocalTransport };

if (typeof globalThis !== 'undefined') globalThis.CubeLocalTransport = CubeLocalTransport;
if (typeof module === 'object' && module.exports) module.exports = CubeLocalTransport;
