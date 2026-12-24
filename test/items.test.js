import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Race } from '../public/js/session.js';
import { Tally } from '../server/awards.js';
import { Room } from '../server/room.js';
import { kickOff } from '../shared/ball.js';
import { botDrive, makeBrain } from '../shared/bots.js';
import { DT, GAS, ITEM, RESET, USE, addCar, createWorld, packWorld, standings, stepWorld } from '../shared/sim.js';
import { makeRng } from '../shared/tracks.js';
import { office, person } from './player.js';

const speed = (c) => Math.hypot(c.vx, c.vy);

/** The place that many samples after the start line. */
function on(world, total) {
  const n = world.track.line.length;
  const idx = total % n;
  const { x, y, a } = world.track.line[idx];
  return { x, y, a, idx, total };
}

/** Cars that stand on the road one behind the other, the first one in front. */
function convoy(n, { teams = [], ...more } = {}) {
  const world = createWorld({ trackId: 'desk', items: false, ...more });
  for (let i = 0; i < n; i++) Object.assign(addCar(world, i + 1, i, n, 1, teams[i]), on(world, 10 + (n - i) * 6), { lapDone: 0 });
  return { world, ...hands(world) };
}

/** run: all cars with these keys. use: one car uses this item now, the others do nothing. */
function hands(world) {
  world.time = 1;
  const events = [];
  const step = () => {
    stepWorld(world);
    events.push(...world.events.splice(0));
  };
  const run = (seconds, keys = GAS) => {
    for (const c of world.cars) c.keys = keys;
    for (let i = 0; i < seconds * 60; i++) step();
  };
  const use = (c, item) => {
    Object.assign(c, { item, keys: USE, was: 0 });
    step();
    c.keys = 0;
  };
  return { events, run, use };
}

test('an invitation stops the next car ahead for two seconds, then it drives on', () => {
  const { world, events, run, use } = convoy(3);
  const [first, next, me] = world.cars;
  run(0.7);
  assert.ok(speed(next) > 250);
  use(me, ITEM.meet);
  assert.deepEqual(events.find((e) => e.e === 'meet'), { e: 'meet', id: next.id, by: me.id });
  assert.equal(first.meet, 0);
  me.out = 1; // or it would push the car that stands
  run(0.8);
  assert.ok(speed(next) < 10, `still at ${speed(next).toFixed(0)}`);
  run(1.1);
  assert.ok(speed(next) < 10);
  run(0.7);
  assert.ok(speed(next) > 150);
});

test('in a meeting there is no way out: no item, no reset key, no pad', () => {
  const { world, events, run, use } = convoy(2);
  const [guest, me] = world.cars;
  use(me, ITEM.meet);
  use(guest, ITEM.coffee);
  assert.deepEqual([guest.item, guest.boost], [ITEM.coffee, 0], 'the coffee is for later');
  run(DT, RESET);
  assert.ok(guest.meet > 1.9);
  const { x, y } = world.track.pads[0];
  Object.assign(guest, { x, y, vx: 0, vy: 0 });
  run(0.5);
  assert.deepEqual([guest.boost, events.filter((e) => e.e === 'pad')], [0, []]);
});

test('a goal ends every meeting', () => {
  const world = createWorld({ trackId: 'pitch', mode: 'ball', items: false });
  const c = addCar(world, 1, 0, 1, 1, 1);
  Object.assign(c, { meet: 1.5 });
  kickOff(world);
  assert.equal(c.meet, 0);
});

test('a reply to all exchanges the places', () => {
  const { world, events, use } = convoy(3);
  const [first, next, me] = world.cars;
  const where = (c) => ['x', 'y', 'a', 'idx', 'total'].map((k) => c[k]);
  const [front, back] = [where(next), where(me)];
  use(me, ITEM.swap);
  assert.deepEqual([where(me), where(next)], [front, back]);
  assert.deepEqual(standings(world), [first, me, next]);
  assert.deepEqual(events.find((e) => e.e === 'swap'), { e: 'swap', id: me.id, to: next.id, k: world.tick });
});

test('a folder keeps an invitation and a reply away', () => {
  for (const item of [ITEM.meet, ITEM.swap]) {
    const { world, events, use } = convoy(2);
    const [rival, me] = world.cars;
    const before = [rival.total, me.total];
    rival.shield = 5;
    use(me, item);
    assert.deepEqual([rival.shield, rival.meet, me.item], [0, 0, 0]);
    assert.deepEqual([rival.total, me.total], before);
    assert.deepEqual(events.find((e) => e.e === 'block'), { e: 'block', id: rival.id, by: me.id });
  }
});

test('nobody is taken twice in a moment, and nobody from the own team', () => {
  for (const item of [ITEM.meet, ITEM.swap]) {
    const { world, events, use } = convoy(7, { teams: [2, 2, 2, 2, 2, 1, 1] });
    const [first, blinking, spinning, falling, arrived, , me] = world.cars;
    Object.assign(blinking, { inv: 1 });
    Object.assign(spinning, { spin: 1 });
    Object.assign(falling, { fall: 0.5 });
    Object.assign(arrived, { fin: 0.9 });
    use(me, item);
    const e = events.find((x) => x.e === 'meet' || x.e === 'swap');
    assert.equal(item === ITEM.meet ? e.id : e.to, first.id);
  }
});

test('with nobody ahead the item stays in the hand until there is somebody', () => {
  for (const item of [ITEM.meet, ITEM.swap]) {
    const { world, events, use } = convoy(2);
    const [me, rival] = world.cars;
    use(me, item);
    assert.equal(me.item, item);
    assert.deepEqual(events, [{ e: 'none', id: me.id }]);
    Object.assign(rival, on(world, me.total + 6));
    use(me, item);
    assert.equal(me.item, 0);
  }
});

test('only a lap that was driven from line to line is a record', () => {
  for (const lap of [0, 1]) {
    const { world, use, run } = convoy(2, { laps: 5 });
    const [rival, me] = world.cars;
    const n = world.track.line.length;
    Object.assign(rival, on(world, lap * n + n / 2), { lapDone: lap });
    Object.assign(me, on(world, lap * n + n - 20), { total: lap * n - 20, lapDone: lap - 1 });
    use(me, ITEM.swap);
    assert.deepEqual([me.lapDone, me.best], [lap, 0], 'over the line, but not driven');
    for (const [next, whole] of [[lap + 1, false], [lap + 2, true]])
      for (const c of [me, rival]) {
        world.time += 30;
        Object.assign(c, on(world, next * n));
        run(DT, 0);
        assert.equal(c.lapDone, next);
        assert.equal(c.best > 0, whole, `${c === me ? 'thrown ahead' : 'thrown back'}, line ${next} after line ${lap}`);
      }
  }
});

test('in an arena there is no ahead: the nearest is invited, the farthest gets the reply', () => {
  const world = createWorld({ trackId: 'pizza', mode: 'bomb', items: false });
  for (let i = 0; i < 4; i++) addCar(world, i + 1, i, 4);
  const { events, use } = hands(world);
  [[600, 600], [1500, 400], [700, 700], [900, 600]].forEach(([x, y], i) => Object.assign(world.cars[i], { x, y }));
  const [me, farthest, nearest] = world.cars;
  use(me, ITEM.meet);
  assert.deepEqual(events.filter((e) => e.e === 'meet').map((e) => e.id), [nearest.id]);
  use(me, ITEM.swap);
  assert.deepEqual([me.x, me.y, farthest.x, farthest.y].map(Math.round), [1500, 400, 600, 600]);
});

test('football: both reach the rival who is closest to the ball', () => {
  for (const item of [ITEM.meet, ITEM.swap]) {
    const world = createWorld({ trackId: 'pitch', mode: 'ball', items: false });
    for (const [i, team] of [1, 1, 2, 2].entries()) addCar(world, i + 1, i, 4, 1, team);
    const { events, use } = hands(world);
    Object.assign(world.ball, { x: 900, y: 550, vx: 0, vy: 0, rest: 0 });
    [[300, 300], [840, 550], [360, 360], [1000, 620]].forEach(([x, y], i) => Object.assign(world.cars[i], { x, y }));
    use(world.cars[0], item);
    const e = events.find((x) => x.e === 'meet' || x.e === 'swap');
    assert.equal(item === ITEM.meet ? e.id : e.to, 4);
  }
});

test('the leader finds nothing that needs somebody ahead, the last one finds everything', () => {
  const world = createWorld({ trackId: 'desk', rng: makeRng(4) });
  for (let i = 0; i < 6; i++) addCar(world, i + 1, i, 6);
  world.time = 1;
  const [box] = world.track.boxes;
  const found = (total) => {
    const kinds = new Set();
    for (let i = 0; i < 300; i++) {
      world.cars.forEach((c, k) => Object.assign(c, on(world, 20 + k), { total: 500 + k }));
      Object.assign(world.cars[0], { x: box.x, y: box.y, item: 0, total });
      world.boxes[0] = 0;
      stepWorld(world);
      world.events.length = 0;
      kinds.add(world.cars[0].item);
    }
    return kinds;
  };
  const [first, last] = [found(900), found(100)];
  assert.ok(first.size > 2 && !first.has(0));
  assert.deepEqual([first.has(ITEM.meet), first.has(ITEM.swap)], [false, false]);
  assert.deepEqual([last.has(ITEM.meet), last.has(ITEM.swap)], [true, true]);
});

test('a bot waits for the end of its meeting and does not back up afterwards', () => {
  const { world } = convoy(1);
  const [c] = world.cars;
  const brain = makeBrain(makeRng(3));
  Object.assign(c, { bot: true, meet: 2, inv: 2.6 });
  let slowest = 0;
  for (let i = 0; i < 60 * 3.2; i++) {
    botDrive(world, c, brain, DT);
    stepWorld(world);
    slowest = Math.min(slowest, c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a));
  }
  assert.ok(slowest > -5, `backwards with ${-slowest.toFixed(0)}`);
  assert.ok(speed(c) > 200);
});

test('a bot in the lead keeps its invitation and uses it when somebody has passed', () => {
  const { world } = convoy(2);
  const [c, rival] = world.cars;
  const brain = makeBrain(makeRng(3));
  c.item = ITEM.meet;
  const go = (seconds) => {
    for (let i = 0; i < seconds * 60 && c.item; i++) {
      botDrive(world, c, brain, DT);
      stepWorld(world);
    }
  };
  go(8);
  assert.equal(c.item, ITEM.meet);
  rival.total = c.total + 500;
  go(3);
  assert.equal(c.item, 0);
  assert.ok(rival.meet > 0);
});

test('whoever is invited again and again gets a title', () => {
  const world = createWorld({ trackId: 'desk' });
  for (let i = 0; i < 3; i++) addCar(world, i + 1, i, 3);
  const tally = new Tally(world);
  world.events.push({ e: 'meet', id: 2, by: 1 }, { e: 'meet', id: 2, by: 3 });
  tally.see();
  assert.deepEqual(tally.awards().filter((a) => a.k === 'meet'), [{ k: 'meet', id: 2, n: 2 }]);
});

test('after a reply to all both cars are shown at their new places at once, they do not slide there', () => {
  const room = new Room('TEST', office());
  const people = [person(1), person(2)];
  for (const p of people) room.add(p);
  room.setOpts({ fill: 0, items: false, alive: false });
  room.start();
  const { world } = room;
  const race = new Race(people[0].got('race'), 1, () => {}, () => ({ steer: 0, keys: 0 }));
  const { use } = hands(world);
  const [me, rival] = standings(world).reverse();
  const old = JSON.parse(JSON.stringify(packWorld(world)));
  const show = (snap) => {
    race.onSnap({ ...snap, a: 0 });
    race.frame(DT);
  };
  show(old);
  use(me, ITEM.swap);
  race.jump([me.id, rival.id], world.tick);
  show({ ...old, k: old.k + 0.5 }); // a message from before the exchange must not use up the mark
  show(JSON.parse(JSON.stringify(packWorld(world))));
  const poses = race.poses();
  for (const c of [me, rival]) {
    const p = poses.find((x) => x.id === c.id);
    assert.ok(Math.hypot(p.x - c.x, p.y - c.y) < 2, `${Math.hypot(p.x - c.x, p.y - c.y).toFixed(0)} away from the new place`);
  }
});
