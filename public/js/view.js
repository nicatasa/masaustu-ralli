/** The camera and everything that moves. One canvas, no per-frame allocation of pictures. */
import { ITEM } from '../../shared/sim.js';
import { MARGIN, bakeTrack, drawFloor, drawTiles, lightsOf, paintTiles, snowsOn } from './bake.js';
import { CarSprites, crownSpot } from './cars.js';
import { bombCanvas, boxCanvas, crownCanvas, itemCanvas } from './icons.js';
import { CONFETTI, K, makeCanvas } from './paint.js';
import { Extras } from './scene.js';

const VIEW_AREA = 1320 * 742; // world units visible on every screen, whatever its shape
const MAX_PIXELS = { high: 1920 * 1080, low: 1120 * 630 };
const SKIDS = 420;
const WARM_MS = 2; // time per frame for preparing car pictures ahead of need
const EARLY_MS = 6; // the same before the start, when nothing moves yet
const CALL = 'Müdir zəng edir';
const PAINT_MS = 5; // time per frame for painting a new track
const PUFFS = { high: 110, low: 40 };
const MAIL = 0.45; // seconds from the sender of an invitation to the guest
const BIG = 1.6; // cars on the picture of the whole table would be hard to find in their true size
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const lerp = (a, b, t) => a + (b - a) * t;

function puffSprite(color, s) {
  const r = 16 * s;
  const c = makeCanvas(r * 2, r * 2);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, r * 2, r * 2);
  return c;
}

/** The part of the desk that has to be seen: the road, or all of an arena. */
function frameOf({ arena, line, half, w, h }) {
  if (arena) return { x: w / 2, y: h / 2, w: w + 60, h: h + 60 };
  const [xs, ys] = ['x', 'y'].map((k) => line.map((s) => s[k]));
  const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { x: (l + r) / 2, y: (t + b) / 2, w: r - l + half * 2 + 100, h: b - t + half * 2 + 100 };
}

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.quality = 'high';
    this.track = null;
    this.baked = null;
    this.old = null; // the same track at the size before, shown until the new picture is painted
    this.steps = null; // see prepare
    this.cam = { x: 0, y: 0, set: false };
    this.whole = null;
    this.covered = 0; // the part of the picture at the bottom that lies under the buttons of a phone
    this.shake = 0;
    this.tags = new Map();
    this.rows = new Map(); // where the name of a car was in the last frame
    this.clearMarks();
    this.fit();
  }

  clearMarks() {
    this.skids = new Float32Array(SKIDS * 4);
    this.skidAt = 0;
    this.puffs = [];
    this.mails = [];
    this.wheels = new Map();
  }

  fit() {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const fit = Math.min(dpr, Math.sqrt(MAX_PIXELS[this.quality] / (w * h)));
    this.canvas.width = Math.round(w * fit);
    this.canvas.height = Math.round(h * fit);
    // rounded so that small window changes do not repaint the whole track
    const area = VIEW_AREA * (this.track?.zoom ?? 1) ** 2;
    let scale = Math.round(Math.sqrt((this.canvas.width * this.canvas.height) / area) * 50) / 50;
    const all = this.whole && this.track;
    if (all) {
      const { w: tw, h: th } = frameOf(this.track);
      scale = Math.floor(Math.min((this.canvas.width * (1 - this.whole.left - this.whole.right)) / tw, this.canvas.height / th) * 100) / 100;
    }
    const big = all ? BIG : 1;
    if (scale === this.scale && big === this.big) return;
    Object.assign(this, { scale, big });
    this.cars = new CarSprites(scale * big);
    this.extras = new Extras(scale);
    this.box = boxCanvas(scale * Math.sqrt(big));
    this.bomb = bombCanvas(scale * big);
    this.crown = crownCanvas(scale * big);
    this.invite = itemCanvas(ITEM.meet, 34 * scale * big);
    this.spill = itemCanvas(ITEM.spill, 62 * scale);
    this.band = itemCanvas(ITEM.band, 50 * scale * Math.sqrt(big));
    this.dust = puffSprite('rgba(255,255,255,.75)', scale * big);
    this.fire = puffSprite('rgba(255,170,40,.95)', scale * big);
    this.paper = CONFETTI.map((color) => {
      const c = makeCanvas(9 * scale * big, 6 * scale * big);
      const g = c.getContext('2d');
      g.fillStyle = color;
      g.fillRect(0, 0, c.width, c.height);
      return c;
    });
    this.tags.clear();
    if (!this.track) return;
    if (!this.old || !this.baked.left) this.old = this.baked;
    this.baked = bakeTrack(this.track, scale, this.old);
  }

  /** The new track is still being painted, which makes frames longer. */
  get painting() {
    return !!this.baked?.left;
  }

  setQuality(q) {
    if (q === this.quality) return;
    this.quality = q;
    this.fit();
  }

  /** The whole track in one picture: { left, right } are the parts of the screen that panels cover. null: go with a car. */
  setWhole(whole) {
    if (this.whole?.left === whole?.left && this.whole?.right === whole?.right) return;
    this.whole = whole;
    this.cam.set = false;
    this.fit();
  }

  setTrack(track) {
    this.clearMarks();
    this.cam.set = false;
    if (this.track === track) return;
    this.track = track;
    this.old = this.baked = null;
    this.fit(); // a small arena is seen from further away
    this.baked ??= bakeTrack(track, this.scale);
  }

  /** Before the start there is time for pictures that would else be painted in the middle of the race. One step per frame. */
  prepare(alive) {
    this.steps ??= [...this.baked.covers.map((c) => () => c.img), ...(alive ? [...this.extras.steps(this.track.phone), () => this.bubble(CALL)] : [])];
    this.steps.shift()?.();
  }

  /* ---------- effects ---------- */

  puff(x, y, o = {}) {
    if (this.puffs.length >= PUFFS[this.quality]) this.puffs.shift();
    this.puffs.push({ x, y, z: 4, vx: 0, vy: 0, vz: 18, life: 0.5, age: 0, size: 1, kind: 'dust', ...o });
  }

  burst(x, y, n, o) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const v = (0.3 + Math.random() * 0.7) * (o.speed ?? 160);
      this.puff(x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: Math.random() * 120, life: 0.4 + Math.random() * 0.5, ...o });
    }
  }

  /** look: only this one of the colours. */
  confetti(x, y, n, look) {
    for (let i = 0; i < n; i++) this.burst(x, y, 1, { speed: 420, kind: 'paper', look: look ?? i % CONFETTI.length, vz: 130 + Math.random() * 190, life: 0.9 + Math.random() * 0.8, size: 0.8 + Math.random() * 0.7 });
  }

  /** An invitation flies from one car to the other. */
  mail(from, to) {
    this.mails.push({ from, to, age: 0 });
  }

  skid(p) {
    const last = this.wheels.get(p.id);
    const c = Math.cos(p.a);
    const s = Math.sin(p.a);
    const now = [p.x - c * 13 - s * 9, p.y - s * 13 + c * 9, p.x - c * 13 + s * 9, p.y - s * 13 - c * 9];
    if (last && Math.hypot(last[0] - now[0], last[1] - now[1]) < 9) return; // short steps would waste the buffer
    if (last && Math.hypot(last[0] - now[0], last[1] - now[1]) < 60)
      for (const k of [0, 2]) {
        this.skids.set([last[k], last[k + 1], now[k], now[k + 1]], this.skidAt * 4);
        this.skidAt = (this.skidAt + 1) % SKIDS;
      }
    this.wheels.set(p.id, now);
  }

  effects(poses, dt) {
    for (const p of poses) {
      if (p.hidden) continue;
      const speed = Math.hypot(p.vx, p.vy);
      const slide = Math.abs(-p.vx * Math.sin(p.a) + p.vy * Math.cos(p.a));
      const loose = p.z < 2 && speed > 120 && (slide > 130 || p.drift || p.spin > 0);
      if (loose) {
        this.skid(p);
        if (Math.random() < dt * 28) {
          const hot = p.charge > 0.65;
          this.puff(p.x - Math.cos(p.a) * 18, p.y - Math.sin(p.a) * 18, { size: 0.7 + Math.random() * 0.5, kind: hot && Math.random() < 0.6 ? 'fire' : 'dust' });
        }
      } else this.wheels.delete(p.id);
      if (p.boost > 0 && Math.random() < dt * 45) this.puff(p.x - Math.cos(p.a) * 25, p.y - Math.sin(p.a) * 25, { kind: 'fire', life: 0.28, size: 0.9, vx: -p.vx * 0.15, vy: -p.vy * 0.15 });
      if (p.slow > 0 && Math.random() < dt * 10) this.puff(p.x, p.y, { z: 20, size: 0.6 });
    }
    for (const f of this.puffs) {
      f.age += dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z = Math.max(0, f.z + f.vz * dt);
      if (f.kind === 'paper') f.vz -= 260 * dt;
    }
    if (this.puffs.length && this.puffs.some((f) => f.age >= f.life)) this.puffs = this.puffs.filter((f) => f.age < f.life);
    if (this.mails.length) this.mails = this.mails.filter((m) => (m.age += dt) < MAIL);
    this.shake = Math.max(0, this.shake - dt * 3);
  }

  /* ---------- drawing ---------- */

  follow(target, dt) {
    const { cam, track, scale, whole } = this;
    if (whole) {
      const { x, y } = frameOf(track);
      Object.assign(cam, { x: x + ((whole.right - whole.left) * this.canvas.width) / 2 / scale, y });
      return;
    }
    const hw = this.canvas.width / scale / 2;
    const hh = this.canvas.height / scale / 2;
    const tx = target.x + target.vx * 0.3;
    const ty = target.y + target.vy * 0.3;
    const far = Math.hypot(tx - cam.x, ty - cam.y) > 1500;
    const k = cam.set && !far ? 1 - Math.exp(-dt * 5) : 1;
    cam.x = lerp(cam.x, tx, k);
    cam.y = lerp(cam.y, ty, k);
    cam.set = true;
    const clamp = (v, half, size) => (size + MARGIN * 2 < half * 2 ? size / 2 : Math.min(size + MARGIN - half, Math.max(half - MARGIN, v)));
    cam.x = clamp(cam.x, hw, track.w);
    cam.y = clamp(cam.y, hh, track.h + hh * 2 * this.covered); // the road at the edge of the table comes up from under them
  }

  /** color: of the team, because some cars have a white roof. */
  tag(text, me, color = '') {
    const key = `${text}|${me}|${color}`;
    let t = this.tags.get(key);
    if (t) return t;
    const px = Math.max(11, Math.round(this.whole ? this.canvas.height / 52 : 14 * this.scale));
    const font = `700 ${px}px Onest, sans-serif`;
    this.ctx.font = font;
    t = makeCanvas(this.ctx.measureText(text).width + px, px * 1.55);
    const c = t.getContext('2d');
    c.beginPath();
    c.roundRect(0, 0, t.width, t.height, px * 0.4);
    for (const fill of me ? ['#ffc21f'] : color ? [color, 'rgba(22,30,58,.25)'] : ['rgba(22,30,58,.78)']) {
      c.fillStyle = fill;
      c.fill();
    }
    c.font = font;
    c.fillStyle = me ? '#1a2340' : '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, t.width / 2, t.height * 0.54);
    this.tags.set(key, t);
    return t;
  }

  /**
   * poses: cars as they should appear now {id,x,y,z,a,vx,vy,name,model,color,me,say,...}
   * scene: {boxes, ents, ghosts, ball, alive, time, early: before the start}
   */
  draw(poses, scene, target, dt) {
    const { ctx, canvas, scale: s, baked } = this;
    if (!baked) return;
    this.follow(target, dt);
    this.effects(poses, dt);
    const jolt = calm.matches ? 0 : this.shake * 7 * s;
    const ox = Math.round((this.cam.x + MARGIN) * s - canvas.width / 2 + (jolt ? (Math.random() - 0.5) * jolt : 0));
    const oy = Math.round((this.cam.y + MARGIN) * s - canvas.height / 2 + (jolt ? (Math.random() - 0.5) * jolt : 0));
    const X = (x) => (x + MARGIN) * s - ox;
    const Y = (y) => (y + MARGIN) * s - oy;
    const seen = (x, y, pad = 80) => X(x) > -pad * s && Y(y) > -pad * s && X(x) < canvas.width + pad * s && Y(y) < canvas.height + pad * s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.painting) paintTiles(baked, ox + canvas.width / 2, oy + canvas.height / 2, PAINT_MS);
    this.drawGround(ox, oy);
    const pen = { ctx, X, Y, seen, time: scene.time, w: canvas.width, h: canvas.height, ox, oy };
    if (this.quality === 'high') this.extras.lights(pen, lightsOf(this.track));
    this.drawSkids(X, Y, seen);

    const bob = Math.sin(scene.time * 4) * 3;
    scene.boxes.forEach((t, i) => {
      const b = this.track.boxes[i];
      if (t <= 0 && seen(b.x, b.y)) ctx.drawImage(this.box, X(b.x) - this.box.width / 2, Y(b.y) - this.box.height / 2 - (4 + bob) * s);
    });
    for (const e of scene.ents) if (e.k === 'spill' && seen(e.x, e.y)) ctx.drawImage(this.spill, X(e.x) - this.spill.width / 2, Y(e.y) - this.spill.height / 2);
    const { phone } = this.track;
    const { paw, ring = -1 } = scene.alive ?? {};
    const calling = ring >= 0 && seen(phone.x, phone.y, 300);
    if (calling) this.extras.call(pen, phone, ring);
    if (paw) this.extras.pawShadow(pen, paw);

    const ghosts = scene.ghosts.filter((g) => seen(g.x, g.y));
    const early = scene.early && !this.painting;
    if (this.cars.warm([...poses, ...scene.ghosts], early ? EARLY_MS : WARM_MS) && early) this.prepare(scene.alive);
    else this.steps = null;
    ctx.globalAlpha = 0.42;
    for (const g of ghosts) this.cars.draw(ctx, g.model, g.color, g.a, X(g.x), Y(g.y));
    ctx.globalAlpha = 1;
    const shown = poses.filter((p) => !p.hidden && seen(p.x, p.y)).sort((a, b) => a.y - b.y);
    for (const p of shown) if (!p.fall) this.cars.drawShadow(ctx, p.a, X(p.x), Y(p.y), p.z);
    let { ball } = scene;
    for (const p of shown) {
      if (ball && ball.y < p.y) {
        this.extras.ball(pen, ball);
        ball = null;
      }
      this.drawCar(p, X, Y, scene);
    }
    if (ball) this.extras.ball(pen, ball);
    for (const e of scene.ents)
      if (e.k === 'band' && seen(e.x, e.y)) {
        ctx.setTransform(1, 0, 0, 1, X(e.x), Y(e.y) - 8 * s);
        ctx.rotate(e.age * 16);
        ctx.drawImage(this.band, -this.band.width / 2, -this.band.height / 2);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
    for (const f of this.puffs) {
      const t = f.age / f.life;
      if (f.kind === 'paper') {
        const bit = this.paper[f.look];
        ctx.globalAlpha = Math.min(1, (1 - t) * 3);
        ctx.drawImage(bit, X(f.x), Y(f.y) - f.z * K * s, bit.width * f.size, bit.height * f.size * Math.abs(Math.cos(f.age * 9 + f.look)));
        continue;
      }
      const img = f.kind === 'fire' ? this.fire : this.dust;
      const size = img.width * f.size * (0.6 + t);
      ctx.globalAlpha = (1 - t) * 0.7;
      ctx.drawImage(img, X(f.x) - size / 2, Y(f.y) - f.z * K * s - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
    for (const m of this.mails) {
      const [a, b] = [m.from, m.to].map((id) => poses.find((p) => p.id === id));
      const t = m.age / MAIL;
      const lift = 30 + Math.sin(t * Math.PI) * 50;
      ctx.drawImage(this.invite, X(lerp(a.x, b.x, t)) - this.invite.width / 2, Y(lerp(a.y, b.y, t) - lift) - this.invite.height / 2);
    }
    if (paw) this.extras.paw(pen, paw);
    if (this.quality === 'high' && !calm.matches && snowsOn(this.track)) this.extras.snow(pen);
    this.drawGhostTags(ghosts, shown, X, Y);
    this.taken = [];
    shown.sort((a, b) => (this.whole ? a.id - b.id : a.me - b.me)); // our own name on top of the crowd
    for (const p of shown) this.drawLabels(p, X, Y);
    if (calling) {
      const t = this.bubble(CALL);
      ctx.drawImage(t, Math.round(X(phone.x) - t.width / 2), Math.round(Y(phone.y) - 44 * s - t.height));
    }
  }

  /** All ghosts start from the same place: a tag is left out while it would lie on another one. */
  drawGhostTags(ghosts, cars, X, Y) {
    const { ctx, scale: s } = this;
    const taken = cars.map((p) => [X(p.x), Y(p.y)]);
    ctx.globalAlpha = 0.6;
    for (const g of ghosts) {
      const [x, y] = [X(g.x), Y(g.y)];
      if (taken.some(([u, v]) => Math.abs(u - x) < 96 * s && Math.abs(v - y) < 26 * s)) continue;
      taken.push([x, y]);
      const t = this.tag(g.name, false);
      ctx.drawImage(t, Math.round(x - t.width / 2), Math.round(y - 40 * s - t.height));
    }
    ctx.globalAlpha = 1;
  }

  drawGround(ox, oy) {
    const { ctx, canvas, baked } = this;
    if (!this.painting) this.old = null;
    if (this.painting || ox < 0 || oy < 0 || ox + canvas.width > baked.w || oy + canvas.height > baked.h) drawFloor(ctx, baked, ox, canvas.width, canvas.height);
    if (this.old) drawTiles(ctx, this.old, baked.scale, ox, oy, canvas.width, canvas.height);
    drawTiles(ctx, baked, baked.scale, ox, oy, canvas.width, canvas.height);
  }

  drawSkids(X, Y, seen) {
    const { ctx, skids } = this;
    ctx.beginPath();
    for (let i = 0; i < SKIDS * 4; i += 4) {
      if ((skids[i] === 0 && skids[i + 1] === 0) || !seen(skids[i], skids[i + 1])) continue;
      ctx.moveTo(X(skids[i]), Y(skids[i + 1]));
      ctx.lineTo(X(skids[i + 2]), Y(skids[i + 3]));
    }
    ctx.strokeStyle = 'rgba(12,12,20,.38)';
    ctx.lineWidth = 4.5 * this.scale;
    ctx.stroke();
  }

  drawCar(p, X, Y, scene) {
    const { ctx, scale: s, big, crown } = this;
    const x = X(p.x);
    const y = Y(p.y);
    if (p.inv > 0 && p.spin <= 0 && p.meet <= 0 && Math.floor(scene.time * 12) % 2) ctx.globalAlpha = 0.45;
    const size = p.fall > 0 ? Math.max(0.05, p.fall / 1.1) : 1;
    this.cars.draw(ctx, p.model, p.color, p.a, x, y, p.z, size);
    if (p.crown && !p.fall) {
      const [dx, dy] = crownSpot(p.model, p.a);
      ctx.drawImage(crown, Math.round(x + dx * s * big - crown.width / 2), Math.round(y + (dy - p.z * K) * s * big - (crown.height * 22) / 24));
    }
    ctx.globalAlpha = 1;
    if (p.fall > 0) return;
    if (p.shield > 0) {
      ctx.beginPath();
      ctx.arc(x, y - (p.z * K + 7) * s, 32 * s * big, 0, 6.29);
      ctx.fillStyle = 'rgba(255,194,31,.2)';
      ctx.fill();
      ctx.strokeStyle = '#ffc21f';
      ctx.lineWidth = 3 * s;
      ctx.stroke();
    }
    // a mug in front of the car covers it again
    for (const c of this.baked.covers) {
      const { o } = c;
      if (p.y >= o.y || p.z > o.h || p.x < c.x - 30 || p.x > c.x + c.w + 30 || p.y < c.y - 30) continue;
      const slope = o.r ? 0 : Math.tan(((o.a + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4);
      if (p.y > o.y + slope * (p.x - o.x)) continue;
      const R = 34 * big;
      const x0 = Math.max(c.x, p.x - R);
      const x1 = Math.min(c.x + c.w, p.x + R);
      const y0 = Math.max(c.y, p.y - R - 20);
      const y1 = Math.min(c.y + c.h, p.y + R);
      if (x1 <= x0 || y1 <= y0) continue;
      const [sx, sy, sw, sh] = [(x0 - c.x) * s, (y0 - c.y) * s, (x1 - x0) * s, (y1 - y0) * s];
      ctx.drawImage(c.img, sx, sy, sw, sh, X(x0), Y(y0), sw, sh);
    }
  }

  /** The whole table: names of a crowd would lie on each other. The next free place around the car, if possible the last one. */
  spot(id, x, y, { width, height }) {
    const s = this.scale * this.big;
    const h = height + 2;
    const rows = [y - 28 * s - h, y + 22 * s, y - 28 * s - h * 2, y + 22 * s + h];
    const free = (r) => !this.taken.some((o) => Math.abs(o.x - x) < (o.width + width) / 2 && Math.abs(o.y - rows[r]) < h);
    const row = [this.rows.get(id) ?? 0, 0, 1, 2, 3].find(free) ?? 0;
    this.rows.set(id, row);
    this.taken.push({ x, y: rows[row], width });
    return rows[row];
  }

  drawLabels(p, X, Y) {
    const { ctx, scale: s } = this;
    if (p.fall > 0) return;
    const x = X(p.x);
    let y = Y(p.y) - (p.z * K + 40) * s;
    const team = p.team ? p.color : '';
    if (this.whole && p.name && !p.bot) {
      const t = this.tag(p.name, p.me, team);
      const top = this.spot(p.id, x, Y(p.y), t);
      ctx.drawImage(t, Math.round(x - t.width / 2), Math.round(top));
      y = Math.min(y, top);
    } else if (p.name && !this.whole) {
      const t = this.tag(p.name, p.me, team);
      ctx.drawImage(t, Math.round(x - t.width / 2), Math.round(y - t.height));
      y -= t.height + 3 * s;
    }
    if (p.bomb) {
      const beat = 1 + 0.16 * Math.sin(p.bomb * (p.bomb < 6 ? 22 : 9));
      const w = this.bomb.width * beat;
      ctx.drawImage(this.bomb, x - w / 2, y - w, w, w);
      y -= w;
    }
    if (p.meet > 0 && !this.mails.some((m) => m.to === p.id)) {
      const { invite } = this;
      ctx.drawImage(invite, Math.round(x - invite.width / 2), Math.round(y - invite.height + Math.sin(p.meet * 9) * 2 * s));
      y -= invite.height;
    }
    if (p.say) {
      const t = this.bubble(p.say);
      ctx.drawImage(t, Math.round(x - t.width / 2), Math.round(y - t.height));
    }
    if (p.me && p.charge > 0.1 && p.drift) {
      ctx.beginPath();
      ctx.arc(x, Y(p.y) - 6 * s, 34 * s, Math.PI * 0.5, Math.PI * (0.5 + Math.min(1, p.charge / 1.5) * 2));
      ctx.strokeStyle = p.charge > 1.5 ? '#e5352b' : p.charge > 0.65 ? '#ffc21f' : 'rgba(255,255,255,.8)';
      ctx.lineWidth = 5 * s;
      ctx.stroke();
    }
  }

  bubble(text) {
    const key = `say|${text}`;
    let t = this.tags.get(key);
    if (t) return t;
    const px = Math.max(14, Math.round(this.whole ? this.canvas.height / 40 : 18 * this.scale));
    const font = `700 ${px}px Onest, sans-serif`;
    this.ctx.font = font;
    const w = this.ctx.measureText(text).width + px * 1.4;
    t = makeCanvas(w, px * 2.3);
    const c = t.getContext('2d');
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.roundRect(0, 0, w, px * 1.8, px * 0.6);
    c.moveTo(w / 2 - px * 0.4, px * 1.75);
    c.lineTo(w / 2, px * 2.3);
    c.lineTo(w / 2 + px * 0.4, px * 1.75);
    c.fill();
    c.font = font;
    c.fillStyle = '#1a2340';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, w / 2, px * 0.95);
    this.tags.set(key, t);
    return t;
  }
}

