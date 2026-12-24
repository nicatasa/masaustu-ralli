/** Counts hitches during a race and tells whether the computer or the network caused them. */
const SLOW_FRAME = 50;
const SLOW_SNAP = 120; // snapshots normally arrive every 33 ms

export class Meter {
  constructor() {
    this.frames = 0;
    this.time = 0;
    this.slow = 0;
    this.frame = 0;
    this.gaps = 0;
    this.gap = 0;
    this.held = 0; // a late snapshot waiting for a verdict
    this.frameAt = 0;
    this.gapAt = 0;
    this.ping = 0;
    this.lastSnap = 0;
    this.since = 0; // longest frame since the last snapshot
  }

  /** ms: length of the frame that just ended; at: second of the race. */
  onFrame(ms, at) {
    if (document.hidden) return;
    this.frames++;
    this.time += ms;
    this.since = Math.max(this.since, ms);
    if (ms > SLOW_FRAME) this.slow++;
    if (ms > this.frame) {
      this.frame = ms;
      this.frameAt = at;
    }
    if (!this.held) return;
    // a frozen page also receives late: that is not the network's fault
    if (this.held > this.since * 1.5) {
      this.gaps++;
      if (this.held > this.gap) {
        this.gap = this.held;
        this.gapAt = at;
      }
    }
    this.held = 0;
    this.since = 0;
  }

  /** The tab was hidden or shown: whatever was late is nobody's fault. */
  pause() {
    this.lastSnap = 0;
    this.held = 0;
    this.since = 0;
  }

  /** After a freeze messages may be handled before the frame ends, so the verdict waits for onFrame. */
  onSnap(now) {
    if (document.hidden) return;
    const wait = this.lastSnap ? now - this.lastSnap : 0;
    this.lastSnap = now;
    if (wait > SLOW_SNAP) this.held = Math.max(this.held, wait);
    else if (!this.held) this.since = 0;
  }

  report() {
    const r = Math.round;
    return { t: 'stat', fps: r(this.frames / Math.max(0.001, this.time / 1000)), slow: this.slow, frame: r(this.frame), gaps: this.gaps, gap: r(this.gap), ping: r(this.ping), frameAt: r(this.frameAt), gapAt: r(this.gapAt) };
  }
}
