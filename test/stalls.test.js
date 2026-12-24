import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Stalls } from '../server/stalls.js';

test('a stall is blamed on the game only when the game was working', () => {
  const s = new Stalls();
  s.add(16, 1);
  assert.match(s.describe(), /yoxdur/);
  s.add(200, 3);
  assert.match(s.describe(), /1 tutulma, ən uzunu 200 ms.*serverdir/);
  s.add(300, 290);
  assert.match(s.describe(), /2 tutulma, ən uzunu 300 ms.*öz işidir/);
});
