/** Keyboard, gamepad and touch, merged into one answer per simulation step. */
import { BRAKE, DRIFT, GAS, RESET, USE } from '../../shared/sim.js';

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
  addEventListener('pointermove', (e) => held.has(e.pointerId) && press(e.pointerId, under(e)));
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => held.delete(e.pointerId));
}

export function releaseAll() {
  held.clear();
  tapped.clear();
}

export function readInput() {
  const down = new Set([...held.values(), ...tapped]);
  tapped.clear();
  let steer = (down.has('right') ? 1 : 0) - (down.has('left') ? 1 : 0);
  let keys = (down.has('up') ? GAS : 0) | (down.has('down') ? BRAKE : 0) | (down.has('drift') ? DRIFT : 0) | (down.has('use') ? USE : 0) | (down.has('reset') ? RESET : 0);
  if (isTouch && !down.has('down')) keys |= GAS; // phones accelerate by themselves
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
