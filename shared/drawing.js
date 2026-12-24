/** Turns a loop that somebody has drawn by hand into the control points of a road, and says when that is not possible. */
import { clamp } from './shapes.js';
import { DESK, OWN_WIDTH, SPACING, TRACK_LIST, sampleLoop } from './tracks.js';

export const MAX_POINTS = 100; // a message to the server has to stay below 1 KB
const UNIT = 10; // points are sent as whole numbers in steps of this size
const GAP = 140; // wished distance between two control points
const STEP = 40; // distance between the points while the line is made smooth
const EDGE = OWN_WIDTH / 2 + 75; // from the middle of the road to the edge of the desk
const BEND = 125; // smallest radius that is aimed for, and the one that is still accepted
const MIN_BEND = OWN_WIDTH * 0.42;
const SHORT = 3000;
const LONG = 16000;
const HAND = 3; // how often the whole line is averaged: a hand shakes

const NO_ROAD = 'Bundan yol alınmır. Masanın üstündə böyük, sadə bir halqa çəkin.';
const themes = TRACK_LIST.filter((t) => !t.arena).map((t) => t.id);

/** Points at equal distances around the closed line. */
function even(points, step) {
  const n = points.length;
  const at = [0];
  for (let i = 1; i <= n; i++) at.push(at[i - 1] + Math.hypot(points[i % n][0] - points[i - 1][0], points[i % n][1] - points[i - 1][1]));
  const count = Math.max(3, Math.round(at[n] / step));
  let j = 0;
  return Array.from({ length: count }, (_, i) => {
    const d = (i * at[n]) / count;
    while (j < n - 1 && at[j + 1] <= d) j++;
    const [a, b] = [points[j], points[(j + 1) % n]];
    const u = (d - at[j]) / (at[j + 1] - at[j] || 1);
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  });
}

/** Length of the closed line. */
export const lengthOf = (points) => points.reduce((sum, p, i) => sum + Math.hypot(p[0] - points.at(i - 1)[0], p[1] - points.at(i - 1)[1]), 0);

/** Radius of the circle through three points that are k apart. */
function radius(points, i, k) {
  const n = points.length;
  const [a, b, c] = [points[(i - k + n) % n], points[i], points[(i + k) % n]];
  const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  const [ab, bc, ca] = [[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1]));
  // a turn on the spot has no area either
  if (ca < Math.max(ab, bc) * 0.7) return 0;
  return area > 1e-6 ? (ab * bc * ca) / (4 * area) : Infinity;
}

const mean = (points, i, k) => {
  const n = points.length;
  let [x, y] = [0, 0];
  for (let d = -k; d <= k; d++) {
    const p = points[(i + d + n) % n];
    x += p[0];
    y += p[1];
  }
  return [x / (2 * k + 1), y / (2 * k + 1)];
};

/** hand: [[x, y], ...] on the desk in the order they were drawn. null when that is no loop at all. */
export function tidy(hand, th) {
  const { w, h } = DESK;
  const inside = hand.map(([x, y]) => [clamp(x, EDGE, w - EDGE), clamp(y, EDGE, h - EDGE)]);
  if (inside.length < 3 || lengthOf(inside) < SHORT / 2) return null;
  let line = even(inside, STEP);
  for (let i = 0; i < HAND; i++) line = line.map((_, k) => mean(line, k, 2));
  // where a bend is too sharp the line gives way, until a car can drive around it
  for (let i = 0; i < 400; i++) {
    line = even(line, STEP);
    const n = line.length;
    if (n < 12) return null;
    const soft = new Set();
    for (let k = 0; k < n; k++) if (radius(line, k, 2) < BEND) for (let d = -3; d <= 3; d++) soft.add((k + d + n) % n);
    if (!soft.size) break;
    line = line.map((p, k) => (soft.has(k) ? mean(line, k, 2) : p));
  }
  const count = Math.min(MAX_POINTS, Math.round(lengthOf(line) / GAP));
  return { p: even(line, lengthOf(line) / count).flat().map((v) => Math.round(v / UNIT)), th };
}

/** Why nobody can race on this drawing, in the words of the player; null when it is fine. Checks everything, it may come from anywhere. */
export function problem(own) {
  if (!own || typeof own !== 'object') return NO_ROAD;
  const { p, th } = own;
  if (!themes.includes(th)) return 'Belə masa yoxdur.';
  if (!Array.isArray(p) || p.length % 2 || p.length < 16 || p.length > MAX_POINTS * 2) return NO_ROAD;
  const out = (v, size) => !Number.isInteger(v) || v * UNIT < EDGE - UNIT || v * UNIT > size - EDGE + UNIT;
  if (p.some((v, i) => out(v, i % 2 ? DESK.h : DESK.w))) return 'Yol masadan kənara çıxır.';
  const points = pointsOf(own);
  const line = lengthOf(points) > LONG ? null : sampleLoop(points); // the road is never shorter than the way from point to point
  if (!line || line.length * SPACING > LONG) return 'Yol çox uzundur. Bir az qısa çəkin.';
  if (line.length * SPACING < SHORT || !line.every((s) => Number.isFinite(s.x + s.y + s.a))) return NO_ROAD;
  const xy = line.map((s) => [s.x, s.y]);
  if (!xy.every((_, i) => radius(xy, i, 3) >= MIN_BEND)) return 'Döngə çox sərtdir. Bir az geniş çəkin.';
  return null;
}

const pointsOf = ({ p }) => Array.from({ length: p.length / 2 }, (_, i) => [p[i * 2] * UNIT, p[i * 2 + 1] * UNIT]);

/**
 * A track for people who do not like to draw. A few cells of a coarse grid grow into a tree, the road runs once around it.
 * Such a line never crosses itself.
 */
export function invent(rng, th) {
  const cols = 4;
  const rows = 3;
  for (;;) {
    const first = Math.floor(rng() * cols * rows);
    const cells = new Map([[first, new Set()]]); // the sides on which a cell is joined to its neighbours: up 0, right 1, down 2, left 3
    const size = 5 + Math.floor(rng() * 4);
    while (cells.size < size) {
      const from = [...cells.keys()][Math.floor(rng() * cells.size)];
      const side = Math.floor(rng() * 4);
      const x = (from % cols) + [0, 1, 0, -1][side];
      const y = Math.floor(from / cols) + [-1, 0, 1, 0][side];
      if (x < 0 || y < 0 || x >= cols || y >= rows || cells.has(y * cols + x)) continue;
      cells.get(from).add(side);
      cells.set(y * cols + x, new Set([(side + 2) % 4]));
    }
    const hand = [];
    let [cell, corner] = [first, 0]; // corners go around the same way, beginning at the top left
    do {
      const col = (cell % cols) * 2 + (corner === 1 || corner === 2 ? 1 : 0);
      const row = Math.floor(cell / cols) * 2 + (corner > 1 ? 1 : 0);
      hand.push([col, row].map((v) => v + (rng() - 0.5) * 0.3));
      const joined = cells.get(cell).has(corner);
      if (joined) cell += [-cols, 1, cols, -1][corner];
      corner = (corner + (joined ? 3 : 1)) % 4;
    } while (cell !== first || corner);
    if (rng() < 0.5) hand.reverse();
    // over the whole desk, and not as square as the grid
    [[DESK.w, 440], [DESK.h, 380]].forEach(([full, step], k) => {
      const all = hand.map((p) => p[k]);
      const low = Math.min(...all);
      const wide = Math.max(...all) - low;
      const size = Math.min(full - EDGE * 2, wide * step * 1.5);
      for (const p of hand) p[k] = full / 2 + ((p[k] - low) / wide - 0.5) * size;
    });
    const [a, b] = [rng() * 6.28, rng() * 6.28];
    for (const p of hand) [p[0], p[1]] = [p[0] + Math.sin(p[1] / 420 + a) * 110, p[1] + Math.sin(p[0] / 480 + b) * 110];
    // the start is on the longest straight
    const n = hand.length;
    const bend = (i) => radius(hand, (i + n) % n, 1);
    const start = hand.map((_, i) => Math.min(bend(i - 1), bend(i))).reduce((best, r, i, all) => (r > all[best] ? i : best), 0);
    const own = tidy(sampleLoop([...hand.slice(start), ...hand.slice(0, start)]).map((s) => [s.x, s.y]), th);
    if (!problem(own)) return own;
  }
}
