/** Toy cars built from stacked slices. Every angle is drawn once and then reused as a small picture. */
import { K, makeCanvas, rectPoly, softCanvas, tint } from './paint.js';

const GLASS = '#24324b';
const DARK = '#1b1e27';
const LAMP = '#fff3c4';
const TAIL = '#ff4a3d';
const CHROME = '#cfd5de';

// crown: where it sits, [along the car, height]
// x: [back, front], w: half width, z: [bottom, top], top: [back, front, half width] when the part gets narrower, y + pair: mirrored
const wheels = (b, f, y, r = 5.5, w = 2.6) => [[b, y], [f, y]].map(([x, yy]) => ({ x: [x - r, x + r], w, z: [0, r * 1.7], y: yy, pair: 1, c: DARK, r: 2 }));
const lamps = (f, b, y, z = 5) => [
  { x: [f - 2, f + 0.6], w: 2.4, z: [z, z + 3.4], y, pair: 1, c: LAMP, r: 0.5 },
  { x: [b - 0.6, b + 2], w: 2.4, z: [z, z + 3.4], y, pair: 1, c: TAIL, r: 0.5 },
];

const MODELS = [
  { // the square classic
    crown: [-2.5, 17.5],
    parts: [...wheels(-13, 13, 9.4), { x: [-22.5, 22.5], w: 10.6, z: [3, 5.4], c: CHROME, r: 2 }, { x: [-21.5, 21.5], w: 11, z: [4, 11], c: 'body', r: 2 }, ...lamps(21.4, -21.4, 7),
      { x: [-13, 9], w: 9.8, z: [11, 17], top: [-10, 5, 8.6], c: GLASS, r: 2 }, { x: [-10, 5], w: 8.7, z: [17, 18.4], c: 'body', r: 2 }],
  },
  { // Baku cab
    crown: [-5, 20],
    parts: [...wheels(-13, 13, 9.6), { x: [-21.5, 21], w: 11, z: [3, 12], top: [-20.5, 19, 10.6], c: 'body', r: 5 }, ...lamps(20.4, -21, 7.4, 6),
      { x: [-17, 9], w: 10.2, z: [12, 19], top: [-15, 5, 9], c: GLASS, r: 4 }, { x: [-15, 5], w: 9.2, z: [19, 21], top: [-13, 3, 8], c: 'body', r: 4 }, { x: [-4, 1], w: 5, z: [21, 24], c: '#ffc21f', r: 1 }],
  },
  { // short and tall off-roader
    crown: [-7, 21],
    parts: [...wheels(-12, 12, 10, 6.6, 3), { x: [-19, 20], w: 11, z: [5, 13], c: 'body', r: 2.5 }, { x: [-20, 21], w: 11, z: [5, 7], c: DARK, r: 2 }, ...lamps(19.8, -19, 7.6, 8),
      { x: [-18, 6], w: 10, z: [13, 20], top: [-17, 3, 9], c: GLASS, r: 2 }, { x: [-17, 3], w: 9.2, z: [20, 21.6], c: 'body', r: 2 },
      { x: [-15, 1], w: 1, z: [21.6, 23.4], y: 6, pair: 1, c: DARK, r: 0 }, { x: [-15, -13], w: 7, z: [21.6, 23.4], c: DARK, r: 0 }, { x: [-7, -5], w: 7, z: [21.6, 23.4], c: DARK, r: 0 }],
  },
  { // minibus
    crown: [-5, 21],
    parts: [...wheels(-14, 14, 9.6), { x: [-23, 22.5], w: 11, z: [3, 12], c: 'body', r: 3 }, ...lamps(22, -22.6, 7.6, 6), { x: [-22.5, 21], w: 10.8, z: [12, 18.5], top: [-22, 17, 10.2], c: GLASS, r: 3 },
      { x: [-12, -9.5], w: 11, z: [12, 18.5], c: 'body', r: 0 }, { x: [-1, 1.5], w: 11, z: [12, 18.5], c: 'body', r: 0 }, { x: [-22, 17], w: 10.5, z: [18.5, 22], top: [-21, 15, 9.6], c: '#f4f4ef', r: 3 }, { x: [8, 13], w: 6, z: [22, 24], c: '#ffc21f', r: 1 }],
  },
  { // open-wheel racer
    crown: [-0.3, 13],
    parts: [...wheels(-14, 13, 9.8, 6, 3.2), { x: [18, 23], w: 11, z: [2, 4], c: 'body', r: 1 }, { x: [-18, 22], w: 4.6, z: [3, 9], top: [-17, 14, 3.4], c: 'body', r: 3 }, { x: [-13, 5], w: 8.4, z: [3, 7.6], top: [-12, 1, 6.5], c: 'body', r: 3 },
      { x: [-4, 5], w: 3.6, z: [7.6, 10], c: DARK, r: 2 }, { x: [-3.2, 2.6], w: 2.9, z: [10, 14.5], c: '#ffc21f', r: 2.6 }, { x: [-15, -5], w: 2.6, z: [9, 13.5], top: [-14, -6, 1.8], c: 'body', r: 1.5 },
      { x: [-22.5, -20.5], w: 1, z: [4, 13], y: 8, pair: 1, c: DARK, r: 0 }, { x: [-24, -18.5], w: 10.4, z: [13, 15], c: 'body', r: 1 }],
  },
  { // roadster
    crown: [-4, 14.5],
    parts: [...wheels(-13, 13, 9.6), { x: [-21.5, 22], w: 11, z: [3, 10], top: [-21, 20.5, 10.6], c: 'body', r: 6 }, ...lamps(20.6, -21, 7, 5.6), { x: [-13, 5], w: 8.6, z: [9.6, 10.4], c: '#7a3f22', r: 3 },
      { x: [-11, -7.5], w: 3, z: [10.4, 15], y: 4.2, pair: 1, c: '#a8572f', r: 1.2 }, { x: [-6, -2], w: 2.1, z: [10.4, 16], y: 4.2, pair: 1, c: '#f0c39a', r: 2 }, { x: [4, 7], w: 9.4, z: [10, 15.4], top: [2, 3.4, 8.4], c: '#9fc4e8', r: 1 }],
  },
];

const mix = (a, b, t) => a + (b - a) * t;

/** Where the lower edge of a crown is on the screen, in units from the middle of the car. */
export function crownSpot(model, angle) {
  const [x, z] = MODELS[model].crown;
  return [x * Math.cos(angle), x * Math.sin(angle) - z * K];
}

/** Draw a car standing at (0,0) of the context; one unit = `s` pixels. */
export function drawCar(ctx, model, color, angle, s) {
  const slices = [];
  MODELS[model].parts.forEach((p, order) => {
    const col = p.c === 'body' ? color : p.c;
    const steps = Math.max(1, Math.ceil((p.z[1] - p.z[0]) * K * s));
    const outline = (b, f, w) => ({ mid: (b + f) / 2, pts: rectPoly(((f - b) / 2) * s, w * s, angle, p.r * s) });
    const same = p.top ? null : outline(...p.x, p.w); // most parts are as wide at the top as at the bottom
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const { mid, pts } = same ?? outline(mix(p.x[0], p.top[0], t), mix(p.x[1], p.top[1], t), mix(p.w, p.top[2], t));
      for (const y of p.pair ? [p.y, -p.y] : [0]) slices.push({ z: mix(p.z[0], p.z[1], t), order, cap: i === steps, mid, pts, y, col });
    }
  });
  slices.sort((a, b) => a.z - b.z || a.order - b.order);
  const c = Math.cos(angle);
  const sn = Math.sin(angle);
  const fills = new Map();
  for (const l of slices) {
    const cx = (l.mid * c - l.y * sn) * s;
    const cy = (l.mid * sn + l.y * c - l.z * K) * s;
    ctx.beginPath();
    for (const [x, y] of l.pts) ctx.lineTo(cx + x, cy + y);
    ctx.closePath();
    if (l.cap) ctx.fillStyle = tint(l.col, 0.14);
    else {
      if (!fills.has(l.col)) {
        const g = ctx.createLinearGradient(-20 * s, 0, 20 * s, 0);
        g.addColorStop(0, tint(l.col, -0.12));
        g.addColorStop(0.5, tint(l.col, -0.3));
        g.addColorStop(1, tint(l.col, -0.5));
        fills.set(l.col, g);
      }
      ctx.fillStyle = fills.get(l.col);
    }
    ctx.fill();
  }
}

const FRAMES = 64;
const STEP = (Math.PI * 2) / FRAMES;
const turnOf = (n) => ((n % FRAMES) + FRAMES) % FRAMES;
const REACH = 27;
const HEAD = 26;

/** Lazily filled picture cache for one zoom level. */
export class CarSprites {
  constructor(scale) {
    this.s = scale;
    this.sheets = new Map();
    const w = 62;
    this.shadow = softCanvas(w * 2 * scale, w * 2 * scale, (ctx) => {
      ctx.scale(scale, scale);
      ctx.translate(w, w);
      ctx.shadowColor = 'rgba(8,6,20,.55)';
      ctx.shadowBlur = 7 * scale;
      ctx.shadowOffsetX = 1000 * scale;
      ctx.beginPath();
      ctx.roundRect(-22 - 1000, -11, 44, 22, 5);
      ctx.fill();
    });
  }

  frame(model, color, i) {
    const key = `${model}${color}`;
    if (!this.sheets.has(key)) this.sheets.set(key, []);
    const sheet = this.sheets.get(key);
    if (!sheet[i]) {
      const c = makeCanvas(REACH * 2 * this.s, (REACH * 2 + HEAD) * this.s);
      const ctx = c.getContext('2d');
      ctx.translate(REACH * this.s, (REACH + HEAD) * this.s);
      drawCar(ctx, model, color, i * STEP, this.s);
      sheet[i] = c;
    }
    return sheet[i];
  }

  /** Prepare missing angles a few at a time, the nearest first, so that a bend does not have to wait for them. True: all are there. */
  warm(cars, budget) {
    const looks = new Map(cars.map((c) => [`${c.model}${c.color}`, c]));
    const all = [...looks.keys()].join();
    if (this.ready === all) return true;
    for (const key of this.sheets.keys()) if (!looks.has(key)) this.sheets.delete(key); // left over from the last race
    const end = performance.now() + budget;
    for (let turn = 0; turn <= FRAMES / 2; turn++)
      for (const [key, { model, color, a }] of looks)
        for (const n of [Math.round(a / STEP) + turn, Math.round(a / STEP) - turn]) {
          if (this.sheets.get(key)?.[turnOf(n)]) continue;
          this.frame(model, color, turnOf(n));
          if (performance.now() > end) return false;
        }
    this.ready = all;
    return true;
  }

  /** (x, y) in screen pixels is the point on the ground under the car. */
  draw(ctx, model, color, angle, x, y, z = 0, size = 1) {
    const n = Math.round(angle / STEP);
    const img = this.frame(model, color, turnOf(n));
    const c = Math.cos(angle - n * STEP) * size;
    const s = Math.sin(angle - n * STEP) * size;
    ctx.setTransform(c, s, -s, c, x, y - z * K * this.s);
    ctx.drawImage(img, -REACH * this.s, -(REACH + HEAD) * this.s);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  drawShadow(ctx, angle, x, y, z = 0) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const d = (2.5 + z * 0.5) * this.s;
    ctx.globalAlpha = Math.max(0.25, 1 - z / 90);
    ctx.setTransform(c, s, -s, c, x + d, y + d);
    ctx.drawImage(this.shadow, -this.shadow.width / 2, -this.shadow.height / 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  }
}
