'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLocalTransportHub, createLocalTransport } = require('../src/local-transport.js');

test('browser global exposes both local transport factories', () => {
  assert.deepEqual(globalThis.CubeLocalTransport, { createLocalTransportHub, createLocalTransport });
});

test('guest addresses a listening host by room code over separate trusted channels', () => {
  const hub = createLocalTransportHub();
  const hostProtocol = [];
  const hostMovement = [];
  const guestProtocol = [];
  const host = createLocalTransport({
    hub, roomCode: 'AB12-CD', role: 'host', peerId: 'host-1',
    onProtocol: (...args) => hostProtocol.push(args),
    onMovement: (...args) => hostMovement.push(args)
  });
  const guest = createLocalTransport({
    hub, roomCode: 'ab12 cd', role: 'guest', peerId: 'guest-1',
    onProtocol: (...args) => guestProtocol.push(args)
  });

  host.listen();
  guest.connect();
  assert.equal(guest.sendProtocol('host-1', { claimedPeerId: 'forged', type: 'join' }), true);
  assert.equal(guest.sendMovement('host-1', { claimedPeerId: 'forged', x: 4 }), true);
  assert.equal(host.sendProtocol('guest-1', { type: 'welcome' }), true);

  assert.equal(hostProtocol[0][0].claimedPeerId, 'forged');
  assert.equal(hostProtocol[0][1], 'guest-1');
  assert.equal(hostMovement[0][1], 'guest-1');
  assert.equal(guestProtocol[0][1], 'host-1');
});

test('movement payloads are bounded by UTF-8 byte size and send rate', () => {
  const hub = createLocalTransportHub();
  let now = 1000;
  const host = createLocalTransport({ hub, roomCode: 'ROOM', role: 'host' });
  const guest = createLocalTransport({
    hub, roomCode: 'ROOM', role: 'guest', maxMovementBytes: 8, maxMovementHz: 20, now: () => now
  });
  host.listen();
  guest.connect();

  assert.equal(guest.sendMovement(host.peerId, { x: 1 }), true);
  assert.equal(guest.sendMovement(host.peerId, { x: 2 }), false);
  now += 50;
  assert.equal(guest.sendMovement(host.peerId, { x: 'ééé' }), false);
  assert.equal(guest.sendMovement(host.peerId, { x: 2 }), true);
});

test('closing a guest reports channel and peer closure; reconnect reuses the room', () => {
  const hub = createLocalTransportHub();
  const hostClosed = [];
  const channelClosed = [];
  const reconnected = [];
  const host = createLocalTransport({
    hub, roomCode: 'ROOM', role: 'host', peerId: 'host',
    onClose: (...args) => hostClosed.push(args),
    onChannelClose: (...args) => channelClosed.push(args)
  });
  const guest = createLocalTransport({
    hub, roomCode: 'ROOM', role: 'guest', peerId: 'guest',
    onReconnect: (...args) => reconnected.push(args)
  });
  host.listen();
  guest.connect();
  guest.close();

  assert.equal(channelClosed.length, 2);
  assert.equal(hostClosed.length, 1);
  assert.equal(hostClosed[0][0], 'guest');
  assert.equal(hostClosed[0][2], 'channels-closed');

  guest.reconnect();
  assert.equal(guest.sendProtocol('host', { type: 'again' }), true);
  assert.equal(reconnected.length, 1);
  assert.equal(reconnected[0][0], 'guest');
});
