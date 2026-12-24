import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Director } from '../public/js/director.js';
import { startServer } from '../server/index.js';
import { connectTo } from './player.js';

let app;
before(async () => (app = await startServer(0, null)));
after(() => {
  app.hub.close();
  app.server.close();
});
const client = (hello) => connectTo(app.port, hello);
const screen = async (code) => {
  const tv = await client({ tv: true });
  tv.send({ t: 'watch', code });
  return { tv, room: await tv.wait('room') };
};

test('a big screen opens a room that waits for players; the first of them leads it, the screen takes no place', async () => {
  const front = await client({ name: 'Nigar', pad: true });
  const { tv, room } = await screen();
  assert.deepEqual([room.players, room.screens, room.host], [[], 1, 0]);
  const { l } = await front.wait('rooms', (m) => m.l.some((r) => r.code === room.code));
  assert.deepEqual(l.map((r) => [r.count, r.screens]), [[0, 1]]);
  front.send({ t: 'quick' });
  const { players, host, code } = await front.wait('room');
  assert.equal(code, room.code);
  assert.deepEqual(players.map((p) => [p.name, p.pad]), [['Nigar', true]]);
  assert.equal(host, front.last.welcome.id);

  front.send({ t: 'opts', fill: 0, laps: 2 });
  await tv.wait('room', (r) => r.opts.fill === 0);
  tv.send({ t: 'opts', fill: 8 }); // a screen decides nothing
  tv.ws.send('[1,0,1]');
  front.send({ t: 'start' });
  const race = await tv.wait('race');
  assert.deepEqual(race.roster.map((r) => r.name), ['Nigar']);
  assert.equal((await tv.wait('s')).a, 0);

  // the page of the screen is loaded again in the middle of the race
  tv.ws.close();
  assert.equal((await front.wait('room', (r) => !r.screens)).players.length, 1);
  const again = await client({ tv: true, token: tv.last.welcome.token });
  assert.equal((await again.wait('race')).roster.length, 1);
  assert.equal((await front.wait('room', (r) => r.screens)).code, code);
  front.ws.close();
  again.ws.close();
});

test('a screen shows a room that is already there, an unknown code opens a new one', async () => {
  const a = await client({ name: 'A' });
  a.send({ t: 'create' });
  const { code } = await a.wait('room');
  const { tv, room } = await screen(code.toLowerCase());
  assert.equal(room.code, code);
  assert.equal(room.players.length, 1);
  a.send({ t: 'leave' }); // the room stays open for the screen
  assert.equal((await tv.wait('room', (r) => !r.players.length)).code, code);
  assert.ok(app.hub.rooms.has(code));
  tv.send({ t: 'watch', code: 'ZZZZ' });
  await tv.wait('room', (r) => r.code !== code);
  assert.ok(!app.hub.rooms.has(code));
  a.ws.close();
  tv.ws.close();
});

test('the same tab as a screen and then as a player', async () => {
  const { tv, room } = await screen();
  tv.send({ t: 'join', code: room.code });
  const now = await tv.wait('room', (r) => r.players.length);
  assert.deepEqual([now.screens, now.code], [0, room.code]);
  assert.ok(app.hub.rooms.has(room.code), 'the room was closed when the screen left it');
  tv.send({ t: 'watch', code: room.code });
  await tv.wait('room', (r) => r.screens === 1 && !r.players.length);
  tv.ws.close();
  const page = await client({ token: tv.last.welcome.token }); // the normal page in the tab of the screen
  assert.equal(page.last.welcome.room, null);
  assert.ok(!app.hub.rooms.has(room.code));
  page.ws.close();
});

test('who leaves the race and becomes its screen does not drive any more, not even after a lost line', async () => {
  const a = await client({ name: 'A' });
  const b = await client({ name: 'B' });
  a.send({ t: 'create' });
  const { code } = await a.wait('room');
  b.send({ t: 'join', code });
  await a.wait('room', (r) => r.players.length === 2);
  a.send({ t: 'start' });
  await b.wait('race');
  b.send({ t: 'watch', code });
  await a.wait('room', (r) => r.screens === 1);
  b.ws.close();
  await a.wait('room', (r) => !r.screens);
  const again = await client({ tv: true, token: b.last.welcome.token });
  await again.wait('race');
  const { world } = app.hub.rooms.get(code);
  assert.equal(world.cars.find((c) => c.id === b.last.welcome.id).bot, true);
  a.ws.close();
  again.ws.close();
});

/* ---------- the camera ---------- */

const car = (id, total, x, more = {}) => ({ id, total, x, y: 500, vx: 0, vy: 0, out: 0, fin: 0, ...more });
const race = (mode, ...cars) => {
  const order = [...cars].sort((a, b) => b.total - a.total);
  return { world: { mode, cars }, ranking: () => order, poses: () => cars };
};

test('the camera shows the closest duel, the one further in front if there are two', () => {
  const d = new Director();
  const r = race('race', car(1, 900, 100), car(2, 700, 1000), car(3, 695, 1100), car(4, 400, 2000), car(5, 397, 2100));
  assert.equal(d.target(r, 1).x, 1050);
  // a moment later others are closer, but a picture that jumps all the time is no fun
  r.world.cars[2].total = 600;
  assert.equal(d.target(r, 2).x, 1050);
  assert.equal(d.target(r, 20).x, 2050);
  assert.equal(d.cut, true);
  assert.equal(d.target(r, 20.1).cut, undefined);
  assert.equal(d.cut, false);
});

test('in the knockout the duel for the last place counts; whoever is out or has finished is left', () => {
  const d = new Director();
  const knock = race('knock', car(1, 900, 100), car(2, 890, 200), car(3, 500, 1000), car(4, 480, 1200));
  assert.equal(d.target(knock, 1).x, 1100);
  knock.world.cars[3].out = 12;
  knock.ranking = () => knock.world.cars;
  assert.equal(d.target(knock, 1.1).x, 600);
  const end = race('race', car(1, 900, 100, { fin: 30 }), car(2, 890, 200, { fin: 31 }));
  assert.equal(new Director().target(end, 1).x, 100, 'all in: the winner');
  const alone = race('race', car(1, 900, 100, { fin: 30 }), car(2, 700, 1400));
  assert.equal(new Director().target(alone, 1).x, 1400);
});

test('two cars far from each other do not fit into one picture: the front one is shown', () => {
  const r = race('race', car(1, 900, 100), car(2, 300, 2500));
  assert.equal(new Director().target(r, 1).x, 100);
});
