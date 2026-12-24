/** Keyboard, gamepad and touch, merged into one answer per simulation step. */
import { BRAKE, DRIFT, GAS, RESET, USE } from '../../shared/sim.js';

const KEYS = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Space: 'drift', ShiftLeft: 'use', ShiftRight: 'use', KeyE: 'use', Enter: 'use', KeyR: 'reset',
};

const down = new Set();
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
let active = () => false;

export const isTouch = matchMedia('(pointer: coarse)').matches;

export function initInput({ isActive, onKey }) {
  active = isActive;
  addEventListener('keydown', (e) => {
    if (typing() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.repeat && onKey(e.code)) return e.preventDefault();
    const k = KEYS[e.code];
    if (!k || !active()) return;
    e.preventDefault();
    down.add(k);
  });
  addEventListener('keyup', (e) => down.delete(KEYS[e.code]));
  addEventListener('blur', () => down.clear());
  document.addEventListener('visibilitychange', () => document.hidden && down.clear());
  for (const b of document.querySelectorAll('[data-hold]')) {
    const k = b.dataset.hold;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      down.add(k);
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => down.delete(k));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}

export const releaseAll = () => down.clear();

export function readInput() {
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
