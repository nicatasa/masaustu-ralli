import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { startServer } from '../server/index.js';
import { connectTo } from './player.js';

const ADDRESS = 'gizli-qapi-81';
const PASSWORD = 'cox-uzun-bir-parol-2026';
const dir = mkdtempSync(join(tmpdir(), 'ralli-'));
let app;
before(async () => (app = await startServer(0, join(dir, 'records.json'))));
after(() => {
  app.hub.close();
  app.server.close();
  for (const store of Object.values(app.office)) clearTimeout(store.timer);
  rmSync(dir, { recursive: true, force: true });
});
const write = (text) => writeFileSync(join(dir, 'admin.txt'), text);

async function order(msg, { password = PASSWORD, from = '10.9.9.9' } = {}) {
  const res = await fetch(`http://localhost:${app.port}/${ADDRESS}`, { method: 'POST', headers: { 'x-forwarded-for': from }, body: typeof msg === 'string' ? msg : JSON.stringify({ ...msg, password }) });
  return { status: res.status, ...(await res.json()) };
}

/** Somebody with an address of their own, as if a proxy had said so. */
async function visitor(name, address) {
  const ws = new WebSocket(`ws://localhost:${app.port}/ws`, { headers: { 'x-forwarded-for': address } });
  const got = [];
  const waits = [];
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    got.push(m);
    for (const w of waits.splice(0)) if (w.t === m.t && w.ok(m)) w.done(m);
      else waits.push(w);
  });
  const closed = new Promise((done) => ws.on('close', done));
  const wait = (t, ok = () => true) => new Promise((done) => {
    const old = got.findLast((m) => m.t === t && ok(m));
    if (old) done(old);
    else waits.push({ t, ok, done });
  });
  ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', name })));
  await Promise.race([wait('welcome'), closed]);
  return { ws, got, wait, closed, send: (m) => ws.send(JSON.stringify(m)) };
}

test('the page is only at its secret address, and nowhere without a proper file', { timeout: 20000 }, async () => {
  const get = async (path, method = 'GET') => (await fetch(`http://localhost:${app.port}/${path}`, { method })).status;
  for (const text of [null, '', PASSWORD, `${ADDRESS}\nqisa`, `admin\n${PASSWORD}`, `iki/hisse-li\n${PASSWORD}`]) {
    if (text !== null) write(text);
    assert.deepEqual([await get(ADDRESS), await get(ADDRESS, 'POST')], [404, 405], String(text));
  }
  write(`${ADDRESS}\r\n${PASSWORD}\r\n`);
  assert.equal(await get(ADDRESS), 200);
  assert.equal((await order({ do: 'state' })).status, 200);
  for (const path of ['admin', 'admin.html', 'server/admin.html', 'data/admin.txt', `${ADDRESS}/`, `${ADDRESS}x`, ADDRESS.toUpperCase()]) assert.equal(await get(path), 404, path);
  const page = await (await fetch(`http://localhost:${app.port}/${ADDRESS}`)).text();
  assert.ok(!page.includes(PASSWORD));
});

test('a wrong password tells nothing, and after ten of them the right one does not help either', { timeout: 20000 }, async () => {
  const from = '10.6.6.6';
  for (const password of ['', null, { a: 1 }, 'x', `${PASSWORD}x`]) {
    const { status, ...rest } = await order({ do: 'state' }, { password, from });
    assert.deepEqual([status, Object.keys(rest)], [401, ['error']]);
  }
  for (let i = 0; i < 5; i++) await order({ do: 'state' }, { password: 'y', from });
  assert.equal((await order({ do: 'state' }, { from })).status, 429);
  assert.equal((await order({ do: 'state' })).status, 200, 'others are not concerned');
});

test('nonsense is refused', { timeout: 20000 }, async () => {
  for (const text of ['', '{', '[]', 'null', 'x'.repeat(5000)]) assert.equal((await order(text)).status, 400);
  for (const msg of [{}, { do: 'nope' }, { do: 'kick' }, { do: 'kick', id: 1e6 }, { do: 'ban', id: {} }, { do: 'close', code: null }, { do: 'forget', name: 5 }, { do: 'say', text: ' \n ' }]) assert.equal((await order(msg)).status, 400, JSON.stringify(msg));
  assert.equal((await fetch(`http://localhost:${app.port}/${ADDRESS}`, { method: 'PUT' })).status, 405);
});

test('the owner sees hidden rooms too and puts somebody out, who cannot come back into this room', { timeout: 20000 }, async () => {
  const host = await visitor('Sahib', '10.0.0.1');
  host.send({ t: 'create' });
  host.send({ t: 'opts', hidden: true });
  const { code } = await host.wait('room', (r) => r.opts.hidden);
  const bad = await visitor('Pis', '10.0.0.2');
  const { id } = await bad.wait('welcome');
  bad.send({ t: 'join', code });
  await host.wait('room', (r) => r.players.length === 2);
  const room = (await order({ do: 'state' })).rooms.find((r) => r.code === code);
  assert.deepEqual([room.hidden, room.people.map((p) => [p.name, p.address])], [true, [['Sahib', '10.0.0.1'], ['Pis', '10.0.0.2']]]);
  const state = await order({ do: 'kick', id });
  const { code: fresh } = await host.wait('room', (r) => r.code !== code && r.opts.hidden);
  assert.deepEqual(state.rooms.find((r) => r.code === fresh).people.map((p) => p.name), ['Sahib']);
  assert.ok(!bad.got.some((m) => m.code === fresh), 'whoever was put out does not learn the new code');
  assert.match((await bad.wait('out')).m, /çıxarıblar/);
  bad.send({ t: 'join', code });
  assert.match((await bad.wait('err')).m, /tapılmadı/);
  bad.send({ t: 'join', code: fresh });
  await bad.wait('err', (m) => /çıxarıblar/.test(m.m));
  bad.send({ t: 'create' });
  await bad.wait('room', (r) => ![code, fresh].includes(r.code));
  host.ws.close();
  bad.ws.close();
});

test('a room is closed in the middle of a race; the other rooms go on', { timeout: 20000 }, async () => {
  const [a, b, tv] = await Promise.all([visitor('A', '10.0.1.1'), visitor('B', '10.0.1.2'), visitor('Ekran', '10.0.1.3')]);
  for (const p of [a, b]) p.send({ t: 'create' });
  const [{ code }, other] = await Promise.all([a, b].map((p) => p.wait('room')));
  tv.send({ t: 'watch', code });
  await tv.wait('room');
  for (const p of [a, b]) p.send({ t: 'start' });
  await Promise.all([a, b].map((p) => p.wait('s')));
  const state = await order({ do: 'close', code });
  assert.ok(!state.rooms.some((r) => r.code === code));
  await Promise.all([a.wait('out'), tv.wait('out')]);
  assert.equal(app.hub.rooms.get(other.code).racing, true);
  assert.ok(!b.got.some((m) => m.t === 'out'));
  for (const p of [a, b, tv]) p.ws.close();
});

test('a ban closes the door to an address until it is lifted or over, and to nobody else', { timeout: 20000 }, async () => {
  const bad = await visitor('Pis', '10.0.2.1');
  const twin = await visitor('Qonşu', '10.0.2.1');
  const good = await visitor('Yaxşı', '10.0.2.2');
  await Promise.all([twin, good].map((p) => p.wait('welcome')));
  const { id } = await bad.wait('welcome');
  bad.send({ t: 'create' });
  await bad.wait('room');
  const person = (await order({ do: 'state' })).rooms.flatMap((r) => r.people).find((p) => p.id === id);
  assert.equal(person.same, 2);
  const state = await order({ do: 'ban', id, hours: 1 });
  assert.deepEqual(state.banned, [{ address: '10.0.2.1', minutes: 60 }]);
  assert.deepEqual(await Promise.all([bad.closed, twin.closed]), [4003, 4003]);
  assert.ok(![...app.hub.players.values()].some((p) => p.address === '10.0.2.1'), 'no seat is kept');
  const again = await visitor('Pis', '10.0.2.1');
  assert.equal(await again.closed, 4003);
  assert.deepEqual(again.got.map((m) => m.t), ['out']);
  assert.equal(good.ws.readyState, 1);
  assert.equal((await order({ do: 'unban', address: '10.0.2.1' })).banned.length, 0);
  const free = await visitor('Pis', '10.0.2.1');
  await free.wait('welcome');
  app.hub.banned.set('10.0.2.9', Date.now() - 1);
  assert.equal(app.hub.isBanned('10.0.2.9'), false);
  for (const p of [good, free]) p.ws.close();
});

test('whoever is banned cannot hold sockets open by not answering', { timeout: 20000 }, async () => {
  app.hub.banned.set('10.0.5.1', Date.now() + 60_000);
  const mute = connect(app.port, 'localhost');
  mute.on('error', () => {}).resume();
  mute.write(`GET /ws HTTP/1.1\r\nHost: localhost:${app.port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${Buffer.alloc(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\nX-Forwarded-For: 10.0.5.1\r\n\r\n`);
  const began = performance.now();
  await new Promise((done) => mute.on('close', done));
  assert.ok(performance.now() - began < 5000);
  app.hub.banned.clear();
});

test('an address that stands for everybody behind the proxy cannot be banned', { timeout: 20000 }, async () => {
  const p = await connectTo(app.port, { name: 'Yerli' });
  const answer = await order({ do: 'ban', id: p.last.welcome.id, hours: 1 });
  assert.deepEqual([answer.status, app.hub.banned.size], [400, 0]);
  p.ws.close();
});

test('a name disappears from all tables, also the crown, and the front page hears it', { timeout: 20000 }, async () => {
  const { records, daily, week } = app.office;
  const { day } = daily.today();
  for (const name of ['Pis ad', 'Nigar']) {
    records.add('desk', name, 20);
    daily.add({ day, name, color: 1, s: 30, path: [] });
    week.add(name, 10);
  }
  week.data.last = { name: 'Pis ad', pts: 50 };
  const p = await visitor('Baxan', '10.0.3.1');
  await p.wait('welcome');
  assert.deepEqual((await order({ do: 'state' })).names.find((n) => n.name === 'Pis ad').where, ['desk', 'daily', 'week', 'champion']);
  assert.deepEqual((await order({ do: 'forget', name: 'Pis ad' })).names.map((n) => n.name), ['Nigar']);
  const news = await p.wait('news');
  assert.ok(!JSON.stringify(news).includes('Pis ad'));
  assert.equal(news.week.crown, 'Nigar');
  p.ws.close();
});

test('an announcement reaches the front page and the rooms, without anything hidden in it', { timeout: 20000 }, async () => {
  const [a, b] = await Promise.all([visitor('A', '10.0.4.1'), visitor('B', '10.0.4.2')]);
  a.send({ t: 'create' });
  await Promise.all([a.wait('room'), b.wait('welcome')]);
  await order({ do: 'say', text: '  5 dəqiqəyə\n<b>yenilənmə  ' });
  for (const p of [a, b]) {
    assert.equal((await p.wait('notice')).m, '5 dəqiqəyəbyenilənmə');
    p.ws.close();
  }
});
