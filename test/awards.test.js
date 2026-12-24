import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Tally } from '../server/awards.js';
import { CAT } from '../shared/alive.js';
import { AWARDS } from '../shared/catalog.js';
import { ITEM, addCar, createWorld } from '../shared/sim.js';

/** A race where nothing moves: events are put in by hand. */
function race(cars = 3) {
  const world = createWorld({ trackId: 'desk' });
  for (let i = 1; i <= cars; i++) addCar(world, i, i, cars).bot = i > 2;
  world.time = 1;
  const tally = new Tally(world);
  const happen = (...events) => {
    world.events = events;
    tally.see();
    world.events = [];
  };
  return { world, tally, happen, times: (n, e) => { for (let i = 0; i < n; i++) happen(e); } };
}

test('titles go to whoever did the most, with the number', () => {
  const { tally, times } = race();
  times(4, { e: 'turbo', id: 1 });
  times(2, { e: 'turbo', id: 2 });
  times(3, { e: 'fall', id: 2 });
  assert.deepEqual(tally.awards(), [{ k: 'fall', id: 2, n: 3 }, { k: 'drift', id: 1, n: 4 }]);
});

test('once is no achievement', () => {
  const { tally, times } = race();
  times(1, { e: 'turbo', id: 1 });
  times(1, { e: 'fall', id: 1 });
  times(1, { e: 'spin', id: 1, by: 2 });
  assert.deepEqual(tally.awards(), []);
});

test('nobody collects everything, and there are at most four titles', () => {
  const { tally, times } = race();
  times(9, { e: 'turbo', id: 1 });
  times(9, { e: 'fall', id: 1 });
  times(9, { e: 'hit', id: 1, p: 1 });
  times(9, { e: 'use', id: 1, i: ITEM.coffee });
  times(9, { e: 'spin', id: 1, by: 2 });
  times(5, { e: 'turbo', id: 3 });
  const list = tally.awards();
  assert.ok(list.length <= 4);
  assert.equal(new Set(list.map((a) => a.id)).size, list.length);
  assert.ok(list.some((a) => a.k === 'sniper' && a.id === 2));
});

test('the cat has a favourite, and is no sniper itself', () => {
  const { tally, times } = race();
  times(2, { e: 'spin', id: 2, by: CAT });
  times(1, { e: 'spin', id: 1, by: CAT });
  assert.deepEqual(tally.awards(), [{ k: 'cat', id: 2, n: 2 }]);
  assert.equal(AWARDS.cat.text({ n: 2 }), '2 pəncə');
});

test('a person wins the tie with a bot', () => {
  const { tally, times } = race();
  times(3, { e: 'fall', id: 3 });
  times(3, { e: 'fall', id: 2 });
  assert.deepEqual(tally.awards(), [{ k: 'fall', id: 2, n: 3 }]);
});

test('from last to first is counted from the places during the race, not from the start grid', () => {
  const { world, tally, happen } = race(4);
  const place = (...totals) => { world.cars.forEach((c, i) => (c.total = totals[i])); happen(); };
  place(1, 9, 8, 7); // car 1 is last, but the race has only just begun
  world.time = 14;
  place(1, 9, 8, 7);
  place(20, 9, 8, 7);
  assert.deepEqual(tally.awards(), [{ k: 'climb', id: 1, n: 4, to: 1 }]);
});

test('the polite driver is a person who bumped into nobody while the others did', () => {
  const { tally, times } = race();
  times(6, { e: 'bump', id: 2, id2: 3, p: 0.5 });
  assert.deepEqual(tally.awards(), [{ k: 'polite', id: 1, n: 0 }]);
});

test('football: the top scorer, and whoever helped the other side', () => {
  const world = createWorld({ trackId: 'pitch', mode: 'ball' });
  for (let i = 1; i <= 4; i++) addCar(world, i, i, 4, 1, i % 2 ? 1 : 2);
  const tally = new Tally(world);
  const goal = (id, own) => { world.events = [{ e: 'goal', id, team: 1, own }]; tally.see(); };
  goal(1, false);
  goal(1, false);
  goal(2, true);
  assert.deepEqual(tally.awards(), [{ k: 'goals', id: 1, n: 2 }, { k: 'own', id: 2, n: 1 }]);
});

test('every title has a name and a text', () => {
  for (const a of Object.values(AWARDS)) {
    assert.ok(a.name.length > 3);
    assert.equal(typeof a.text({ n: 3, to: 1 }), 'string');
  }
  for (const k of ['fall', 'drift', 'climb', 'sniper', 'polite', 'coffee', 'crash', 'dizzy', 'bomb', 'goals', 'own']) assert.ok(AWARDS[k], k);
});
