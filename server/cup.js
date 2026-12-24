/** A cup: four races in a row on different circuits, the points add up. */
import { TRACK_LIST } from '../shared/tracks.js';

const RACES = 4;
const PAUSE = 15; // seconds between two races

export const shuffle = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);

export class Cup {
  /** first: the track of the first race, the others are drawn. */
  constructor(first) {
    const others = TRACK_LIST.filter((t) => !t.arena && t.id !== first).map((t) => t.id);
    this.tracks = [first, ...shuffle(others)].slice(0, RACES);
    this.done = 0; // races
    this.wait = 0; // seconds until the next one
    this.table = []; // everybody who took part, best first
    this.score = null; // of the two teams, if there are teams
  }

  get next() {
    return this.tracks[this.done] ?? null;
  }

  /** The rows of a finished race and the points of the teams. Whoever has left keeps the points. */
  add(rows, sums) {
    if (sums) this.score = sums.map((n, i) => n + (this.score?.[i] ?? 0));
    for (const r of this.table) Object.assign(r, { pts: 0, time: 0 });
    for (const { id, name, car, color, bot, pts, time } of rows) {
      let entry = this.table.find((r) => r.id === id);
      if (!entry) this.table.push((entry = { id, total: 0 }));
      Object.assign(entry, { name, car, color, bot, pts, time, total: entry.total + pts });
    }
    this.table.sort((a, b) => b.total - a.total || b.pts - a.pts);
    this.done++;
    this.wait = this.next ? PAUSE : 0;
  }

  /** What browsers show between two races. */
  state() {
    return { n: this.done, of: this.tracks.length, next: this.next, wait: Math.ceil(this.wait), table: this.table, score: this.score };
  }
}
