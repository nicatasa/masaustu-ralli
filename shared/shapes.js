/** Circles and boxes that touch each other. */

export const CAR_R = 17;

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Push direction and depth when a circle touches a prop, or null. */
export function touch(o, x, y, r) {
  const dx = x - o.x;
  const dy = y - o.y;
  if (o.r) {
    const d2 = dx * dx + dy * dy;
    const R = o.r + r;
    if (d2 >= R * R) return null;
    const d = Math.sqrt(d2) || 1;
    return { nx: dx / d, ny: dy / d, depth: R - d };
  }
  const u = dx * o.cos + dy * o.sin;
  const v = -dx * o.sin + dy * o.cos;
  if (Math.abs(u) > o.hw + r || Math.abs(v) > o.hh + r) return null;
  const cu = clamp(u, -o.hw, o.hw);
  const cv = clamp(v, -o.hh, o.hh);
  let nu = u - cu;
  let nv = v - cv;
  let depth;
  const d = Math.hypot(nu, nv);
  if (d > r) return null;
  if (d > 0) {
    nu /= d;
    nv /= d;
    depth = r - d;
  } else {
    const pu = o.hw - Math.abs(u);
    const pv = o.hh - Math.abs(v);
    nu = pu < pv ? Math.sign(u) || 1 : 0;
    nv = pu < pv ? 0 : Math.sign(v) || 1;
    depth = Math.min(pu, pv) + r;
  }
  return { nx: nu * o.cos - nv * o.sin, ny: nu * o.sin + nv * o.cos, depth };
}
