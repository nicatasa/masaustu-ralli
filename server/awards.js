/** Counts what happens in a race and gives out a few funny titles at the end. The texts are in shared/catalog.js. */
import { CAT } from '../shared/alive.js';
import { ITEM, standings } from '../shared/sim.js';

const MAX_TITLES = 4;
const SETTLED = 10; // seconds until the places of a race mean something
const CLIMB = 3; // places to win back
const HARD_HIT = 0.3;

/** Rare ones first; min: once is no achievement. */
const COUNTED = [
  ['goals', 2],
  ['own', 1],
  ['cat', 2],
  ['fall', 2],
  ['sniper', 2],
  ['meet', 2],
  ['dizzy', 3],
  ['bomb', 3],
  ['drift', 3],
  ['coffee', 3],
  ['crash', 6],
];

export class Tally {
  constructor(world) {
    this.world = world;
    this.counts = new Map(world.cars.map((c) => [c.id, { worst: 0, bump: 0 }]));
    this.holder = 0; // who has the bomb
  }

  add(id, k) {
    const n = this.counts.get(id);
    if (n) n[k] = (n[k] ?? 0) + 1;
  }

  /** Call after every step, before the events are thrown away. */
  see() {
    const { world } = this;
    for (const e of world.events) {
      if (e.e === 'turbo') this.add(e.id, 'drift');
      else if (e.e === 'fall' || e.e === 'meet') this.add(e.id, e.e);
      else if (e.e === 'goal') this.add(e.id, e.own ? 'own' : 'goals');
      else if (e.e === 'hit' && e.p > HARD_HIT) this.add(e.id, 'crash');
      else if (e.e === 'use' && e.i === ITEM.coffee) this.add(e.id, 'coffee');
      else if (e.e === 'bump') for (const id of [e.id, e.id2]) this.add(id, 'bump');
      else if (e.e === 'spin') {
        this.add(e.id, 'dizzy');
        if (e.by === CAT) this.add(e.id, 'cat');
        else if (e.by !== e.id) this.add(e.by, 'sniper');
      } else if (e.e === 'pass') {
        this.add(this.holder, 'bomb');
        this.holder = e.id;
      } else if (e.e === 'out') this.holder = 0;
    }
    if (world.time > SETTLED && world.tick % 30 === 0 && !world.track.arena)
      standings(world).forEach((c, i) => {
        const n = this.counts.get(c.id);
        if (!c.fin && !c.out) n.worst = Math.max(n.worst, i + 1);
      });
  }

  /** At most one title per car: [{ k: title, id: car, n: how often }]. */
  awards() {
    const cars = standings(this.world);
    const of = (c) => this.counts.get(c.id);
    const list = [];
    const give = (k, c, n, more) => {
      if (c && list.length < MAX_TITLES && !list.some((a) => a.id === c.id)) list.push({ k, id: c.id, n, ...more });
    };
    /** The car with the most; people come before bots when it is a tie. */
    const top = (value) => [...cars].sort((a, b) => value(b) - value(a) || a.bot - b.bot)[0];

    const climbed = (c) => of(c).worst - cars.indexOf(c) - 1;
    const climber = top(climbed);
    if (climbed(climber) >= CLIMB) give('climb', climber, of(climber).worst, { to: cars.indexOf(climber) + 1 });
    for (const [k, min] of COUNTED) {
      const value = (c) => of(c)[k] ?? 0;
      const best = top(value);
      if (value(best) >= min) give(k, best, value(best));
    }
    // only somebody who really drove: the last one may have been away
    const gentle = cars.slice(0, -1).filter((c) => !c.bot).sort((a, b) => of(a).bump - of(b).bump)[0];
    const usual = cars.reduce((sum, c) => sum + of(c).bump, 0) / cars.length;
    if (gentle && !this.world.ball && usual >= 3 && of(gentle).bump <= 2 && usual > of(gentle).bump * 2) give('polite', gentle, of(gentle).bump);
    return list;
  }
}
