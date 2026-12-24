import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bakeTrack, lightsOf, paintTiles } from '../public/js/bake.js';
import { TRACK_LIST, getTrack } from '../shared/tracks.js';

/** Canvases that swallow every call: this is about the order of the work, not about the picture. */
let strokes = 0;
const ctx = new Proxy({}, { get: (t, k) => () => { if (k === 'fill' || k === 'stroke') strokes++; return ctx; }, set: () => true });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };

const painted = (baked) => baked.tiles.filter((t) => t.img);

test('choosing a track paints nothing yet, then the picture grows from where the camera looks', () => {
  const baked = bakeTrack(getTrack('desk'), 1);
  assert.equal(painted(baked).length, 0);
  paintTiles(baked, 3000, 2000, 0);
  assert.equal(painted(baked).length, 1);
  const [t] = painted(baked);
  assert.ok(3000 >= t.x && 3000 < t.x + t.w && 2000 >= t.y && 2000 < t.y + t.h, `began at ${t.x},${t.y}`);
});

test('a smaller size is copied from the finished picture instead of being painted in the middle of a race', () => {
  const finish = (baked) => { for (let i = 0; baked.left && i < 1000; i++) paintTiles(baked, 0, 0, 5); return baked; };
  const big = finish(bakeTrack(getTrack('desk'), 1.46));
  strokes = 0;
  const small = finish(bakeTrack(getTrack('desk'), 0.84, big));
  assert.equal(painted(small).length, small.tiles.length);
  assert.equal(strokes, 0);
  // a copy of a copy would get blurry, and a bigger picture cannot be made from a smaller one
  const fresh = finish(bakeTrack(getTrack('desk'), 0.84));
  for (const [old, scale] of [[small, 0.7], [fresh, 1.46]]) {
    strokes = 0;
    finish(bakeTrack(getTrack('desk'), scale, old));
    assert.ok(strokes > 0, `${scale} was copied`);
  }
});

test('the garland hangs beside the road, never on it, and stays on the desk', () => {
  assert.equal(lightsOf(getTrack('desk')).length, 0);
  const t = getTrack('ny');
  const bulbs = lightsOf(t);
  assert.ok(bulbs.length > 60, `only ${bulbs.length} bulbs`);
  assert.equal(lightsOf(t), bulbs, 'made once');
  for (const b of bulbs) {
    assert.ok(b.x > 8 && b.y > 8 && b.x < t.w - 8 && b.y < t.h - 8);
    assert.ok(t.line.every((s) => Math.hypot(s.x - b.x, s.y - b.y) > t.half + 12), `a bulb on the road at ${b.x | 0},${b.y | 0}`);
  }
});

for (const { id } of TRACK_LIST)
  test(`${id}: every tile gets painted, and the tiles cover the desk with its margin`, () => {
    const baked = bakeTrack(getTrack(id), 1.46);
    for (let i = 0; baked.left && i < 1000; i++) paintTiles(baked, 0, 0, 5);
    assert.equal(painted(baked).length, baked.tiles.length);
    const { w, h } = getTrack(id);
    assert.equal(baked.tiles.reduce((sum, t) => sum + t.w * t.h, 0), Math.ceil((w + 220) * 1.46) * Math.ceil((h + 220) * 1.46));
  });
