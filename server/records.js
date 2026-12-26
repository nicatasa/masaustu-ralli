/** Best laps per track. */
import { Store } from './store.js';

const KEEP = 5;

export class Records extends Store {
  /** Returns the place (1-5) when the lap enters the table, otherwise 0. */
  add(track, name, seconds) {
    const old = this.data[track] ?? [];
    const mine = old.find((r) => r.name === name);
    if (mine && mine.s <= seconds) return 0;
    const list = [...old.filter((r) => r.name !== name), { name, s: Math.round(seconds * 100) / 100, at: Date.now() }]
      .sort((a, b) => a.s - b.s)
      .slice(0, KEEP);
    this.data = { ...this.data, [track]: list };
    this.save();
    return list.findIndex((r) => r.name === name) + 1;
  }

  forget(name) {
    this.data = Object.fromEntries(Object.entries(this.data).map(([track, rows]) => [track, rows.filter((r) => r.name !== name)]));
    this.save();
  }
}
