import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Records } from '../server/records.js';
import { Room } from '../server/room.js';
import { person, playRoom } from './player.js';

function lobby(names, opts = {}) {
  const room = new Room('TEST', { records: new Records() });
  const people = names.map((name, i) => person(i + 1, name));
  for (const p of people) room.add(p);
  room.setOpts({ mode: 'ball', ...opts });
  return { room, people };
}
const sizes = (room) => [1, 2].map((t) => room.roster.filter((r) => r.team === t).length);

test('newcomers join the smaller team, bots fill both up to the same size, cars wear the team colour', () => {
  const { room, people } = lobby(['A', 'B', 'C'], { fill: 6 });
  assert.deepEqual(people.map((p) => p.team), [1, 2, 1]);
  assert.equal(room.start(), null);
  assert.deepEqual(sizes(room), [3, 3]);
  assert.deepEqual([...new Set(room.roster.map((r) => `${r.team}:${r.color}`))].sort(), ['1:0', '2:2']);
  assert.ok(room.world.cars.every((c) => c.team === room.roster.find((r) => r.id === c.id).team));
});

test('uneven teams: bots join the smaller one, never more than twelve cars', () => {
  const { room, people } = lobby(['A', 'B', 'C', 'D', 'E'], { fill: 4 });
  for (const p of people) p.team = 1;
  room.start();
  assert.deepEqual(sizes(room), [5, 5]);
  const crowd = lobby(Array.from({ length: 9 }, (_, i) => `N${i}`), { fill: 4 });
  for (const p of crowd.people) p.team = 1;
  crowd.room.start();
  assert.deepEqual(sizes(crowd.room), [9, 3]);
});

test('without bots both teams need a driver', () => {
  const { room, people } = lobby(['A', 'B'], { fill: 0 });
  people[1].team = 1;
  assert.match(room.start(), /komanda/);
  people[1].team = 2;
  assert.equal(room.start(), null);
  assert.deepEqual(sizes(room), [1, 1]);
});

test('somebody leaves in the middle of a match: a bot drives on for the team, points go to those who stayed', () => {
  const { room, people: [a, b, c] } = lobby(['A', 'B', 'C'], { fill: 0 });
  room.start();
  playRoom(room, [a, b, c], { seconds: 8 });
  room.remove(c);
  assert.deepEqual([1, 2].map((t) => room.world.cars.filter((o) => o.team === t).length), [2, 1]);
  assert.equal(room.world.cars.find((o) => o.id === c.id).bot, true);
  room.world.ball.score = [4, 2];
  room.world.time = 178;
  playRoom(room, [a, b], { seconds: 90 });
  const { score, rows } = a.got('results');
  assert.ok(score[0] > score[1], `${score}`);
  assert.equal(rows.length, 3);
  const goals = (p) => rows.find((r) => r.id === p.id).goals;
  assert.deepEqual([a.score, b.score], [8 + goals(a), 3 + goals(b)]);
});

test('every arena belongs to one mode, circuits to all the others; the last choice wins', () => {
  const { room } = lobby(['A']);
  const now = () => [room.opts.track, room.opts.mode];
  assert.deepEqual(now(), ['pitch', 'ball']);
  room.setOpts({ track: 'pizza' });
  assert.deepEqual(now(), ['pizza', 'bomb']);
  room.setOpts({ track: 'server' });
  assert.deepEqual(now(), ['server', 'race']);
  room.setOpts({ mode: 'ball' });
  assert.deepEqual(now(), ['pitch', 'ball']);
  room.setOpts({ mode: 'knock' });
  assert.deepEqual(now(), ['server', 'knock'], 'back on the circuit from before');
  room.setOpts({ track: 'tea' });
  assert.deepEqual(now(), ['tea', 'knock']);
});
