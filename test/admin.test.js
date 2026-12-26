import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { Guard } from '../server/guard.js';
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
  for (const store of [...Object.values(app.office), app.hub.guard]) clearTimeout(store.timer);
  rmSync(dir, { recursive: true, force: true });
});
const write = (text) => writeFileSync(join(dir, 'admin.txt'), text);

async function order(msg, { password = PASSWORD, from = '10.9.9.9' } = {}) {
  const res = await fetch(`http://localhost:${app.port}/${ADDRESS}`, { method: 'POST', headers: { 'x-forwarded-for': from }, body: typeof msg === 'string' ? msg : JSON.stringify({ ...msg, password }) });
  return { status: res.status, ...(await res.json()) };
}

/** Somebody with an address of their own, as if a proxy had said so. */
async function visitor(name, address, device) {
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
  ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', name, device })));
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

test('after three wrong passwords the right one does not help either, for a quarter of an hour', { timeout: 20000 }, async () => {
  const from = '10.6.6.6';
  const answers = [];
  for (const password of ['', { a: 1 }, `${PASSWORD}x`, PASSWORD]) answers.push(await order({ do: 'state' }, { password, from }));
  assert.deepEqual(answers.map((a) => [a.status, Object.keys(a).length]), [[401, 2], [401, 2], [429, 2], [429, 2]], 'nothing but the error');
  assert.match(answers[1].error, /1 cəhd/);
  assert.equal((await order({ do: 'state' })).status, 200, 'others are not concerned');
  assert.equal((await order({ do: 'state' }, { password: null, from: '10.6.6.7' })).status, 401);
  assert.equal((await order({ do: 'state' }, { from: '10.6.6.7' })).status, 200, 'the right one in time forgets the wrong ones');
  app.admin.wrong.get(from).until = Date.now() - 1;
  assert.equal((await order({ do: 'state' }, { from })).status, 200, 'over');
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

test('the owner decides how far a ban goes: one browser, or the whole address with it', { timeout: 20000 }, async () => {
  const phone = 'a'.repeat(24);
  const laptop = 'b'.repeat(24);
  const bad = await visitor('Pis', '10.0.2.1', phone);
  const twin = await visitor('Qonşu', '10.0.2.1', laptop);
  const { id } = await bad.wait('welcome');
  let state = await order({ do: 'ban', id, network: false, hours: 1 });
  assert.deepEqual(state.bans.map((b) => [b.address, b.name, b.minutes]), [[null, 'Pis', 60]]);
  assert.equal(await bad.closed, 4003);
  assert.equal(twin.ws.readyState, 1, 'the neighbour plays on');
  assert.equal(await (await visitor('Pis', '10.0.2.7', phone)).closed, 4003, 'also over another line');
  assert.ok(!JSON.stringify(state).includes(phone), 'what tells browsers apart is nobody else s business');

  const again = await visitor('Yenə', '10.0.2.1', 'c'.repeat(24)); // another browser
  state = await order({ do: 'ban', id: (await again.wait('welcome')).id, network: true, hours: 0 });
  assert.deepEqual(await Promise.all([again.closed, twin.closed]), [4003, 4003]);
  assert.deepEqual(state.bans.filter((b) => b.address).map((b) => [b.address, b.minutes]), [['10.0.2.1', 0]]);
  assert.equal(await (await visitor('Başqa', '10.0.2.1')).closed, 4003);
  for (const b of state.bans) await order({ do: 'unban', id: b.id });
  const free = await visitor('Pis', '10.0.2.1', phone);
  assert.equal(free.ws.readyState, 1);
  free.ws.close();
});

test('somebody who has already gone can still be banned', { timeout: 20000 }, async () => {
  app.hub.guard.goodbye({ id: 9001, name: 'Qaçan', address: '10.0.6.1', device: 'd'.repeat(24) });
  assert.equal((await order({ do: 'state' })).left[0].name, 'Qaçan');
  assert.equal((await order({ do: 'ban', id: 9001, network: true, hours: 24 })).bans.length, 2);
  assert.equal(await (await visitor('Qaçan', '10.0.6.1')).closed, 4003);
  app.hub.guard.data.bans = [];
});

test('a range is shut by hand; the proxy and half of the world cannot be', { timeout: 20000 }, async () => {
  const [inside, outside] = [await visitor('A', '10.7.7.7'), await visitor('B', '10.7.8.7')];
  for (const address of ['127.0.0.1', '127.0.0.0/16', '::1', '10.0.0.0/8', '0.0.0.0/0', '1.2.3', 'x', '1.2.3.4/33', '1.2.3.4/24/1', '2a01::/16', 5, null]) assert.equal((await order({ do: 'shut', address, hours: 1 })).status, 400, String(address));
  assert.equal((await order({ do: 'shut', address: '10.7.7.0/24', hours: 5 })).status, 400, 'not one of the choices');
  await order({ do: 'shut', address: '10.7.7.0/24', hours: 1 });
  assert.equal(await inside.closed, 4003);
  assert.equal(outside.ws.readyState, 1);
  await order({ do: 'shut', address: '2a01:4f8:1:2::5', hours: 1 });
  assert.equal(await (await visitor('C', '2a01:4f8:1:2:9::9')).closed, 4003, 'the same line');
  assert.equal((await visitor('D', '2a01:4f8:1:3::5')).ws.readyState, 1);
  app.hub.guard.data.bans = [];
  outside.ws.close();
});

test('put out for everybody from an address, if the owner wants it so', { timeout: 20000 }, async () => {
  const host = await visitor('Sahib', '10.0.7.1');
  host.send({ t: 'create' });
  const { code } = await host.wait('room');
  const [bad, friend] = [await visitor('Pis', '10.0.7.2'), await visitor('Dostu', '10.0.7.2')];
  for (const p of [bad, friend]) p.send({ t: 'join', code });
  await host.wait('room', (r) => r.players.length === 3);
  await order({ do: 'kick', id: (await bad.wait('welcome')).id, network: true });
  await Promise.all([bad.wait('out'), friend.wait('out')]);
  const third = await visitor('Yeni vərəq', '10.0.7.2');
  third.send({ t: 'join', code });
  await third.wait('err', (m) => /çıxarıblar/.test(m.m));
  for (const p of [host, bad, friend, third]) p.ws.close();
});

test('put out with all tabs of the browser, not only with the one that was clicked', { timeout: 20000 }, async () => {
  const [host, friend] = [await visitor('Sahib', '10.0.11.1'), await visitor('Dost', '10.0.11.2', 'h'.repeat(24))];
  host.send({ t: 'create' });
  const { code } = await host.wait('room');
  const tabs = [await visitor('Pis', '10.0.11.2', 'g'.repeat(24)), await visitor('Pis 2', '10.0.11.2', 'g'.repeat(24))];
  for (const p of [friend, ...tabs]) p.send({ t: 'join', code });
  await host.wait('room', (r) => r.players.length === 4);
  const state = await order({ do: 'kick', id: (await tabs[0].wait('welcome')).id, network: false });
  await Promise.all(tabs.map((p) => p.wait('out')));
  assert.deepEqual(state.rooms.find((r) => r.code === code).people.map((p) => p.name), ['Sahib', 'Dost']);
  for (const p of [host, friend, ...tabs]) p.ws.close();
});

test('nobody pushes others off the list of those who have gone', () => {
  const guard = new Guard();
  guard.goodbye({ id: 1, name: 'Pis', address: '1.1.1.1', device: 'a'.repeat(24) });
  for (let i = 2; i < 400; i++) guard.goodbye({ id: i, name: `Q${i}`, address: '2.2.2.2', device: null });
  assert.equal(guard.gone().length, 100);
  assert.ok(guard.gone().some((p) => p.id === 1));
  for (let i = 0; i < 5; i++) guard.goodbye({ id: 500 + i, name: 'Eyni', address: '3.3.3.3', device: 'b'.repeat(24) });
  assert.equal(guard.gone().filter((p) => p.name === 'Eyni').length, 1);
});

test('a ban that does not fit whole is not made at all', () => {
  const guard = new Guard();
  for (let i = 0; i < 999; i++) guard.ban('address', `9.9.${i >> 8}.${i & 255}`, 1);
  const both = [['device', 'a'.repeat(24)], ['address', '8.8.8.8']];
  assert.equal(guard.banAll(both, 1, 'Pis'), false);
  assert.deepEqual([guard.bans().length, guard.shuts('8.8.8.8', 'a'.repeat(24))], [999, false]);
  guard.unban(guard.bans()[0].id);
  assert.equal(guard.banAll(both, 1, 'Pis'), true);
  assert.deepEqual([guard.shuts('8.8.8.8'), guard.shuts(null, 'a'.repeat(24))], [true, true]);
  clearTimeout(guard.timer);
});

test('a name is taken away, and a forbidden word is no name for anybody', { timeout: 20000 }, async () => {
  const a = await visitor('Reklam.az', '10.0.8.1');
  const { id } = await a.wait('welcome');
  a.send({ t: 'create' });
  await a.wait('room');
  await order({ do: 'unname', id });
  await a.wait('room', (r) => r.players[0].name === `Qonaq ${id}`);
  a.send({ t: 'profile', name: 'Reklam.az', car: 3 });
  assert.equal((await a.wait('room', (r) => r.players[0].car === 3)).players[0].name, `Qonaq ${id}`);
  a.send({ t: 'profile', name: 'Kazino55', car: 2 });
  await a.wait('room', (r) => r.players[0].name === 'Kazino55');
  for (const word of ['', 'ab', '123', 5]) assert.equal((await order({ do: 'word', word })).status, 400, String(word));
  assert.deepEqual((await order({ do: 'word', word: 'kazino' })).words, ['kazino']);
  await a.wait('room', (r) => r.players[0].car === 2 && r.players[0].name === `Qonaq ${id}`);
  a.send({ t: 'opts', names: ['K a z i n o', 'Göylər'] });
  assert.deepEqual((await a.wait('room', (r) => r.opts.names[1])).opts.names, ['', 'Göylər']);
  assert.deepEqual((await order({ do: 'unword', word: 'kazino' })).words, []);
  a.ws.close();
});

test('no new races before an update, but what has begun goes on', { timeout: 20000 }, async () => {
  const [a, b] = [await visitor('A', '10.0.9.1'), await visitor('B', '10.0.9.2')];
  for (const p of [a, b]) p.send({ t: 'create' });
  const { code } = await a.wait('room');
  await b.wait('room');
  a.send({ t: 'start' });
  await a.wait('s');
  assert.equal((await order({ do: 'pause', on: true })).paused, true);
  b.send({ t: 'start' });
  assert.match((await b.wait('err')).m, /dayandırılıb/);
  b.send({ t: 'leave' });
  b.send({ t: 'daily' });
  b.send({ t: 'create' });
  b.send({ t: 'ping', c: 1 });
  await b.wait('pong');
  assert.equal(b.got.filter((m) => m.t === 'err').length, 3);
  assert.equal(app.hub.rooms.get(code).racing, true);
  await order({ do: 'pause', on: false });
  b.send({ t: 'daily' });
  await b.wait('race');
  for (const p of [a, b]) p.ws.close();
});

test('the owner sets the limits, within reason', { timeout: 20000 }, async () => {
  for (const [key, n] of [['perAddress', 0], ['perAddress', '5'], ['clients', 1e9], ['rooms', 1.5], ['nope', 5], ['constructor', 5]]) assert.equal((await order({ do: 'limit', key, n })).status, 400, `${key} ${n}`);
  await order({ do: 'limit', key: 'perAddress', n: 1 });
  const first = await visitor('Bir', '10.0.10.1');
  assert.notEqual(await (await visitor('İki', '10.0.10.1')).closed, 4003);
  assert.equal(first.ws.readyState, 1);
  await order({ do: 'limit', key: 'perAddress', n: 40 });
  first.ws.close();
});

test('decisions outlive a restart, and a file that was spoiled by hand does not stop the server', () => {
  const file = join(dir, 'guard-test.json');
  const guard = new Guard(file);
  guard.ban('address', '10.1.0.0/16', 0, 'A');
  guard.ban('device', 'e'.repeat(24), 1);
  guard.addWord('kazino');
  guard.setLimit('rooms', 7);
  guard.pause(true);
  guard.flush();
  const next = new Guard(file);
  assert.deepEqual([next.shuts('10.1.200.3'), next.shuts('10.2.0.1'), next.shuts('10.2.0.1', 'e'.repeat(24)), next.refuses('KAZİNO 777'), next.limit('rooms'), next.data.paused], [true, false, true, true, 7, true]);
  next.data.bans[1].until = Date.now() - 1;
  assert.equal(next.shuts(null, 'e'.repeat(24)), false, 'over');
  for (const g of [guard, next]) clearTimeout(g.timer);
  for (const data of [{ bans: 5, words: 'x', limits: [1], paused: 'yes' }, { bans: [null, {}, { kind: 'address', value: '0.0.0.0/0', until: 0 }, { kind: 'x', value: 'y', until: 0 }], words: [1, 'a'], limits: { rooms: -5, x: 1 } }]) {
    writeFileSync(file, JSON.stringify(data));
    const g = new Guard(file);
    assert.deepEqual([g.bans(), g.data.words, g.limit('rooms'), g.data.paused, g.shuts('8.8.8.8', 'f'.repeat(24))], [[], [], 60, false, false]);
    clearTimeout(g.timer);
  }
});

test('whoever is banned cannot hold sockets open by not answering', { timeout: 20000 }, async () => {
  app.hub.guard.ban('address', '10.0.5.1', 1);
  const mute = connect(app.port, 'localhost');
  mute.on('error', () => {}).resume();
  mute.write(`GET /ws HTTP/1.1\r\nHost: localhost:${app.port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${Buffer.alloc(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\nX-Forwarded-For: 10.0.5.1\r\n\r\n`);
  const began = performance.now();
  await new Promise((done) => mute.on('close', done));
  assert.ok(performance.now() - began < 5000);
  app.hub.guard.data.bans = [];
});

test('an address that stands for everybody behind the proxy cannot be banned', { timeout: 20000 }, async () => {
  const p = await connectTo(app.port, { name: 'Yerli' });
  const answer = await order({ do: 'ban', id: p.last.welcome.id, network: true, hours: 1 });
  assert.deepEqual([answer.status, app.hub.guard.bans().length], [400, 0]);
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
