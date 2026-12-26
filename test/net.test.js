import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { Net } from '../public/js/net.js';
import { startServer } from '../server/index.js';

let app;
before(async () => (app = await startServer(0, null)));
after(() => {
  app.hub.close();
  app.server.close();
});

/** The socket of a browser tab on a small fake page. heard: the types of all messages that reached the game. */
async function tab(t, name) {
  const store = new Map();
  Object.assign(globalThis, { WebSocket, location: { protocol: 'http:', host: `localhost:${app.port}` }, sessionStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } });
  t.mock.method(globalThis, 'setInterval', () => 0); // the ping would keep the process alive
  const heard = [];
  const waits = [];
  const hear = (type) => {
    heard.push(type);
    for (const w of waits.splice(0)) if (w.type === type) w.done();
      else waits.push(w);
  };
  const on = Object.fromEntries(['welcome', 'news', 'rooms', 'room', 'race', 'results'].map((type) => [type, () => hear(type)]));
  const net = new Net({ profile: () => ({ name }), onState: (ok) => hear(ok ? 'on' : 'off'), on });
  const next = (type) => new Promise((done) => waits.push({ type, done }));
  await next('welcome');
  const player = [...app.hub.players.values()].find((p) => p.name === name);
  t.after(() => {
    net.ws.onclose = null;
    net.ws.close();
  });
  return { net, heard, next, player };
}

test('a message that was still on the way does not bring back a room that somebody has left', { timeout: 5000 }, async (t) => {
  const { net, heard, next, player } = await tab(t, 'Aysel');
  net.send({ t: 'create' });
  await next('room');
  heard.length = 0;
  player.room.sync(); // at this moment something changes in the room
  net.leave();
  await next('rooms');
  assert.ok(!heard.includes('room'), String(heard));
  net.send({ t: 'create' });
  await next('room');
});

test('whoever leaves while the connection is lost does not find the room again', { timeout: 5000 }, async (t) => {
  const { net, heard, next, player } = await tab(t, 'Murad');
  net.send({ t: 'create' });
  await next('room');
  const { code } = player.room;
  player.ws.terminate();
  await next('off');
  heard.length = 0;
  net.leave();
  await next('rooms');
  assert.deepEqual([player.room, app.hub.rooms.has(code), heard.includes('room')], [null, false, false]);
});

test('a browser that was turned away does not knock again', { timeout: 5000 }, async (t) => {
  const { net, heard, player } = await tab(t, 'Bloklanan');
  const { ws } = net;
  const closed = new Promise((done) => ws.addEventListener('close', done));
  player.ws.close(4003);
  await closed;
  await new Promise((done) => setTimeout(done, 700)); // the first try would come after 400 ms
  assert.equal(net.ws, ws);
  assert.ok(!heard.includes('off'));
});
