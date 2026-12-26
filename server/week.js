/** The table of the week: the points of all races between colleagues, from Monday to Sunday. The winner wears a crown for the next week. */
import { dayOf } from './daily.js';
import { Store } from './store.js';

const KEEP = 100;

export class Week extends Store {
  now = () => new Date();

  /** Since Monday, the most points first. On the first look at a new week the leader of the old one becomes the champion. */
  table() {
    const d = this.now();
    const monday = dayOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)));
    const { table, last = null } = this.data;
    const [first] = Array.isArray(table) ? table : []; // the file may have been edited by hand
    if (this.data.monday !== monday) this.data = { monday, table: [], last: first ? { name: first.name, pts: first.pts } : last };
    else if (!Array.isArray(table)) this.data.table = [];
    return this.data.table;
  }

  add(name, pts) {
    const table = this.table();
    let mine = table.find((r) => r.name === name);
    if (!mine) table.push((mine = { name, pts: 0, races: 0 }));
    mine.pts += pts;
    mine.races++;
    table.sort((a, b) => b.pts - a.pts);
    table.splice(KEEP);
    this.save();
  }

  forget(name) {
    this.data.table = this.table().filter((r) => r.name !== name);
    if (this.data.last?.name === name) this.data.last = null;
    this.save();
  }

  of(name) {
    const i = this.table().findIndex((r) => r.name === name);
    return i < 0 ? null : { place: i + 1, pts: this.data.table[i].pts };
  }

  /** Who wears it: the champion, and before there was one the leader. */
  get crown() {
    const [first] = this.table();
    return (this.data.last ?? first)?.name ?? null;
  }

  news() {
    return { table: this.table(), last: this.data.last, crown: this.crown };
  }
}
