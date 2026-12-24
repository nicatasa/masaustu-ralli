import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { DRIFT, GAS, USE } from '../shared/sim.js';

/** Just enough of a page: listeners are kept so that a test can press things. */
const listeners = {};
const listen = (type, f) => (listeners[type] ??= []).push(f);
let finger = null; // the touch button under it
globalThis.addEventListener = listen;
globalThis.matchMedia = () => ({ matches: false });
globalThis.navigator ??= {};
globalThis.document = {
  activeElement: null,
  addEventListener() {},
  querySelector: () => ({ addEventListener: listen }),
  elementFromPoint: () => ({ closest: () => finger && { dataset: { hold: finger } } }),
};
const { initInput, readInput, releaseAll } = await import('../public/js/input.js');

const pressed = [];
initInput({ isActive: () => true, onKey: (code) => (pressed.push(code), false) });
beforeEach(releaseAll);

function fire(type, props) {
  const e = { prevented: false, preventDefault() { this.prevented = true; }, ...props };
  for (const f of listeners[type]) f(e);
  return e;
}

test('letting go of one of two keys for the same thing does not stop it', () => {
  fire('keydown', { code: 'ArrowUp' });
  fire('keydown', { code: 'KeyW' });
  fire('keyup', { code: 'KeyW' });
  assert.equal(readInput().keys, GAS);
  fire('keyup', { code: 'ArrowUp' });
  assert.equal(readInput().keys, 0);
});

test('both Shift keys at once: Windows tells nothing about the first one that comes up', () => {
  fire('keydown', { code: 'ShiftLeft', key: 'Shift' });
  fire('keydown', { code: 'ShiftRight', key: 'Shift' });
  fire('keyup', { code: 'ShiftRight', key: 'Shift' });
  readInput();
  assert.equal(readInput().keys, 0);
});

test('a tap counts even if it is over before a slow computer looks', () => {
  fire('keydown', { code: 'KeyE' });
  fire('keyup', { code: 'KeyE' });
  assert.equal(readInput().keys, USE);
  assert.equal(readInput().keys, 0);
});

test('leaving the window lets go of everything', () => {
  fire('keydown', { code: 'ArrowUp' });
  fire('blur');
  assert.equal(readInput().keys, 0);
});

test('drifting with the space bar does not click the button that was clicked last', () => {
  fire('keydown', { code: 'Space' });
  assert.equal(readInput().keys, DRIFT);
  assert.ok(fire('keyup', { code: 'Space' }).prevented, 'older versions of Firefox click the focused button when space comes up');
  assert.ok(!fire('keyup', { code: 'Tab' }).prevented);
});

test('a thumb slides from one touch button to the next, and may leave it a little', () => {
  finger = 'left';
  fire('pointerdown', { pointerId: 7 });
  assert.equal(readInput().steer, -1);
  finger = null;
  fire('pointermove', { pointerId: 7 });
  assert.equal(readInput().steer, -1);
  finger = 'right';
  fire('pointermove', { pointerId: 7 });
  assert.equal(readInput().steer, 1);
  fire('pointerup', { pointerId: 7 });
  assert.equal(readInput().steer, 0);
  fire('pointermove', { pointerId: 7 }); // a mouse only passing by
  assert.equal(readInput().steer, 0);
});

test('on a phone the steering buttons also switch the car that is being watched', () => {
  finger = 'right';
  fire('pointerdown', { pointerId: 1 });
  assert.equal(pressed.at(-1), 'ArrowRight');
});
