/** Football with a ball of crumpled paper: how it rolls, what it bounces off, and the goals. */
import { CAR_R, clamp, touch } from './shapes.js';

export const BALL_R = 26;
export const MATCH = 180; // seconds
const GOLDEN = 60; // more after a draw, the next goal wins
const ENOUGH = 5; // goals
const REST = 2.4; // seconds from a goal until play goes on
const FREEZE = 0.99; // the last of them: everybody waits on the own half. Between two ticks, or browsers, who get rounded numbers, would miss it
const LINE = -12; // how far behind the line the middle of the ball has to be; cars can still reach it there
const DRAG = 0.55;
const BOUNCE = 0.7;
const MASS = 0.12; // of a car
const TOP_SPEED = 1250;
const HARD = 120; // a softer touch makes no sound
const SHOT = 2.5; // seconds during which a touch of the defence does not take the goal from the striker

export const newBall = (track) => ({ id: 'ball', x: track.w / 2, y: track.h / 2, z: 0, a: 0, vx: 0, vy: 0, rest: 0, score: [0, 0], touch: [null, null] });

export const frozen = ({ ball }) => !!ball && ball.rest > 0 && ball.rest <= FREEZE;

export function matchOver({ ball, time }) {
  const [a, b] = ball.score;
  return Math.max(a, b) >= ENOUGH || (time > MATCH && a !== b) || time > MATCH + GOLDEN;
}

/** Everybody to the own half, the ball to the middle. Team 1 plays from left to right. */
export function kickOff({ track, ball, cars }) {
  for (const [team, side] of [[1, -1], [2, 1]]) {
    const mine = cars.filter((c) => c.team === team);
    mine.forEach((c, i) => {
      const row = Math.floor(i / 3);
      const inRow = Math.min(3, mine.length - row * 3);
      Object.assign(c, {
        x: track.w / 2 + side * (330 + row * 160), y: track.h / 2 + ((i % 3) - (inRow - 1) / 2) * 190, a: side < 0 ? 0 : Math.PI,
        z: 0, vx: 0, vy: 0, vz: 0, st: 0, drift: 0, charge: 0, boost: 0, spin: 0, slow: 0, meet: 0,
      });
    });
  }
  Object.assign(ball, { x: track.w / 2, y: track.h / 2, vx: 0, vy: 0, touch: [null, null] });
}

/** Something that does not give way. */
function rebound(ball, nx, ny, depth, bounce = BOUNCE) {
  ball.x += nx * depth;
  ball.y += ny * depth;
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn >= 0) return;
  ball.vx -= (1 + bounce) * vn * nx;
  ball.vy -= (1 + bounce) * vn * ny;
}

function walls(ball, { w, h, goal }) {
  const off = Math.abs(ball.y - h / 2);
  if (ball.y < BALL_R) rebound(ball, 0, 1, BALL_R - ball.y);
  if (ball.y > h - BALL_R) rebound(ball, 0, -1, ball.y - h + BALL_R);
  for (const [side, depth] of [[1, BALL_R - ball.x], [-1, ball.x - w + BALL_R]]) {
    if (depth <= 0) continue;
    if (depth > BALL_R) {
      // inside the goal: the net gives way a little and keeps the ball
      const room = goal.half - BALL_R;
      if (off > room) rebound(ball, 0, Math.sign(h / 2 - ball.y), off - room, 0.2);
      if (depth > goal.deep) rebound(ball, side, 0, depth - goal.deep, 0.1);
    } else if (off > goal.half) rebound(ball, side, 0, depth);
    else {
      // between the posts, or against one of them
      const post = h / 2 + (ball.y < h / 2 ? -1 : 1) * goal.half;
      const dx = BALL_R - depth;
      const dy = ball.y - post;
      const d = Math.hypot(dx, dy) || 1;
      if (d < BALL_R) rebound(ball, (dx / d) * side, dy / d, BALL_R - d);
    }
  }
}

const overlap = (ball, c) => {
  if (c.out || c.fall > 0 || c.z > BALL_R) return null;
  const dx = ball.x - c.x;
  const dy = ball.y - c.y;
  const R = CAR_R + BALL_R;
  const d = Math.hypot(dx, dy) || 1;
  return d < R ? { nx: dx / d, ny: dy / d, depth: R - d } : null;
};

function kick(world, c, t) {
  const { ball } = world;
  ball.x += t.nx * t.depth;
  ball.y += t.ny * t.depth;
  if (c.team) ball.touch[c.team - 1] = { id: c.id, at: world.time };
  const near = (ball.vx - c.vx) * t.nx + (ball.vy - c.vy) * t.ny;
  if (near >= 0) return;
  // slowly it can be pushed along, a hard hit makes it fly
  const push = (-(1 + clamp(-near / 700, 0.15, 0.65)) * near) / (1 + MASS);
  ball.vx += push * t.nx;
  ball.vy += push * t.ny;
  c.vx -= push * MASS * t.nx;
  c.vy -= push * MASS * t.ny;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > TOP_SPEED) {
    ball.vx *= TOP_SPEED / speed;
    ball.vy *= TOP_SPEED / speed;
  }
  if (near < -HARD) world.events.push({ e: 'kick', id: c.id, p: Math.min(1, -near / 700) });
}

function scored(world) {
  const { ball, cars, time } = world;
  const team = ball.x < 0 ? 2 : 1;
  const [mine, theirs] = team === 1 ? ball.touch : [ball.touch[1], ball.touch[0]];
  const own = !!theirs && !(mine && theirs.at - mine.at < SHOT);
  const { id } = (own ? theirs : mine) ?? { id: 0 };
  ball.score[team - 1]++;
  ball.rest = REST;
  if (!own) for (const c of cars) if (c.id === id) c.goals++;
  world.events.push({ e: 'goal', id, team, own });
}

export function stepBall(world, dt) {
  const { ball, cars, track } = world;
  if (ball.rest > 0 && !matchOver(world)) {
    const wait = ball.rest > FREEZE;
    ball.rest = Math.max(0, ball.rest - dt);
    if (wait && ball.rest <= FREEZE) kickOff(world);
  }
  const slow = Math.exp(-DRAG * dt);
  ball.vx *= slow;
  ball.vy *= slow;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  for (const c of cars) {
    const t = overlap(ball, c);
    if (t) kick(world, c, t);
  }
  for (const o of track.solids) {
    const t = touch(o, ball.x, ball.y, BALL_R);
    if (t) rebound(ball, t.nx, t.ny, t.depth);
  }
  walls(ball, track);
  // pressed against a wall the ball does not give way, so the car has to
  for (const c of cars) {
    const t = overlap(ball, c);
    if (!t) continue;
    c.x -= t.nx * t.depth;
    c.y -= t.ny * t.depth;
  }
  if (world.authority && !ball.rest && !world.over && (ball.x < LINE || ball.x > track.w - LINE)) scored(world);
}
