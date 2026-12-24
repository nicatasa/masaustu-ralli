import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Daily } from '../server/daily.js';
import { startServer } from '../server/index.js';
import { Records } from '../server/records.js';
import { Room } from '../server/room.js';
import { Solo } from '../server/solo.js';
import { PHRASES } from '../shared/catalog.js';
import { DT } from '../shared/sim.js';
import { connectTo, person, playRoom } from './player.js';

const office = () => ({ records: new Records(), daily: new Daily() });

function lobby(opts = {}) {
  const kept = office();
  const room = new Room('ABCD', kept);
  const people = [person(1, 'Nigar'), person(2, 'Rauf')];
  for (const p of people) room.add(p);
  room.setOpts({ fill: 0, laps: 2, items: false, alive: false, ...opts });
  return { room, people, kept, car: () => room.world.cars.find((c) => c.id === 1) };
}
const seconds = (room, s) => { for (let i = 0; i < s * 60; i++) room.advance(DT); };

test('the boss comes in the middle of a race: a bot drives on, and the car comes back afterwards', () => {
  const { room, people: [a, b], kept, car } = lobby();
  room.start();
  playRoom(room, [a, b], { seconds: 7 });
  a.inbox.length = b.inbox.length = 0;
  room.hide(a, true);
  assert.equal(b.got('room').players.find((p) => p.id === 1).away, true);
  assert.equal(PHRASES[b.got('say').i], 'Call-dayam');
  assert.equal(a.got('race'), undefined);
  const from = car().total;
  for (let i = 1; i < 240; i++) {
    room.input(a, 5000 + i, 100, 0); // whatever still arrives counts for nothing
    room.input(b, 5000 + i, 0, 0);
    room.advance(DT);
  }
  assert.ok(car().total > from + 30, `the bot drove ${car().total - from} samples in 4 s`);
  room.hide(a, false);
  assert.equal(b.got('room').players.find((p) => p.id === 1).away, false);
  assert.ok(a.got('race'), 'the browser has to begin anew');
  assert.equal(car().bot, false);
  playRoom(room, [a, b]);
  const rows = b.got('results').rows;
  assert.ok(rows.find((r) => r.id === 1).time > 0);
  assert.equal(rows.find((r) => r.id === 1).record, 0, 'a bot helped');
  assert.deepEqual(kept.records.data.desk.map((r) => r.name), ['Rauf']);
});

test('whoever is away at the start is driven by a bot from the first metre', () => {
  const { room, people: [a, b], car } = lobby();
  room.hide(a, true);
  room.start();
  seconds(room, 10);
  assert.ok(car().total > 40 && car().bot, `total ${car().total}`);
  assert.ok(room.world.cars.find((c) => c.id === 2).total < 1, 'the other car waits for its driver');
  assert.equal(b.got('race').roster.length, 2);
});

test('in the race of the day a run with a bot at the wheel does not count, and the player is told', () => {
  const kept = office();
  const solo = new Solo('DAY', kept);
  const p = person(1, 'Nigar');
  solo.add(p);
  solo.start();
  playRoom(solo, [p], { seconds: 6 });
  solo.hide(p, true);
  seconds(solo, 3);
  solo.hide(p, false);
  assert.equal(p.got('race').helped, true);
  playRoom(solo, [p]);
  assert.equal(p.got('results').run, null);
});

let app;
before(async () => (app = await startServer(0, null)));
after(() => {
  app.hub.close();
  app.server.close();
});

test('the sheet stays over a lost connection, a reload puts it away; nonsense changes nothing', async () => {
  const a = await connectTo(app.port, { name: 'Nigar' });
  const b = await connectTo(app.port, { name: 'Rauf' });
  a.send({ t: 'create' });
  const { code } = await a.wait('room');
  b.send({ t: 'join', code });
  const { id, token } = a.last.welcome;
  const away = (yes) => (r) => r.players.some((p) => p.id === id && p.on && p.away === yes);
  await b.wait('room', away(false));
  a.send({ t: 'away', on: 'yes' });
  a.send({ t: 'away' });
  a.send({ t: 'say', i: 0 });
  await b.wait('say', (m) => m.i === 0);
  assert.ok(away(false)(b.last.room));
  a.send({ t: 'away', on: true });
  await b.wait('room', away(true));
  a.ws.close();
  await b.wait('room', (r) => r.players.some((p) => p.id === id && !p.on));
  const again = await connectTo(app.port, { token, away: true });
  await b.wait('room', away(true));
  again.ws.close();
  await b.wait('room', (r) => r.players.some((p) => p.id === id && !p.on));
  const fresh = await connectTo(app.port, { token });
  await b.wait('room', away(false));
  for (const p of [fresh, b]) p.ws.close();
});
