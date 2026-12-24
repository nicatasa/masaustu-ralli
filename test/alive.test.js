import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PAW, RING, pawAt } from '../shared/alive.js';
import { botDrive, makeBrain } from '../shared/bots.js';
import { DT, GAS, addCar, createWorld, packWorld, stepWorld, touch, unpackWorld } from '../shared/sim.js';
import { TRACK_LIST, getTrack, makeRng, onRoad } from '../shared/tracks.js';
import { Daily } from '../server/daily.js';
import { Records } from '../server/records.js';
import { Room } from '../server/room.js';
import { Solo } from '../server/solo.js';
import { person } from './player.js';

const circuits = TRACK_LIST.filter((t) => !t.arena).map((t) => t.id);

/** Bots on a living table, without items: whoever spins was hit by the cat. */
function race({ trackId = 'desk', mode = 'race', laps = 9, seconds = 80, seed = 5 }, each = () => {}) {
  const rng = makeRng(seed);
  const world = createWorld({ trackId, mode, laps, items: false, alive: true, rng });
  const brains = Array.from({ length: 6 }, (_, i) => {
    addCar(world, i + 1, i, 6, 0.95, mode === 'ball' ? 1 + (i % 2) : 0).bot = true;
    return makeBrain(rng);
  });
  for (let i = 0; i < seconds * 60 && !world.over; i++) {
    world.cars.forEach((c, k) => botDrive(world, c, brains[k], DT));
    stepWorld(world);
    each(world);
    world.events.length = 0;
  }
  return world;
}

/** Every visit of the cat in a race, and how many cars it hit. */
function visits(opts) {
  const paws = [];
  let hits = 0;
  const world = race(opts, (w) => {
    const { paw } = w.alive;
    if (paw && paw !== paws.at(-1)) paws.push(Object.assign(paw, { ball: w.ball && { ...w.ball } }));
    hits += w.events.filter((e) => e.e === 'spin').length;
  });
  return { world, paws, hits };
}

/** One car that stands still, the cat strikes 20 units beside it. */
function struck(car = {}, atHit = {}) {
  const world = createWorld({ trackId: 'desk', alive: true });
  world.time = 1;
  world.alive.cat = world.alive.call = Infinity;
  const s = world.track.line[50];
  const c = Object.assign(addCar(world, 1, 0, 1), { x: s.x + 20, y: s.y, ...car });
  const paw = { at: world.tick, x: s.x, y: s.y, a: 0, side: 1 };
  world.alive.paw = paw;
  const seen = [];
  const step = () => {
    stepWorld(world);
    seen.push(...world.events.splice(0).map((e) => e.e));
  };
  while (world.tick < paw.at + PAW.warn - 1) step();
  const before = { moved: Math.hypot(c.x - s.x - 20, c.y - s.y), seen: [...seen] };
  Object.assign(c, atHit);
  while (world.alive.paw) step();
  return { c, before, seen, far: Math.hypot(c.x - s.x, c.y - s.y) };
}

test('beside the road of every circuit lies a phone, the arenas have none', () => {
  for (const { id, arena } of TRACK_LIST) {
    const { phone, line, half, objects, solids } = getTrack(id);
    if (arena) {
      assert.equal(phone, null, id);
      continue;
    }
    assert.ok(objects.includes(phone), id);
    const gap = Math.min(...line.map((s) => Math.hypot(s.x - phone.x, s.y - phone.y)));
    assert.ok(gap > half + phone.hh && gap < half + 90, `${id}: ${gap.toFixed(0)} from the middle of the road`);
    for (const d of [-31, 0, 31])
      for (const o of solids) if (o !== phone) assert.equal(touch(o, phone.x + phone.cos * d, phone.y + phone.sin * d, 31), null, `${id}: the phone lies on ${o.t}`);
  }
});

test('the cat strikes again and again, on the road ahead of somebody, where it can reach from beside the desk', () => {
  for (const [trackId, mode] of [['desk', 'race'], ['server', 'knock'], ['pizza', 'bomb']]) {
    const { world, paws, hits } = visits({ trackId, mode });
    const { track } = world;
    console.log(trackId, mode, 'visits', paws.length, 'hits', hits, 'seconds', world.time.toFixed(0));
    assert.ok(paws.length >= 4, `${trackId}: ${paws.length} visits`);
    assert.ok(hits >= 1, `${trackId}: nobody was hit`);
    for (const p of paws) {
      assert.ok(onRoad(track, p.x, p.y), `${trackId}: strikes beside the road`);
      assert.ok(Math.min(p.x, p.y, track.w - p.x, track.h - p.y) <= PAW.arm, `${trackId}: too far for its arm`);
    }
  }
});

test('a living table does not keep the bots from the finish', () => {
  for (const trackId of circuits) {
    const world = race({ trackId, laps: 2, seconds: 200 });
    const done = world.cars.filter((c) => c.fin).length;
    assert.ok(done >= 5, `${trackId}: only ${done} finished`);
  }
});

test('the paw warns first, then sends a car spinning and sweeps it away', () => {
  const { before, seen, far } = struck();
  assert.ok(PAW.warn >= 60, 'at least a second to get out of the way');
  assert.deepEqual([before.moved, before.seen], [0, []]);
  assert.equal(seen.filter((e) => e === 'paw').length, 1);
  assert.equal(seen.filter((e) => e === 'spin').length, 1);
  assert.ok(far > PAW.r + 100, `only ${far.toFixed(0)} away`);
});

test('a shield holds against the paw, and who flies over it feels nothing', () => {
  const shield = struck({ shield: 9 });
  assert.deepEqual([shield.seen.includes('block'), shield.seen.includes('spin')], [true, false]);
  const flying = struck({}, { z: 80, vz: 250 });
  assert.equal(flying.seen.includes('spin'), false);
  assert.ok(flying.far < 21);
});

test('the phone rings when somebody comes near and shakes the cars away from it', () => {
  const world = createWorld({ trackId: 'desk', alive: true, rng: makeRng(2) });
  const { phone, line } = world.track;
  const off = (s) => Math.hypot(s.x - phone.x, s.y - phone.y);
  const [near, ...rest] = [...line].sort((a, b) => off(a) - off(b));
  const far = rest.at(-1);
  const a = Object.assign(addCar(world, 1, 0, 2), { x: far.x, y: far.y, a: far.a });
  world.time = 1;
  world.alive.cat = Infinity;
  const wait = (seconds) => { for (let i = 0; i < seconds * 60 && !world.alive.ring; i++) stepWorld(world); };
  wait(60);
  assert.equal(world.alive.ring, 0, 'it rang for nobody');
  const b = Object.assign(addCar(world, 2, 1, 2), { x: near.x, y: near.y, a: near.a });
  wait(1);
  assert.ok(world.alive.ring > 0);
  world.events.length = 0;
  for (let i = 0; i < RING.time; i++) stepWorld(world);
  assert.equal(world.events.filter((e) => e.e === 'wave').length, RING.time / RING.every);
  assert.ok(off(b) > off(near) + 40, `pushed by ${(off(b) - off(near)).toFixed(0)}`);
  assert.ok(Math.hypot(a.x - far.x, a.y - far.y) < 1);
});

test('a browser sees the same cat and the same phone as the server and decides nothing itself', () => {
  const [server, browser] = [true, false].map((authority) => createWorld({ trackId: 'desk', alive: authority, authority }));
  browser.rng = () => assert.fail('a browser rolled dice');
  const { phone, line } = server.track;
  const by = line.reduce((m, s, i) => (Math.hypot(s.x - phone.x, s.y - phone.y) < Math.hypot(line[m].x - phone.x, line[m].y - phone.y) ? i : m), 0);
  const fill = (w) => {
    for (const [id, i] of [[1, 60], [2, by - 12]]) {
      const s = line[i];
      // a shield, because only the server lets cars spin
      Object.assign(addCar(w, id, id - 1, 2), { x: s.x, y: s.y, a: s.a, idx: i, vx: Math.cos(s.a) * 300, vy: Math.sin(s.a) * 300, keys: GAS, shield: 9 });
    }
    w.time = 1;
    return w;
  };
  const trial = fill(createWorld({ trackId: 'desk' })); // where will the first car be?
  while (trial.tick < PAW.warn) stepWorld(trial);
  [server, browser].forEach(fill);
  const [{ x, y }] = trial.cars;
  Object.assign(server.alive, { cat: Infinity, call: Infinity, ring: 1, paw: { at: 0, x: x + 30, y, a: 1.2, side: -1 } });
  for (let i = 0; i < 20; i++) stepWorld(server);
  unpackWorld(browser, JSON.parse(JSON.stringify(packWorld(server))));
  let pushed = 0;
  for (let i = 0; i < 160; i++) {
    for (const w of [server, browser]) stepWorld(w);
    const p = server.alive.paw && pawAt(server.alive.paw, server.tick);
    if (p?.on && Math.hypot(server.cars[0].x - p.x, server.cars[0].y - p.y) < PAW.r + 20) pushed++;
    server.cars.forEach((c, k) => assert.ok(Math.hypot(c.x - browser.cars[k].x, c.y - browser.cars[k].y) < 1, `car ${c.id} is somewhere else ${i} ticks later`));
  }
  assert.ok(pushed > 0, 'the paw touched nobody, so this shows nothing');
  assert.deepEqual([server.alive.paw, browser.alive.paw], [null, null]);
});

test('in football the cat goes for the ball', () => {
  const { paws } = visits({ trackId: 'pitch', mode: 'ball', seconds: 120 });
  assert.ok(paws.length >= 3, `${paws.length} visits`);
  for (const { x, y, ball } of paws) assert.ok(Math.hypot(ball.x + ball.vx - x, ball.y + ball.vy - y) < 450);

  const world = createWorld({ trackId: 'pitch', mode: 'ball', alive: true });
  addCar(world, 1, 0, 1, 1, 1);
  world.time = 1;
  world.alive.cat = Infinity;
  const { ball } = world;
  world.alive.paw = { at: 0, x: ball.x - 15, y: ball.y, a: Math.PI / 2, side: -1 };
  while (world.alive.paw) stepWorld(world);
  assert.ok(ball.x > 1000 && Math.hypot(ball.vx, ball.vy) > 200, `the ball lies at ${ball.x.toFixed(0)}`);
});

test('the room can switch it off, the race of the day is always without it', () => {
  const office = { records: new Records(), daily: new Daily() };
  const start = (room, opts) => {
    const p = person(1, 'Nigar');
    room.add(p);
    if (opts) room.setOpts(opts);
    room.start();
    return { p, alive: !!room.world.alive, sent: 'al' in p.got('race').snap };
  };
  const on = start(new Room('AAAA', office), { fill: 0 });
  assert.deepEqual([on.p.got('room').opts.alive, on.alive, on.sent], [true, true, true]);
  const off = start(new Room('BBBB', office), { fill: 0, alive: false });
  assert.deepEqual([off.p.got('room').opts.alive, off.alive, off.sent], [false, false, false]);
  const solo = start(new Solo('CCCC', office));
  assert.deepEqual([solo.alive, solo.sent], [false, false]);
});
