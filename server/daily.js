/** The race of the day: the same track and car for everybody. Keeps the best run of each person until midnight. */
import { CARS } from '../shared/catalog.js';
import { TRACK_LIST } from '../shared/tracks.js';
import { Store } from './store.js';

const KEEP = 100;
const GHOSTS = 6;
const circuits = TRACK_LIST.filter((t) => !t.arena);
const two = (n) => String(n).padStart(2, '0');
export const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

export class Daily extends Store {
  now = () => new Date();

  /** Every circuit in turn, and with each round the cars move on by one, so all pairs come up. */
  today() {
    const d = this.now();
    const n = Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
    const turn = n % circuits.length;
    const round = Math.floor(n / circuits.length);
    return { day: dayOf(d), track: circuits[turn].id, car: (turn + round) % CARS.length };
  }

  /** Best runs of today, fastest first. Older ones are gone, and so are those on a circuit that is no longer today's. */
  runs() {
    const { day, track } = this.today();
    if (this.data.day !== day || this.data.track !== track || !Array.isArray(this.data.runs)) this.data = { day, track, runs: [] };
    return this.data.runs;
  }

  /** run = { day, name, color, s, path }. Null when a new day has begun since the start of the run. */
  add({ day, ...run }) {
    const old = this.runs();
    if (day !== this.data.day) return null;
    const mine = old.find((r) => r.name === run.name);
    if (mine && mine.s <= run.s) return { place: old.indexOf(mine) + 1, better: false, best: mine.s };
    const runs = [...old.filter((r) => r !== mine), run].sort((a, b) => a.s - b.s);
    this.data.runs = runs.slice(0, KEEP);
    this.save();
    return { place: runs.indexOf(run) + 1, better: true, best: run.s };
  }

  forget(name) {
    this.data.runs = this.runs().filter((r) => r.name !== name);
    this.save();
  }

  table() {
    return this.runs().map(({ name, color, s }) => ({ name, color, s }));
  }

  /** Whom to chase: my own best run, the ones just ahead of it and the leader. A newcomer gets the last ones. */
  ghosts(name) {
    const runs = this.runs().map((r, i) => ({ ...r, place: i + 1 }));
    const end = runs.findIndex((r) => r.name === name) + 1 || runs.length;
    const from = Math.max(0, end - GHOSTS + 1);
    return [...runs.slice(0, from ? 1 : 0), ...runs.slice(from, end)];
  }
}
