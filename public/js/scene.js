/** Things that move over the desk and are not cars. Every picture is made once per zoom level and then copied. */
import { makeRng } from '../../shared/tracks.js';
import { disc, makeCanvas, trace } from './paint.js';

const FLAKES = 70;
const CRUMPLES = 7; // pictures of the paper ball, one after the other they look like tumbling
const BALL_R = 26;
const mod = (v, n) => ((v % n) + n) % n;

/** A squeezed sheet of squared paper. */
function crumple(ctx, rng) {
  const n = 15;
  const rim = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const r = BALL_R * (0.87 + rng() * 0.15);
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
  trace(ctx, rim);
  ctx.fillStyle = '#fbfaf5';
  ctx.fill();
  ctx.save();
  ctx.clip();
  const knots = Array.from({ length: 6 }, () => [(rng() - 0.5) * 30, (rng() - 0.5) * 30]);
  rim.forEach((p, i) => {
    const k = knots[Math.floor(rng() * knots.length)];
    trace(ctx, [p, rim[(i + 1 + Math.floor(rng() * 2)) % n], k]);
    ctx.fillStyle = `rgba(70,82,112,${0.04 + rng() * 0.24})`;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  });
  ctx.strokeStyle = 'rgba(70,130,205,.5)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 5; i++) {
    const [x, y, a] = [(rng() - 0.5) * 34, (rng() - 0.5) * 34, rng() * 3];
    ctx.beginPath();
    for (const o of [-4, 2, 8]) { ctx.moveTo(x - Math.cos(a) * 9 - Math.sin(a) * o, y - Math.sin(a) * 9 + Math.cos(a) * o); ctx.lineTo(x + Math.cos(a) * 9 - Math.sin(a) * o, y + Math.sin(a) * 9 + Math.cos(a) * o); }
    ctx.stroke();
  }
  ctx.restore();
  trace(ctx, rim);
  ctx.strokeStyle = 'rgba(70,82,112,.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

/**
 * pen = { ctx, X, Y, seen, time, w, h, ox, oy }: X and Y turn a place on the desk into pixels, seen tells whether it is on
 * the screen, (ox, oy) is the corner of the screen in the picture of the desk.
 */
export class Extras {
  constructor(scale) {
    this.s = scale;
    this.art = new Map();
  }

  /** A square picture of `size` units, painted around its middle when it is needed for the first time. */
  picture(key, size, paint) {
    if (!this.art.has(key)) {
      const c = makeCanvas(size * this.s, size * this.s);
      const ctx = c.getContext('2d');
      ctx.scale(this.s, this.s);
      ctx.translate(size / 2, size / 2);
      paint(ctx);
      this.art.set(key, c);
    }
    return this.art.get(key);
  }

  glow(color, size) {
    return this.picture(`glow ${color} ${size}`, size, (ctx) => {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, size / 2);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.14, `${color}dd`);
      g.addColorStop(0.45, `${color}44`);
      g.addColorStop(1, `${color}00`);
      ctx.fillStyle = g;
      ctx.fillRect(-size / 2, -size / 2, size, size);
    });
  }

  /** The garland: the colours take turns, every bulb a little out of step. */
  lights({ ctx, X, Y, seen, time }, bulbs) {
    bulbs.forEach((b, i) => {
      if (!seen(b.x, b.y, 40)) return;
      const img = this.glow(b.c, 74);
      ctx.globalAlpha = 0.25 + 0.75 * Math.max(0, Math.sin(time * 2.4 + (i % 4) * 1.57 + Math.sin(i * 7) * 0.5));
      ctx.drawImage(img, X(b.x) - img.width / 2, Y(b.y) - img.height / 2);
    });
    ctx.globalAlpha = 1;
  }

  ball({ ctx, X, Y }, { x, y, roll }) {
    const shadow = this.picture('ball shadow', 96, (c) => {
      const g = c.createRadialGradient(0, 0, BALL_R * 0.4, 0, 0, BALL_R * 1.4);
      g.addColorStop(0, 'rgba(10,8,30,.42)');
      g.addColorStop(1, 'rgba(10,8,30,0)');
      c.fillStyle = g;
      c.fillRect(-48, -48, 96, 96);
    });
    const light = this.picture('ball light', 60, (c) => {
      const g = c.createRadialGradient(-9, -11, 3, 0, 0, BALL_R + 1);
      g.addColorStop(0, 'rgba(255,255,255,.4)');
      g.addColorStop(0.45, 'rgba(255,255,255,0)');
      g.addColorStop(1, 'rgba(30,36,66,.42)');
      disc(c, 0, 0, BALL_R - 1, g);
    });
    const k = Math.floor(roll / 24) % CRUMPLES;
    const img = this.picture(`ball ${k}`, 60, (c) => crumple(c, makeRng(k * 97 + 3)));
    const [px, py] = [X(x), Y(y)];
    ctx.drawImage(shadow, px - shadow.width / 2 + 9 * this.s, py - shadow.height / 2 + 9 * this.s);
    ctx.setTransform(1, 0, 0, 1, px, py);
    ctx.rotate(roll / 60);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(light, px - light.width / 2, py - light.height / 2);
  }

  /** Falling flakes stay over the desk while the camera moves; nothing has to be remembered between frames. */
  snow({ ctx, time, w, h, ox, oy }) {
    const img = this.picture('flake', 12, (c) => {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 6);
      g.addColorStop(0, 'rgba(255,255,255,.95)');
      g.addColorStop(0.5, 'rgba(255,255,255,.7)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(-6, -6, 12, 12);
    });
    for (let i = 0; i < FLAKES; i++) {
      const size = img.width * (0.55 + ((i * 37) % 10) / 12);
      const x = mod(i * 0.618 * w + Math.sin(time * 0.7 + i) * 26 * this.s - ox * 0.8, w + 20) - 10;
      const y = mod(i * 0.381 * h + time * (34 + (i % 5) * 11) * this.s - oy * 0.8, h + 20) - 10;
      ctx.drawImage(img, x, y, size, size);
    }
  }
}
