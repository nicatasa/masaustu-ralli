import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CarSprites } from '../public/js/cars.js';

/** Canvases that swallow every call; only their number matters here. */
let made = 0;
const ctx = new Proxy({}, { get: () => () => ctx, set: () => true });
globalThis.document = { createElement: () => (made++, { width: 0, height: 0, getContext: () => ctx }) };

const cars = (color, ...models) => models.map((model) => ({ model, color }));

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

test('pictures of cars that left are thrown away, or a long evening would fill the memory', () => {
  const sprites = new CarSprites(1);
  const first = cars('#e5352b', 0, 1);
  sprites.warm(first, Infinity);
  assert.equal(missing(sprites, first), 0);
  sprites.warm(cars('#1f6fe0', 2, 3), Infinity);
  assert.equal(missing(sprites, first), 2 * 64);
});
