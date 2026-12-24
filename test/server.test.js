import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { cleanName } from '../server/hub.js';
import { resolveFile, startServer } from '../server/index.js';
import { Records } from '../server/records.js';

let app;
before(async () => (app = await startServer(0, null)));
after(() => {
  app.hub.close();
  app.server.close();
});

/** A tiny player: keeps the last message of every type and lets a test wait for one. */
function client(hello = {}) {
  const ws = new WebSocket(`ws://localhost:${app.port}/ws`);
  const last = {};
  const waits = [];
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    last[m.t] = m;
    for (const w of [...waits]) if (w.t === m.t && w.ok(m)) { waits.splice(waits.indexOf(w), 1); w.done(m); }
  });
  const me = {
    ws, last,
    send: (m) => ws.send(JSON.stringify(m)),
    wait: (t, ok = () => true) => new Promise((done, fail) => {
      if (last[t] && ok(last[t])) return done(last[t]);
      waits.push({ t, ok, done });
      setTimeout(() => fail(new Error(`no ${t}`)), 9000).unref();
    }),
  };
  return new Promise((done) => ws.on('open', async () => {
    me.send({ t: 'hello', ...hello });
    await me.wait('welcome');
    done(me);
  }));
}

test('two people race: the driver moves, the watcher sees it, input is acknowledged', async () => {
  const a = await client({ name: 'Aysel', car: 1, color: 2 });
  const b = await client({ name: 'Murad', car: 0, color: 2 });
  a.send({ t: 'create' });
  const { code } = await a.wait('room');
  b.send({ t: 'join', code: code.toLowerCase() });
  const room = await b.wait('room', (r) => r.players.length === 2);
  assert.notEqual(room.players[0].color, room.players[1].color);

  b.send({ t: 'start' }); // only the host may start
  a.send({ t: 'opts', fill: 4, laps: 2, track: 'nope' });
  await b.wait('room', (r) => r.opts.fill === 4);
  assert.equal(b.last.race, undefined);
  assert.equal(b.last.room.opts.track, 'desk');

  a.send({ t: 'start' });
  const race = await b.wait('race');
  assert.equal(race.roster.length, 4);
  let seq = 0;
  const timer = setInterval(() => a.ws.send(JSON.stringify([++seq, 0, 1])), 1000 / 60);
  const id = a.last.welcome.id;
  const x0 = race.snap.c.find((c) => c[0] === id);
  const s = await b.wait('s', (m) => m.tm > 1.2);
  clearInterval(timer);
  const x1 = s.c.find((c) => c[0] === id);
  assert.ok(Math.hypot(x1[6] - x0[6], x1[7] - x0[7]) > 100, 'car did not move');
  assert.ok(a.last.s.a > 60);

  // reload in the middle of a race: same person, same car
  const { token } = a.last.welcome;
  a.ws.close();
  await b.wait('room', (r) => r.players.some((p) => !p.on));
  assert.equal(b.last.room.host, b.last.welcome.id);
  const again = await client({ token });
  assert.equal(again.last.welcome.id, id);
  await again.wait('race');
  again.ws.close();
  b.ws.close();
});

test('leaving and coming back in the same race returns the car; a silent tab lets go of the gas', async () => {
  const a = await client({ name: 'Rəna' });
  const b = await client({ name: 'Orxan' });
  a.send({ t: 'create' });
  const { code } = await a.wait('room');
  b.send({ t: 'join', code });
  await a.wait('room', (r) => r.players.length === 2);
  a.send({ t: 'start' });
  await b.wait('race');
  b.send({ t: 'leave' });
  await a.wait('room', (r) => r.players.length === 1);
  b.send({ t: 'join', code });
  await a.wait('room', (r) => r.players.length === 2);
  const { world } = app.hub.rooms.get(code);
  const car = world.cars.find((c) => c.id === b.last.welcome.id);
  assert.equal(car.bot, false);
  for (const seq of [1, 2]) b.ws.send(`[${seq},0,1]`);
  await a.wait('s', () => car.keys === 1);
  const { tick } = world;
  await a.wait('s', (s) => s.k > tick + 45);
  assert.equal(car.keys, 0);
  a.ws.close();
  b.ws.close();
});

test('bomb needs a rival and always uses the arena', async () => {
  const a = await client({ name: 'Tək' });
  a.send({ t: 'create' });
  a.send({ t: 'opts', mode: 'bomb', fill: 0 });
  await a.wait('room', (r) => r.opts.track === 'pizza' && r.opts.fill === 0);
  a.send({ t: 'start' });
  assert.match((await a.wait('err')).m, /iki maşın/);
  a.send({ t: 'opts', track: 'tea' });
  a.send({ t: 'opts', mode: 'race' });
  await a.wait('room', (r) => r.opts.mode === 'race' && r.opts.track !== 'pizza');
  a.ws.close();
});

test('a race report reaches the log with clean numbers', async () => {
  const lines = [];
  const real = console.log;
  console.log = (t) => lines.push(t);
  try {
    const a = await client({ name: 'Ölçü' });
    a.send({ t: 'create' });
    await a.wait('room');
    a.send({ t: 'stat', fps: 58, slow: 3, frame: 140, gaps: 2, gap: 410, ping: 'x' });
    a.send({ t: 'stat', fps: 58, slow: 3, frame: 140, gaps: 2, gap: 410, ping: 25, frameAt: 12, gapAt: 30 });
    a.send({ t: 'ping', c: 1 });
    await a.wait('pong');
    a.ws.close();
  } finally {
    console.log = real;
  }
  const mine = lines.filter((l) => String(l).includes('Ölçü'));
  assert.equal(mine.length, 1);
  assert.match(mine[0], /58 fps.*140 ms \(12-ci.*410 ms \(30-ci.*25 ms/);
});

test('garbage does not break the server', async () => {
  const a = await client({ name: { x: 1 }, car: 99 });
  for (const m of ['{', '[]', '[1,"a",2]', 'null', '5', '{"t":"join"}', '{"t":"join","code":{"toString":1}}', '{"t":{}}', '{"t":"ping","c":{}}', '{"t":"opts","track":{}}', '{"t":"say","i":-1}']) a.ws.send(m);
  a.send({ t: 'ping', c: 7 });
  assert.equal((await a.wait('pong')).c, 7);
  a.ws.close();
});

test('oversized frames and too many sockets from one address do not stop the server', async () => {
  const many = Array.from({ length: 60 }, () => new WebSocket(`ws://localhost:${app.port}/ws`));
  await Promise.all(many.map((ws) => new Promise((done) => ws.on('error', () => {}).on('open', () => { ws.send('x'.repeat(5000)); }).on('close', done))));
  const a = await client({ name: 'Sağ qalan' });
  assert.ok(a.last.welcome.id);
  a.ws.close();
});

test('a busy port is reported, not thrown', async () => {
  await assert.rejects(startServer(app.port, null), { code: 'EADDRINUSE' });
});

test('other sites cannot open a socket', async () => {
  const ws = new WebSocket(`ws://localhost:${app.port}/ws`, { origin: 'http://evil.example' });
  await assert.rejects(new Promise((ok, no) => ws.on('open', ok).on('error', no)));
});

test('only public files are served', () => {
  assert.equal(resolveFile('/../package.json'), null);
  assert.equal(resolveFile('/shared/../server/index.js'), null);
  assert.equal(resolveFile('/shared/..%5cserver%5cindex.js'), null);
  assert.equal(resolveFile('/%2e%2e/server/index.js'), null);
  assert.ok(resolveFile('/shared/sim.js'));
});

test('names are cleaned, records keep the best lap of each person', () => {
  assert.equal(cleanName('  <b>Əli\n\u0000  '), 'bƏli');
  assert.equal(cleanName('x'.repeat(50)).length, 14);
  const r = new Records();
  assert.equal(r.add('desk', 'Əli', 25), 1);
  assert.equal(r.add('desk', 'Nigar', 24), 1);
  assert.equal(r.add('desk', 'Əli', 26), 0);
  assert.equal(r.add('desk', 'Əli', 23), 1);
  assert.deepEqual(r.data.desk.map((x) => x.name), ['Əli', 'Nigar']);
});
