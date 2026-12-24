/** A JSON file that survives a restart: read once, written a second after the last change. */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';

export class Store {
  /** Without a file everything stays in memory. */
  constructor(file = null) {
    this.file = file;
    this.data = {};
    this.timer = null;
    if (!file) return;
    try {
      const data = JSON.parse(readFileSync(file, 'utf8'));
      if (data && typeof data === 'object' && !Array.isArray(data)) this.data = data;
    } catch (err) {
      if (err.code !== 'ENOENT') console.error(`${basename(file)} oxunmadı, yenisi yaradılacaq:`, err.message);
    }
  }

  save() {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => this.flush(), 1000);
  }

  /** Writes at once what is still waiting. */
  flush() {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data));
      renameSync(`${this.file}.tmp`, this.file);
    } catch (err) {
      console.error(`${basename(this.file)} yazılmadı:`, err.message);
    }
  }
}
