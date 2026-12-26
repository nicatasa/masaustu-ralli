import assert from 'node:assert/strict';
import { ReadStream, readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { Hub, addressOf } from '../server/hub.js';
import { resolveFile, startServer } from '../server/index.js';
import { Records } from '../server/records.js';
import { Room } from '../server/room.js';
import { addCar, createWorld, unpackWorld } from '../shared/sim.js';
import { connectTo, office, person } from './player.js';

let app;
before(async () => (app = await startServer(0, null)));
after(() => {
  app.hub.close();
  app.server.close();
});

const client = (hello) => connectTo(app.port, hello);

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
  const place = (snap) => {
    const w = createWorld({ trackId: race.track, authority: false });
    const car = addCar(w, id, 0, 1);
    unpackWorld(w, snap);
    return car;
  };
  const before = place(race.snap);
  const s = await b.wait('s', (m) => m.tm > 1.2);
  clearInterval(timer);
  const after = place(s);
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) > 100, 'car did not move');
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

test('a room is listed again when its only player comes back after a reload', async () => {
  const visitor = await client({ name: 'Baxan' });
  const a = await client({ name: 'Sahib' });
  a.send({ t: 'create' });
  const { code } = await a.wait('room');
  const listed = (m) => m.l.some((r) => r.code === code);
  await visitor.wait('rooms', listed);
  a.ws.close();
  await visitor.wait('rooms', (m) => !listed(m));
  const again = await client({ token: a.last.welcome.token });
  await visitor.wait('rooms', listed);
  again.ws.close();
  visitor.ws.close();
});

test('when the seat of the last player is given up, the list says that nobody races any more', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const hub = new Hub(office());
  const socket = () => ({ readyState: 1, bufferedAmount: 0, inbox: [], send(text) { this.inbox.push(JSON.parse(text)); }, address: 'here' });
  const front = socket();
  hub.hello(front, { name: 'Baxan' });
  const tv = hub.hello(socket(), { tv: true });
  hub.handle(tv, { t: 'watch' });
  const p = hub.hello(socket(), { name: 'Sahib' });
  hub.handle(p, { t: 'join', code: tv.room.code });
  tv.room.start();
  hub.lost(p);
  const last = () => front.inbox.findLast((m) => m.t === 'rooms').l[0].racing;
  assert.equal(last(), true);
  t.mock.timers.tick(25_000);
  assert.equal(last(), false);
  hub.close();
});

test('whoever came first leads the room, and gets it back after a short break of the line', () => {
  const room = new Room('ABCD', office());
  const [host, guest] = [person(1), person(2)];
  room.add(host);
  room.add(guest);
  host.ws = null;
  room.detach(host);
  assert.equal(room.host, guest.id, 'meanwhile somebody has to be able to start');
  host.ws = {};
  room.resume(host);
  assert.equal(room.host, host.id);
  assert.equal(host.got('room').host, host.id);
  room.remove(host);
  room.add(host);
  assert.equal(room.host, guest.id, 'whoever leaves joins the queue again at its end');
});

test('a full room turns people away without taking them out of their own room', async () => {
  const owner = await client({ name: 'Dolu' });
  owner.send({ t: 'create' });
  const { code } = await owner.wait('room');
  const guests = await Promise.all(Array.from({ length: 11 }, () => client()));
  for (const g of guests) g.send({ t: 'join', code });
  await owner.wait('room', (r) => r.players.length === 12);
  const a = await client({ name: 'Gec qalan' });
  a.send({ t: 'create' });
  const mine = (await a.wait('room')).code;
  a.send({ t: 'join', code });
  assert.match((await a.wait('err')).m, /doludur/);
  assert.equal(app.hub.players.get(a.last.welcome.token).room?.code, mine);
  for (const c of [owner, a, ...guests]) c.ws.close();
});

test('a reload does not take back a colour that somebody else in the room drives', async () => {
  const a = await client({ name: 'A', color: 4 });
  a.send({ t: 'create' });
  const { code } = await a.wait('room');
  const b = await client({ name: 'B', color: 4 });
  b.send({ t: 'join', code });
  await a.wait('room', (r) => r.players.length === 2);
  b.ws.close();
  await a.wait('room', (r) => r.players.some((p) => !p.on));
  const again = await client({ token: b.last.welcome.token, name: 'B', color: 4 }); // the browser asks for its favourite again
  again.send({ t: 'profile', name: 'B', car: 3, color: 4 }); // and once more when it follows the link in the address bar
  const room = await again.wait('room', (r) => r.players[1].car === 3);
  assert.notEqual(room.players[0].color, room.players[1].color);
  a.ws.close();
  again.ws.close();
});

test('the last choice wins: picking a circuit ends bomb mode, just as picking the arena starts it', async () => {
  const a = await client({ name: 'Host' });
  a.send({ t: 'create' });
  a.send({ t: 'opts', track: 'pizza' });
  await a.wait('room', (r) => r.opts.mode === 'bomb');
  a.send({ t: 'opts', track: 'tea' });
  a.send({ t: 'opts', laps: 5 });
  const { opts } = await a.wait('room', (r) => r.opts.laps === 5);
  assert.deepEqual([opts.track, opts.mode], ['tea', 'race']);
  a.ws.close();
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
  assert.match(mine[0], /58 fps.*140 ms \(12-ci.*410 ms \(30-cu.*25 ms/);
});

test('the race of the day is private: not in the list, not open to a code, and its result reaches the front page', async () => {
  const visitor = await client({ name: 'Baxan' });
  const { daily } = visitor.last.welcome.news;
  assert.deepEqual(daily.table, []);
  const a = await client({ name: 'Tək sürən' });
  a.send({ t: 'daily' });
  const race = await a.wait('race');
  assert.equal(race.track, daily.track);
  const { code, solo } = a.last.room;
  assert.equal(solo, true);
  assert.ok(!(await visitor.wait('rooms')).l.some((r) => r.code === code));
  visitor.send({ t: 'join', code });
  assert.match((await visitor.wait('err')).m, /tapılmadı/);
  visitor.send({ t: 'quick' });
  assert.notEqual((await visitor.wait('room')).code, code);
  visitor.send({ t: 'leave' });
  const { world } = app.hub.rooms.get(code);
  world.cars[0].fin = 41.5;
  world.time = 50;
  assert.equal((await a.wait('results')).run.place, 1);
  await visitor.wait('news', (m) => m.daily.table[0]?.name === 'Tək sürən');
  assert.equal(app.hub.rooms.has(code), false, 'the room is only there for the run');
  const lines = [];
  const real = console.log;
  console.log = (line) => lines.push(String(line));
  try {
    for (let i = 0; i < 2; i++) a.send({ t: 'stat', fps: 60, slow: 0, frame: 18, gaps: 0, gap: 0, ping: 70, frameAt: 0, gapAt: 0 });
    a.send({ t: 'ping', c: 1 });
    await a.wait('pong');
  } finally {
    console.log = real;
  }
  assert.equal(lines.filter((l) => l.startsWith(`[${code}] Tək sürən: 60 fps`)).length, 1, 'the report comes after the room is gone and counts once');
  a.send({ t: 'quick' }); // on the front page again, so any room is open
  assert.notEqual((await a.wait('room', (r) => !r.solo)).code, code);
  a.ws.close();
  visitor.ws.close();
});

test('a stall is reported only for the races it happened in', async () => {
  const lines = [];
  const real = console.log;
  console.log = (t) => lines.push(String(t));
  const race = async (name) => {
    const p = await client({ name });
    p.send({ t: 'create' });
    const { code } = await p.wait('room');
    p.send({ t: 'start' });
    await p.wait('s');
    return { p, code, room: app.hub.rooms.get(code) };
  };
  try {
    const first = await race('Birinci');
    const until = performance.now() + 150;
    while (performance.now() < until); // the whole process stands still
    const { tick } = first.room.world;
    await first.p.wait('s', (s) => s.k > tick + 6);
    const second = await race('Sonraki');
    for (const { room } of [first, second]) {
      room.world.over = true;
      room.ending = 60; // without the pause before the results
    }
    await Promise.all([first, second].map((r) => r.p.wait('results')));
    // other stalls may come from a busy test computer, but they hit both races
    const stalls = ({ code }) => Number(lines.find((l) => l.startsWith(`[${code}] yarış bitdi`)).match(/(\d+) tutulma/)?.[1] ?? 0);
    assert.ok(stalls(first) > stalls(second), lines.join('\n'));
    for (const r of [first, second]) r.p.ws.close();
  } finally {
    console.log = real;
  }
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

test('behind a proxy on this computer everybody has an own address, others cannot make one up', () => {
  const from = (remoteAddress, told) => addressOf({ socket: { remoteAddress }, headers: told === undefined ? {} : { 'x-forwarded-for': told } });
  for (const proxy of ['127.0.0.1', '::ffff:127.0.0.1', '::1']) assert.equal(from(proxy, '85.132.1.2'), '85.132.1.2');
  assert.equal(from('127.0.0.1', '1.1.1.1, 85.132.1.2'), '85.132.1.2', 'the first one was sent by the visitor');
  assert.equal(from('127.0.0.1', '::ffff:85.132.1.2'), '85.132.1.2');
  for (const ip of ['2a01:4f8:0:7::1', '2a01:4f8:0:7:a:b:c:d', '2a01:04f8::7:1:2:3:4']) assert.equal(from('127.0.0.1', ip), '2a01:4f8:0:7::', 'one visitor owns all of these');
  assert.equal(from('2a01:4f8::1'), '2a01:4f8:0:0::');
  for (const told of [undefined, '', 'nonsense', '1.1.1.1, ']) assert.equal(from('127.0.0.1', told), '127.0.0.1');
  assert.equal(from('85.132.9.9', '1.1.1.1'), '85.132.9.9');
});

test('more people than one address may have come in through a proxy; addresses of the local network stay here', async () => {
  const visit = (i) => new Promise((done, fail) => {
    const ws = new WebSocket(`ws://localhost:${app.port}/ws`, { headers: { 'x-forwarded-for': `10.1.0.${i}` } });
    ws.on('open', () => ws.send('{"t":"hello"}')).on('message', (d) => done({ ws, welcome: JSON.parse(d) })).on('close', () => fail(new Error('turned away')));
  });
  const all = await Promise.all(Array.from({ length: 60 }, (_, i) => visit(i + 1)));
  assert.deepEqual(all[0].welcome.urls, []);
  for (const { ws } of all) ws.removeAllListeners('close').close();
});

test('a hidden room is not listed and nobody lands in it by chance, but its code opens it', async () => {
  const owner = await client({ name: 'Gizli' });
  owner.send({ t: 'create' });
  const seen = (await owner.wait('room')).code;
  const visitor = await client({ name: 'Yad' });
  const listed = (m) => m.l.some((r) => r.host === 'Gizli');
  assert.ok(visitor.last.welcome.rooms.some((r) => r.code === seen));
  owner.send({ t: 'opts', hidden: true });
  await visitor.wait('rooms', (m) => !listed(m));
  const { code } = await owner.wait('room', (r) => r.opts.hidden);
  visitor.send({ t: 'join', code: seen });
  assert.match((await visitor.wait('err')).m, /tapılmadı/, 'the code from the list is no longer good');
  owner.send({ t: 'opts', hidden: true, laps: 5 });
  assert.equal((await owner.wait('room', (r) => r.opts.laps === 5)).code, code, 'hidden already');
  visitor.send({ t: 'quick' });
  assert.notEqual((await visitor.wait('room')).code, code);
  visitor.send({ t: 'join', code });
  await visitor.wait('room', (r) => r.code === code);
  visitor.send({ t: 'leave' });
  owner.send({ t: 'opts', hidden: false });
  await visitor.wait('rooms', listed);
  owner.ws.close();
  visitor.ws.close();
});

test('codes cannot be tried one after another', () => {
  const hub = new Hub(office());
  const come = (address) => hub.hello({ readyState: 1, bufferedAmount: 0, inbox: [], send(text) { this.inbox.push(JSON.parse(text)); }, address }, {});
  const [owner, thief, friend] = ['a', 'b', 'c'].map(come);
  hub.handle(owner, { t: 'create' });
  const { code } = owner.room;
  for (let i = 0; i < 30; i++) hub.handle(thief, { t: 'join', code: `?${i}` });
  hub.handle(thief, { t: 'join', code });
  assert.equal(thief.room, null);
  assert.match(thief.ws.inbox.at(-1).m, /səhv kod/);
  hub.handle(friend, { t: 'join', code });
  assert.equal(friend.room, owner.room);
  hub.close();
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

test('files arrive whole, and a download that is cut off does not leave its file open', async () => {
  const streams = new Set();
  const { _construct } = ReadStream.prototype;
  ReadStream.prototype._construct = function (done) {
    streams.add(this);
    _construct.call(this, done);
  };
  const request = 'GET /js/props.js HTTP/1.1\r\nhost: x\r\n\r\n';
  try {
    await Promise.all(Array.from({ length: 10 }, () => new Promise((done) => {
      const s = connect(app.port, 'localhost', () => s.write(request.repeat(3), () => setTimeout(() => s.resetAndDestroy(), 5)));
      s.on('error', () => {}).on('close', done);
    })));
    const whole = await fetch(`http://localhost:${app.port}/js/props.js`);
    assert.match(whole.headers.get('content-type'), /javascript/);
    assert.equal(await whole.text(), readFileSync(resolveFile('/js/props.js').full, 'utf8'));
    await new Promise((r) => setTimeout(r, 200));
    assert.equal([...streams].filter((s) => !s.closed).length, 0);
  } finally {
    ReadStream.prototype._construct = _construct;
  }
});

test('records keep the best lap of each person', () => {
  const r = new Records();
  assert.equal(r.add('desk', 'Əli', 25), 1);
  assert.equal(r.add('desk', 'Nigar', 24), 1);
  assert.equal(r.add('desk', 'Əli', 26), 0);
  assert.equal(r.add('desk', 'Əli', 23), 1);
  assert.deepEqual(r.data.desk.map((x) => x.name), ['Əli', 'Nigar']);
});
