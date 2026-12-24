/** Chooses what a big screen shows while everybody looks at a screen of their own: the closest duel. */
const HOLD = 7; // seconds before other cars get their turn
const APART = 900; // cars further from each other do not fit into one picture
const BEHIND = 14; // a duel one place further back has to be this many samples of the line closer
const GLIDE = 700; // a longer way is a cut

export class Director {
  constructor() {
    this.pair = [];
    this.since = 0;
    this.last = null;
    this.cut = false; // the picture has to jump
  }

  /** race: world, ranking() and poses() of a session; now: seconds. */
  target(race, now) {
    const order = race.ranking();
    const going = order.filter((c) => !c.out && !c.fin);
    if (!this.pair.length || now - this.since > HOLD || this.pair.some((id) => !going.some((c) => c.id === id))) {
      this.pair = (going.length ? duel(going, race.world.mode) : [order[0]]).map((c) => c.id);
      this.since = now;
    }
    const poses = race.poses();
    const [a, b = a] = this.pair.map((id) => poses.find((p) => p.id === id));
    const other = Math.hypot(a.x - b.x, a.y - b.y) > APART ? a : b;
    const t = Object.fromEntries(['x', 'y', 'vx', 'vy'].map((k) => [k, (a[k] + other[k]) / 2]));
    this.cut = !this.last || Math.hypot(t.x - this.last.x, t.y - this.last.y) > GLIDE;
    this.last = t;
    return t;
  }
}

/** Two neighbours in the ranking, or the only car that still drives. */
function duel(cars, mode) {
  if (mode === 'knock') return cars.slice(-2);
  let best = 0;
  const cost = (i) => cars[i].total - cars[i + 1].total + i * BEHIND;
  for (let i = 1; i < cars.length - 1; i++) if (cost(i) < cost(best)) best = i;
  return cars.slice(best, best + 2);
}
