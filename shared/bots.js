/** Computer drivers. They only produce inputs, so they obey the same rules as people. */
import { frozen } from './ball.js';
import { CAR_R, clamp, touch } from './shapes.js';
import { BRAKE, DRIFT, GAS, ITEM, USE, ally, wrapAngle } from './sim.js';

export const BOT_NAMES = ['Printer', 'Excel', 'Kofe aparatı', 'Kondisioner', 'VPN', 'Stajor', 'Mühasib', 'Lift', 'Wi-Fi', 'Şredder', 'Toplantı', 'Backup'];
export const BOT_PACE = { easy: [0.8, 0.88], normal: [0.89, 0.97], hard: [0.97, 1.02] };

export const makeBrain = (rng = Math.random) => ({ lane: (rng() - 0.5) * 0.9, laneIn: 0, stuck: 0, back: 0, wait: 1 + rng() * 3, late: 0, rng });

/** Now and then another line on the road, or another corner of the goal. */
function wander(brain, dt) {
  brain.laneIn -= dt;
  if (brain.laneIn > 0) return;
  brain.lane = (brain.rng() - 0.5) * 0.95;
  brain.laneIn = 2 + brain.rng() * 3;
}

function thinkUse(brain, c, dt) {
  if (!c.item) {
    brain.wait = 0.8 + brain.rng() * 3;
    return 0;
  }
  brain.wait -= dt;
  if (brain.wait > 0 || (c.item === ITEM.band && Math.abs(c.st) >= 0.3)) return 0;
  brain.wait = 1; // still in the hand then: nobody was ahead, let go of the key and try again
  return USE;
}

/** Rubbing against a mug for a second means: back up, wheels turned the other way. */
function unstick(brain, c, dt, gas) {
  brain.stuck = gas && c.meet <= 0 && Math.hypot(c.vx, c.vy) < 45 ? brain.stuck + dt : 0;
  if (brain.stuck > 0.9) {
    brain.back = 0.6;
    brain.stuck = 0;
  }
  brain.back -= dt;
  return brain.back > 0;
}

function race(world, c, brain, dt) {
  const { line, half } = world.track;
  const n = line.length;
  const speed = Math.hypot(c.vx, c.vy);
  wander(brain, dt);
  const aim = line[(c.idx + 4 + Math.floor(speed / 75)) % n];
  let off = brain.lane * half;
  // steer around what lies on the road
  const hazards = [...world.ents.filter((e) => e.k === 'spill'), ...world.track.solids.filter((o) => o.h > 0 && (o.r ?? o.hw) < 30)];
  if (world.alive?.paw) hazards.push(world.alive.paw);
  for (const h of hazards) {
    const dx = h.x - aim.x;
    const dy = h.y - aim.y;
    if (dx * dx + dy * dy > 120 * 120) continue;
    const side = -dx * Math.sin(aim.a) + dy * Math.cos(aim.a);
    if (Math.abs(side) < half && Math.abs(side - off) < 48) off = side > 0 ? side - 62 : side + 62;
  }
  off = clamp(off, -half * 0.8, half * 0.8);
  const err = wrapAngle(Math.atan2(aim.y + Math.cos(aim.a) * off - c.y, aim.x - Math.sin(aim.a) * off - c.x) - c.a);
  const far = line[(c.idx + 10 + Math.floor(speed / 38)) % n];
  const bend = Math.abs(wrapAngle(far.a - c.a));
  let keys = GAS;
  if (bend > 1.25 && speed > 400) keys = BRAKE;
  else if (Math.abs(err) > 0.55 && speed > 330) keys = GAS | DRIFT;
  else if (bend > 0.95 && speed > 455) keys = 0;
  return { steer: clamp(err * 3, -1, 1), keys };
}

function arena(world, c, brain) {
  const { track, bomb } = world;
  const rivals = world.cars.filter((o) => o !== c && !o.out && !ally(o, c));
  const near = (list) => list.reduce((m, o) => (!m || Math.hypot(o.x - c.x, o.y - c.y) < Math.hypot(m.x - c.x, m.y - c.y) ? o : m), null);
  let tx = track.w / 2 + Math.cos(world.time * 0.35 + c.id) * 620;
  let ty = track.h / 2 + Math.sin(world.time * 0.35 + c.id) * 400;
  const holder = rivals.find((o) => o.id === bomb.id);
  if (bomb.id === c.id) {
    const prey = near(rivals);
    if (prey) {
      tx = prey.x + prey.vx * 0.25;
      ty = prey.y + prey.vy * 0.25;
    }
  } else if (holder && Math.hypot(holder.x - c.x, holder.y - c.y) < 420) {
    tx = clamp(c.x * 2 - holder.x + (track.w / 2 - c.x) * 0.6, 120, track.w - 120);
    ty = clamp(c.y * 2 - holder.y + (track.h / 2 - c.y) * 0.6, 120, track.h - 120);
  } else if (!c.item && world.items) {
    const box = near(track.boxes.filter((_, i) => world.boxes[i] <= 0));
    if (box) ({ x: tx, y: ty } = box);
  }
  return steerTo(c, tx, ty, track.solids);
}

/** One goes for the ball, the last one stays near the goal, the others wait for a pass. */
function football(world, c, brain, dt) {
  const { ball, track, cars } = world;
  wander(brain, dt);
  // nobody is equally quick at every kick-off, or one of them would be like the other
  if (world.time < 0 || ball.rest > 0) brain.late = brain.rng() * 0.45;
  else if (brain.late > 0) {
    brain.late -= dt;
    return { steer: 0, keys: 0 };
  }
  const side = c.team === 1 ? 1 : -1; // where we shoot
  const [ours, theirs] = side > 0 ? [0, track.w] : [track.w, 0];
  const mid = track.h / 2;
  const { x: bx, y: by } = ahead(track, ball, 0.25);
  const way = (o) => Math.hypot(bx - o.x, by - o.y) + Math.max(0, (o.x - bx) * side) * 1.2; // in front of the ball means a detour
  const mates = cars.filter((o) => o.team === c.team && !o.out).sort((a, b) => way(a) - way(b));
  const keeper = mates.slice(1).sort((a, b) => Math.abs(a.x - ours) - Math.abs(b.x - ours))[0];
  if (c.id === mates[0].id) {
    // from beside the goal the ball first has to come back in front of it
    const beside = Math.abs(theirs - bx) < 170 && Math.abs(by - mid) > track.goal.half;
    return strike(track, c, ball, beside ? theirs - side * 190 : theirs, mid + brain.lane * 170);
  }
  if (c.id === keeper?.id) {
    const x = ours + side * clamp(Math.abs(bx - ours) * 0.35, 110, 420);
    return wait(c, x, mid + clamp((by - mid) * 0.6, -170, 170));
  }
  return wait(c, clamp(bx - side * 280, 200, track.w - 200), mid + (by > mid ? -1 : 1) * 230);
}

const ahead = (track, ball, t) => ({ x: clamp(ball.x + ball.vx * t, 30, track.w - 30), y: clamp(ball.y + ball.vy * t, 30, track.h - 30) });

const room = (track, x, y) => x > CAR_R && y > CAR_R && x < track.w - CAR_R && y < track.h - CAR_R && !track.solids.some((o) => touch(o, x, y, CAR_R));

/** Get behind the ball and drive through it, so that it flies to x, y. */
function strike(track, c, ball, x, y) {
  const b = ahead(track, ball, Math.min(0.6, Math.hypot(ball.x - c.x, ball.y - c.y) / 700));
  const g = Math.hypot(x - b.x, y - b.y) || 1;
  const [ux, uy] = [(x - b.x) / g, (y - b.y) / g];
  const [dx, dy] = [b.x - c.x, b.y - c.y];
  const d = Math.hypot(dx, dy) || 1;
  if (!room(track, b.x - ux * 48, b.y - uy * 48)) return steerTo(c, b.x, b.y); // at the edge any hit brings it back into play
  const line = (dx * ux + dy * uy) / d; // 1: car, ball and goal are in one line
  let back; // how far behind the ball to aim, and how far beside it
  let wide = 0;
  if (line > 0.97) back = -40;
  else if (line > 0.25) back = Math.min(170, d * 0.55); // a curve that ends in the direction of the shot
  else [back, wide] = [110, 105 * (Math.sign(ux * dy - uy * dx) || 1)];
  const plan = steerTo(c, clamp(b.x - ux * back + uy * wide, 30, track.w - 30), clamp(b.y - uy * back - ux * wide, 30, track.h - 30));
  // close to the ball only a slow car turns tightly enough, a fast one would circle around it for ever
  if (d < 230 && Math.abs(plan.steer) === 1 && Math.hypot(c.vx, c.vy) > 170) plan.keys = BRAKE;
  return plan;
}

/** Go there and stand still. */
function wait(c, x, y) {
  const d = Math.hypot(x - c.x, y - c.y);
  const plan = steerTo(c, x, y);
  if (d > 60 + Math.hypot(c.vx, c.vy) * 0.35) return plan;
  return { ...plan, keys: d < 60 && Math.hypot(c.vx, c.vy) < 60 ? 0 : BRAKE };
}

function steerTo(c, tx, ty, around = []) {
  let ax = tx - c.x;
  let ay = ty - c.y;
  const len = Math.hypot(ax, ay) || 1;
  ax /= len;
  ay /= len;
  for (const o of around) {
    const dx = c.x - o.x;
    const dy = c.y - o.y;
    const gap = Math.hypot(dx, dy) - (o.r ?? Math.max(o.hw, o.hh));
    if (gap > 130) continue;
    const push = (1 - gap / 130) * 1.3;
    const side = Math.sign(ax * -dy + ay * dx) || 1; // slide past instead of stopping in front
    const d = Math.hypot(dx, dy) || 1;
    ax += (dx / d) * push * 0.6 + (-dy / d) * side * push;
    ay += (dy / d) * push * 0.6 + (dx / d) * side * push;
  }
  const err = wrapAngle(Math.atan2(ay, ax) - c.a);
  const speed = Math.hypot(c.vx, c.vy);
  return { steer: clamp(err * 2.6, -1, 1), keys: Math.abs(err) > 1.4 && speed > 260 ? BRAKE : GAS };
}

export function botDrive(world, c, brain, dt) {
  const plan = world.ball ? football(world, c, brain, dt) : world.track.arena ? arena(world, c, brain) : race(world, c, brain, dt);
  if (world.time > 0 && !frozen(world) && unstick(brain, c, dt, plan.keys & GAS)) {
    c.steer = -plan.steer;
    c.keys = BRAKE;
    return;
  }
  c.steer = plan.steer;
  c.keys = plan.keys | thinkUse(brain, c, dt);
}
