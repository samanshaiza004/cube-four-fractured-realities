'use strict';

const PROTOCOL_LABEL = 'protocol';
const MOVEMENT_LABEL = 'movement';
const DEFAULT_MAX_MOVEMENT_BYTES = 2048;
const DEFAULT_MAX_MOVEMENT_BUFFERED_BYTES = 8192;

function roomPeerId(roomCode) {
  const normalized = String(roomCode ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!normalized) throw new TypeError('roomCode must contain at least one letter or number');
  return `cube-room-${normalized}`;
}

function byteLength(value) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value).byteLength;
  return Buffer.byteLength(value, 'utf8');
}

function createPeerJSTransport(options = {}) {
  const {
    Peer,
    roomCode,
    role,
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
    maxMovementBufferedBytes = DEFAULT_MAX_MOVEMENT_BUFFERED_BYTES,
    maxMovementHz = 30,
    now = () => Date.now()
  } = options;
  if (typeof Peer !== 'function') throw new TypeError('Peer must be a PeerJS constructor');
  if (role !== 'host' && role !== 'guest') throw new TypeError("role must be 'host' or 'guest'");
  const roomId = roomPeerId(roomCode);
  if (!Number.isSafeInteger(maxMovementBytes) || maxMovementBytes < 1) throw new TypeError('maxMovementBytes must be a positive integer');
  if (!Number.isSafeInteger(maxMovementBufferedBytes) || maxMovementBufferedBytes < 1) throw new TypeError('maxMovementBufferedBytes must be a positive integer');
  if (typeof maxMovementHz !== 'number' || !Number.isFinite(maxMovementHz) || maxMovementHz <= 0) throw new TypeError('maxMovementHz must be a positive number');
  if (typeof now !== 'function') throw new TypeError('now must be a function');

  let peer = null;
  let reconnectPending = false;
  const connections = new Map();
  const announcedPeers = new Set();
  const lastMovementSentAt = new Map();

  function connectionMap(peerId) {
    let byLabel = connections.get(peerId);
    if (!byLabel) {
      byLabel = new Map();
      connections.set(peerId, byLabel);
    }
    return byLabel;
  }

  function emitConnection(connection) {
    const peerId = connection.peer;
    if (typeof peerId !== 'string' || !peerId) return;
    connectionMap(peerId).set(connection.label, connection);
    if (connection.label === PROTOCOL_LABEL && !announcedPeers.has(peerId)) {
      announcedPeers.add(peerId);
      onConnection(peerId, connection);
    }
  }

  function bindConnection(connection) {
    connection.on('open', () => emitConnection(connection));
    connection.on('data', payload => {
      if (connection.label === MOVEMENT_LABEL) onMovement(payload, connection.peer, connection);
      else if (connection.label === PROTOCOL_LABEL) onProtocol(payload, connection.peer, connection);
    });
    connection.on('close', () => {
      const byLabel = connections.get(connection.peer);
      if (byLabel?.get(connection.label) === connection) byLabel.delete(connection.label);
      if (connection.label === PROTOCOL_LABEL) announcedPeers.delete(connection.peer);
      onChannelClose(connection.peer, connection);
      if (byLabel && byLabel.size === 0) {
        connections.delete(connection.peer);
        announcedPeers.delete(connection.peer);
        lastMovementSentAt.delete(connection.peer);
        onClose(connection.peer, connection, 'channels-closed');
      }
    });
    connection.on('error', error => onError(error));
    if (connection.open) emitConnection(connection);
  }

  function createPeer() {
    const instance = role === 'host' ? new Peer(roomId) : new Peer();
    peer = instance;
    instance.on('connection', bindConnection);
    instance.on('open', id => {
      onReady(id, instance);
      if (reconnectPending) {
        reconnectPending = false;
        onReconnect(id, instance);
      }
    });
    instance.on('close', () => onClose(instance.id, instance, 'peer-closed'));
    instance.on('disconnected', () => onSignalingDisconnect(instance.id, instance));
    instance.on('error', error => onError(error));
    return instance;
  }

  function openConnection(peerId, label) {
    const connection = peer.connect(peerId, {
      label,
      reliable: label === PROTOCOL_LABEL
    });
    bindConnection(connection);
    return connection;
  }

  function listen() {
    if (role !== 'host') throw new Error('Only a host can listen');
    if (!peer) createPeer();
    return peer;
  }

  function connect() {
    if (role !== 'guest') throw new Error('Only a guest can connect');
    if (!peer) createPeer();
    openConnection(roomId, PROTOCOL_LABEL);
    openConnection(roomId, MOVEMENT_LABEL);
    return peer;
  }

  function send(peerId, label, payload) {
    const channel = connections.get(peerId)?.get(label);
    if (!channel || !channel.open) return false;
    let serialized;
    try {
      serialized = JSON.stringify(payload);
    } catch (error) {
      throw new TypeError(`payload must be JSON serializable: ${error.message}`);
    }
    if (typeof serialized !== 'string') throw new TypeError('payload must be JSON serializable');
    if (label === MOVEMENT_LABEL) {
      const size = byteLength(serialized);
      if (size > maxMovementBytes) return false;
      if ((channel.dataChannel?.bufferedAmount ?? 0) + size > maxMovementBufferedBytes) return false;
      const previousAt = lastMovementSentAt.get(peerId);
      const currentAt = now();
      if (previousAt !== undefined && currentAt - previousAt < 1000 / maxMovementHz) return false;
      lastMovementSentAt.set(peerId, currentAt);
    }
    channel.send(payload);
    return true;
  }

  function close() {
    for (const channels of connections.values()) {
      for (const connection of channels.values()) connection.close();
    }
    connections.clear();
    lastMovementSentAt.clear();
    if (peer && !peer.destroyed) peer.destroy();
    peer = null;
  }

  function reconnect() {
    reconnectPending = true;
    if (!peer) {
      const instance = createPeer();
      if (role === 'host') return instance;
      openConnection(roomId, PROTOCOL_LABEL);
      openConnection(roomId, MOVEMENT_LABEL);
      return instance;
    }
    if (peer.disconnected && typeof peer.reconnect === 'function') {
      peer.reconnect();
    } else if (peer.disconnected || typeof peer.reconnect !== 'function') {
      const previous = peer;
      previous.destroy?.();
      peer = null;
      const instance = createPeer();
      if (role === 'guest') {
        openConnection(roomId, PROTOCOL_LABEL);
        openConnection(roomId, MOVEMENT_LABEL);
      }
      return instance;
    }
    return peer;
  }

  return {
    roomId,
    role,
    listen,
    connect,
    sendProtocol(peerId, payload) { return send(peerId, PROTOCOL_LABEL, payload); },
    sendMovement(peerId, payload) { return send(peerId, MOVEMENT_LABEL, payload); },
    close,
    reconnect,
    get peer() { return peer; }
  };
}

createPeerJSTransport.roomPeerId = roomPeerId;
createPeerJSTransport.PROTOCOL_LABEL = PROTOCOL_LABEL;
createPeerJSTransport.MOVEMENT_LABEL = MOVEMENT_LABEL;

if (typeof module === 'object' && module.exports) module.exports = createPeerJSTransport;
if (typeof globalThis !== 'undefined') globalThis.CubePeerJSTransport = createPeerJSTransport;
