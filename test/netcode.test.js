import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Race } from '../public/js/session.js';
import { Room } from '../server/room.js';
import { botDrive, makeBrain } from '../shared/bots.js';
import { DT, ITEM, USE } from '../shared/sim.js';
import { makeRng } from '../shared/tracks.js';
import { office } from './player.js';

/**
 * A real room and a real browser session joined by a simulated line, on a virtual clock.
 * delay(tick) = how long a message sent at that tick travels, in ticks. Order is kept, as in TCP.
 * away(tick) = is the game hidden behind the spreadsheet?
 */
function drive({ delay, seconds = 14, onTick = () => {}, opts = {}, crowd = 0, away = () => false }) {
  const room = new Room('TEST', office());
  const down = [];
  const up = [];
  let now = 0;
  const post = (line, data) => line.push({ at: Math.max(line.at(-1)?.at ?? 0, now + delay(now)), data });
  const player = { id: 1, name: 'Test', car: 0, color: 0, room: null, ws: {}, sendRaw: (text) => post(down, text), send: (m) => post(down, JSON.stringify(m)) };
  room.add(player);
  for (let id = 2; id < 2 + crowd; id++) room.add({ id, name: '', car: 0, color: id, ws: {}, sendRaw() {}, send() {} }); // they stand still
  room.setOpts({ fill: 0, items: false, alive: false, laps: 5, ...opts });
  const rng = makeRng(3);
  const brain = makeBrain(rng);
  const jumps = [];
  const fixes = [];
  const balls = [];
  let race = null;
  let before = null;
  let hidden = false;
  room.start();
  for (now = 1; now < seconds * 60; now++) {
    if (away(now) !== hidden) {
      hidden = !hidden;
      if (race) race.asleep = true;
      post(up, hidden);
    }
    while (up[0]?.at <= now) {
      const { data } = up.shift();
      if (typeof data === 'boolean') room.hide(player, data);
      else room.input(player, ...data);
    }
    room.advance(DT);
    while (down[0]?.at <= now) {
      const m = JSON.parse(down.shift().data);
      if (m.t === 'race') race = new Race(m, 1, (input) => post(up, input), () => { const c = { ...race.me }; botDrive(race.world, c, brain, DT); return { steer: c.steer, keys: c.keys }; });
      if (m.t === 's') race?.onSnap(m);
    }
    if (!race) continue;
    onTick(now, { race, room, player });
    race.frame(DT);
    const p = race.poses()[0];
    if (before && race.world.time > 0) {
      jumps.push(Math.hypot(p.x - before.x - p.vx * DT, p.y - before.y - p.vy * DT));
      fixes.push(race.fix);
      if (race.world.ball) balls.push(race.fixBall);
    }
    before = p;
  }
  return { room, race, player, jump: Math.max(...jumps), fix: Math.max(...fixes), balls };
}

const stall = (every, length) => (t) => 2 + (t % every < length ? length - (t % every) : 0);

test('steady line: prediction matches the server', () => {
  assert.ok(drive({ delay: () => 2 }).fix < 1);
});

test('the ball flies at once when I hit it, just as the server sees it', () => {
  const r = drive({ delay: () => 3, opts: { mode: 'ball' }, crowd: 1, seconds: 40 });
  assert.ok(r.room.world.ball.score[0] > 0, 'no goal in 40 s without a rival');
  // a goal moves everything back to the middle, that is no mistake of the prediction
  const wrong = r.balls.filter((d) => d > 12).length;
  assert.ok(wrong < r.balls.length * 0.01, `${wrong} of ${r.balls.length} frames corrected the ball by more than 12`);
});

test('the paw of the cat and the ringing phone push my car at once, just as the server sees it', () => {
  let hits = 0;
  let calls = 0;
  let spin = 0;
  let ring = 0;
  let ready = false;
  const r = drive({
    delay: () => 3,
    opts: { alive: true },
    seconds: 45,
    onTick(now, { room }) {
      const { alive, cars: [c] } = room.world;
      if (!ready) {
        room.world.rng = makeRng(15);
        ready = true;
      }
      Object.assign(alive, { cat: 0, call: 0 }); // no pauses
      if (c.spin > spin) hits++;
      if (alive.ring && !ring) calls++;
      spin = c.spin;
      ring = alive.ring;
    },
  });
  assert.ok(hits >= 3 && calls >= 1, `${hits} hits, ${calls} calls: this shows nothing`);
  assert.ok(r.fix < 20, `corrected by ${r.fix.toFixed(0)}`);
});

for (const [item, name] of [[ITEM.meet, 'an invitation stops my car'], [ITEM.swap, 'a reply to all takes my place away']])
  test(`${name} just as the server sees it`, () => {
    const at = 60 * 8;
    let hit = 0;
    let worst = 0;
    drive({
      delay: () => 3,
      crowd: 1,
      seconds: 13,
      onTick(now, { room, race }) {
        const me = room.world.cars.find((c) => c.id === 1); // the grid is in no fixed order
        if (now === at) {
          room.world.cars.find((c) => c !== me).item = item;
          room.players.get(2).tapped = USE;
        }
        if (me.meet > 0 || me.moved) hit++;
        if (now > at + 12) worst = Math.max(worst, race.fix); // until then: the car has driven on while the news was on its way
      },
    });
    assert.ok(hit > 110, 'nothing has happened');
    assert.ok(worst < 1, `corrected by ${worst}`);
  });

test('after the boss has gone the car reacts at once and prediction matches the server again', () => {
  const back = 60 * 9;
  const settled = back + 45; // while the first inputs are on their way the car rolls on, that is corrected softly
  let steps = 0;
  let first = 0;
  let worst = 0;
  const r = drive({
    delay: () => 3,
    seconds: 16,
    away: (now) => now >= 60 * 6 && now < back,
    onTick(now, { race, player }) {
      if (now > back + 12) first = Math.max(first, race.fix);
      if (now < settled) return;
      worst = Math.max(worst, race.fix);
      steps++;
      assert.ok(player.synced, `no input is played ${now - back} ticks after the return`);
    },
  });
  assert.ok(steps > 300 && !r.race.asleep);
  assert.ok(first < 44, `thrown ${first} units at the return, more than a car length`);
  assert.ok(worst < 1, `corrected by ${worst}`);
});

test('a 200 ms pause does not throw the own car around', () => {
  const r = drive({ delay: stall(180, 12) });
  assert.ok(r.fix < 25, `corrected by ${r.fix.toFixed(0)}`);
  assert.ok(r.jump < 6, `one frame jumped ${r.jump.toFixed(1)}`);
});

test('half a second pause stays below a car length', () => {
  const r = drive({ delay: stall(240, 30) });
  assert.ok(r.fix < 44, `corrected by ${r.fix.toFixed(0)}`);
});

test('when the line becomes slower for good, control settles again', () => {
  const r = drive({ delay: (t) => (t < 420 ? 1 : 9), onTick: (t, s) => { if (t > 600) s.race.fixes = [...(s.race.fixes ?? []), s.race.fix]; } });
  assert.ok(Math.max(...r.race.fixes) < 2, `still correcting by ${Math.max(...r.race.fixes).toFixed(1)}`);
  assert.ok(r.player.queue.length < 6);
});
