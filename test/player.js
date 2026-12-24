/** Not a test: people without a socket that drive like bots, a virtual clock for their room, and visitors of a real server. */
import { WebSocket } from 'ws';
import { Daily } from '../server/daily.js';
import { Records } from '../server/records.js';
import { Week } from '../server/week.js';
import { botDrive, makeBrain } from '../shared/bots.js';
import { DT } from '../shared/sim.js';
import { makeRng } from '../shared/tracks.js';

/** What the server keeps between races, here without files. */
export const office = () => ({ records: new Records(), daily: new Daily(), week: new Week() });

export function person(id, name = `P${id}`) {
  const inbox = [];
  const p = {
    id, name, car: 0, color: id, room: null, ws: {}, inbox,
    sendRaw: (text) => inbox.push(JSON.parse(text)),
    send: (m) => p.sendRaw(JSON.stringify(m)),
    got: (type) => inbox.findLast((m) => m.t === type),
  };
  return p;
}

/** A tiny player: keeps the last message of every type and lets a test wait for one. */
export function connectTo(port, hello = {}) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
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
      setTimeout(() => fail(new Error(`no ${t}`)), 20000).unref(); // a race on a busy computer runs slower than the clock
    }),
  };
  return new Promise((done) => ws.on('open', async () => {
    me.send({ t: 'hello', ...hello });
    await me.wait('welcome');
    done(me);
  }));
}

/** Plays until the race is over (or `until` says so), as fast as the computer can. */
export function playRoom(room, people, { seconds = 300, until = () => !room.racing, each = () => {} } = {}) {
  const rng = makeRng(5);
  const brains = new Map(people.map((p) => [p.id, makeBrain(rng)]));
  for (let i = 1; i <= seconds * 60 && !until(); i++) {
    for (const p of people) {
      const car = p.ws && room.world?.cars.find((c) => c.id === p.id);
      if (!car) continue;
      const c = { ...car };
      botDrive(room.world, c, brains.get(p.id), DT);
      room.input(p, i, Math.round(c.steer * 100), c.keys);
    }
    room.advance(DT);
    each(i);
  }
}
