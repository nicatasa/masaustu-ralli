import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from '../server/room.js';
import { POINTS } from '../shared/catalog.js';
import { ITEM, USE, addCar, createWorld, stepWorld } from '../shared/sim.js';
import { office, person, playRoom } from './player.js';

function lobby(names, opts = {}) {
  const room = new Room('TEST', office());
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

/** Ends the race; the cars come in in the order of the roster ids. */
function finish(room, ids) {
  ids.forEach((id, i) => (room.world.cars.find((c) => c.id === id).fin = 40 + i));
  room.finish();
}

test('department against department: a race counts the points of all cars of a team, the room adds them up', () => {
  const { room, people: [a, b, c, d] } = lobby(['A', 'B', 'C', 'D'], { mode: 'race', fill: 0, teams: true, names: ['Satış', ''] });
  room.start();
  assert.deepEqual(room.roster.map((r) => r.team).sort(), [1, 1, 2, 2]);
  finish(room, [a.id, b.id, c.id, d.id]);
  const { score, rows } = a.got('results');
  assert.deepEqual(score, [POINTS[0] + POINTS[2], POINTS[1] + POINTS[3]]);
  assert.deepEqual(rows.map((r) => r.pts), POINTS.slice(0, 4));
  room.start();
  finish(room, [b.id, d.id, a.id, c.id]);
  assert.deepEqual(a.got('room').teams, [{ name: 'Satış', score: 27 }, { name: 'Göylər', score: 31 }]);
  room.setOpts({ teams: false });
  assert.equal(a.got('room').teams, null);
  room.start();
  assert.ok(room.roster.every((r) => !r.team));
});

test('one against two: the points of the smaller team count for more, so that it can win too', () => {
  const { room, people: [a, b, c] } = lobby(['A', 'B', 'C'], { mode: 'race', fill: 0, teams: true });
  const score = (...order) => {
    room.start();
    finish(room, order.map((p) => p.id));
    return a.got('results').score;
  };
  assert.deepEqual(score(b, a, c), [14, 20], 'B is alone and first');
  assert.deepEqual(score(a, b, c), [16, 16]);
  assert.deepEqual(score(a, c, b), [18, 12]);
  assert.deepEqual(a.got('results').rows.map((r) => r.pts), [10, 8, 6], 'everybody keeps the points of the place');
});

test('the team that is still there wins the bomb, whatever the places are worth', () => {
  const { room, people: [a] } = lobby(['A', 'B', 'C', 'D', 'E', 'F'], { mode: 'bomb', fill: 0, teams: true });
  room.start();
  for (const car of room.world.cars) car.out = { 1: 0, 2: 60, 4: 50, 6: 40, 3: 20, 5: 10 }[car.id];
  room.finish();
  const { score, rows } = a.got('results');
  assert.deepEqual(rows.map((r) => r.id), [1, 2, 4, 6, 3, 5]);
  assert.deepEqual(score, [1, 0]);
  assert.deepEqual(a.got('room').teams.map((t) => t.score), [17, 19], 'the room still adds up points');
});

test('names of the departments are cleaned like all names, nonsense changes nothing', () => {
  const { room } = lobby(['A'], { names: ['  <b>Mühasibatlıq və audit', 'İT'] });
  assert.deepEqual(room.opts.names, ['bMühasibatlıq', 'İT']);
  for (const names of [null, 'x', ['a'], ['a', 'b', 'c'], { 0: 'a', 1: 'b' }]) room.setOpts({ names });
  assert.deepEqual(room.opts.names, ['bMühasibatlıq', 'İT']);
  room.setOpts({ names: [5, {}], teams: 'yes' });
  assert.deepEqual([room.opts.names, room.opts.teams], [['', ''], false]);
});

test('on the start grid the teams alternate', () => {
  const { room } = lobby(['A', 'B', 'C', 'D'], { mode: 'race', fill: 8, teams: true });
  for (let i = 0; i < 10; i++) {
    room.world = null;
    room.start();
    const teams = room.roster.map((r) => r.team);
    assert.ok(teams.every((t, k) => !k || t !== teams[k - 1]), teams.join(''));
  }
});

test('a cup between departments: every race adds to the score, bots change sides when the teams get uneven', () => {
  const { room, people: [a, b, c, d] } = lobby(['A', 'B', 'C', 'D'], { mode: 'cup', fill: 6, teams: true });
  assert.deepEqual([a, b, c, d].map((p) => p.team), [1, 2, 1, 2]);
  room.start();
  finish(room, room.roster.map((r) => r.id));
  const first = a.got('results');
  assert.deepEqual(first.cup.score, first.score);
  room.remove(b);
  room.remove(d); // now both people are on one side
  const bots = room.roster.filter((r) => r.bot).map((r) => r.id);
  room.start();
  assert.deepEqual(sizes(room), [3, 3]);
  assert.ok(bots.every((id) => room.roster.some((r) => r.id === id)), 'the old bots stay, new ones take the empty places');
  assert.ok(room.roster.every((r) => r.color === (r.team === 1 ? 0 : 2)));
  finish(room, room.roster.map((r) => r.id));
  const second = a.got('results');
  assert.deepEqual(second.cup.score, [0, 1].map((i) => first.score[i] + second.score[i]));
});

test('a bomb cannot be passed to a team mate, and the round ends when one team is gone', () => {
  const world = createWorld({ trackId: 'pizza', mode: 'bomb', items: false });
  for (const [id, team] of [[1, 1], [2, 1], [3, 2]]) addCar(world, id, id - 1, 3, 1, team);
  const [holder, mate, rival] = world.cars;
  const meet = (other) => {
    world.time = 1;
    world.bomb = { id: 1, fuse: 9, rest: 0, cool: 0 };
    Object.assign(holder, { x: 600, y: 600, vx: 0, vy: 0 });
    for (const c of [mate, rival]) Object.assign(c, { x: 1500, y: c.id * 200, vx: 0, vy: 0 });
    Object.assign(other, { x: 630, y: 600 });
    stepWorld(world);
    return world.bomb.id;
  };
  assert.equal(meet(mate), 1);
  assert.equal(meet(rival), 3);
  assert.equal(world.over, false);
  rival.out = 5;
  stepWorld(world);
  assert.equal(world.over, true);
});

test('a deadline does not slow down the own team, on a circuit too', () => {
  const world = createWorld({ trackId: 'desk' });
  for (const [id, team] of [[1, 1], [2, 1], [3, 2]]) addCar(world, id, id - 1, 3, 1, team);
  const [me, mate, rival] = world.cars;
  world.time = 1;
  Object.assign(me, { item: ITEM.deadline, keys: USE, total: 5 });
  mate.total = rival.total = 50;
  stepWorld(world);
  assert.deepEqual([mate.slow > 0, rival.slow > 0], [false, true]);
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
