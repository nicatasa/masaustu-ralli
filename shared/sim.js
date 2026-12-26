/**
 * The game rules. The server runs this with authority; browsers run the same step to predict,
 * so steering feels instant and corrections stay invisible.
 */
import { newAlive, packAlive, stepAlive, unpackAlive, wake } from './alive.js';
import { frozen, kickOff, matchOver, newBall, stepBall } from './ball.js';
import { CAR_R, clamp, touch } from './shapes.js';
import { getTrack, onRoad, startSlot } from './tracks.js';

export { touch };

export const TICK = 60;
export const DT = 1 / TICK;
export const COUNTDOWN = 4.2;

export const GAS = 1;
export const BRAKE = 2;
export const DRIFT = 4;
export const USE = 8;
export const RESET = 16;

export const ITEM = { none: 0, coffee: 1, spill: 2, band: 3, shield: 4, deadline: 5, meet: 6, swap: 7 };

const MAX_ROAD = 520;
const MAX_DESK = 310;
const MAX_BOOST = 780;
const REVERSE = 170;
const GRAVITY = 640;
const WINDOW = 24; // how many samples a car may move along the line per look-up
const BOX_BACK = 4;
const FIRST_KNOCK = 25;
const KNOCK_EVERY = 13;
const FUSE = 20;
const AFTER_WINNER = 25;
const MAX_LAP = 90; // seconds per lap before a race nobody finishes is closed
const AFTER_PEOPLE = 4;
const BOMB_REST = 2;
const MEETING = 2;

export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Same team: own weapons do nothing to them. */
export const ally = (a, b) => a.team > 0 && a.team === b.team;

export function createWorld({ trackId, own, mode = 'race', laps = 3, items = true, alive = false, rng = Math.random, authority = true }) {
  const track = getTrack(trackId, own);
  return {
    track, mode, laps, items, rng, authority,
    tick: 0, time: -COUNTDOWN, cars: [], ents: [], boxes: track.boxes.map(() => 0),
    nextEnt: 1, events: [], over: false, idle: 0,
    knock: FIRST_KNOCK, bomb: { id: 0, fuse: 0, rest: 1, cool: 0 },
    ball: mode === 'ball' ? newBall(track) : null,
    alive: alive ? newAlive(rng) : null, // the cat and the phone
  };
}

/** team: 1 or 2, 0 when everybody drives alone. */
export function addCar(world, id, slot, total, pace = 1, team = 0) {
  const s = startSlot(world.track, slot, total);
  const n = world.track.line.length || 1;
  const car = {
    id, x: s.x, y: s.y, z: 0, vx: 0, vy: 0, vz: 0, a: s.a, st: 0,
    steer: 0, keys: 0, was: 0,
    drift: 0, charge: 0, boost: 0, spin: 0, slow: 0, meet: 0, shield: 0, inv: 0, fall: 0,
    item: 0, idx: s.idx, total: s.idx - n, lost: 0, pace,
    fin: 0, out: 0, lapDone: -1, lapAt: 0, moved: 0, best: 0, bot: false, team, goals: 0,
  };
  world.cars.push(car);
  if (world.ball) kickOff(world);
  return car;
}

const emit = (world, e) => world.events.push(e);

export function respawn(world, c) {
  const { track } = world;
  const s = track.arena ? { x: track.w / 2, y: 190, a: Math.PI / 2 } : track.line[c.idx];
  Object.assign(c, { x: s.x, y: s.y, z: 30, vx: 0, vy: 0, vz: 0, a: s.a, st: 0, drift: 0, charge: 0, boost: 0, spin: 0, meet: 0, fall: 0, lost: 0, inv: 1.5 });
}

const inZone = (z, x, y) => {
  const dx = x - z.x;
  const dy = y - z.y;
  const u = dx * z.cos + dy * z.sin;
  const v = -dx * z.sin + dy * z.cos;
  return Math.abs(u) <= z.hl && Math.abs(v) <= z.hw ? (u + z.hl) / (2 * z.hl) : -1;
};

function drive(world, c, dt) {
  const { track } = world;
  const cos = Math.cos(c.a);
  const sin = Math.sin(c.a);
  let vf = c.vx * cos + c.vy * sin;
  let vl = -c.vx * sin + c.vy * cos;
  const live = world.time >= 0 && c.spin <= 0 && c.meet <= 0 && !frozen(world);
  const steer = live ? c.steer : 0;
  const gas = live && c.keys & GAS;
  const brake = live && c.keys & BRAKE;
  const ground = c.z <= 0.01;
  c.st += (steer - c.st) * Math.min(1, dt * 14);

  if (ground) {
    const road = onRoad(track, c.x, c.y);
    const slick = track.slicks.some((s) => (s.x - c.x) ** 2 + (s.y - c.y) ** 2 < s.r * s.r);
    const hold = road ? track.grip : 1; // an icy road holds less than the table cloth beside it
    let max = (road ? MAX_ROAD : MAX_DESK) * c.pace;
    if (world.bomb.id === c.id) max *= 1.07;
    if (c.slow > 0) max *= 0.55;
    if (c.boost > 0) max = MAX_BOOST;

    if (gas || c.boost > 0) vf += (vf > max ? 900 : c.boost > 0 ? 1500 : 640) * (1 - vf / max) * dt;
    else if (!brake) vf -= vf * 0.9 * dt;
    if (vf > max && !road && c.boost <= 0) vf -= (vf - max) * 3 * dt;
    if (brake) vf = vf > 0 ? vf - 950 * (0.4 + 0.6 * hold) * dt : Math.max(-REVERSE, vf - 420 * dt);

    const wantDrift = live && c.keys & DRIFT && vf > 200;
    if (!c.drift && wantDrift && Math.abs(steer) > 0.3) c.drift = Math.sign(steer);
    if (c.drift && !wantDrift) {
      if (c.charge > 1.5) c.boost = Math.max(c.boost, 0.95);
      else if (c.charge > 0.65) c.boost = Math.max(c.boost, 0.5);
      if (c.charge > 0.65) emit(world, { e: 'turbo', id: c.id });
      c.drift = 0;
      c.charge = 0;
    }
    const agility = Math.min(1, Math.abs(vf) / 150) * (1 - 0.22 * Math.min(1, Math.abs(vf) / MAX_ROAD));
    let turn = c.st * 3.5 * agility * Math.sign(vf || 1);
    let grip = slick ? 1.1 : road ? 9 * hold : 5.5;
    if (c.drift) {
      turn = (c.drift * 1.7 + c.st * 2.1) * agility;
      grip = slick ? 1 : 3.4 * (0.5 + 0.5 * hold);
      c.charge = Math.min(2, c.charge + dt * (c.st * c.drift > 0.2 ? 1.1 : 0.6));
    }
    if (c.spin <= 0) c.a += turn * dt;
    const kept = vl * Math.exp(-grip * dt);
    if (vf > 0) vf += Math.abs(vl - kept) * 0.3; // the slide gives part of its speed back
    vl = kept;
    if (c.spin > 0) {
      vf *= Math.exp(-2.6 * dt);
      vl *= Math.exp(-2.6 * dt);
    }

    if (c.meet > 0) {
      vf *= Math.exp(-7 * dt);
      vl *= Math.exp(-7 * dt);
    } else for (const p of track.pads)
      if (inZone(p, c.x, c.y) >= 0) {
        if (c.boost < 0.4) emit(world, { e: 'pad', id: c.id });
        c.boost = Math.max(c.boost, 0.6);
      }
  }
  if (c.spin > 0) c.a += 13 * dt * Math.min(1, c.spin * 2);
  // velocity follows the old heading, the nose has already turned: that is what makes it slide
  c.vx = cos * vf - sin * vl;
  c.vy = sin * vf + cos * vl;
}

/** The steering that turns a car towards this heading and holds it there. It undoes what `drive` does with the steering. */
export function steerTowards(c, heading) {
  const turn = wrapAngle(heading - c.a) * 12; // full steering from about 17 degrees on; more gains nothing
  const steer = c.drift ? (turn - c.drift * 1.7) / 2.1 : turn / 3.5;
  const back = c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a) < 0;
  return Math.max(-1, Math.min(1, back ? -steer : steer));
}

function fly(world, c, dt) {
  let onRamp = false;
  for (const r of world.track.ramps) {
    const u = inZone(r, c.x, c.y);
    const along = c.vx * r.cos + c.vy * r.sin;
    if (u >= 0 && along > 120 && c.z <= u * 26 + 4) {
      c.z = u * 26;
      c.vz = Math.min(250, along * 0.4);
      onRamp = true;
    }
  }
  if (onRamp || (c.z <= 0 && c.vz <= 0)) return;
  c.vz -= GRAVITY * dt;
  c.z += c.vz * dt;
  if (c.z <= 0) {
    if (c.vz < -120) emit(world, { e: 'land', id: c.id });
    c.z = 0;
    c.vz = 0;
  }
}

function bounce(world, c, nx, ny, depth) {
  c.x += nx * depth;
  c.y += ny * depth;
  const vn = c.vx * nx + c.vy * ny;
  if (vn >= 0) return;
  c.vx -= 1.4 * vn * nx;
  c.vy -= 1.4 * vn * ny;
  if (vn < -150) emit(world, { e: 'hit', id: c.id, p: Math.min(1, -vn / 500) });
}

function collide(world, c) {
  const { track } = world;
  for (const o of track.solids) {
    if (c.z > o.h) continue;
    const t = touch(o, c.x, c.y, CAR_R);
    if (t) bounce(world, c, t.nx, t.ny, t.depth);
  }
  if (track.edge === 'wall') {
    const m = CAR_R + 6;
    if (c.x < m) bounce(world, c, 1, 0, m - c.x);
    if (c.x > track.w - m) bounce(world, c, -1, 0, c.x - track.w + m);
    if (c.y < m) bounce(world, c, 0, 1, m - c.y);
    if (c.y > track.h - m) bounce(world, c, 0, -1, c.y - track.h + m);
  } else if (c.x < -4 || c.y < -4 || c.x > track.w + 4 || c.y > track.h + 4) {
    c.fall = 1.1;
    emit(world, { e: 'fall', id: c.id });
  }
}

function bumpCars(world) {
  const { cars, bomb } = world;
  for (let i = 0; i < cars.length; i++)
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      if (a.out || b.out || a.fall > 0 || b.fall > 0 || Math.abs(a.z - b.z) > 14) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 4 * CAR_R * CAR_R) continue;
      const d = Math.sqrt(d2) || 0.01;
      const nx = dx / d;
      const ny = dy / d;
      const push = (2 * CAR_R - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const k = rel * 0.75;
        a.vx += k * nx;
        a.vy += k * ny;
        b.vx -= k * nx;
        b.vy -= k * ny;
        if (rel < -130) emit(world, { e: 'bump', id: a.id, id2: b.id, p: Math.min(1, -rel / 500) });
      }
      if (world.authority && bomb.id && bomb.cool <= 0 && (bomb.id === a.id || bomb.id === b.id) && !ally(a, b)) {
        bomb.id = bomb.id === a.id ? b.id : a.id;
        bomb.cool = 0.8;
        emit(world, { e: 'pass', id: bomb.id });
      }
    }
}

/** Follow the centreline; big shortcuts do not count because only nearby samples are searched. */
function progress(world, c, dt) {
  const { line, half } = world.track;
  const n = line.length;
  if (!n) return;
  let best = Infinity;
  let step = 0;
  for (let k = -WINDOW; k <= WINDOW; k++) {
    const s = line[(c.idx + k + n) % n];
    const d = (s.x - c.x) ** 2 + (s.y - c.y) ** 2;
    if (d < best) {
      best = d;
      step = k;
    }
  }
  const dist = Math.sqrt(best);
  if (dist < half + 130) {
    c.idx = (c.idx + step + n) % n;
    c.total += step;
  }
  c.lost = dist > half + 90 ? c.lost + dt : 0;
  if (c.lost > 2.5) respawn(world, c);
}

export const standings = (world) =>
  [...world.cars].sort((a, b) => {
    if (world.mode === 'race') {
      if (a.fin && b.fin) return a.fin - b.fin;
      if (a.fin || b.fin) return a.fin ? -1 : 1;
      return b.total - a.total;
    }
    if (world.ball) {
      const [s1, s2] = world.ball.score;
      return (s2 - s1) * (a.team === 1 ? 1 : -1) * (a.team === b.team ? 0 : 1) || a.team - b.team || b.goals - a.goals;
    }
    if (a.out && b.out) return b.out - a.out;
    if (a.out || b.out) return a.out ? 1 : -1;
    return world.mode === 'knock' ? b.total - a.total : 0;
  });

/** Who is behind finds the stronger things; for the leader nothing that needs somebody ahead. */
function bagOf(world, c) {
  if (world.track.arena) return [1, 1, 2, 3, 3, 5, 6, 7];
  const alive = standings(world).filter((x) => !x.out);
  const rank = alive.indexOf(c) / Math.max(1, alive.length - 1);
  return rank < 0.25 ? [2, 2, 4, 4, 3, 1] : rank < 0.7 ? [1, 1, 2, 3, 3, 4, 6] : [1, 1, 1, 3, 3, 5, 6, 7];
}

const rollItem = (world, c) => {
  const bag = bagOf(world, c);
  return bag[Math.floor(world.rng() * bag.length)];
};

/** The folder takes one attack. */
function blocked(world, c, by) {
  if (c.shield <= 0) return false;
  c.shield = 0;
  c.inv = 0.6;
  emit(world, { e: 'block', id: c.id, by });
  return true;
}

function hurt(world, c, by) {
  if (c.inv > 0 || c.fall > 0 || c.spin > 0) return false;
  if (blocked(world, c, by)) return true;
  c.spin = 1;
  c.inv = 2;
  c.drift = 0;
  c.charge = 0;
  c.boost = 0;
  emit(world, { e: 'spin', id: c.id, by });
  return true;
}

/** Whom an invitation or a reply reaches: the next one ahead who has not just been hit. An arena has no ahead. */
function rival(world, c, item) {
  const free = (o) => o !== c && !o.out && !o.fin && !ally(o, c) && o.inv <= 0 && o.spin <= 0 && o.fall <= 0;
  if (!world.track.arena) {
    const order = standings(world);
    return order.slice(0, order.indexOf(c)).findLast(free);
  }
  const from = world.ball ?? c;
  const way = (o) => (o.x - from.x) ** 2 + (o.y - from.y) ** 2;
  return world.cars.filter(free).sort((a, b) => way(a) - way(b)).at(item === ITEM.swap && !world.ball ? -1 : 0);
}

/** Two cars exchange everything that belongs to their place. For both the next record can only be a whole lap again. */
function trade(world, c, o) {
  for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'a', 'idx', 'total']) [c[k], o[k]] = [o[k], c[k]];
  for (const one of [c, o]) Object.assign(one, { drift: 0, charge: 0, lost: 0, moved: world.tick });
  emit(world, { e: 'swap', id: c.id, to: o.id, k: world.tick });
}

function useItem(world, c) {
  const other = c.item === ITEM.meet || c.item === ITEM.swap ? rival(world, c, c.item) : c;
  if (!other) return void emit(world, { e: 'none', id: c.id }); // and keep it
  const cos = Math.cos(c.a);
  const sin = Math.sin(c.a);
  const base = { id: world.nextEnt, own: c.id, age: 0 };
  const item = c.item;
  c.item = 0;
  if (item === ITEM.coffee) c.boost = 1.35;
  else if (item === ITEM.shield) c.shield = 9;
  else if (item === ITEM.spill) {
    world.nextEnt++;
    world.ents.push({ ...base, k: 'spill', x: c.x - cos * 48, y: c.y - sin * 48, vx: 0, vy: 0 });
  } else if (item === ITEM.band) {
    world.nextEnt++;
    world.ents.push({ ...base, k: 'band', x: c.x + cos * 34, y: c.y + sin * 34, vx: cos * 880, vy: sin * 880 });
  } else if (item === ITEM.deadline) {
    const rank = standings(world);
    const me = rank.indexOf(c);
    rank.forEach((o, i) => {
      if (o === c || o.out || o.fin || ally(o, c) || (!world.track.arena && i > me)) return;
      if (!blocked(world, o, c.id)) o.slow = 2.6;
    });
  } else if ((item === ITEM.meet || item === ITEM.swap) && !blocked(world, other, c.id)) {
    if (item === ITEM.swap) trade(world, c, other);
    else {
      Object.assign(other, { meet: MEETING, inv: MEETING + 0.6, drift: 0, charge: 0, boost: 0 });
      emit(world, { e: 'meet', id: other.id, by: c.id });
    }
  }
  emit(world, { e: 'use', id: c.id, i: item });
}

function stepEnts(world, dt) {
  const gone = new Set();
  for (const e of world.ents) {
    e.age += dt;
    const owner = world.cars.find((c) => c.id === e.own);
    const safe = (c) => (e.own === c.id ? e.age < 0.7 : !!owner && ally(c, owner));
    if (e.k === 'band') {
      const target = nearestAhead(world, e, safe);
      if (target) {
        const sp = Math.hypot(e.vx, e.vy);
        const a = Math.atan2(e.vy, e.vx);
        const want = wrapAngle(Math.atan2(target.y - e.y, target.x - e.x) - a);
        const na = a + clamp(want, -2.6 * dt, 2.6 * dt);
        e.vx = Math.cos(na) * sp;
        e.vy = Math.sin(na) * sp;
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      const { track } = world;
      if (e.age > 1.6 || e.x < 0 || e.y < 0 || e.x > track.w || e.y > track.h || track.solids.some((o) => o.h > 10 && touch(o, e.x, e.y, 5))) gone.add(e);
    } else if (e.age > 25) gone.add(e);
    if (!world.authority || gone.has(e)) continue;
    const r = e.k === 'spill' ? 34 : 27;
    for (const c of world.cars) {
      if (c.out || c.z > 12 || safe(c) || (c.x - e.x) ** 2 + (c.y - e.y) ** 2 > r * r) continue;
      if (hurt(world, c, e.own)) {
        gone.add(e);
        break;
      }
    }
  }
  if (gone.size) world.ents = world.ents.filter((e) => !gone.has(e));
}

function nearestAhead(world, e, safe) {
  let best = null;
  let score = 520;
  const a = Math.atan2(e.vy, e.vx);
  for (const c of world.cars) {
    if (c.id === e.own || c.out || c.fall > 0 || safe(c)) continue;
    const d = Math.hypot(c.x - e.x, c.y - e.y);
    if (d < score && Math.abs(wrapAngle(Math.atan2(c.y - e.y, c.x - e.x) - a)) < 0.8) {
      best = c;
      score = d;
    }
  }
  return best;
}

function pickups(world, dt) {
  world.boxes.forEach((t, i) => {
    if (t > 0) {
      world.boxes[i] = Math.max(0, t - dt);
      return;
    }
    const b = world.track.boxes[i];
    const c = world.cars.find((o) => !o.out && !o.fin && o.fall <= 0 && o.z < 20 && (o.x - b.x) ** 2 + (o.y - b.y) ** 2 < 34 * 34);
    if (!c) return;
    world.boxes[i] = BOX_BACK;
    if (!c.item) c.item = rollItem(world, c);
    emit(world, { e: 'box', id: c.id });
  });
}

const drop = (world, c, why) => {
  c.out = world.time;
  emit(world, { e: 'out', id: c.id, why });
};

/** Seconds until the race closes behind its winner; Infinity while nobody has finished. */
export const timeLeft = (world) => Math.min(...world.cars.map((c) => c.fin || Infinity)) + AFTER_WINNER - world.time;

const RULES = {
  race(world) {
    const { cars, laps } = world;
    const n = world.track.line.length;
    for (const c of cars) {
      const lap = Math.floor(c.total / n);
      if (c.fin || lap <= c.lapDone) continue;
      const took = world.time - c.lapAt;
      const whole = !c.moved;
      c.lapDone = lap;
      c.lapAt = world.time;
      if (c.moved !== world.tick) c.moved = 0; // else it was thrown over the line, and the lap that begins now is a short one
      if (lap === 0) continue; // crossed the start line for the first time
      if (whole) c.best = c.best ? Math.min(c.best, took) : took;
      emit(world, { e: 'lap', id: c.id, n: lap, s: took });
      if (lap >= laps) {
        c.fin = world.time;
        c.item = 0;
        emit(world, { e: 'fin', id: c.id });
      }
    }
    if (timeLeft(world) < 0 || world.time > laps * MAX_LAP) world.over = true;
  },
  knock(world, dt) {
    const alive = standings(world).filter((c) => !c.out);
    world.knock -= dt;
    if (world.knock <= 0 && alive.length > 1) {
      drop(world, alive.pop(), 'last');
      world.knock = KNOCK_EVERY;
    }
    if (alive.length <= 1) world.over = true;
  },
  bomb(world, dt) {
    const { bomb } = world;
    const alive = world.cars.filter((c) => !c.out);
    bomb.cool = Math.max(0, bomb.cool - dt);
    if (alive.length <= 1 || alive.every((c) => ally(c, alive[0]))) {
      bomb.id = 0;
      world.over = true;
    } else if (!bomb.id) {
      bomb.rest -= dt;
      if (bomb.rest <= 0) {
        bomb.id = alive[Math.floor(world.rng() * alive.length)].id;
        bomb.fuse = FUSE;
        bomb.cool = 1;
        emit(world, { e: 'pass', id: bomb.id });
      }
    } else {
      bomb.fuse -= dt;
      const holder = alive.find((c) => c.id === bomb.id);
      if (bomb.fuse <= 0 || !holder) {
        if (holder) drop(world, holder, 'bomb');
        bomb.id = 0;
        bomb.rest = BOMB_REST;
      }
    }
  },
  ball(world) {
    if (matchOver(world)) world.over = true;
  },
};

/** One fixed step. Inputs (steer, keys) must already be set on the cars. */
export function stepWorld(world, dt = DT) {
  world.tick++;
  world.time += dt;
  const live = world.time >= 0;
  for (const c of world.cars) {
    if (c.out) continue;
    for (const k of ['boost', 'spin', 'slow', 'meet', 'shield', 'inv']) if (c[k] > 0) c[k] = Math.max(0, c[k] - dt);
    if (c.fall > 0) {
      c.fall -= dt;
      c.x += c.vx * dt * 0.5;
      c.y += c.vy * dt * 0.5;
      if (c.fall <= 0) respawn(world, c);
      continue;
    }
    drive(world, c, dt);
    fly(world, c, dt);
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    collide(world, c);
    if (world.authority && live) {
      const hit = c.keys & ~c.was;
      if (hit & USE && c.item && c.spin <= 0 && c.meet <= 0 && !c.fin && !frozen(world)) useItem(world, c);
      // not in an arena: there it would be an escape from the bomb
      if (hit & RESET && c.inv <= 0 && !world.track.arena) respawn(world, c);
      c.was = c.keys;
    }
    if (world.authority) progress(world, c, dt);
  }
  bumpCars(world);
  if (world.alive) stepAlive(world, hurt);
  if (world.ball) stepBall(world, dt);
  stepEnts(world, dt);
  if (!world.authority || !live || world.over) return;
  if (world.items) pickups(world, dt);
  if (world.alive) wake(world, standings, dt);
  RULES[world.mode](world, dt);
  // nobody has to watch bots finish: close soon after the last person is done
  const people = world.cars.filter((c) => !c.bot);
  if (people.length && people.every((c) => c.fin || c.out)) {
    world.idle += dt;
    if (world.idle > AFTER_PEOPLE) world.over = true;
  }
}

/* ---------- snapshots ---------- */

const r2 = (v) => Math.round(v * 100) / 100;
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const TWO = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'charge', 'boost', 'spin', 'slow', 'meet', 'shield', 'inv', 'fall', 'fin', 'out', 'best'];
const FOUR = ['a', 'st', 'steer', 'pace'];
const RAW = ['id', 'keys', 'drift', 'item', 'idx', 'total', 'team', 'goals'];

const BALL = ['x', 'y', 'vx', 'vy', 'rest'];

export const packWorld = (w) => ({
  k: w.tick, tm: r4(w.time), kn: r2(w.knock), bo: [w.bomb.id, r2(w.bomb.fuse)],
  c: w.cars.map((c) => [...RAW.map((k) => c[k]), ...TWO.map((k) => r2(c[k])), ...FOUR.map((k) => r4(c[k]))]),
  e: w.ents.map((e) => [e.id, e.k === 'spill' ? 0 : 1, e.own, r2(e.x), r2(e.y), r2(e.vx), r2(e.vy), r2(e.age)]),
  b: w.boxes.reduce((s, t) => s + (t > 0 ? '0' : '1'), ''),
  ...(w.ball && { ba: [...BALL.map((k) => r2(w.ball[k])), ...w.ball.score] }),
  ...(w.alive && { al: packAlive(w.alive) }),
});

export function unpackWorld(w, s) {
  w.tick = s.k;
  w.time = s.tm;
  w.knock = s.kn;
  w.bomb.id = s.bo[0];
  w.bomb.fuse = s.bo[1];
  const keys = [...RAW, ...TWO, ...FOUR];
  for (const row of s.c) {
    const c = w.cars.find((o) => o.id === row[0]);
    if (c) keys.forEach((k, i) => (c[k] = row[i]));
  }
  w.ents = s.e.map(([id, k, own, x, y, vx, vy, age]) => ({ id, k: k ? 'band' : 'spill', own, x, y, vx, vy, age }));
  for (let i = 0; i < s.b.length; i++) w.boxes[i] = s.b[i] === '1' ? 0 : 1;
  w.alive = s.al ? unpackAlive(s.al) : null;
  if (!w.ball) return;
  BALL.forEach((k, i) => (w.ball[k] = s.ba[i]));
  w.ball.score = s.ba.slice(BALL.length);
}
