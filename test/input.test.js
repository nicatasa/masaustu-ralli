import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { DRIFT, GAS, USE } from '../shared/sim.js';

/** Just enough of a page: listeners are kept so that a test can press things. */
const listeners = {};
const stickListeners = {};
const listen = (type, f) => (listeners[type] ??= []).push(f);
let finger = null; // the touch button under it
let knob = '0'; // how far the knob on the steering pad of a phone is bent
globalThis.addEventListener = listen;
globalThis.matchMedia = () => ({ matches: false });
globalThis.navigator ??= {};
globalThis.document = {
  activeElement: null,
  addEventListener() {},
  querySelector: () => ({ addEventListener: listen }),
  getElementById: () => ({ addEventListener: (type, f) => (stickListeners[type] = f), getBoundingClientRect: () => ({ left: 0, width: 300 }), style: { setProperty: (_, v) => (knob = String(v)) } }),
  elementFromPoint: () => ({ closest: () => finger && { dataset: { hold: finger } } }),
};
const { STICK, initInput, readInput, releaseAll } = await import('../public/js/input.js');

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

test('the steering pad of a phone controller: a touch steers like a button, sliding on steers like a stick', () => {
  const touch = (type, clientX, pointerId = 3) => {
    const e = { clientX, pointerId, preventDefault() {} };
    if (type === 'pointerdown') stickListeners.pointerdown(e);
    else for (const f of listeners[type]) f(e);
    return readInput().steer;
  };
  finger = null;
  assert.equal(touch('pointerdown', 40), -1); // the left half
  assert.ok(Math.abs(touch('pointermove', 40 + STICK)) < 1e-9, 'half of the way back is straight ahead');
  assert.equal(touch('pointermove', 40 + STICK * 2), 1);
  assert.equal(touch('pointermove', 40 + STICK * 9), 1); // far away: the middle comes along
  assert.ok(Math.abs(touch('pointermove', 40 + STICK * 8.5) - 0.5) < 1e-9, 'and steering back answers at once');
  assert.equal(touch('pointermove', 10, 4), 0.5, 'another finger does not steer');
  assert.equal(touch('pointerup', 0), 0);
  assert.equal(touch('pointerdown', 200), 1); // the right half
  assert.equal(knob, '1');
  releaseAll(); // a call, or the screen was locked: the thumb comes up unseen
  assert.equal(readInput().steer, 0);
  assert.equal(knob, '0', 'the knob shows how the car steers');
});

test('on a phone the steering pad also switch the car that is being watched', () => {
  for (const [clientX, key] of [[250, 'ArrowRight'], [40, 'ArrowLeft']]) {
    stickListeners.pointerdown({ clientX, pointerId: 1, preventDefault() {} });
    assert.equal(pressed.at(-1), key);
  }
});
