'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('production page contains parseable inline scripts', () => {
  const html = fs.readFileSync(require.resolve('../site/index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1])
    .filter(source => source.trim());

  assert.ok(scripts.length > 0, 'production page should contain its game scripts');
  for (const source of scripts) assert.doesNotThrow(() => new vm.Script(source));
  assert.doesNotThrow(() => new vm.Script(scripts.join('\n')),
    'inline scripts must not redeclare classic-script global lexical bindings');
});
