import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CarSprites } from '../public/js/cars.js';
import { Extras } from '../public/js/scene.js';
import { TRACK_LIST, getTrack } from '../shared/tracks.js';

/** Canvases that swallow every call; only their number matters here. */
let made = 0;
const ctx = new Proxy({}, { get: () => () => ctx, set: () => true });
globalThis.document = { createElement: () => (made++, { width: 0, height: 0, getContext: () => ctx }) };

const cars = (color, ...models) => models.map((model) => ({ model, color, a: 0 }));

/** How many pictures drawing these cars in every direction still has to make. */
function missing(sprites, list) {
  made = 0;
  for (const c of list) for (let a = 0; a < 6.3; a += 0.05) sprites.draw(ctx, c.model, c.color, a, 0, 0);
  return made;
}

test('the cars of the next race are prepared too, even when there are as many as before', () => {
  const sprites = new CarSprites(1);
  sprites.warm(cars('#e5352b', 0, 1), Infinity);
  const next = cars('#1f6fe0', 2, 3);
  sprites.warm(next, Infinity);
  assert.equal(missing(sprites, next), 0);
});

test('what the cars need next is prepared first: all of them as they stand, then the small turns', () => {
  const sprites = new CarSprites(1);
  const grid = cars('#e5352b', 0, 1, 2, 3, 4, 5).map((c, i) => ({ ...c, a: 2 + i * 0.7 }));
  const turned = (by) => grid.map((c) => ({ ...c, a: c.a + by }));
  const count = (list) => {
    made = 0;
    for (const c of list) sprites.draw(ctx, c.model, c.color, c.a, 0, 0);
    return made;
  };
  for (const _ of grid) sprites.warm(grid, -1); // no time at all: one picture at a time
  assert.equal(count(grid), 0);
  for (let i = 0; i < 2 * grid.length; i++) sprites.warm(grid, -1);
  assert.equal(count(turned(0.09)) + count(turned(-0.09)), 0);
});

test('the pictures of the living table can be prepared for every track, also where no phone lies', () => {
  for (const { id } of TRACK_LIST) {
    const extras = new Extras(1);
    const { phone } = getTrack(id);
    const steps = extras.steps(phone);
    for (const step of steps) step();
    assert.equal(steps.length, phone ? 5 : 3, id);
  }
});

test('pictures of cars that left are thrown away, or a long evening would fill the memory', () => {
  const sprites = new CarSprites(1);
  const first = cars('#e5352b', 0, 1);
  sprites.warm(first, Infinity);
  assert.equal(missing(sprites, first), 0);
  sprites.warm(cars('#1f6fe0', 2, 3), Infinity);
  assert.equal(missing(sprites, first), 2 * 64);
});
