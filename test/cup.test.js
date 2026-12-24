import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Hub } from '../server/hub.js';
import { Room } from '../server/room.js';
import { POINTS } from '../shared/catalog.js';
import { TRACK_LIST } from '../shared/tracks.js';
import { office, person, playRoom } from './player.js';

function lobby(names, opts = {}) {
  const room = new Room('TEST', office());
  const people = names.map((name, i) => person(i + 1, name));
  for (const p of people) room.add(p);
  room.setOpts({ mode: 'cup', track: 'tea', laps: 2, fill: 4, ...opts });
  return { room, people };
}
/** Ends the running race without driving it: the cars finish in the order of `ids`, the rest after them. */
function finish(room, ids = []) {
  const { cars } = room.world;
  const order = [...ids.map((id) => cars.find((c) => c.id === id)), ...cars.filter((c) => !ids.includes(c.id))];
  order.forEach((c, i) => (c.fin = 40 + i));
  room.finish();
}

test('four different circuits, the chosen one first; the same bots everywhere; the points add up', () => {
  const { room, people: [a, b] } = lobby(['A', 'B']);
  assert.equal(room.start(), null);
  const tracks = [];
  const bots = [];
  const sum = {};
  playRoom(room, [a, b], {
    seconds: 1500,
    until: () => !room.busy,
    each: () => {
      if (!room.racing || room.world.tick !== 1) return;
      tracks.push(room.world.track.id);
      bots.push(room.roster.filter((r) => r.bot).map((r) => `${r.id}${r.name}${r.car}`).sort().join());
    },
  });
  assert.equal(tracks.length, 4);
  assert.equal(tracks[0], 'tea');
  assert.equal(new Set(tracks).size, 4);
  assert.ok(tracks.every((id) => !TRACK_LIST.find((t) => t.id === id).arena));
  assert.equal(new Set(bots).size, 1);
  const all = a.inbox.filter((m) => m.t === 'results');
  assert.deepEqual(all.map((m) => m.cup.n), [1, 2, 3, 4]);
  for (const m of all) for (const r of m.rows) sum[r.id] = (sum[r.id] ?? 0) + r.pts;
  const { table, next } = all[3].cup;
  assert.equal(next, null);
  assert.deepEqual(Object.fromEntries(table.map((r) => [r.id, r.total])), sum);
  assert.deepEqual(table.map((r) => r.total), table.map((r) => r.total).sort((x, y) => y - x));
  assert.equal(a.score, sum[a.id]);
  assert.equal(room.cup, null);
});

test('the next race starts by itself after the pause, or as soon as the host wants', () => {
  const { room, people: [a] } = lobby(['A']);
  room.start();
  finish(room);
  const { cup } = a.got('results');
  assert.equal(room.racing, false);
  assert.equal(room.busy, true);
  room.advance(cup.wait - 0.5);
  assert.equal(room.racing, false);
  room.advance(1);
  assert.equal(room.world.track.id, cup.next);
  assert.deepEqual(a.got('race').cup, { n: 2, of: 4 });
  finish(room);
  assert.equal(room.start(), null);
  assert.equal(room.racing, true);
});

test('whoever leads the cup starts from the back', () => {
  const { room } = lobby(['A', 'B', 'C'], { fill: 0 });
  room.start();
  finish(room, [2, 3, 1]);
  room.start();
  assert.deepEqual(room.roster.map((r) => r.id), [1, 3, 2]);
});

test('a guest who comes in the pause drives from the next race on, one who leaves keeps the points', () => {
  const { room, people: [a, b] } = lobby(['A', 'B']);
  room.start();
  finish(room, [b.id, a.id]);
  room.remove(b);
  const c = person(9, 'C');
  room.add(c);
  assert.equal(c.got('room').cup.n, 1);
  room.start();
  assert.deepEqual(room.roster.filter((r) => !r.bot).map((r) => r.name).sort(), ['A', 'C']);
  finish(room, [c.id, a.id]);
  const row = (name) => a.got('results').cup.table.find((r) => r.name === name);
  assert.deepEqual([row('A').total, row('B').total, row('C').total], [POINTS[1] * 2, POINTS[0], POINTS[0]]);
  assert.equal(row('B').pts, 0);
});

test('whose line drops at the end of the pause still takes part: a bot drives until they are back', () => {
  const { room, people: [a, b] } = lobby(['A', 'B']);
  room.start();
  finish(room);
  b.ws = null;
  room.detach(b);
  room.advance(20);
  assert.ok(room.racing);
  const car = room.world.cars.find((c) => c.id === b.id);
  assert.equal(car?.bot, true);
  b.ws = {};
  room.resume(b);
  assert.equal(car.bot, false);
  assert.equal(room.world.cars.find((c) => c.id === a.id).bot, false);
});

test('a reload in the pause brings the table back; while nobody is there the cup waits', () => {
  const { room, people: [a] } = lobby(['A']);
  room.start();
  finish(room);
  const { cup } = a.got('results');
  a.ws = null;
  room.detach(a);
  for (let i = 0; i < 60; i++) room.advance(1);
  assert.equal(room.racing, false);
  a.inbox.length = 0;
  a.ws = {};
  room.resume(a);
  const back = a.got('room').cup;
  assert.deepEqual([back.next, back.wait, back.table], [cup.next, cup.wait, cup.table]);
});

test('when several people beat the record in one race, only the fastest lap is the record', () => {
  const { room, people: [a] } = lobby(['A', 'B', 'C'], { mode: 'race', fill: 0 });
  room.start();
  room.world.cars.forEach((c) => (c.best = { 1: 21.5, 2: 20.1, 3: 20.9 }[c.id]));
  finish(room, [1, 2, 3]);
  const { rows } = a.got('results');
  assert.deepEqual(rows.map((r) => [r.name, r.record]), [['A', 3], ['B', 1], ['C', 2]]);
});

test('bots make room when more people come than there are places', () => {
  const { room } = lobby(['A', 'B'], { fill: 8 });
  room.start();
  finish(room);
  for (let i = 0; i < 9; i++) room.add(person(20 + i));
  room.start();
  assert.equal(room.roster.length, 12);
  assert.equal(room.roster.filter((r) => r.bot).length, 1);
});

test('when the last one leaves and only a television is still there, the next ones begin anew', () => {
  const { room, people: [a, b] } = lobby(['A', 'B'], { teams: true });
  const tv = person(9);
  room.show(tv);
  room.start();
  finish(room);
  room.remove(a);
  assert.ok(room.cup && room.sums.some(Boolean), 'B is still there');
  room.remove(b);
  assert.deepEqual([room.cup, room.sums, tv.got('room').cup], [null, [0, 0], null]);
  // in the middle of a race too
  room.add(a);
  room.start();
  assert.ok(tv.got('room').racing);
  room.remove(a);
  assert.deepEqual([room.busy, tv.got('room').racing], [false, false]);
});

test('nobody changes sides in the middle of a cup', () => {
  const hub = new Hub(office());
  const [host, guest] = [person(1), person(2)];
  hub.create(host);
  const { room } = host;
  hub.enter(guest, room);
  hub.handle(host, { t: 'opts', mode: 'cup', teams: true, fill: 0 });
  hub.handle(guest, { t: 'team', i: 1 });
  hub.handle(guest, { t: 'team', i: 2 });
  assert.equal(guest.team, 2, 'before it everybody may');
  room.start();
  finish(room);
  hub.handle(guest, { t: 'team', i: 1 });
  assert.equal(guest.team, 2);
  hub.close();
});

test('only between two races the host can stop the cup, and only then the options open again', () => {
  const hub = new Hub(office());
  const [host, guest] = [person(1), person(2)];
  hub.create(host);
  const { room } = host;
  hub.enter(guest, room);
  hub.handle(host, { t: 'opts', mode: 'cup' });
  room.start();
  hub.handle(host, { t: 'stop' });
  assert.ok(room.cup && room.racing, 'not in the middle of a race');
  finish(room);
  hub.handle(host, { t: 'opts', mode: 'race' });
  assert.equal(room.opts.mode, 'cup');
  hub.handle(guest, { t: 'stop' });
  assert.ok(room.cup);
  hub.handle(host, { t: 'stop' });
  assert.equal(room.cup, null);
  assert.equal(guest.got('room').cup, null);
  hub.handle(host, { t: 'opts', mode: 'race' });
  assert.equal(room.opts.mode, 'race');
  hub.close();
});
