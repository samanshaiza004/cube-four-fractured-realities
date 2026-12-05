'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const createPeerJSTransport = require('../src/peerjs-transport.js');

class FakeConnection {
  constructor(peer, label) {
    this.peer = peer;
    this.label = label;
    this.handlers = {};
    this.sent = [];
    this.open = false;
    this.dataChannel = { bufferedAmount: 0 };
  }
  on(event, handler) { this.handlers[event] = handler; }
  send(data) { this.sent.push(data); }
  close() { this.closed = true; this.handlers.close?.(); }
  emit(event, value) { this.handlers[event]?.(value); }
}

class FakePeer {
  static instances = [];
  constructor(id, options) {
    this.id = id;
    this.options = options;
    this.handlers = {};
    this.connections = [];
    FakePeer.instances.push(this);
  }
  on(event, handler) { this.handlers[event] = handler; }
  connect(peerId, options) {
    const connection = new FakeConnection(peerId, options.label);
    connection.options = options;
    this.connections.push(connection);
    return connection;
  }
  destroy() { this.destroyed = true; }
  emit(event, value) { this.handlers[event]?.(value); }
  static reset() { FakePeer.instances = []; }
}

function opened(connection) {
  connection.open = true;
  connection.emit('open');
  return connection;
}

test('host listens at the room code ID and identifies incoming peers from DataConnection.peer', () => {
  FakePeer.reset();
  const connected = [];
  const transport = createPeerJSTransport({ Peer: FakePeer, roomCode: 'AB12-CD', role: 'host', onConnection: (...args) => connected.push(args) });
  transport.listen();

  const peer = FakePeer.instances[0];
  assert.equal(peer.id, 'cube-room-AB12CD');
  const incoming = new FakeConnection('guest-peer-7', 'protocol');
  const movement = new FakeConnection('guest-peer-7', 'movement');
  peer.emit('connection', incoming);
  peer.emit('connection', movement);
  opened(incoming);
  opened(movement);

  assert.equal(connected.length, 1, 'a guest with two channels is announced once');
  assert.equal(connected[0][0], 'guest-peer-7');
  assert.equal(connected[0][1], incoming);
});

test('guest is announced only after the reliable protocol channel opens', () => {
  FakePeer.reset();
  const connected = [];
  const transport = createPeerJSTransport({
    Peer: FakePeer,
    roomCode: 'room9',
    role: 'guest',
    onConnection: (...args) => connected.push(args)
  });
  transport.connect();

  const [protocol, movement] = FakePeer.instances[0].connections;
  opened(movement);
  assert.equal(connected.length, 0, 'movement alone cannot trigger the join handshake');
  opened(protocol);
  assert.equal(connected.length, 1);
  assert.equal(connected[0][0], 'cube-room-ROOM9');
  assert.equal(connected[0][1], protocol);
});

test('guest opens reliable protocol and separate movement channels to the room ID', () => {
  FakePeer.reset();
  const transport = createPeerJSTransport({ Peer: FakePeer, roomCode: 'room 9', role: 'guest' });
  transport.connect();

  const peer = FakePeer.instances[0];
  assert.equal(peer.id, undefined);
  assert.deepEqual(peer.connections.map(connection => [connection.peer, connection.label, connection.options.reliable]), [
    ['cube-room-ROOM9', 'protocol', true],
    ['cube-room-ROOM9', 'movement', false]
  ]);
});

test('protocol and movement payloads use their matching channels', () => {
  FakePeer.reset();
  const transport = createPeerJSTransport({ Peer: FakePeer, roomCode: 'room9', role: 'guest' });
  transport.connect();
  const peer = FakePeer.instances[0];
  const [protocol, movement] = peer.connections;
  opened(protocol);
  opened(movement);

  assert.equal(transport.sendProtocol('cube-room-ROOM9', { type: 'intent', seq: 4 }), true);
  assert.equal(transport.sendMovement('cube-room-ROOM9', { x: 2, z: 3 }), true);
  assert.deepEqual(protocol.sent, [{ type: 'intent', seq: 4 }]);
  assert.deepEqual(movement.sent, [{ x: 2, z: 3 }]);
});

test('movement updates are rejected when the payload or buffered queue exceeds its bounds', () => {
  FakePeer.reset();
  const transport = createPeerJSTransport({
    Peer: FakePeer,
    roomCode: 'room9',
    role: 'guest',
    maxMovementBytes: 20,
    maxMovementBufferedBytes: 30,
    maxMovementHz: 30,
    now: () => 1000
  });
  transport.connect();
  const movement = opened(FakePeer.instances[0].connections[1]);

  assert.equal(transport.sendMovement('cube-room-ROOM9', { x: 1 }), true);
  assert.equal(transport.sendMovement('cube-room-ROOM9', { text: 'this payload is too large' }), false);
  movement.dataChannel.bufferedAmount = 30;
  assert.equal(transport.sendMovement('cube-room-ROOM9', { x: 2 }), false);
  assert.equal(movement.sent.length, 1);
});

test('connection data callbacks keep transport identity separate from payload data', () => {
  FakePeer.reset();
  const protocols = [];
  const movements = [];
  const transport = createPeerJSTransport({
    Peer: FakePeer,
    roomCode: 'room9',
    role: 'host',
    onProtocol: (...args) => protocols.push(args),
    onMovement: (...args) => movements.push(args)
  });
  transport.listen();
  const peer = FakePeer.instances[0];
  const protocol = new FakeConnection('guest-2', 'protocol');
  const movement = new FakeConnection('guest-2', 'movement');
  peer.emit('connection', protocol);
  peer.emit('connection', movement);
  protocol.emit('data', { peerId: 'forged', type: 'intent' });
  movement.emit('data', { peerId: 'forged', x: 1 });

  assert.equal(protocols[0][1], 'guest-2');
  assert.equal(movements[0][1], 'guest-2');
  assert.equal(protocols[0][0].peerId, 'forged');
});

test('close and reconnect notify lifecycle callbacks and restore the host room ID', () => {
  FakePeer.reset();
  const closed = [];
  const reconnected = [];
  const transport = createPeerJSTransport({
    Peer: FakePeer,
    roomCode: 'room9',
    role: 'host',
    onClose: (...args) => closed.push(args),
    onReconnect: (...args) => reconnected.push(args)
  });
  transport.listen();
  const firstPeer = FakePeer.instances[0];
  firstPeer.emit('close');
  assert.equal(closed[0][1], firstPeer);
  transport.close();
  assert.equal(firstPeer.destroyed, true);
  transport.reconnect();
  const nextPeer = FakePeer.instances[1];
  assert.equal(nextPeer.id, 'cube-room-ROOM9');
  nextPeer.emit('open', nextPeer.id);
  assert.equal(reconnected[0][1], nextPeer);
});


test('movement throttling is independent from reliable protocol sends', () => {
  FakePeer.reset();
  let timestamp = 100;
  const transport = createPeerJSTransport({
    Peer: FakePeer,
    roomCode: 'room9',
    role: 'guest',
    maxMovementHz: 20,
    now: () => timestamp
  });
  transport.connect();
  const [protocol, movement] = FakePeer.instances[0].connections.map(opened);

  assert.equal(transport.sendMovement('cube-room-ROOM9', { x: 1, z: 2, tick: 1 }), true);
  assert.equal(transport.sendMovement('cube-room-ROOM9', { x: 2, z: 3, tick: 2 }), false);
  assert.equal(transport.sendProtocol('cube-room-ROOM9', { protocolVersion: 1, sequence: 2, commandId: 'cmd-2', type: 'intent', payload: { action: 'guard' } }), true);
  timestamp += 50;
  assert.equal(transport.sendMovement('cube-room-ROOM9', { x: 2, z: 3, tick: 2 }), true);
  assert.deepEqual(protocol.sent, [{ protocolVersion: 1, sequence: 2, commandId: 'cmd-2', type: 'intent', payload: { action: 'guard' } }]);
  assert.deepEqual(movement.sent, [{ x: 1, z: 2, tick: 1 }, { x: 2, z: 3, tick: 2 }]);
});

test('peer readiness is reported on the initial PeerJS open event', () => {
  FakePeer.reset();
  const ready = [];
  const host = createPeerJSTransport({
    Peer: FakePeer,
    roomCode: 'room9',
    role: 'host',
    onReady: (...args) => ready.push(args)
  });
  host.listen();
  const hostPeer = FakePeer.instances[0];
  hostPeer.emit('open', 'cube-room-ROOM9');

  const guest = createPeerJSTransport({ Peer: FakePeer, roomCode: 'room9', role: 'guest', onReady: (...args) => ready.push(args) });
  guest.connect();
  const guestPeer = FakePeer.instances[1];
  guestPeer.emit('open', 'guest-1');

  assert.deepEqual(ready, [['cube-room-ROOM9', hostPeer], ['guest-1', guestPeer]]);
});

test('one labeled channel closing is reported separately from peer disconnect', () => {
  FakePeer.reset();
  const channelClosed = [];
  const disconnected = [];
  const transport = createPeerJSTransport({
    Peer: FakePeer,
    roomCode: 'room9',
    role: 'host',
    onChannelClose: (...args) => channelClosed.push(args),
    onClose: (...args) => disconnected.push(args)
  });
  transport.listen();
  const peer = FakePeer.instances[0];
  const protocol = new FakeConnection('guest-1', 'protocol');
  const movement = new FakeConnection('guest-1', 'movement');
  peer.emit('connection', protocol);
  peer.emit('connection', movement);
  opened(protocol);
  opened(movement);

  protocol.close();
  assert.equal(channelClosed.length, 1);
  assert.equal(channelClosed[0][0], 'guest-1');
  assert.equal(channelClosed[0][1], protocol);
  assert.equal(disconnected.length, 0);

  movement.close();
  assert.equal(channelClosed.length, 2);
  assert.equal(disconnected.length, 1);
  assert.equal(disconnected[0][0], 'guest-1');
  assert.equal(disconnected[0][2], 'channels-closed');
});

test('PeerJS peer close reports disconnect even if labeled channels did not close first', () => {
  FakePeer.reset();
  const disconnected = [];
  const transport = createPeerJSTransport({ Peer: FakePeer, roomCode: 'room9', role: 'host', onClose: (...args) => disconnected.push(args) });
  transport.listen();
  const peer = FakePeer.instances[0];
  peer.emit('close');

  assert.equal(disconnected.length, 1);
  assert.equal(disconnected[0][1], peer);
  assert.equal(disconnected[0][2], 'peer-closed');
});
