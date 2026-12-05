'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRoomHandshakePump } = require('../src/game.js');

function fakeClock() {
  let nextId = 1;
  let now = 0;
  const timers = new Map();
  return {
    setInterval(fn, interval) {
      const id = nextId++;
      timers.set(id, { fn, interval, due: now + interval });
      return id;
    },
    setTimeout(fn, delay) {
      const id = nextId++;
      timers.set(id, { fn, interval: null, due: now + delay });
      return id;
    },
    clearInterval(id) { timers.delete(id); },
    clearTimeout(id) { timers.delete(id); },
    advance(ms) {
      const end = now + ms;
      while (true) {
        const next = [...timers.entries()].sort((a, b) => a[1].due - b[1].due)[0];
        if (!next || next[1].due > end) break;
        now = next[1].due;
        if (next[1].interval === null) timers.delete(next[0]);
        else next[1].due += next[1].interval;
        next[1].fn();
      }
      now = end;
    },
    get size() { return timers.size; }
  };
}

test('room handshake keeps retrying when movement opens before protocol', () => {
  const clock = fakeClock();
  let protocolOpen = false;
  let attempts = 0;
  let sent = 0;
  let timedOut = false;
  const pump = createRoomHandshakePump({
    send: () => { attempts++; if (!protocolOpen) return false; sent++; return true; },
    makeEnvelope: () => ({ sequence: attempts + 1 }),
    onTimeout: () => { timedOut = true; },
    intervalMs: 100,
    maxAttempts: 20,
    setInterval: clock.setInterval,
    clearInterval: clock.clearInterval,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    timeoutMs: 5000
  });

  pump.start();
  clock.advance(500);
  assert.equal(attempts, 5);
  protocolOpen = true;
  clock.advance(100);

  assert.equal(sent, 1);
  assert.equal(pump.active, true, 'a successful send is not an authoritative room acknowledgement');
  assert.equal(timedOut, false);
  pump.ack();
  assert.equal(pump.active, false);
  assert.equal(clock.size, 0);
});

test('room handshake times out finitely when the protocol channel never opens', () => {
  const clock = fakeClock();
  let attempts = 0;
  let timedOut = 0;
  const pump = createRoomHandshakePump({
    send: () => { attempts++; return false; },
    makeEnvelope: () => ({ sequence: attempts + 1 }),
    onTimeout: () => { timedOut++; },
    intervalMs: 100,
    maxAttempts: 4,
    setInterval: clock.setInterval,
    clearInterval: clock.clearInterval,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    timeoutMs: 5000
  });

  pump.start();
  clock.advance(1000);

  assert.equal(attempts, 4);
  assert.equal(timedOut, 1);
  assert.equal(pump.active, false);
  assert.equal(clock.size, 0);
});

test('room handshake times out after a send if no authoritative snapshot arrives', () => {
  const clock = fakeClock();
  let timedOut = 0;
  const pump = createRoomHandshakePump({
    send: () => true,
    makeEnvelope: () => ({ sequence: 1 }),
    onTimeout: () => { timedOut++; },
    intervalMs: 100,
    maxAttempts: 20,
    timeoutMs: 500,
    setInterval: clock.setInterval,
    clearInterval: clock.clearInterval,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout
  });

  pump.start();
  clock.advance(100);
  assert.equal(pump.sent, true);
  assert.equal(pump.active, true);
  clock.advance(400);

  assert.equal(timedOut, 1);
  assert.equal(pump.active, false);
  assert.equal(clock.size, 0);
});
