/** What is being played right now: a predicted online race, or bots behind the menu. */
import { newAlive } from '../../shared/alive.js';
import { BOT_PACE, botDrive, makeBrain } from '../../shared/bots.js';
import { newBall, kickOff } from '../../shared/ball.js';
import { CARS, COLORS, TEAMS } from '../../shared/catalog.js';
import { DT, addCar, createWorld, standings, stepWorld, unpackWorld, wrapAngle } from '../../shared/sim.js';

const lerp = (a, b, t) => a + (b - a) * t;
const MAX_CATCH_UP = 0.2;
const MAX_PENDING = 90;
const STALE_TICKS = 8; // no news for this long: stop guessing that rivals keep turning
const SNAP_DISTANCE = 260; // a bigger jump is a respawn, show it at once
const GHOST_RATE = 10; // places a second in the path of a ghost
const GHOST_JUMP = 120; // more than any car drives between two of them

class Session {
  constructor(world, roster, meId) {
    this.world = world;
    this.meId = meId;
    const fresh = () => ({ before: null, ex: 0, ey: 0, ea: 0, jump: Infinity, say: '', sayFor: 0 });
    this.look = new Map(roster.map((r) => [r.id, { name: r.name, model: r.car, color: COLORS[r.color], bot: r.bot, crown: r.crown, ...fresh() }]));
    if (world.ball) this.look.set(world.ball.id, { ...fresh(), roll: 0 });
    this.left = 0;
    this.local = [];
  }

  /** Everything that is shown between two steps and corrected softly. */
  get movers() {
    const { cars, ball } = this.world;
    return ball ? [...cars, ball] : cars;
  }

  remember() {
    for (const c of this.movers) {
      const l = this.look.get(c.id);
      l.before ??= {};
      l.before.x = c.x;
      l.before.y = c.y;
      l.before.z = c.z;
      l.before.a = c.a;
    }
  }

  frame(dt) {
    this.left = Math.min(MAX_CATCH_UP, this.left + dt);
    while (this.left >= DT) {
      this.left -= DT;
      this.remember();
      this.step();
      this.local.push(...this.world.events);
      this.world.events.length = 0;
    }
    for (const l of this.look.values()) {
      const fade = Math.exp(-dt * (Math.hypot(l.ex, l.ey) > 30 ? 6 : 10)); // slide large corrections in more gently
      l.ex *= fade;
      l.ey *= fade;
      l.ea *= fade;
      l.sayFor -= dt;
    }
    const { ball } = this.world;
    if (ball) this.look.get(ball.id).roll += Math.hypot(ball.vx, ball.vy) * dt;
  }

  takeEvents() {
    return this.local.splice(0);
  }

  place(c, l) {
    const t = this.left / DT;
    const b = l.before;
    if (!b || Math.hypot(b.x - c.x, b.y - c.y) > SNAP_DISTANCE) return { x: c.x + l.ex, y: c.y + l.ey, z: c.z, a: c.a + l.ea };
    return { x: lerp(b.x, c.x, t) + l.ex, y: lerp(b.y, c.y, t) + l.ey, z: lerp(b.z, c.z, t), a: b.a + wrapAngle(c.a - b.a) * t + l.ea };
  }

  poses() {
    const { bomb } = this.world;
    return this.world.cars.map((c) => {
      const l = this.look.get(c.id);
      return {
        ...this.place(c, l), id: c.id, vx: c.vx, vy: c.vy, drift: c.drift, charge: c.charge, boost: c.boost, spin: c.spin, slow: c.slow, meet: c.meet, team: c.team, shield: c.shield, inv: c.inv, fall: c.fall,
        name: l.name, model: l.model, color: l.color, bot: l.bot, crown: l.crown, me: c.id === this.meId, hidden: !!c.out, bomb: bomb.id === c.id ? bomb.fuse : 0, say: l.sayFor > 0 ? l.say : '',
      };
    });
  }

  /** The paper ball as it should appear now, null where nobody plays football. */
  ball() {
    const { ball } = this.world;
    const l = ball && this.look.get(ball.id);
    return ball && { ...this.place(ball, l), roll: l.roll };
  }

  /** The cat and the phone as they should appear now, with the ticks since each of them began. */
  alive() {
    const { alive, tick } = this.world;
    const now = tick - 1 + this.left / DT;
    return alive && { paw: alive.paw && { ...alive.paw, n: now - alive.paw.at }, ring: alive.ring ? now - alive.ring : -1 };
  }

  say(id, text) {
    const l = this.look.get(id);
    if (l) Object.assign(l, { say: text, sayFor: 2.6 });
  }
}

/** Bots racing behind the menu; also a preview of the chosen track. */
export class Demo extends Session {
  constructor(trackId, mode, own) {
    const world = createWorld({ trackId, own, mode, laps: 999, items: true, alive: true });
    const team = (i) => (world.ball ? 1 + (i % 2) : 0);
    const roster = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: '', car: i % CARS.length, color: TEAMS[team(i) - 1]?.color ?? i, bot: true }));
    super(world, roster, 0);
    this.brains = roster.map((r, i) => {
      addCar(world, r.id, i, roster.length, lerp(...BOT_PACE.normal, Math.random()), team(i)).bot = true;
      return makeBrain();
    });
    world.time = -0.5;
  }

  /** The lobby shows what the host has chosen. */
  liven(on) {
    const { world } = this;
    world.alive = on ? (world.alive ?? newAlive(world.rng)) : null;
  }

  step() {
    const { world } = this;
    if (world.over) {
      for (const c of world.cars) c.out = 0;
      Object.assign(world, { over: false });
      if (world.ball) {
        Object.assign(world, { time: 0, ball: newBall(world.track) });
        kickOff(world);
      }
    }
    world.cars.forEach((c, i) => botDrive(world, c, this.brains[i], DT));
    stepWorld(world);
  }

  target() {
    return this.world.track.arena ? { x: this.world.track.w / 2, y: this.world.track.h / 2, vx: 0, vy: 0 } : this.poses()[2];
  }
}

export class Race extends Session {
  constructor(msg, meId, send, readInput) {
    const world = createWorld({ trackId: msg.track, own: msg.own, mode: msg.mode, laps: msg.laps, items: msg.items, authority: false });
    msg.roster.forEach((r, i) => addCar(world, r.id, i, msg.roster.length, 1, r.team));
    super(world, msg.roster, meId);
    unpackWorld(world, msg.snap);
    this.msg = msg;
    this.ghosts = (msg.ghosts ?? []).map((g) => ({ ...g, model: msg.roster[0].car, color: COLORS[g.color] }));
    this.send = send;
    this.readInput = readInput;
    this.seq = 0;
    this.pending = [];
    this.watchId = 0;
    this.incoming = null;
    this.stale = 0;
    this.fix = 0; // size of the last correction, for the network read-out
    this.fixBall = 0;
    this.asleep = false; // hidden behind the spreadsheet: a bot drives, and a new race comes when the player is back
  }

  get me() {
    return this.world.cars.find((c) => c.id === this.meId);
  }

  get driving() {
    const { me } = this;
    return !!me && !me.out && !me.fin;
  }

  frame(dt) {
    if (this.asleep) return;
    // after a pause many snapshots arrive together; only the newest matters
    if (this.incoming) this.reconcile(this.incoming);
    this.incoming = null;
    super.frame(dt);
  }

  step() {
    if (++this.stale > STALE_TICKS) for (const c of this.world.cars) if (c.id !== this.meId || !this.driving) c.steer *= 0.9;
    if (this.driving) {
      const { steer, keys } = this.readInput(this.me);
      const input = [++this.seq, Math.round(steer * 100), keys];
      this.pending.push(input);
      if (this.pending.length > MAX_PENDING) this.pending.shift();
      this.send(input);
      this.apply(input);
    }
    stepWorld(this.world);
  }

  apply([, steer, keys]) {
    const { me } = this;
    me.steer = steer / 100;
    me.keys = keys;
  }

  onSnap(s) {
    if (s.k <= this.lastSnap) return;
    this.lastSnap = s.k;
    this.incoming = s;
  }

  /** Take the server's truth, replay what it has not seen yet, and hide the difference in a fading offset. */
  reconcile(s) {
    this.stale = 0;
    const { world } = this;
    const seen = new Map(this.movers.map((c) => [c.id, this.place(c, this.look.get(c.id))]));
    const ahead = this.driving ? null : world.tick;
    unpackWorld(world, s);
    this.remember();
    if (this.driving) {
      this.pending = this.pending.filter((i) => i[0] > s.a);
      for (const input of this.pending) {
        this.remember();
        this.apply(input);
        stepWorld(world);
      }
    } else if (ahead > world.tick && ahead - world.tick < 12) {
      while (world.tick < ahead) {
        this.remember();
        stepWorld(world);
      }
    }
    world.events.length = 0;
    for (const c of this.movers) {
      const l = this.look.get(c.id);
      const old = seen.get(c.id);
      l.ex = l.ey = l.ea = 0;
      const now = this.place(c, l);
      const [dx, dy] = [old.x - now.x, old.y - now.y];
      const d = Math.hypot(dx, dy);
      if (c.id === this.meId) this.fix = d;
      if (c === world.ball) this.fixBall = d;
      const jumped = s.k >= l.jump;
      if (jumped) l.jump = Infinity;
      if (jumped || d > SNAP_DISTANCE) continue;
      l.ex = dx;
      l.ey = dy;
      l.ea = wrapAngle(old.a - now.a);
    }
  }

  /** These cars have exchanged their places in tick k: show them there at once instead of letting them slide across the table. */
  jump(ids, k) {
    for (const id of ids) this.look.get(id).jump = k;
  }

  ranking() {
    return standings(this.world);
  }

  /** Where colleagues were at this moment of their best runs today. */
  shadows() {
    const at = Math.max(0, this.world.time - DT + this.left) * GHOST_RATE;
    const k = Math.floor(at) * 3;
    return this.ghosts.filter((g) => k + 5 < g.path.length).map((g) => {
      const [x, y, a, x2, y2, a2] = g.path.slice(k, k + 6);
      const t = Math.hypot(x2 - x, y2 - y) > GHOST_JUMP ? 0 : at % 1;
      return { name: g.name, model: g.model, color: g.color, x: lerp(x, x2, t), y: lerp(y, y2, t), a: a / 100 + wrapAngle((a2 - a) / 100) * t };
    });
  }

  /** Watching: the leader by default, arrows switch. */
  watch(step) {
    const alive = this.ranking().filter((c) => !c.out);
    const i = alive.findIndex((c) => c.id === this.watchId);
    this.watchId = alive[(i + step + alive.length) % alive.length]?.id ?? 0;
  }

  target() {
    const poses = this.poses();
    if (this.world.ball) {
      // seen from between my car and the ball
      const b = this.ball();
      const mine = poses.find((p) => p.id === this.meId) ?? b;
      return { x: lerp(mine.x, b.x, 0.35), y: lerp(mine.y, b.y, 0.35), vx: 0, vy: 0 };
    }
    if (this.me && !this.me.out) return poses.find((p) => p.id === this.meId);
    const pick = poses.find((p) => p.id === this.watchId && !p.hidden);
    if (pick) return pick;
    this.watchId = this.ranking().find((c) => !c.out)?.id ?? 0;
    return poses.find((p) => p.id === this.watchId) ?? poses[0];
  }
}
