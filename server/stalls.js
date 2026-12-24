/** Notices when the race clock wakes up late and whether this process was busy or simply was not given any time. */
export const LATE_MS = 60;

export class Stalls {
  constructor() {
    this.count = 0;
    this.worst = 0;
    this.work = 0; // processor time this process used during the worst one
  }

  add(wallMs, workMs) {
    if (wallMs < LATE_MS) return;
    this.count++;
    if (wallMs <= this.worst) return;
    this.worst = wallMs;
    this.work = workMs;
  }

  describe() {
    if (!this.count) return 'server: tutulma yoxdur';
    const [worst, work] = [Math.round(this.worst), Math.round(this.work)];
    const cause = work > worst / 2 ? 'səbəb oyunun öz işidir' : 'səbəb serverdir, prosesə vaxt verilməyib';
    return `server: ${this.count} tutulma, ən uzunu ${worst} ms, o vaxt oyunun işi ${work} ms (${cause})`;
  }
}
