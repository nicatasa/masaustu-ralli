import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Hub } from '../server/hub.js';
import { office } from './player.js';

/** A hub without a network, with so many seats. */
function hall(t, seats) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
  const hub = new Hub(office());
  hub.guard.data.limits = { clients: seats };
  let n = 0;
  const come = (msg = {}) => {
    const on = {};
    const ws = {
      readyState: 1, bufferedAmount: 0, address: `10.0.0.${++n}`, got: [],
      send(text) { this.got.push(JSON.parse(text)); },
      last(type) { return this.got.findLast((m) => m.t === type); },
      on(type, f) { on[type] = f; },
      close(code) { this.code = code; this.gone(); },
      terminate() {},
      gone() { if (this.readyState === 1) { this.readyState = 3; on.close(); } },
      say: (m) => on.message(JSON.stringify(m)),
    };
    hub.welcome(ws);
    ws.say({ t: 'hello', ...msg });
    return ws;
  };
  return { hub, come, pass: (ms) => t.mock.timers.tick(ms) };
}

test('without a free seat people wait in the order they came, and get in by themselves', (t) => {
  const { hub, come, pass } = hall(t, 2);
  const [a, b, c, d, e] = [come(), come(), come({ name: 'Üçüncü' }), come(), come()];
  assert.ok(a.last('welcome') && b.last('welcome') && !c.last('welcome'));
  assert.deepEqual([c, d, e].map((ws) => ws.last('full').n), [1, 2, 3]);
  c.say({ t: 'create' });
  c.say({ t: 'hello' });
  assert.deepEqual([hub.rooms.size, hub.queue.length], [0, 3], 'whoever waits can do nothing else');
  d.gone();
  assert.equal(e.last('full').n, 2, 'somebody gave up');
  a.gone();
  assert.ok(!c.last('welcome'), 'the seat is kept for a while');
  pass(26_000);
  assert.ok(c.last('welcome'));
  assert.equal([...hub.players.values()].at(-1).name, 'Üçüncü');
  assert.equal(e.last('full').n, 1);
  assert.equal(hub.players.size, 2);
});

test('whoever lost the connection goes past the queue, a newcomer does not', (t) => {
  const { hub, come } = hall(t, 1);
  const a = come();
  const b = come();
  a.gone();
  assert.ok(come({ token: a.last('welcome').token }).last('welcome'));
  assert.equal(come({ token: 'made up' }).last('full').n, 2);
  assert.ok(!b.last('welcome'));
  hub.guard.setLimit('clients', 10);
  hub.guard.data.limits.clients = 3;
  hub.admit();
  assert.ok(b.last('welcome'), 'the owner has made room');
});

test('the seat of an idle front page goes to somebody who waits, and only then', (t) => {
  const { hub, come, pass } = hall(t, 3);
  const [racer, sleeper, awake] = [come(), come(), come()];
  racer.say({ t: 'create' });
  pass(11 * 60_000);
  hub.wake();
  assert.equal(hub.players.size, 3, 'nobody waits');
  awake.say({ t: 'profile', name: 'Oyaq' });
  sleeper.say({ t: 'ping', c: 1 });
  const [first, second] = [come(), come()];
  hub.guard.data.limits.idle = 0;
  hub.wake();
  assert.equal(hub.players.size, 3, 'the owner has switched it off');
  delete hub.guard.data.limits.idle;
  hub.wake();
  hub.admit();
  assert.deepEqual([racer.code, sleeper.code, awake.code], [undefined, 4004, undefined]);
  assert.equal(sleeper.last('full').why, 'idle');
  assert.deepEqual(hub.guard.gone().map((p) => p.address), [sleeper.address], 'the owner can still ban them');
  assert.ok(first.last('welcome') && !second.last('welcome'));
  sleeper.say({ t: 'create' });
  assert.equal(hub.rooms.size, 1);
});

test('the queue has an end, and a ban also reaches those who wait', (t) => {
  const { hub, come } = hall(t, 1);
  const device = 'a'.repeat(24);
  come();
  const bad = come({ device });
  for (let i = 0; i < 199; i++) come();
  const late = come();
  assert.deepEqual([late.last('full').why, late.code, hub.queue.length], ['queue', 4004, 200]);
  hub.guard.ban('device', device, 1);
  hub.wss = { clients: [bad] };
  hub.enforce();
  assert.deepEqual([bad.code, hub.queue.length], [4003, 199]);
  assert.equal(come({ device }).code, 4003);
});

test('the front page hears how many are here, and of free seats only when few are left', (t) => {
  const { hub, come } = hall(t, 10);
  const a = come();
  assert.deepEqual(a.last('welcome').here, { n: 1, free: null });
  for (let i = 0; i < 8; i++) come();
  hub.announce();
  assert.deepEqual(a.last('rooms').here, { n: 9, free: 1 });
});

test('no id is used twice on a page: the second one would take the clicks of the first', () => {
  for (const page of ['../public/index.html', '../server/admin.html']) {
    const ids = [...readFileSync(new URL(page, import.meta.url), 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], page);
  }
});
