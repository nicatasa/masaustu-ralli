/**
 * The living table: a cat that strikes at the cars from beside the desk, and a phone that shakes when somebody calls.
 * Only the server decides what comes next. Everything after that follows from the tick at which it began, so browsers
 * see and feel it at the same moment.
 */
import { BALL_R } from './ball.js';
import { CAR_R, clamp, touch } from './shapes.js';
import { SPACING } from './tracks.js';

export const CAT = 0; // stands where the id of a car would be: who made somebody spin

/** In ticks: the shadow grows, the paw sweeps sideways, lies there and is pulled back. r, way and arm are distances. */
export const PAW = { warn: 78, sweep: 24, rest: 14, back: 30, r: 46, way: 210, arm: 720 };
/** In ticks: how long it rings and how often it shakes. reach is the distance at which cars still feel it. */
export const RING = { time: 180, every: 30, first: 10, reach: 260 };

// seconds
const FIRST_CAT = [6, 10];
const NEXT_CAT = [12, 19];
const FIRST_CALL = [4, 9];
const NEXT_CALL = [14, 24];
const AGAIN = 0.7; // the cat could not reach anybody
const SOON = PAW.warn / 60;

const NEAR = 420; // somebody comes this close: time for a call
const SHAKE = 640;
const LOW = 40; // whoever flies higher is out of reach of the paw
const GIVE = 4; // units per tick that something slips out from under the paw

const between = (rng, [lo, hi]) => lo + rng() * (hi - lo);
const r2 = (v) => Math.round(v * 100) / 100;

/** ring: the tick at which the phone began to ring, 0 = silent. cat, call: seconds until the next visit and call. */
export const newAlive = (rng) => ({ paw: null, ring: 0, cat: between(rng, FIRST_CAT), call: between(rng, FIRST_CALL) });

/** Where the paw is n ticks after its shadow showed up, how fast it moves, and whether it is on the table. */
export function pawAt({ x, y, a, side }, n) {
  const { warn, sweep, rest, way } = PAW;
  const u = clamp((n - warn) / sweep, 0, 1);
  const d = side * way * u * u * (3 - 2 * u);
  const v = (side * way * 6 * u * (1 - u) * 60) / sweep;
  const [cx, cy] = [-Math.sin(a), Math.cos(a)];
  return { x: x + cx * d, y: y + cy * d, vx: cx * v, vy: cy * v, on: n >= warn && n < warn + sweep + rest };
}

const pawTime = PAW.warn + PAW.sweep + PAW.rest + PAW.back;

/** The paw drags along what it touches, until it gets slower itself. */
function shove(o, p, r) {
  const t = touch({ x: p.x, y: p.y, r: PAW.r }, o.x, o.y, r);
  if (!t) return false;
  const depth = Math.min(GIVE, t.depth);
  o.x += t.nx * depth;
  o.y += t.ny * depth;
  const vn = (o.vx - p.vx) * t.nx + (o.vy - p.vy) * t.ny;
  if (vn < 0) {
    o.vx -= 1.2 * vn * t.nx;
    o.vy -= 1.2 * vn * t.ny;
  }
  const v = Math.hypot(p.vx, p.vy);
  const slower = v > 0 ? 1 - (o.vx * p.vx + o.vy * p.vy) / (v * v) : 0;
  if (slower > 0) {
    o.vx += p.vx * slower;
    o.vy += p.vy * slower;
  }
  return true;
}

function strike(world, hurt) {
  const { alive, cars, ball, tick, events } = world;
  const n = tick - alive.paw.at;
  const p = pawAt(alive.paw, n);
  if (n === PAW.warn) events.push({ e: 'paw', x: p.x, y: p.y });
  if (p.on) {
    for (const c of cars) if (!c.out && c.fall <= 0 && c.z < LOW && shove(c, p, CAR_R) && world.authority) hurt(world, c, CAT);
    if (ball) shove(ball, p, BALL_R);
  }
  if (n >= pawTime) alive.paw = null;
}

function shake(world) {
  const { alive, cars, tick, events, track: { phone } } = world;
  const n = tick - alive.ring;
  if (n >= RING.time) alive.ring = 0;
  if (n % RING.every !== RING.first) return;
  events.push({ e: 'wave', x: phone.x, y: phone.y });
  for (const c of cars) {
    const [dx, dy] = [c.x - phone.x, c.y - phone.y];
    const d = Math.hypot(dx, dy) || 1;
    if (c.out || c.fall > 0 || c.z > LOW / 2 || d > RING.reach) continue;
    const push = SHAKE * (1 - d / RING.reach);
    c.vx += (dx / d) * push;
    c.vy += (dy / d) * push;
  }
}

/** What the cat and the phone do to the cars in this tick. hurt(world, car, by) lets a car spin. */
export function stepAlive(world, hurt) {
  if (world.alive.paw) strike(world, hurt);
  if (world.alive.ring) shake(world);
}

/** The place where a car, or the ball, will be when the paw comes down. */
function ahead({ line, half, w, h }, o) {
  if (!line.length) return [clamp(o.x + o.vx * SOON * 0.6, 60, w - 60), clamp(o.y + o.vy * SOON * 0.6, 60, h - 60)];
  const here = line[o.idx];
  const side = clamp((o.y - here.y) * Math.cos(here.a) - (o.x - here.x) * Math.sin(here.a), -half * 0.6, half * 0.6);
  const s = line[(o.idx + Math.round((Math.hypot(o.vx, o.vy) * SOON) / SPACING)) % line.length];
  return [s.x - Math.sin(s.a) * side, s.y + Math.cos(s.a) * side];
}

/** The arm comes from the nearest edge of the desk; null when that is too far away. */
function reach({ track, rng, tick }, prey) {
  const [x, y] = ahead(track, prey);
  const gaps = [x, y, track.w - x, track.h - y];
  const edge = gaps.indexOf(Math.min(...gaps));
  if (gaps[edge] > PAW.arm) return null;
  return { at: tick, x: Math.round(x), y: Math.round(y), a: r2((edge * Math.PI) / 2 + (rng() - 0.5) * 0.6), side: rng() < 0.5 ? 1 : -1 };
}

/** The server decides who is next. In football cats see nothing but the ball, in a race they like the ones in front. */
export function wake(world, standings, dt) {
  const { alive, rng, ball, track } = world;
  if (ball?.rest > 0) return;
  alive.cat -= dt;
  alive.call -= dt;
  const driving = () => standings(world).filter((c) => !c.out && !c.fin);
  if (alive.cat <= 0 && !alive.paw) {
    const cars = ball ? [ball] : driving();
    const prey = cars[Math.floor(rng() * (track.arena ? cars.length : Math.ceil(cars.length / 2)))];
    alive.paw = prey ? reach(world, prey) : null;
    alive.cat = alive.paw ? between(rng, NEXT_CAT) * (ball ? 1.6 : 1) : AGAIN;
  }
  const { phone } = track;
  if (phone && alive.call <= 0 && driving().some((c) => Math.hypot(c.x - phone.x, c.y - phone.y) < NEAR)) {
    alive.ring = world.tick;
    alive.call = between(rng, NEXT_CALL);
  }
}

/* ---------- snapshots ---------- */

const KEYS = ['at', 'x', 'y', 'a', 'side'];

export const packAlive = ({ ring, paw }) => (paw ? [ring, ...KEYS.map((k) => paw[k])] : [ring]);

export const unpackAlive = ([ring, ...row]) => ({ ring, paw: row.length ? Object.fromEntries(KEYS.map((k, i) => [k, row[i]])) : null });
