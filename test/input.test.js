import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { BRAKE, DRIFT, GAS, USE } from '../shared/sim.js';

/** Just enough of a page: listeners are kept so that a test can press things. */
const listeners = {};
const stickListeners = {};
const listen = (type, f) => (listeners[type] ??= []).push(f);
let finger = null; // the touch button under it
let knob = 0; // how far the knob on the steering pad of a phone is bent
globalThis.addEventListener = listen;
globalThis.removeEventListener = (type, f) => listeners[type].splice(listeners[type].indexOf(f), 1);
globalThis.matchMedia = () => ({ matches: false });
globalThis.navigator ??= {};
globalThis.document = {
  activeElement: null,
  addEventListener() {},
  querySelector: () => ({ addEventListener: listen }),
  getElementById: () => ({ addEventListener: (type, f) => (stickListeners[type] = f), getBoundingClientRect: () => ({ left: 0, width: 300 }), style: { setProperty: (name, v) => name === '--x' && (knob = v) } }),
  elementFromPoint: () => ({ closest: () => finger && { dataset: { hold: finger } } }),
};
const { STICK, initInput, readInput, releaseAll, setAuto, setWay } = await import('../public/js/input.js');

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

test('the car only goes when somebody wants it to; a phone may do it by itself if asked', () => {
  finger = null;
  assert.equal(readInput().keys, 0);
  finger = 'up';
  fire('pointerdown', { pointerId: 8 });
  assert.equal(readInput().keys, GAS);
  finger = 'down';
  fire('pointermove', { pointerId: 8 });
  readInput(); // the gas was still a tap
  assert.equal(readInput().keys, BRAKE);
  setAuto(true);
  assert.equal(readInput().keys, BRAKE);
  fire('pointerup', { pointerId: 8 });
  assert.equal(readInput().keys, GAS);
  setAuto(false);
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

const touch = (type, clientX, clientY = 100, pointerId = 3) => {
  const e = { clientX, clientY, pointerId, preventDefault() {} };
  if (type === 'pointerdown') stickListeners.pointerdown(e);
  else for (const f of listeners[type]) f(e);
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('the steering pad as a wheel: a touch alone turns nothing, a small move turns a little', () => {
  finger = null;
  const at = (x) => (touch('pointermove', x), readInput().steer);
  for (const from of [20, 280]) {
    touch('pointerdown', from);
    assert.equal(readInput().steer, 0, 'wherever the thumb comes down');
    assert.equal(at(from + 5), 0, 'a thumb never lies quite still');
    const [little, half] = [at(from + STICK * 0.3), at(from + STICK / 2)];
    assert.ok(little > 0 && little < 0.12 && half > little && half < 0.35, `${little} ${half}`);
    assert.equal(at(from + STICK), 1);
    assert.equal(knob, 1);
    assert.equal(at(from - STICK), -1);
    at(from - STICK * 9); // far away: the middle comes along
    near(at(from - STICK * 8), 0);
    touch('pointermove', 0, 100, 4);
    near(readInput().steer, 0);
    touch('pointerup', 0);
    assert.equal(readInput().steer, 0);
  }
  touch('pointerdown', 100);
  at(200);
  releaseAll(); // a call, or the screen was locked: the thumb comes up unseen
  assert.equal(readInput().steer, 0);
  assert.equal(knob, 0, 'the knob shows how the car steers');
});

test('the steering pad as a direction: the car turns the short way to where the thumb points', () => {
  setWay('aim');
  const car = (a) => ({ a, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, drift: 0 });
  touch('pointerdown', 100);
  assert.equal(readInput(car(0)).steer, 0);
  touch('pointermove', 100, 100 + STICK); // down on the screen
  assert.equal(readInput(car(0)).steer, 1);
  assert.equal(readInput(car(Math.PI)).steer, -1);
  near(readInput(car(Math.PI / 2)).steer, 0);
  assert.equal(readInput().steer, 0, 'nobody drives');
  touch('pointerup', 0);
  assert.equal(readInput(car(0)).steer, 0, 'straight ahead without a thumb');
  setWay('wheel');
});

test('the steering pad as two buttons: a tap corrects, holding steers with all force', () => {
  setWay('keys');
  touch('pointerdown', 40);
  const first = readInput().steer;
  assert.ok(first < -0.2 && first > -0.5, String(first));
  for (let i = 0; i < 30; i++) readInput();
  assert.equal(readInput().steer, -1);
  touch('pointermove', 260); // the thumb slides over
  assert.ok(readInput().steer > 0.2 && readInput().steer < 0.5);
  touch('pointerdown', 40, 100, 9); // the other thumb is quicker than the first one is up
  assert.ok(readInput().steer < 0);
  assert.equal(knob, -1);
  touch('pointerup', 40, 100, 9);
  assert.ok(readInput().steer > 0, 'the first one still lies there');
  touch('pointerdown', 40, 100, 9);
  touch('pointerup', 260);
  assert.ok(readInput().steer < 0);
  releaseAll();
  assert.equal(readInput().steer, 0);
  setWay('wheel');
});

test('leaning the phone steers, whichever way it is held', () => {
  setWay('tilt');
  touch('pointerdown', 100);
  touch('pointermove', 100 + STICK);
  assert.equal(readInput().steer, 1, 'a phone that does not tell how it leans is a wheel');
  touch('pointerup', 0);
  const held = (angle, beta, gamma) => {
    globalThis.screen = { orientation: { angle } };
    for (const f of listeners.deviceorientation) f({ beta, gamma });
    return readInput().steer;
  };
  assert.equal(held(0, 40, 0), 0, 'upright and level');
  assert.equal(held(0, 0, 40), 1);
  assert.equal(held(0, 0, -40), -1);
  for (const gamma of [-30, -89, 89]) { // lying on its side, flat or facing the driver
    assert.equal(held(90, 40, gamma), 1);
    assert.equal(held(270, 40, gamma), -1);
    assert.equal(held(90, 2, gamma), 0, 'hands are never quite level');
  }
  const little = held(90, 12, -60);
  assert.ok(little > 0 && little < 0.4, String(little));
  setWay('wheel');
  assert.equal(listeners.deviceorientation.length, 0);
  assert.equal(readInput().steer, 0);
});

test('on a phone the steering pad also switch the car that is being watched', () => {
  for (const [clientX, key] of [[250, 'ArrowRight'], [40, 'ArrowLeft']]) {
    stickListeners.pointerdown({ clientX, pointerId: 1, preventDefault() {} });
    assert.equal(pressed.at(-1), key);
  }
});
