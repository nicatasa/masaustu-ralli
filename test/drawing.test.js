import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Race } from '../public/js/session.js';
import { startServer } from '../server/index.js';
import { Room } from '../server/room.js';
import { BOT_PACE, botDrive, makeBrain } from '../shared/bots.js';
import { MAX_POINTS, invent, problem, tidy } from '../shared/drawing.js';
import { DT, addCar, createWorld, stepWorld, wrapAngle } from '../shared/sim.js';
import { SPACING, TRACK_LIST, getTrack, makeRng, sampleLoop } from '../shared/tracks.js';
import { connectTo, office, person, playRoom } from './player.js';

const circuits = TRACK_LIST.filter((t) => !t.arena).map((t) => t.id);
const copy = (v) => JSON.parse(JSON.stringify(v));

/** What people draw: a ring with bays, an eight, a line that does not close; the hand shakes and sometimes leaves the desk. */
function byHand(rng) {
  const kind = Math.floor(rng() * 3);
  const [a, b, p, q] = [rng() * 0.3, rng() * 0.25, rng() * 6, rng() * 6];
  const size = 0.6 + rng() * 0.6;
  const full = kind === 2 ? 4.5 + rng() * 5 : 6.28;
  return Array.from({ length: 150 }, (_, i) => {
    const t = (i / 150) * full;
    const r = size * (1 + a * Math.sin(2 * t + p) + b * Math.sin(3 * t + q)) * (kind === 2 ? 1 - t * 0.04 : 1);
    const [x, y] = kind === 1 ? [Math.sin(t), Math.sin(2 * t) * 0.9] : [Math.cos(t), Math.sin(t)];
    return [1700 + x * r * 1400 + (rng() - 0.5) * 40, 1100 + y * r * 900 + (rng() - 0.5) * 40];
  });
}

/** A hand that wanders around: small, tangled, over the edge of the desk, just as it comes. */
function scribble(rng) {
  const pts = [[400 + rng() * 2600, 300 + rng() * 1600]];
  let a = rng() * 6.28;
  let turn = 0;
  for (let i = 40 + Math.floor(rng() * 240); i > 0; i--) {
    turn = turn * 0.92 + (rng() - 0.5) * 0.3;
    a += turn;
    const [x, y] = pts.at(-1);
    pts.push([x + Math.cos(a) * 45, y + Math.sin(a) * 45]);
  }
  return pts;
}

/** The smallest radius of the middle of the road. */
const tightest = ({ line }) => Math.min(...line.map((s, i) => (SPACING * 2) / Math.abs(wrapAngle(line[(i + 1) % line.length].a - line[(i + line.length - 1) % line.length].a) || 1e-9)));

test('a shaky circle becomes a smooth road that starts where the drawing began and runs the same way', () => {
  const rng = makeRng(1);
  const hand = Array.from({ length: 160 }, (_, i) => [1700 + Math.cos(i / 26) * 1200 + (rng() - 0.5) * 60, 1100 + Math.sin(i / 26) * 750 + (rng() - 0.5) * 60]);
  const own = tidy(hand, 'tea');
  assert.equal(problem(own), null);
  const track = getTrack('own', own);
  assert.deepEqual([track.id, track.theme, track.edge], ['own', 'tea', getTrack('tea').edge]);
  const [start, , , next] = track.line;
  assert.ok(Math.hypot(start.x - 2900, start.y - 1100) < 100, `starts at ${start.x | 0},${start.y | 0}`);
  assert.ok(next.y > start.y, 'runs the other way');
  assert.ok(tightest(track) > 220, `a circle with a kink of ${tightest(track) | 0}`);
});

test('what people draw becomes a road that bots can drive; a wild scribble does too, or is refused with a reason', () => {
  const rng = makeRng(7);
  const refused = { byHand: 0, scribble: 0 };
  let raced = 0;
  for (let i = 0; i < 100; i++) {
    const draw = i % 2 ? scribble : byHand;
    const own = tidy(draw(rng), circuits[i % circuits.length]);
    const why = problem(own);
    if (why) {
      assert.match(why, /[a-zə]{3}/);
      refused[draw.name]++;
      continue;
    }
    const track = getTrack('own', own);
    const { line, half, w, h, boxes, pads, solids, phone } = track;
    assert.ok(own.p.length <= MAX_POINTS * 2);
    assert.ok(tightest(track) > half * 0.8, `drawing ${i} has a bend of ${tightest(track) | 0}`);
    for (const s of line) assert.ok(s.x > half + 40 && s.y > half + 40 && s.x < w - half - 40 && s.y < h - half - 40, `drawing ${i} leaves the desk`);
    for (const o of solids) if (o !== phone) assert.ok(line.every((s) => Math.hypot(s.x - o.x, s.y - o.y) > half), `drawing ${i}: ${o.t} stands on the road`);
    assert.ok(boxes.length >= 6 && pads.length >= 1, `drawing ${i} is empty`);
    if (raced >= 14) continue;
    raced++;
    const world = createWorld({ trackId: 'own', own, laps: 1, rng, items: false });
    const brains = Array.from({ length: 6 }, (_, k) => {
      addCar(world, k + 1, k, 6, BOT_PACE.normal[0] + rng() * 0.08).bot = true;
      return makeBrain(rng);
    });
    for (let t = 0; t < 120 * 60 && !world.over; t++) {
      world.cars.forEach((c, k) => botDrive(world, c, brains[k], DT));
      stepWorld(world);
      world.events.length = 0;
    }
    const done = world.cars.filter((c) => c.fin).length;
    assert.ok(done >= 5, `drawing ${i}: only ${done} of 6 reached the finish`);
  }
  console.log('refused', JSON.stringify(refused), 'raced', raced);
  assert.ok(refused.byHand <= 3, `${refused.byHand} of 50 refused: people would give up`);
  assert.equal(raced, 14);
});

test('a dot, a dash and nothing at all are refused', () => {
  for (const hand of [[], [[500, 500]], [[500, 500], [500, 500]], [[500, 500], [700, 520]], Array.from({ length: 50 }, (_, i) => [900 + Math.cos(i / 8) * 90, 900 + Math.sin(i / 8) * 90])])
    assert.match(problem(tidy(hand, 'desk')), /[a-zə]{3}/);
});

test('the dice always draw a track', () => {
  for (let i = 0; i < 60; i++) assert.equal(problem(invent(makeRng(i), circuits[i % circuits.length])), null, `dice ${i}`);
});

test('the server believes nothing that a browser would not send', () => {
  const good = invent(makeRng(3), 'desk');
  const { p } = good;
  const zigzag = Array.from({ length: 24 }, (_, i) => [40 + i * 12, i % 2 ? 40 : 90]).flat();
  const bad = [undefined, null, 5, 'x', [], {}, { p: 'x', th: 'desk' }, { p: [], th: 'desk' }, { p }, { p, th: 'moon' }, { p, th: 'pizza' }, { p, th: 'own' }, { p: p.slice(1), th: 'desk' },
    { p: p.map((v) => v + 0.5), th: 'desk' }, { p: p.map(String), th: 'desk' }, { p: Array(9).fill(p).flat(), th: 'desk' }, { p: [5000, ...p.slice(1)], th: 'desk' }, { p: [-3, ...p.slice(1)], th: 'desk' }, { p: [null, ...p.slice(1)], th: 'desk' }, { p: zigzag, th: 'desk' }];
  for (const own of bad) assert.equal(typeof problem(own), 'string', `accepted ${JSON.stringify(own)?.slice(0, 60)}`);
  assert.equal(problem(good), null);
});

test('a drawing may stay at one place for a while, the road has no holes there', () => {
  const { p } = invent(makeRng(3), 'desk');
  const points = Array.from({ length: p.length / 2 }, (_, i) => [p[i * 2] * 10, p[i * 2 + 1] * 10]);
  const [a] = points;
  for (const drawn of [[a, a, a, ...points, a], points.toSpliced(20, 0, ...Array(5).fill(points[20]))]) { // around the start and on the way
    const line = sampleLoop(drawn);
    assert.ok(line.length > 100);
    for (const s of line) assert.ok(Number.isFinite(s.x + s.y + s.a), JSON.stringify(s));
  }
  assert.equal(typeof problem({ p: Array(40).fill(p.slice(0, 2)).flat(), th: 'desk' }), 'string');
});

test('server and browser build the same track once, and old drawings are forgotten', () => {
  const own = invent(makeRng(4), 'server');
  const first = getTrack('own', own);
  assert.equal(getTrack('own', copy(own)), first);
  assert.notEqual(getTrack('own', { ...own, th: 'desk' }), first);
  for (let i = 0; i < 20; i++) getTrack('own', invent(makeRng(100 + i), 'desk'));
  const again = getTrack('own', own);
  assert.notEqual(again, first, 'every drawing stays in memory for ever');
  assert.deepEqual([again.line, again.objects, again.boxes], [first.line, first.objects, first.boxes]);
});


test('the host draws a track: everybody races on it, and it leaves no records', () => {
  const kept = office();
  const room = new Room('ABCD', kept);
  const [a, b] = [person(1, 'Nigar'), person(2, 'Rauf')];
  for (const p of [a, b]) room.add(p);
  const own = invent(makeRng(5), 'tea');
  room.setOpts({ own, fill: 0, laps: 2, items: false, alive: false });
  assert.deepEqual([b.got('room').opts.track, b.got('room').opts.own], ['own', own]);
  room.start();
  const m = b.got('race');
  assert.deepEqual([m.track, m.own], ['own', own]);
  assert.equal(new Race(m, 2, () => {}, () => ({ steer: 0, keys: 0 })).world.track, room.world.track);
  playRoom(room, [a, b]);
  const { rows, track } = b.got('results');
  assert.equal(track, 'own');
  assert.ok(rows[0].best > 0);
  assert.deepEqual(rows.map((r) => r.record), [0, 0]);
  assert.deepEqual(kept.records.data, {});
});

test('a drawn track goes with races and cups, not with an arena', () => {
  const room = new Room('ABCD', office());
  const p = person(1, 'Nigar');
  room.add(p);
  const now = () => [room.opts.mode, room.opts.track];
  room.setOpts({ track: 'own' });
  room.setOpts({ own: { p: [1, 2, 3], th: 'desk' } });
  assert.deepEqual([now(), room.opts.own], [['race', 'desk'], null]);
  const own = invent(makeRng(6), 'ny');
  room.setOpts({ mode: 'bomb' });
  room.setOpts({ own });
  assert.deepEqual(now(), ['race', 'own']);
  room.setOpts({ mode: 'bomb' });
  assert.deepEqual(now(), ['bomb', 'pizza']);
  room.setOpts({ mode: 'cup' });
  assert.deepEqual(now(), ['cup', 'own']);
  room.start();
  assert.deepEqual([p.got('race').track, p.got('race').own], ['own', own]);
  assert.equal(room.cup.tracks.filter((t) => t === 'own').length, 1);
  assert.equal(new Set(room.cup.tracks).size, 4);
  room.cup.done = 1; // the next race is on a circuit again
  room.begin(room.roster);
  assert.deepEqual([p.got('race').track, p.got('race').own], [room.cup.tracks[1], undefined]);
});

let app;
before(async () => (app = await startServer(0, null)));
after(() => {
  app.hub.close();
  app.server.close();
});

test('the longest drawing fits into one message', async () => {
  const host = await connectTo(app.port, { name: 'Nigar' });
  host.send({ t: 'create' });
  await host.wait('room');
  const rng = makeRng(11);
  let own = null;
  for (let i = 0; i < 80; i++) {
    const d = tidy(scribble(rng), 'server');
    if (!problem(d) && d.p.length > (own?.p.length ?? 0)) own = d;
  }
  host.send({ t: 'opts', own });
  assert.deepEqual((await host.wait('room', (r) => r.opts.track === 'own')).opts.own, own);
  assert.ok(JSON.stringify({ t: 'opts', own: { p: Array(MAX_POINTS).fill([340, 220]).flat(), th: 'server' } }).length <= 1024);
  host.ws.close();
});

test('a flood of drawings does not keep the server busy', async () => {
  const host = await connectTo(app.port, { name: 'Rauf' });
  host.send({ t: 'create' });
  await host.wait('room');
  const [a, b, c] = [20, 21, 22].map((i) => invent(makeRng(i), 'desk'));
  for (const own of [a, b]) host.send({ t: 'opts', own });
  host.send({ t: 'say', i: 1 });
  await host.wait('say', (m) => m.i === 1);
  assert.deepEqual(host.last.room.opts.own, a);
  await new Promise((done) => setTimeout(done, 600));
  host.send({ t: 'opts', own: c });
  await host.wait('room', (r) => String(r.opts.own.p) === String(c.p));
  host.ws.close();
});
