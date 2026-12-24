import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { startServer } from '../server/index.js';
import { Room } from '../server/room.js';
import { Week } from '../server/week.js';
import { connectTo, office, person, playRoom } from './player.js';

const at = (w, y, m, d, h = 12) => (w.now = () => new Date(y, m - 1, d, h));
const week = (...date) => { const w = new Week(); at(w, ...date); return w; };

test('points add up from Monday to Sunday, the most first', () => {
  const w = week(2026, 12, 21, 0); // a Monday
  w.add('Aysel', 10);
  w.add('Murad', 8);
  at(w, 2026, 12, 27, 23); // the Sunday after it
  w.add('Murad', 10);
  assert.deepEqual(w.table(), [{ name: 'Murad', pts: 18, races: 2 }, { name: 'Aysel', pts: 10, races: 1 }]);
  assert.deepEqual(w.of('Aysel'), { place: 2, pts: 10 });
  assert.equal(w.of('Lala'), null);
});

test('with the same points whoever had them first stays ahead', () => {
  const w = week(2026, 12, 22);
  w.add('Aysel', 10);
  w.add('Murad', 6);
  w.add('Murad', 4);
  assert.deepEqual(w.table().map((r) => r.name), ['Aysel', 'Murad']);
});

test('Monday empties the table, and the winner wears the crown for a week', () => {
  const w = week(2026, 12, 27, 23);
  w.add('Aysel', 10);
  at(w, 2026, 12, 28, 0);
  assert.equal(w.crown, 'Aysel');
  assert.deepEqual(w.news(), { table: [], last: { name: 'Aysel', pts: 10 }, crown: 'Aysel' });
  w.add('Murad', 10);
  at(w, 2027, 1, 3, 23); // still the same week, although the year is another one
  assert.equal(w.crown, 'Aysel');
  at(w, 2027, 1, 4, 0);
  assert.equal(w.crown, 'Murad');
  at(w, 2027, 2, 10); // holidays: nobody has raced
  assert.equal(w.crown, 'Murad');
});

test('before the first champion the leader wears the crown', () => {
  const w = week(2026, 12, 25);
  assert.equal(w.crown, null);
  w.add('Aysel', 3);
  assert.equal(w.crown, 'Aysel');
  w.add('Murad', 10);
  assert.equal(w.crown, 'Murad');
});

test('the week survives a restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ralli-'));
  const file = join(dir, 'week.json');
  const w = new Week(file);
  at(w, 2026, 12, 23);
  w.add('Aysel', 10);
  w.flush();
  const next = new Week(file);
  at(next, 2026, 12, 29);
  assert.equal(next.crown, 'Aysel');
  rmSync(dir, { recursive: true });
});

/** A room where these people are in the lobby. */
function lobby(...names) {
  const kept = office();
  const room = new Room('TEST', kept);
  const people = names.map((n, i) => person(i + 1, n));
  for (const p of people) room.add(p);
  room.setOpts({ laps: 2, fill: 4, items: false, alive: false });
  return { room, people, week: kept.week, kept };
}
const row = (p, id = p.id) => p.got('results').rows.find((r) => r.id === id);

test('alone against bots nobody earns anything, from two people on everybody does', () => {
  const { room, people, week: w } = lobby('Nigar');
  const [a] = people;
  room.start();
  playRoom(room, people);
  assert.deepEqual(w.table(), []);
  assert.equal(row(a).week, null);
  const b = person(2, 'Rauf');
  room.add(b);
  room.start();
  playRoom(room, [a, b]);
  assert.deepEqual(w.table().map((r) => r.name).sort(), ['Nigar', 'Rauf']);
  const { rows } = a.got('results');
  assert.equal(rows.length, 4);
  for (const r of rows) assert.deepEqual(r.week, r.bot ? null : { ...w.of(r.name), pts: r.pts });
});

test('a bot at the wheel for most of the race earns nothing, a short visit of the boss is forgiven', () => {
  const { room, people, week: w } = lobby('Nigar', 'Rauf', 'Lala');
  const [a, , c] = people;
  room.start();
  room.hide(a, true);
  playRoom(room, people, { each: (i) => { if (i === 60 * 8 || i === 60 * 12) room.hide(c, !c.away); } });
  assert.deepEqual(w.table().map((r) => r.name).sort(), ['Lala', 'Rauf']);
  assert.equal(row(a).week, null);
  assert.ok(row(a).pts > 0, 'in the room the points count as before');
});

test('whoever leaves after the finish keeps the points and the record', () => {
  const { room, people, week: w, kept } = lobby('Nigar', 'Rauf');
  const [a, b] = people;
  room.start();
  const car = room.world.cars.find((c) => c.id === a.id);
  let gone = false;
  playRoom(room, people, { each: () => { if (car.fin && !gone) { gone = true; room.remove(a); } } });
  assert.ok(gone);
  assert.ok(w.of('Nigar'));
  assert.ok(kept.records.data.desk.some((r) => r.name === 'Nigar'));
  assert.ok(row(b, a.id).week);
});

test('all have finished and leave at once: what they earned stays, a television shows the results', () => {
  const { room, people, week: w, kept } = lobby('Nigar', 'Rauf');
  const tv = person(9);
  room.show(tv);
  room.start();
  playRoom(room, people, { until: () => people.every((p) => room.world.cars.find((c) => c.id === p.id).fin) });
  assert.ok(room.racing, 'the bots still drive');
  for (const p of people) room.remove(p);
  assert.deepEqual([room.busy, w.table().length, kept.records.data.desk.length], [false, 2, 2]);
  assert.equal(row(tv, 1).name, 'Nigar');
  // but a race that all of them give up in the middle is worth nothing
  for (const p of people) room.add(p);
  tv.inbox.length = 0;
  room.start();
  playRoom(room, people, { seconds: 12 });
  for (const p of people) room.remove(p);
  assert.equal(tv.got('results'), undefined);
  assert.deepEqual(w.table().map((r) => r.races), [1, 1]);
});

test('a rival who never drove is no rival, one who gave up on the way is', () => {
  const after = (seconds) => {
    const { room, people, week: w } = lobby('Nigar', 'Rauf');
    const [a, b] = people;
    room.start();
    playRoom(room, people, { seconds });
    room.remove(b);
    playRoom(room, [a]);
    assert.equal(row(a).mostlyBot, false);
    return w.table().map((r) => r.name);
  };
  assert.deepEqual(after(1), [], 'left during the countdown');
  assert.deepEqual(after(20), ['Nigar']);
});

test('a data file without its table does not lock anybody out', () => {
  const w = week(2026, 12, 22);
  w.data = { monday: '2026-12-21', last: { name: 'Aysel', pts: 9 } };
  assert.deepEqual(w.news(), { table: [], last: { name: 'Aysel', pts: 9 }, crown: 'Aysel' });
  w.data = { monday: '2026-12-14', table: 'nonsense' };
  assert.deepEqual(w.table(), []);
});

test('everybody sees who wears the crown, in the lobby and on the car', () => {
  const { room, people: [a], week: w } = lobby('Nigar', 'Rauf');
  w.add('Rauf', 5);
  room.start();
  assert.deepEqual(a.got('room').players.map((p) => p.crown), [false, true]);
  assert.deepEqual(a.got('race').roster.filter((r) => r.crown).map((r) => r.name), ['Rauf']);
});

test('the front page gets the table', async () => {
  const app = await startServer(0, null);
  app.office.week.add('Aysel', 10);
  const p = await connectTo(app.port, { name: 'Nigar' });
  assert.deepEqual(p.last.welcome.news.week, { table: [{ name: 'Aysel', pts: 10, races: 1 }], last: null, crown: 'Aysel' });
  p.ws.close();
  app.hub.close();
  app.server.close();
});
