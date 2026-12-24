/** Things that move over the desk and are not cars. Every picture is made once per zoom level and then copied. */
import { PAW, RING, pawAt } from '../../shared/alive.js';
import { BALL_R } from '../../shared/ball.js';
import { clamp } from '../../shared/shapes.js';
import { makeRng } from '../../shared/tracks.js';
import { K, disc, makeCanvas, rr, softCanvas, trace } from './paint.js';

const FLAKES = 70;
const CRUMPLES = 7; // pictures of the paper ball, one after the other they look like tumbling
const ARM = 1150; // from the paw to where the arm fades out, far beside the desk
const ARM_H = 150;
const TOES = [[20, -28], [35, -10], [35, 10], [20, 28]];
const mod = (v, n) => ((v % n) + n) % n;

/** The outline of the arm of the cat, seen from above. The paw is at 0, 0 and points to the right. */
function armPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(-ARM, -58);
  ctx.bezierCurveTo(-700, -50, -330, -44, -170, -35);
  ctx.bezierCurveTo(-90, -31, -52, -30, -22, -40);
  ctx.bezierCurveTo(-6, -46, 8, -45, 20, -42);
  for (const [x, y] of TOES) ctx.arc(x, y, 14.5, -1.5 + y / 40, 1.5 + y / 40);
  ctx.bezierCurveTo(8, 45, -6, 46, -22, 40);
  ctx.bezierCurveTo(-52, 30, -90, 31, -170, 35);
  ctx.bezierCurveTo(-330, 44, -700, 50, -ARM, 58);
  ctx.closePath();
}

function paintArm(ctx) {
  for (const [x, y] of TOES) {
    trace(ctx, [[x + 11, y - 4 + y * 0.06], [x + 25, y + y * 0.14], [x + 11, y + 4 + y * 0.06]]);
    ctx.fillStyle = '#e8e2d6';
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,40,20,.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  armPath(ctx);
  ctx.fillStyle = '#f0a04a';
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#cf7629';
  for (let x = -128; x > -ARM; x -= 74) {
    // stripes from both sides that do not quite meet
    for (const side of [-1, 1]) {
      const [a, b] = [x + side * 9, 8 + ((x * -7) % 13)];
      ctx.beginPath();
      ctx.moveTo(a - 15, side * 62);
      ctx.quadraticCurveTo(a - 16, side * 26, a + 9, side * b);
      ctx.quadraticCurveTo(a + 6, side * 30, a + 15, side * 62);
      ctx.fill();
    }
  }
  // a white sock with a ragged edge
  ctx.beginPath();
  ctx.moveTo(80, -70);
  for (let y = -70, k = 0; y <= 70; y += 10, k++) ctx.lineTo(k % 2 ? -66 : -84, y);
  ctx.lineTo(80, 70);
  ctx.fillStyle = '#fffaf1';
  ctx.fill();
  const round = ctx.createLinearGradient(0, -56, 0, 56); // darker towards both edges
  round.addColorStop(0, 'rgba(70,30,20,.42)');
  round.addColorStop(0.3, 'rgba(70,30,20,0)');
  round.addColorStop(0.7, 'rgba(70,30,20,0)');
  round.addColorStop(1, 'rgba(70,30,20,.42)');
  ctx.fillStyle = round;
  ctx.fillRect(-ARM, -70, ARM + 90, 140);
  ctx.restore();
  ctx.beginPath();
  for (const y of [-19, 0, 19]) {
    ctx.moveTo(48 - Math.abs(y) * 0.35, y);
    ctx.lineTo(25 - Math.abs(y) * 0.2, y * 0.9);
  }
  ctx.strokeStyle = 'rgba(120,84,60,.6)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.stroke();
  armPath(ctx);
  ctx.strokeStyle = 'rgba(80,40,14,.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  const far = ctx.createLinearGradient(-ARM, 0, -ARM + 260, 0);
  far.addColorStop(0, '#000');
  far.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = far;
  ctx.fillRect(-ARM, -75, 260, 150);
}

/**
 * How the arm looks n ticks after it showed up: where the paw is, how high, and which way it points. It slides in, waits
 * behind the place it has chosen, strikes, sweeps over the desk with the shoulder standing still, and is gone.
 */
function gesture(paw, n) {
  const { warn, sweep, rest, back } = PAW;
  const { x, y } = pawAt(paw, n);
  const [cos, sin] = [Math.cos(paw.a), Math.sin(paw.a)];
  const [bx, by] = [paw.x - cos * 900, paw.y - sin * 900];
  const come = 1 - clamp(n / 26, 0, 1);
  const leave = clamp((n - warn - sweep - rest) / back, 0, 1);
  const lift = clamp((n - 56) / 10, 0, 1);
  const fall = clamp((n - warn + 7) / 7, 0, 1);
  const a = Math.atan2(y - by, x - bx) + (fall ? 0 : Math.sin(n * 0.33) * 0.012);
  const d = -800 * (come * come + leave * leave) - 165 * (1 - fall * fall);
  return { x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, a, z: (90 + 40 * lift) * (1 - fall * fall) + 80 * leave };
}

/** The screen of the phone during a call. */
function paintCall(ctx, { hw, hh }) {
  rr(ctx, -hw, -hh, hw * 2, hh * 2, 8, '#1a1d26');
  rr(ctx, -hw + 4, -hh + 4, hw * 2 - 8, hh * 2 - 8, 6, '#2b82ff');
  disc(ctx, -hw + 22, 0, 12, 'rgba(255,255,255,.95)');
  disc(ctx, -hw + 22, -3, 4.6, '#2b5fb8');
  ctx.beginPath();
  ctx.arc(-hw + 22, 9, 7.5, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 15px Onest, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('Müdir', -hw + 40, 1);
  disc(ctx, hw - 18, -11, 9, '#e5352b');
  disc(ctx, hw - 18, 12, 9, '#1fc46b');
}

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

  /** A picture of w x h units, painted around its middle (or around x) when it is needed for the first time. */
  picture(key, w, paint, h = w, x = w / 2) {
    if (!this.art.has(key)) {
      const c = makeCanvas(w * this.s, h * this.s);
      const ctx = c.getContext('2d');
      ctx.scale(this.s, this.s);
      ctx.translate(x, h / 2);
      paint(ctx);
      this.art.set(key, c);
    }
    return this.art.get(key);
  }

  /** Copies a picture so that its point (px, py) lies at x, y of the screen. */
  stamp(ctx, img, x, y, a = 0, size = 1, px = img.width / 2, py = img.height / 2) {
    ctx.setTransform(size, 0, 0, size, x, y);
    ctx.rotate(a);
    ctx.drawImage(img, -px, -py);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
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

  arm() {
    return this.picture('arm', ARM + 80, paintArm, ARM_H, ARM + 10);
  }

  armShadow() {
    const { s } = this;
    if (!this.art.has('arm shadow'))
      this.art.set('arm shadow', softCanvas((ARM + 120) * s, (ARM_H + 60) * s, (c) => {
        c.scale(s, s);
        c.translate(ARM + 20 - 4000, ARM_H / 2 + 30); // the arm itself stays outside, only its shadow is in the picture
        Object.assign(c, { shadowColor: '#0c0a1e', shadowBlur: 26 * s, shadowOffsetX: 4000 * s });
        armPath(c);
        c.fill();
      }));
    return this.art.get('arm shadow');
  }

  /** The place that the paw has chosen gets dark. */
  spot() {
    return this.picture('paw spot', 150, (c) => {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 75);
      g.addColorStop(0, 'rgba(12,8,30,1)');
      g.addColorStop(0.55, 'rgba(12,8,30,.85)');
      g.addColorStop(1, 'rgba(12,8,30,0)');
      c.fillStyle = g;
      c.fillRect(-75, -75, 150, 150);
    });
  }

  callLight() {
    return this.glow('#5aa2ff', 330);
  }

  callScreen(phone) {
    return this.picture('call', phone.hw * 2, (c) => paintCall(c, phone), phone.hh * 2);
  }

  /** What the living table can need at any moment, as steps that paint one picture each. Not every desk has a phone. */
  steps(phone) {
    const call = [() => this.callLight(), () => this.callScreen(phone)];
    return [() => this.armShadow(), () => this.arm(), () => this.spot(), ...(phone ? call : [])];
  }

  /** The shadow of the arm, and the warning: the place that the paw has chosen. */
  pawShadow({ ctx, X, Y }, paw) {
    const { s } = this;
    const img = this.armShadow();
    const g = gesture(paw, paw.n);
    ctx.globalAlpha = 0.34 * clamp(1.4 - g.z / 160, 0.4, 1);
    this.stamp(ctx, img, X(g.x + 6 + g.z * 0.5), Y(g.y + 6 + g.z * 0.35), g.a, 1, (ARM + 20) * s, img.height / 2);
    if (paw.n < PAW.warn) {
      const near = clamp(paw.n / PAW.warn, 0, 1);
      const [x, y] = [X(paw.x), Y(paw.y)];
      ctx.globalAlpha = 0.2 + near * 0.55;
      this.stamp(ctx, this.spot(), x, y, 0, 0.3 + near * 0.7);
      // a dark road hides the shadow: a ring around it, and a second one that closes in on it
      for (const [r, color, alpha] of [[PAW.r + 4, '#ff5136', 1], [PAW.r + 4 + (1 - near) * 120, '#ffffff', near]]) {
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(x, y, r * s, 0, 6.29);
        ctx.strokeStyle = color;
        ctx.lineWidth = 3.5 * s;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  paw({ ctx, X, Y }, paw) {
    const { s } = this;
    const img = this.arm();
    const g = gesture(paw, paw.n);
    this.stamp(ctx, img, X(g.x), Y(g.y) - g.z * K * s, g.a, 1 + g.z / 900, (ARM + 10) * s, img.height / 2);
  }

  /** A call: the phone lights up and jumps, and waves run over the desk. n: ticks since it began. */
  call({ ctx, X, Y }, phone, n) {
    const { s } = this;
    const age = mod(n - RING.first, RING.every); // of the last shake
    const strong = n < RING.first ? 0 : Math.max(0, 1 - age / 20);
    const glow = this.callLight();
    ctx.globalAlpha = 0.28 + strong * 0.4;
    ctx.drawImage(glow, X(phone.x) - glow.width / 2, Y(phone.y) - glow.height / 2);
    if (n >= RING.first)
      for (const back of [0, 7]) {
        const t = clamp((age - back) / 24, 0, 1);
        if (t <= 0 || t >= 1) continue;
        ctx.globalAlpha = (1 - t) * 0.75;
        ctx.beginPath();
        ctx.arc(X(phone.x), Y(phone.y), (50 + (RING.reach - 50) * t ** 0.7) * s, 0, 6.29);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = (2 + 6 * (1 - t)) * s;
        ctx.stroke();
      }
    ctx.globalAlpha = 1;
    const img = this.callScreen(phone);
    this.stamp(ctx, img, X(phone.x + Math.sin(n * 2.3) * 3.4 * strong), Y(phone.y - phone.h * K + Math.cos(n * 1.9) * 2 * strong), phone.a + Math.sin(n * 1.7) * 0.035 * strong);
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
    this.stamp(ctx, img, px, py, roll / 60);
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
