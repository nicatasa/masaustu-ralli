/** Things that move over the desk and are not cars. Every picture is made once per zoom level and then copied. */
import { makeCanvas } from './paint.js';

const FLAKES = 70;
const mod = (v, n) => ((v % n) + n) % n;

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
