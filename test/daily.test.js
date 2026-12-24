import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Race } from '../public/js/session.js';
import { Daily } from '../server/daily.js';
import { Solo } from '../server/solo.js';
import { CARS } from '../shared/catalog.js';
import { TRACK_LIST } from '../shared/tracks.js';
import { office, person, playRoom } from './player.js';

const at = (daily, y, m, d, h = 12) => (daily.now = () => new Date(y, m - 1, d, h));
const daily = (...date) => { const d = new Daily(); at(d, ...date); return d; };
const run = (name, s, day = '2026-12-25') => ({ day, name, color: 1, s, path: [1, 2, 3] });

test('one race for the whole day, another one tomorrow, and every circuit gets its turn', () => {
  const d = daily(2026, 12, 25, 0);
  const morning = d.today();
  at(d, 2026, 12, 25, 23);
  assert.deepEqual(d.today(), morning);
  assert.equal(morning.day, '2026-12-25');
  const seen = [];
  for (let i = 0; i < 30; i++) {
    at(d, 2026, 12, 25 + i);
    const { track, car } = d.today();
    assert.ok(CARS[car]);
    assert.notEqual(track, seen.at(-1)?.track);
    seen.push({ track, car });
  }
  const circuits = TRACK_LIST.filter((t) => !t.arena).map((t) => t.id);
  assert.deepEqual([...new Set(seen.map((s) => s.track))].sort(), circuits.sort());
  assert.equal(new Set(seen.map((s) => s.car)).size, CARS.length);
});

test('the best run of each person counts', () => {
  const d = daily(2026, 12, 25);
  assert.deepEqual(d.add(run('Aysel', 50)), { place: 1, better: true, best: 50 });
  assert.deepEqual(d.add(run('Murad', 48)), { place: 1, better: true, best: 48 });
  assert.deepEqual(d.add(run('Aysel', 51)), { place: 2, better: false, best: 50 });
  assert.deepEqual(d.add(run('Aysel', 47)), { place: 1, better: true, best: 47 });
  assert.deepEqual(d.table().map((r) => [r.name, r.s]), [['Aysel', 47], ['Murad', 48]]);
  assert.equal(d.table()[0].path, undefined, 'the paths are big, the table must not carry them');
});

test('midnight empties the table, and a run that began yesterday belongs to nobody', () => {
  const d = daily(2026, 12, 25, 23);
  const { day } = d.today();
  d.add(run('Aysel', 50, day));
  at(d, 2026, 12, 26, 0);
  assert.equal(d.add(run('Murad', 40, day)), null);
  assert.deepEqual(d.table(), []);
});

test('ghosts: my own best run, the ones just ahead of it and the leader', () => {
  const d = daily(2026, 12, 25);
  for (let i = 0; i < 12; i++) d.add(run(`N${i}`, 40 + i));
  assert.deepEqual(d.ghosts('N9').map((g) => g.name), ['N0', 'N5', 'N6', 'N7', 'N8', 'N9']);
  assert.deepEqual(d.ghosts('N1').map((g) => g.name), ['N0', 'N1']);
  assert.deepEqual(d.ghosts('Yeni').map((g) => g.name), ['N0', 'N7', 'N8', 'N9', 'N10', 'N11']);
});

function solo() {
  const kept = { ...office(), daily: daily(2026, 12, 25) };
  const room = new Solo('SOLO', kept);
  const p = person(1, 'Nigar');
  room.add(p);
  assert.equal(room.start(), null);
  return { kept, room, p };
}

test('a clean run is kept and becomes the ghost of the next one', () => {
  const { kept, room, p } = solo();
  const first = p.got('race');
  const { track, car } = kept.daily.today();
  assert.deepEqual([first.track, first.roster.length, first.roster[0].car, first.items], [track, 1, car, false]);
  assert.deepEqual(first.ghosts, []);
  playRoom(room, [p]);
  const { run: mine, time, table } = p.got('results');
  assert.deepEqual([mine.place, mine.better, mine.best], [1, true, time]);
  assert.deepEqual(table.map((r) => r.name), ['Nigar']);
  const { path } = kept.daily.ghosts('Nigar')[0];
  assert.ok(Math.abs(path.length / 3 - time * 10) < 3, `${path.length / 3} places in ${time} s`);

  room.start();
  const race = new Race(p.got('race'), 1, () => {}, () => ({ steer: 0, keys: 0 }));
  const start = race.shadows()[0];
  const own = race.poses()[0];
  assert.ok(Math.hypot(start.x - own.x, start.y - own.y) < 2, 'the ghost waits on the same start place');
  race.world.time = 5.05;
  const [now] = race.shadows();
  const [a, b] = [path.slice(150, 153), path.slice(153, 156)];
  assert.ok(Math.abs(now.x - (a[0] + b[0]) / 2) < Math.abs(a[0] - b[0]) * 0.4 + 1, 'half way between two kept places');
  race.world.time = time + 1;
  assert.deepEqual(race.shadows(), [], 'gone after its finish');
});

/** Plays until the car is over the line; the results come a moment later. */
const toFinish = (room, p) => playRoom(room, [p], { until: () => room.world.cars[0].fin > 0 });

test('whoever starts over or leaves right after the finish keeps the run', () => {
  const { kept, room, p } = solo();
  toFinish(room, p);
  const time = Math.round(room.world.cars[0].fin * 100) / 100;
  room.start();
  assert.ok(room.world.time < 0, 'the next run begins at once');
  assert.deepEqual(kept.daily.table().map((r) => [r.name, r.s]), [['Nigar', time]]);
  assert.equal(p.got('race').ghosts[0].s, time, 'and has the last one as its ghost');
  assert.equal(p.got('results'), undefined);

  const other = solo();
  toFinish(other.room, other.p);
  other.room.remove(other.p);
  assert.equal(other.kept.daily.table().length, 1);
  assert.equal(other.kept.records.data[other.kept.daily.today().track].length, 1);
});

test('a reload during the countdown costs nothing: no bot has driven yet', () => {
  const { room, p } = solo();
  playRoom(room, [p], { seconds: 1 });
  room.detach(p);
  playRoom(room, [], { seconds: 0.5 });
  room.resume(p);
  assert.equal(p.got('race').helped, false);
  playRoom(room, [p]);
  assert.equal(p.got('results').run.place, 1);
});

test('a data file without its list does not lock anybody out', () => {
  const d = daily(2026, 12, 25);
  const { day, track } = d.today();
  d.data = { day, track };
  assert.deepEqual(d.table(), []);
  assert.equal(d.add(run('Aysel', 50)).place, 1);
});

test('a run that a bot helped with does not count', () => {
  const { kept, room, p } = solo();
  playRoom(room, [p], { seconds: 10 });
  room.detach(p);
  playRoom(room, [], { seconds: 0.1 });
  room.resume(p);
  playRoom(room, [p]);
  assert.equal(p.got('results').run, null);
  assert.deepEqual(kept.daily.table(), []);
});

test('starting over in the middle of a run is allowed, a double click is not', () => {
  const { room, p } = solo();
  const { world } = room;
  room.start();
  assert.equal(room.world, world);
  playRoom(room, [p], { seconds: 6 });
  room.start();
  assert.notEqual(room.world, world);
  assert.ok(room.world.time < 0);
});
