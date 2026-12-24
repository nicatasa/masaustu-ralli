import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchOver } from '../shared/ball.js';
import { BOT_PACE, botDrive, makeBrain } from '../shared/bots.js';
import { DT, GAS, ITEM, USE, addCar, createWorld, packWorld, standings, stepWorld, unpackWorld } from '../shared/sim.js';
import { getTrack, makeRng } from '../shared/tracks.js';

const pitch = getTrack('pitch');
const middle = pitch.h / 2;

/** A match that has begun, one car per entry of `teams`. */
function match(teams = [1, 2], rng = makeRng(3)) {
  const world = createWorld({ trackId: 'pitch', mode: 'ball', items: false, rng });
  teams.forEach((team, i) => addCar(world, i + 1, i, teams.length, 1, team));
  world.time = 1;
  const run = (seconds, each = () => {}) => {
    const seen = [];
    for (let i = 0; i < seconds * 60; i++) {
      stepWorld(world);
      seen.push(...world.events.splice(0));
      each();
    }
    return seen;
  };
  /** Car `id` hits the ball towards the right (1) or the left (-1) goal from close by. */
  const shoot = (id, side) => {
    const x = side > 0 ? pitch.w - 120 : 120;
    Object.assign(world.cars[id - 1], { x: x - side * 60, y: middle, a: side > 0 ? 0 : Math.PI, vx: side * 520, vy: 0 });
    Object.assign(world.ball, { x, y: middle, vx: 0, vy: 0 });
  };
  return { world, ball: world.ball, run, shoot };
}

test('the ball rolls out, bounces off everything and never leaves the pitch or the goals', () => {
  const rng = makeRng(12);
  const { world, ball, run } = match([]);
  for (let n = 0; n < 120; n++) {
    const a = rng() * 6.28;
    Object.assign(ball, { x: 200 + rng() * 1400, y: 200 + rng() * 700, vx: Math.cos(a) * 1200, vy: Math.sin(a) * 1200, rest: 0, score: [0, 0] });
    run(1.2, () => {
      const inGoal = ball.x < 0 || ball.x > pitch.w;
      assert.ok(ball.x > -pitch.goal.deep && ball.x < pitch.w + pitch.goal.deep && ball.y > 0 && ball.y < pitch.h, `out at ${ball.x | 0},${ball.y | 0}`);
      if (inGoal) assert.ok(Math.abs(ball.y - middle) < pitch.goal.half, `through the wall at ${ball.x | 0},${ball.y | 0}`);
    });
  }
  Object.assign(ball, { x: 900, y: 550, vx: 300, vy: 0, rest: 0 });
  run(3);
  assert.ok(Math.abs(ball.vx) < 90, `still ${ball.vx | 0}`);
  assert.equal(world.over, false);
});

test('a goal: the point, the scorer, then everybody waits on the own half', () => {
  const { world, ball, run, shoot } = match([1, 1, 2]);
  shoot(1, 1);
  const goals = run(1).filter((e) => e.e === 'goal');
  assert.deepEqual(goals, [{ e: 'goal', id: 1, team: 1, own: false }]);
  assert.deepEqual(ball.score, [1, 0]);
  assert.equal(world.cars[0].goals, 1);
  run(1.1);
  const places = () => world.cars.map((c) => [c.x, c.y]);
  const start = places();
  for (const c of world.cars) assert.ok(c.team === 1 ? c.x < pitch.w / 2 : c.x > pitch.w / 2);
  assert.deepEqual([ball.x, ball.y, ball.vx, ball.vy], [pitch.w / 2, middle, 0, 0]);
  for (const c of world.cars) c.keys = GAS;
  run(0.2);
  assert.deepEqual(places(), start, 'nobody starts early');
  run(1.2);
  assert.ok(world.cars.every((c, i) => Math.abs(c.x - start[i][0]) > 30), 'and then they go');
});

test('an own goal has no scorer, but a shot that only brushes a defender still belongs to the striker', () => {
  const own = match([1, 2]);
  own.shoot(2, 1);
  assert.deepEqual(own.run(1).filter((e) => e.e === 'goal'), [{ e: 'goal', id: 2, team: 1, own: true }]);
  assert.deepEqual(own.world.cars.map((c) => c.goals), [0, 0]);

  const brushed = match([1, 2]);
  brushed.shoot(1, 1);
  Object.assign(brushed.world.cars[1], { x: pitch.w - 40, y: middle - 34 });
  assert.deepEqual(brushed.run(1).filter((e) => e.e === 'goal').map((e) => [e.id, e.own]), [[1, false]]);
});

test('five goals end the match at once, and nobody is sent back to the start after it', () => {
  const { world, ball, run, shoot } = match([1, 2]);
  ball.score = [4, 1];
  shoot(1, 1);
  run(1);
  assert.equal(world.over, true);
  const { x } = world.cars[0];
  run(2);
  assert.ok(Math.abs(world.cars[0].x - x) < 120, 'still at the goal');
});

test('after three minutes the leader wins; a draw goes on until the golden goal or one more minute', () => {
  const ends = (score, seconds, golden = false) => {
    const m = match([1, 2]);
    m.ball.score = score;
    m.world.time = 179.5;
    m.run(seconds);
    if (golden) {
      m.shoot(2, -1);
      m.run(1);
    }
    assert.equal(matchOver(m.world), m.world.over);
    return m.world.over;
  };
  assert.equal(ends([2, 1], 1), true);
  assert.equal(ends([1, 1], 1), false);
  assert.equal(ends([1, 1], 1, true), true);
  assert.equal(ends([1, 1], 62), true);
});

test('own weapons leave the team alone', () => {
  const { world, run } = match([1, 1, 2]);
  const [a, mate, rival] = world.cars;
  const fire = (target, other) => {
    Object.assign(a, { x: 500, y: 300, a: 0, vx: 0, vy: 0, item: ITEM.band, keys: USE, was: 0 });
    Object.assign(target, { x: 680, y: 300, spin: 0, inv: 0 });
    Object.assign(other, { x: 680, y: 800 });
    run(0.5);
    return target.spin > 0;
  };
  assert.equal(fire(mate, rival), false);
  assert.equal(fire(rival, mate), true);
  Object.assign(a, { item: ITEM.deadline, was: 0 });
  run(0.1);
  assert.deepEqual([mate.slow > 0, rival.slow > 0], [false, true]);
});

test('the table: the winning side first, inside a side by goals', () => {
  const { world, ball } = match([1, 2, 1, 2]);
  ball.score = [1, 3];
  Object.assign(world.cars[3], { goals: 2 });
  assert.deepEqual(standings(world).map((c) => c.id), [4, 2, 1, 3]);
});

test('a snapshot restores the ball and the score', () => {
  const a = match([1, 2]);
  const b = createWorld({ trackId: 'pitch', mode: 'ball', authority: false });
  for (const [id, team] of [[1, 1], [2, 2]]) addCar(b, id, id - 1, 2, 1, team);
  a.shoot(1, 1);
  a.ball.score = [2, 1];
  a.run(0.2);
  unpackWorld(b, JSON.parse(JSON.stringify(packWorld(a.world))));
  for (let i = 0; i < 12; i++) {
    stepWorld(a.world);
    stepWorld(b);
  }
  assert.ok(Math.hypot(a.ball.x - b.ball.x, a.ball.y - b.ball.y) < 0.5);
  assert.deepEqual(b.ball.score.length, 2);
});

test('after a goal browsers go back to the own half in the same tick as the server', () => {
  const a = match([1, 2]);
  a.shoot(1, 1);
  a.run(1);
  const b = createWorld({ trackId: 'pitch', mode: 'ball', authority: false });
  for (const [id, team] of [[1, 1], [2, 2]]) addCar(b, id, id - 1, 2, 1, team);
  while (a.ball.rest > 0) {
    unpackWorld(b, JSON.parse(JSON.stringify(packWorld(a.world)))); // every tick could be the one a snapshot comes from
    stepWorld(a.world);
    stepWorld(b);
    assert.ok(Math.abs(a.ball.x - b.ball.x) < 5 && Math.abs(a.world.cars[0].x - b.cars[0].x) < 5, `${a.ball.rest} s before the kick-off`);
  }
});

test('bots play football: goals at both ends, few of them own goals', () => {
  const total = { goals: 0, own: 0, sides: [0, 0] };
  for (const seed of [1, 2, 3, 4]) {
    const rng = makeRng(seed);
    const { world } = match([1, 2, 1, 2, 1, 2], rng);
    const [lo, hi] = BOT_PACE.normal;
    const brains = world.cars.map((c) => { Object.assign(c, { bot: true, pace: lo + rng() * (hi - lo) }); return makeBrain(rng); });
    for (let i = 0; i < 250 * 60 && !world.over; i++) {
      world.cars.forEach((c, k) => botDrive(world, c, brains[k], DT));
      stepWorld(world);
      for (const e of world.events.splice(0)) if (e.e === 'goal') { total.goals++; total.own += e.own; total.sides[e.team - 1]++; }
    }
    assert.equal(world.over, true);
  }
  assert.ok(total.goals >= 8, `${total.goals} goals in four matches`);
  assert.ok(Math.min(...total.sides) >= 2);
  assert.ok(total.own <= total.goals * 0.35);
});
