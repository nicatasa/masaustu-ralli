/** Best laps per track, kept in one JSON file so they survive a restart. */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const KEEP = 5;

export class Records {
  constructor(file = null) {
    this.file = file;
    this.data = {};
    this.timer = null;
    if (!file) return;
    try {
      this.data = JSON.parse(readFileSync(file, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') console.error('Rekord faylı oxunmadı, yenisi yaradılacaq:', err.message);
    }
  }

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

  save() {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, 1000);
  }

  flush() {
    if (!this.file) return;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data, null, 1));
      renameSync(`${this.file}.tmp`, this.file);
    } catch (err) {
      console.error('Rekordlar yazılmadı:', err.message);
    }
  }
}
