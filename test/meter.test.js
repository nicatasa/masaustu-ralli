import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Meter } from '../public/js/meter.js';

globalThis.document = { hidden: false };

/** Frames every 16 ms and snapshots every 33 ms up to `end`. */
function smooth(m, start, end) {
  let snap = start;
  for (let t = start; t < end; t += 16) {
    if (t >= snap) {
      m.onSnap(t, t / 1000);
      snap += 33;
    }
    m.onFrame(16, t / 1000);
  }
}

test('a frozen page is blamed on the computer, whichever wakes first', () => {
  for (const messageFirst of [true, false]) {
    const m = new Meter();
    smooth(m, 0, 1000);
    const steps = [() => { m.onSnap(1229, 1.2); m.onSnap(1230, 1.2); }, () => m.onFrame(200, 1.2)];
    if (!messageFirst) steps.reverse();
    steps.forEach((s) => s());
    smooth(m, 1240, 2000);
    const r = m.report();
    assert.deepEqual([r.slow, r.frame, r.gaps], [1, 200, 0], `messageFirst=${messageFirst}`);
    assert.equal(r.frameAt, 1);
  }
});

test('a silent line with a smooth picture is blamed on the network', () => {
  const m = new Meter();
  smooth(m, 0, 1000);
  for (let t = 1000; t < 1300; t += 16) m.onFrame(16, t / 1000);
  smooth(m, 1300, 2000);
  const r = m.report();
  assert.deepEqual([r.slow, r.gaps, r.gapAt], [0, 1, 1]);
  assert.ok(r.gap >= 300);
});

test('time in another tab counts for nothing', () => {
  const m = new Meter();
  smooth(m, 0, 1000);
  document.hidden = true;
  m.pause();
  m.onSnap(5000);
  document.hidden = false;
  m.pause();
  smooth(m, 116000, 117000);
  const r = m.report();
  assert.deepEqual([r.slow, r.gaps], [0, 0]);
  assert.ok(r.fps > 55);
});
