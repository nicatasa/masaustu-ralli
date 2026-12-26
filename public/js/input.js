/** Keyboard, gamepad and touch, merged into one answer per simulation step. */
import { BRAKE, DRIFT, GAS, RESET, USE, steerTowards } from '../../shared/sim.js';

const KEYS = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Space: 'drift', ShiftLeft: 'use', ShiftRight: 'use', KeyE: 'use', Enter: 'use', KeyR: 'reset',
};

/** What is pressed now (key or finger) and what it does. Two keys may do the same thing. */
const held = new Map();
/** Pressed since the last look, even if it is up again: a slow computer looks only a few times per second. */
const tapped = new Set();
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
let active = () => false;

/** The thumb that steers on a phone, and the point around which it does: { id, x, y, midX, midY }. */
let stick = null;
let plate = null; // what it lies on
/** How a phone steers. aim: the thumb shows where on the picture to go. wheel: it slides to the sides. keys: two halves. tilt: the phone itself. */
export const WAYS = ['aim', 'wheel', 'keys', 'tilt'];
let way = 'wheel';
const halves = new Map(); // keys: the half under each thumb, -1 or 1. The last one that came down counts
let push = 0;
let pushed = 0;
let lean = null; // tilt: -1 to 1, null as long as the phone does not tell
export const STICK = 64; // pixels from the middle to full steering
const REST = 0.12; // a thumb never lies quite still
const AIM_REST = 0.25;
const RAMP = 20; // steps until a half of the pad steers with all its force: a tap only corrects
const LEAN = 0.45; // sine of the angle for full steering, about 27 degrees

/** How far the thumb is from the middle, 1 is all the way. As a wheel only the sides count. */
const pull = () => (stick ? { x: (stick.x - stick.midX) / STICK, y: way === 'aim' ? (stick.y - stick.midY) / STICK : 0 } : { x: 0, y: 0 });

/** Fine near the middle, everything at the end. */
function wheel(x) {
  const far = Math.max(0, Math.abs(x) - REST) / (1 - REST);
  return Math.sign(x) * Math.min(1, far) ** 1.6;
}

function thumb(next) {
  stick = next;
  const { x, y } = pull();
  knob(x, y);
}

function knob(x, y = 0) {
  plate?.style.setProperty('--x', x);
  plate?.style.setProperty('--y', y);
}

const sideOf = (x) => {
  const { left, width } = plate.getBoundingClientRect();
  return x < left + width / 2 ? -1 : 1;
};

/** Another thumb came or went, or slid over: which half counts now? */
function weigh() {
  const side = [...halves.values()].at(-1) ?? 0;
  if (side !== push) pushed = 0;
  push = side;
  knob(push);
}

/** How far the phone leans to the side, however it is held: what gravity does along the lower edge of the picture. */
function onLean({ beta, gamma }) {
  if (beta === null || gamma === null) return;
  const [b, g] = [(beta * Math.PI) / 180, (gamma * Math.PI) / 180];
  const [x, y] = [Math.cos(b) * Math.sin(g), Math.sin(b)];
  const side = { 0: x, 90: y, 180: -x, 270: -y }[globalThis.screen?.orientation?.angle ?? 0] ?? x;
  lean = Math.max(-1, Math.min(1, side / LEAN));
  knob(lean);
}

export const canTilt = () => globalThis.isSecureContext === true && 'DeviceOrientationEvent' in globalThis;

/** An iPhone asks its owner first, and only after a touch. False if the answer was no. */
export async function askTilt() {
  try {
    return (await globalThis.DeviceOrientationEvent.requestPermission?.()) !== 'denied';
  } catch {
    return false;
  }
}

/** The middle comes along when the thumb goes too far: the way back answers at once. */
function drag(x, y) {
  const [dx, dy] = [x - stick.midX, y - stick.midY];
  const far = way === 'aim' ? Math.hypot(dx, dy) : Math.abs(dx);
  const rest = far > STICK ? 1 - STICK / far : 0;
  thumb({ ...stick, x, y, midX: stick.midX + dx * rest, midY: stick.midY + dy * rest });
}

/** On a phone, if somebody wants it so: the car accelerates by itself. */
let auto = false;
export const setAuto = (on) => (auto = on);

export function setWay(next) {
  if (next === way) return;
  if (way === 'tilt') removeEventListener('deviceorientation', onLean);
  way = next;
  lean = null;
  halves.clear();
  weigh();
  if (way === 'tilt') addEventListener('deviceorientation', onLean);
  thumb(null);
}

export const isTouch = matchMedia('(pointer: coarse)').matches;

function press(by, action) {
  if (!action) return;
  held.set(by, action);
  tapped.add(action);
}

export function initInput({ isActive, onKey }) {
  active = isActive;
  addEventListener('keydown', (e) => {
    if (typing() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.repeat && onKey(e.code)) return e.preventDefault();
    const k = KEYS[e.code];
    if (!k || !active()) return;
    e.preventDefault();
    press(e.code, k);
  });
  addEventListener('keyup', (e) => {
    // with both Shift keys down Windows tells nothing about the first one that comes up
    const up = e.key === 'Shift' ? ['ShiftLeft', 'ShiftRight'] : [e.code];
    // older versions of Firefox click the focused button when the space bar comes up
    if (up.filter((code) => held.delete(code)).length) e.preventDefault();
  });
  addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => document.hidden && releaseAll());

  // a thumb slides from one button to the next, and beside them it keeps the last one
  const pads = document.querySelector('.touch');
  const under = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-hold]')?.dataset.hold;
  pads.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const k = under(e);
    press(e.pointerId, k);
    onKey(Object.keys(KEYS).find((code) => KEYS[code] === k));
  });
  pads.addEventListener('contextmenu', (e) => e.preventDefault());

  // eyes are on the race, not on the thumb: the middle is wherever it comes down, so a touch alone turns nothing
  plate = document.getElementById('stick');
  plate.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const side = sideOf(e.clientX);
    onKey(side < 0 ? 'ArrowLeft' : 'ArrowRight'); // whoever is out switches the car that is being watched
    if (way === 'keys') {
      halves.set(e.pointerId, side);
      return weigh();
    }
    if (way === 'tilt' && lean === null) askTilt(); // after a reload an iPhone wants to be asked again
    thumb({ id: e.pointerId, x: e.clientX, y: e.clientY, midX: e.clientX, midY: e.clientY });
  });
  addEventListener('pointermove', (e) => {
    if (halves.has(e.pointerId)) {
      halves.set(e.pointerId, sideOf(e.clientX));
      weigh();
    } else if (stick?.id === e.pointerId) drag(e.clientX, e.clientY);
    else if (held.has(e.pointerId)) press(e.pointerId, under(e));
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => {
    held.delete(e.pointerId);
    if (halves.delete(e.pointerId)) weigh();
    if (stick?.id === e.pointerId) thumb(null);
  });
}

export function releaseAll() {
  thumb(null);
  halves.clear();
  weigh();
  held.clear();
  tapped.clear();
}

/** car: the one that is driven, only needed to aim. */
export function readInput(car) {
  const down = new Set([...held.values(), ...tapped]);
  tapped.clear();
  let steer = (down.has('right') ? 1 : 0) - (down.has('left') ? 1 : 0);
  let keys = (down.has('up') ? GAS : 0) | (down.has('down') ? BRAKE : 0) | (down.has('drift') ? DRIFT : 0) | (down.has('use') ? USE : 0) | (down.has('reset') ? RESET : 0);
  if (auto && !down.has('down')) keys |= GAS;
  if (way === 'tilt' && lean !== null) steer = wheel(lean) || steer;
  else if (push) steer = push * Math.min(1, 0.3 + (0.7 * ++pushed) / RAMP);
  else if (stick) {
    const { x, y } = pull();
    steer = way !== 'aim' ? wheel(x) : car && Math.hypot(x, y) > AIM_REST ? steerTowards(car, Math.atan2(y, x)) : 0; // also a phone that does not tell how it leans
  }
  const pad = navigator.getGamepads?.().find((p) => p?.connected);
  if (pad) {
    const x = pad.axes[0] ?? 0;
    if (Math.abs(x) > 0.15) steer = x;
    const b = (i) => (pad.buttons[i]?.value ?? 0) > 0.3;
    if (b(14)) steer = -1;
    if (b(15)) steer = 1;
    if (b(7) || b(0)) keys |= GAS;
    if (b(6)) keys |= BRAKE;
    if (b(5) || b(1)) keys |= DRIFT;
    if (b(2) || b(4)) keys |= USE;
    if (b(8)) keys |= RESET;
  }
  return { steer: Math.max(-1, Math.min(1, steer)), keys };
}
