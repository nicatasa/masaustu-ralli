/** Small drawing kit: oblique projection (height goes up the screen), shaded solids, soft shadows. */
export const K = 0.6; // how many units up the screen one unit of height is
export const CONFETTI = ['#ffc21f', '#ffffff', '#e5352b', '#1f6fe0', '#17a35b'];

export function tint(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
  return `rgb(${ch.join(',')})`;
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/**
 * A picture with soft shadows, painted by the processor and then copied. Some graphics cards (Intel Iris Xe for one)
 * draw broken shadows when several such pictures are painted at the same moment.
 */
export function softCanvas(w, h, draw, options) {
  const soft = makeCanvas(w, h);
  draw(soft.getContext('2d', { ...options, willReadFrequently: true }));
  const c = makeCanvas(w, h);
  c.getContext('2d', options).drawImage(soft, 0, 0);
  soft.width = soft.height = 0; // give the memory back right away
  return c;
}

export function rectPoly(hw, hh, a = 0, r = 0) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const pts = [];
  const corners = [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]];
  for (const [sx, sy, q] of corners) {
    const steps = r > 0 ? 4 : 0;
    for (let i = 0; i <= steps; i++) {
      const t = ((q + (steps ? i / steps : 0)) * Math.PI) / 2;
      const x = sx * (hw - r) + r * Math.cos(t);
      const y = sy * (hh - r) + r * Math.sin(t);
      pts.push([x * c - y * s, x * s + y * c]);
    }
  }
  return pts;
}

export function trace(ctx, pts, dx = 0, dy = 0) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + dx, y + dy) : ctx.moveTo(x + dx, y + dy)));
  ctx.closePath();
}

/** Shadows ignore the transform, so they are scaled by hand. Light comes from the top left. */
export function shadowed(ctx, h, draw) {
  const m = ctx.getTransform();
  const s = Math.hypot(m.a, m.b);
  ctx.save();
  ctx.shadowColor = 'rgba(10,8,20,.5)';
  ctx.shadowBlur = (5 + h * 0.4) * s;
  ctx.shadowOffsetX = (3 + h * 0.4) * s;
  ctx.shadowOffsetY = (3 + h * 0.28) * s;
  draw();
  ctx.restore();
}

/** A solid with a flat top. Sides that face the viewer get their own shade. */
export function prism(ctx, pts, h, color, shadow = true) {
  const up = h * K;
  if (shadow) shadowed(ctx, h, () => { trace(ctx, pts); ctx.fillStyle = tint(color, -0.5); ctx.fill(); });
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    const nx = y1 - y0;
    const ny = x0 - x1;
    if (ny <= 0) continue;
    const len = Math.hypot(nx, ny) || 1;
    ctx.beginPath();
    ctx.moveTo(x0, y0 + 0.4);
    ctx.lineTo(x1, y1 + 0.4);
    ctx.lineTo(x1, y1 - up);
    ctx.lineTo(x0, y0 - up);
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = tint(color, -0.28 - 0.22 * (nx / len));
    ctx.lineWidth = 0.6;
    ctx.fill();
    ctx.stroke();
  }
  trace(ctx, pts, 0, -up);
  ctx.fillStyle = color;
  ctx.fill();
}

export function box(ctx, o, h, color, r = 3, shadow = true) {
  prism(ctx, rectPoly(o.hw, o.hh, o.a, r), h, color, shadow);
}

/** Draw decoration in the plane of a prop's top (or at height h). */
export function onTop(ctx, o, h, draw) {
  ctx.save();
  ctx.translate(0, -h * K);
  ctx.rotate(o.a);
  draw(ctx);
  ctx.restore();
}

/** Upright cylinder: r at the bottom, rt at the top. */
export function cylinder(ctx, r, rt, h, color, shadow = true) {
  const up = h * K;
  if (shadow) shadowed(ctx, h, () => disc(ctx, 0, 0, r, tint(color, -0.5)));
  const g = ctx.createLinearGradient(-r, 0, r, 0);
  g.addColorStop(0, tint(color, -0.08));
  g.addColorStop(0.3, tint(color, 0.18));
  g.addColorStop(1, tint(color, -0.45));
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI);
  ctx.lineTo(-rt, -up);
  ctx.arc(0, -up, rt, Math.PI, 0, true);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  disc(ctx, 0, -up, rt, tint(color, 0.12));
}

export function disc(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function ringLine(ctx, x, y, r, w, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}

export function rr(ctx, x, y, w, h, r, fill) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Irregular puddle outline. */
export function blob(ctx, r, rng, wobble = 0.22) {
  const n = 11;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const d = r * (1 - wobble / 2 + rng() * wobble);
    return [Math.cos(a) * d, Math.sin(a) * d];
  });
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % n];
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    if (i) ctx.quadraticCurveTo(x0, y0, mx, my);
    else ctx.moveTo(mx, my);
  }
  const [x0, y0] = pts[0];
  ctx.quadraticCurveTo(x0, y0, (x0 + pts[1][0]) / 2, (y0 + pts[1][1]) / 2);
  ctx.closePath();
}
