import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOT_PACE, botDrive, makeBrain } from '../shared/bots.js';
import { BRAKE, DRIFT, DT, GAS, ITEM, USE, addCar, createWorld, packWorld, standings, steerTowards, stepWorld, timeLeft, touch, unpackWorld } from '../shared/sim.js';
import { TRACK_LIST, getTrack, makeRng, onRoad } from '../shared/tracks.js';

const circuits = TRACK_LIST.filter((t) => !t.arena).map((t) => t.id);

function play({ trackId, mode, laps = 2, bots = 6, seconds = 240, level = 'normal' }) {
  const rng = makeRng(7);
  const world = createWorld({ trackId, mode, laps, rng });
  const [lo, hi] = BOT_PACE[level];
  const brains = [];
  for (let i = 0; i < bots; i++) {
    addCar(world, i + 1, i, bots, lo + rng() * (hi - lo)).bot = true;
    brains.push(makeBrain(rng));
  }
  const seen = {};
  for (let t = 0; t < seconds * 60 && !world.over; t++) {
    world.cars.forEach((c, i) => botDrive(world, c, brains[i], DT));
    stepWorld(world);
    for (const e of world.events) seen[e.e] = (seen[e.e] ?? 0) + 1;
    world.events.length = 0;
  }
  return { world, seen };
}

for (const id of circuits) {
  test(`${id}: props, boxes and start slots are placed sanely`, () => {
    const t = getTrack(id);
    for (const s of t.line) assert.ok(s.x > t.half && s.y > t.half && s.x < t.w - t.half && s.y < t.h - t.half, `road leaves the desk at ${s.x | 0},${s.y | 0}`);
    for (const b of t.boxes) assert.ok(onRoad(t, b.x, b.y));
    for (const o of t.solids.filter((o) => (o.r ?? o.hw) >= 30)) for (const s of t.line) assert.equal(touch(o, s.x, s.y, t.half - 4), null, `${o.t} stands on the road`);
  });

  test(`${id}: bots finish a race`, () => {
    const { world, seen } = play({ trackId: id, mode: 'race' });
    const done = world.cars.filter((c) => c.fin).length;
    const best = Math.min(...world.cars.map((c) => c.best || 999));
    console.log(id, 'length', Math.round(getTrack(id).line.length * 24), 'best lap', best.toFixed(1), 'finished', done, JSON.stringify(seen));
    assert.ok(done >= 5, `only ${done} finished`);
    assert.ok(best > 12 && best < 45);
  });
}

test('a race nobody drives still ends', () => {
  const w = createWorld({ trackId: 'desk', laps: 2 });
  addCar(w, 1, 0, 1);
  for (let i = 0; i < 200 * 60 && !w.over; i++) stepWorld(w);
  assert.equal(w.over, true);
});

test('knockout leaves exactly one car', () => {
  const { world } = play({ trackId: 'desk', mode: 'knock' });
  assert.equal(world.over, true);
  assert.equal(world.cars.filter((c) => !c.out).length, 1);
});

test('bomb mode ends with one survivor and the bomb changes hands', () => {
  const { world, seen } = play({ trackId: 'pizza', mode: 'bomb' });
  console.log('bomb', world.time.toFixed(0), JSON.stringify(seen));
  assert.equal(world.cars.filter((c) => !c.out).length, 1);
  assert.ok(seen.pass > 6);
});

test('a snapshot restores the same world, so prediction starts from the truth', () => {
  const a = createWorld({ trackId: 'desk' });
  const b = createWorld({ trackId: 'desk', authority: false });
  for (const w of [a, b]) for (let i = 1; i <= 3; i++) addCar(w, i, i, 3);
  for (const c of a.cars) Object.assign(c, { keys: GAS, steer: 0.1 });
  for (let i = 0; i < 300; i++) stepWorld(a);
  unpackWorld(b, JSON.parse(JSON.stringify(packWorld(a))));
  for (let i = 0; i < 10; i++) {
    stepWorld(a);
    stepWorld(b);
  }
  a.cars.forEach((c, i) => assert.ok(Math.hypot(c.x - b.cars[i].x, c.y - b.cars[i].y) < 0.5));
});

test('every car field reaches the browser, except the ones only the server uses', () => {
  const serverOnly = ['was', 'lost', 'lapDone', 'lapAt', 'moved', 'bot'];
  const [a, b] = [true, false].map((authority) => createWorld({ trackId: 'desk', authority }));
  const [sent, got] = [a, b].map((w) => addCar(w, 1, 0, 1));
  const fields = Object.keys(sent).filter((k) => k !== 'id' && !serverOnly.includes(k));
  fields.forEach((k, i) => (sent[k] = i + 1.25));
  unpackWorld(b, JSON.parse(JSON.stringify(packWorld(a))));
  assert.deepEqual(fields.filter((k) => got[k] !== sent[k]), [], 'missing from RAW, TWO or FOUR in sim.js: prediction would use an old value');
});

test('after the winner a browser can count down the seconds until the race is closed', () => {
  const [server, browser] = [true, false].map((authority) => createWorld({ trackId: 'desk', laps: 2, authority }));
  for (const w of [server, browser]) for (const id of [1, 2]) addCar(w, id, id - 1, 2);
  const left = () => { unpackWorld(browser, JSON.parse(JSON.stringify(packWorld(server)))); return timeLeft(browser); };
  server.time = 60;
  assert.equal(left(), Infinity);
  server.cars[0].total = server.track.line.length * 2;
  stepWorld(server);
  assert.ok(Math.abs(left() - 25) < 0.1, `${left()}`);
  while (!server.over) stepWorld(server);
  assert.ok(Math.abs(left()) < 0.1, `closed with ${left()} s left`);
});

test('ice: stopping takes longer and the car slides further out of a bend', () => {
  const [ice, dry] = ['ny', 'desk'].map((trackId) => {
    const w = createWorld({ trackId, items: false });
    const c = addCar(w, 1, 0, 1);
    w.time = 1;
    const s = w.track.line[4];
    const from = { x: s.x, y: s.y, a: s.a, vx: Math.cos(s.a) * 450, vy: Math.sin(s.a) * 450 };
    const go = (keys, steer, until) => {
      Object.assign(c, from, { st: 0, keys, steer, fall: 0 });
      let side = 0;
      for (let i = 0; i < 300 && !until(i); i++) {
        stepWorld(w);
        side = Math.max(side, Math.abs(-c.vx * Math.sin(c.a) + c.vy * Math.cos(c.a)));
      }
      return { way: Math.hypot(c.x - from.x, c.y - from.y), side };
    };
    return { stop: go(BRAKE, 0, () => Math.hypot(c.vx, c.vy) < 60).way, slide: go(GAS, 1, (i) => i > 20).side };
  });
  assert.ok(ice.stop > dry.stop * 1.25, `stops after ${ice.stop.toFixed(0)} on ice, ${dry.stop.toFixed(0)} on wood`);
  assert.ok(ice.slide > dry.slide * 1.3, `slides ${ice.slide.toFixed(0)} on ice, ${dry.slide.toFixed(0)} on wood`);
});

test('nobody moves before the countdown ends', () => {
  const w = createWorld({ trackId: 'desk' });
  const c = addCar(w, 1, 0, 1);
  const x = c.x;
  c.keys = GAS;
  while (w.time < -0.1) stepWorld(w);
  assert.equal(c.x, x);
  for (let i = 0; i < 60; i++) stepWorld(w);
  assert.ok(c.x > x + 20);
});

test('a shield takes the hit instead of the driver', () => {
  const w = createWorld({ trackId: 'desk', items: false });
  const [a, b] = [addCar(w, 1, 0, 2), addCar(w, 2, 1, 2)];
  w.time = 1;
  a.item = ITEM.band;
  a.keys = USE;
  Object.assign(b, { x: a.x + 120, y: a.y, shield: 5 });
  for (let i = 0; i < 30; i++) stepWorld(w);
  assert.equal(b.spin, 0);
  assert.equal(b.shield, 0);
  a.item = ITEM.band;
  a.was = 0;
  b.inv = 0;
  for (let i = 0; i < 30; i++) stepWorld(w);
  assert.ok(b.spin > 0);
});

test('standings: finished first, then distance', () => {
  const w = createWorld({ trackId: 'desk' });
  const [a, b, c] = [1, 2, 3].map((i) => addCar(w, i, i, 3));
  a.total = 50;
  b.total = 90;
  c.fin = 60;
  assert.deepEqual(standings(w).map((o) => o.id), [3, 2, 1]);
});

test('a car that is steered towards a heading gets there soon and does not swing around it, also in a drift', () => {
  for (const turn of [0.3, 1.5, 3, -2]) for (const keys of [GAS, GAS | DRIFT]) {
    const w = createWorld({ trackId: 'pitch', mode: 'ball', items: false });
    const c = addCar(w, 1, 0, 1);
    Object.assign(w, { time: 1 });
    Object.assign(c, { x: w.track.w / 2, y: w.track.h / 2, a: 0, vx: 300, vy: 0 });
    let past = 0;
    let off = 0;
    for (let i = 0; i < 90; i++) {
      Object.assign(c, { steer: steerTowards(c, turn), keys });
      Object.assign(c, { x: w.track.w / 2, y: w.track.h / 2 }); // no walls here
      stepWorld(w);
      off = Math.atan2(Math.sin(turn - c.a), Math.cos(turn - c.a));
      past = Math.max(past, -off * Math.sign(turn));
    }
    assert.ok(Math.abs(off) < 0.08 && past < 0.15, `${turn} ${keys}: ${off.toFixed(3)} left, ${past.toFixed(3)} too far`);
  }
});

test('somebody who points along the road, late and not exactly, gets around every circuit', () => {
  for (const id of circuits) {
    const rng = makeRng(3);
    const w = createWorld({ trackId: id, laps: 2, items: false, rng });
    const c = addCar(w, 1, 0, 1);
    const { line } = w.track;
    const seen = [];
    let away = 0;
    let ticks = 0;
    for (; ticks < 120 * 60 && !c.fin; ticks++) {
      const to = line[(c.idx + 14) % line.length];
      seen.push(Math.atan2(to.y - c.y, to.x - c.x));
      const seenThen = seen[Math.max(0, ticks - 12)]; // a fifth of a second for the eye and the thumb
      Object.assign(c, { steer: steerTowards(c, seenThen + Math.sin(ticks / 40) * 0.17), keys: GAS });
      stepWorld(w);
      if (!onRoad(w.track, c.x, c.y)) away++;
    }
    console.log(id, 'pointing', (ticks / 60).toFixed(1), 's, off the road', (away / ticks * 100).toFixed(0), '%');
    assert.ok(c.fin, id);
  }
});
