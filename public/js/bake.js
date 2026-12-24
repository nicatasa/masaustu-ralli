/** Paints a track once, tile by tile. During the race a frame is only a few picture copies. */
import { makeRng } from '../../shared/tracks.js';
import { K, blob, disc, makeCanvas, rr, shadowed, softCanvas } from './paint.js';
import { PAINT } from './props.js';

export const MARGIN = 110; // floor visible around the desk
const PLANK = 30; // the floor is striped
const TILE = 512;
const TALL = 14; // props higher than this can hide a car behind them

/** side: the front of the table top, or the wall around it. mark: arrows on the road. lights: a garland beside the road. */
const THEMES = {
  desk: { floor: '#27303f', side: '#7a4d28', road: '#3c414d', edge: '#f4f4ef', dash: '#ffc21f', curb: ['#e5352b', '#f4f4ef'], ground: wood },
  tea: { floor: '#4a2f22', side: '#dcd6c8', road: '#4a4f63', edge: '#ffffff', dash: '#ffffff', curb: ['#e5352b', '#ffffff'], ground: cloth },
  server: { floor: '#0b0f17', side: '#ff7a1a', road: '#252d42', edge: '#27d3e6', dash: '#5b6b8f', curb: ['#ff7a1a', '#252d42'], ground: raised },
  board: { floor: '#7d8694', side: '#aab4c2', road: '#d3deec', edge: '#1f5fd0', dash: '#d8342b', curb: null, mark: 'rgba(31,95,208,.35)', ground: white },
  ny: { floor: '#141b30', side: '#a3262a', road: '#c9e3f1', edge: '#ffffff', dash: '#7fb2cf', curb: ['#e5352b', '#ffffff'], mark: 'rgba(31,95,160,.3)', ground: feast, snow: true, lights: ['#ffcf3f', '#ff5a4e', '#5ab4ff', '#58e08a'] },
  pizza: { floor: '#3b4256', side: '#a97838', ground: carton },
  pitch: { floor: '#33415f', side: '#c0803a', ground: squared },
};

export const snowsOn = (t) => !!THEMES[t.theme].snow;

function wood(ctx, t, rng) {
  ctx.fillStyle = '#b07a48';
  ctx.fillRect(0, 0, t.w, t.h);
  const planks = 5;
  const ph = t.h / planks;
  for (let p = 0; p < planks; p++) {
    ctx.fillStyle = ['rgba(255,214,150,.10)', 'rgba(80,35,10,.10)', 'rgba(255,214,150,.03)'][p % 3];
    ctx.fillRect(0, p * ph, t.w, ph);
    for (let i = 0; i < 42; i++) {
      const y = p * ph + rng() * ph;
      const x = rng() * t.w - 300;
      const amp = 4 + rng() * 14;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + 300, y - amp, x + 600, y + amp, x + 700 + rng() * 900, y + rng() * 8);
      ctx.strokeStyle = rng() > 0.4 ? `rgba(90,45,15,${0.06 + rng() * 0.12})` : `rgba(255,220,165,${0.05 + rng() * 0.1})`;
      ctx.lineWidth = 1 + rng() * 5;
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(60,28,8,.4)';
    ctx.fillRect(0, p * ph - 1.5, t.w, 3);
  }
}

function cloth(ctx, t) {
  ctx.fillStyle = '#f4f1ea';
  ctx.fillRect(0, 0, t.w, t.h);
  const s = 100;
  ctx.fillStyle = 'rgba(18,140,160,.26)';
  for (let x = 0; x < t.w; x += s) ctx.fillRect(x, 0, s / 2, t.h);
  for (let y = 0; y < t.h; y += s) ctx.fillRect(0, y, t.w, s / 2);
  ctx.strokeStyle = 'rgba(255,255,255,.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x < t.w; x += s) { ctx.moveTo(x + 8, 0); ctx.lineTo(x + 8, t.h); ctx.moveTo(x + 42, 0); ctx.lineTo(x + 42, t.h); }
  for (let y = 0; y < t.h; y += s) { ctx.moveTo(0, y + 8); ctx.lineTo(t.w, y + 8); ctx.moveTo(0, y + 42); ctx.lineTo(t.w, y + 42); }
  ctx.stroke();
}

function raised(ctx, t) {
  ctx.fillStyle = '#5d6b84';
  ctx.fillRect(0, 0, t.w, t.h);
  const s = 200;
  for (let y = 0; y < t.h; y += s)
    for (let x = 0; x < t.w; x += s) {
      const vent = (x / s + (y / s) * 3) % 5 === 1;
      rr(ctx, x + 3, y + 3, s - 6, s - 6, 5, vent ? '#4f5c74' : '#65748f');
      ctx.fillStyle = 'rgba(255,255,255,.07)';
      ctx.fillRect(x + 6, y + 5, s - 12, 4);
      if (vent) {
        ctx.fillStyle = '#38435a';
        for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) ctx.fillRect(x + 20 + i * 18.5, y + 20 + j * 18.5, 9, 9);
      }
    }
}

function white(ctx, t, rng) {
  ctx.fillStyle = '#fbfcfd';
  ctx.fillRect(0, 0, t.w, t.h);
  for (let i = 0; i < 26; i++) {
    ctx.save();
    ctx.translate(rng() * t.w, rng() * t.h);
    ctx.rotate(rng() * 0.6 - 0.3);
    ctx.fillStyle = `rgba(${['120,150,210', '200,120,120', '120,180,150'][i % 3]},.05)`;
    ctx.fillRect(-300, -60, 600, 120);
    ctx.restore();
  }
}

/** A green cloth with gold stars woven into it. */
function feast(ctx, t) {
  ctx.fillStyle = '#1c5a48';
  ctx.fillRect(0, 0, t.w, t.h);
  ctx.fillStyle = 'rgba(255,255,255,.022)';
  for (let y = 0; y < t.h; y += 12) ctx.fillRect(0, y, t.w, 5);
  ctx.fillStyle = 'rgba(0,20,10,.05)';
  for (let x = 0; x < t.w; x += 12) ctx.fillRect(x, 0, 5, t.h);
  ctx.beginPath();
  for (let r = 0, y = 130; y < t.h; y += 118, r++)
    for (let x = r % 2 ? 100 : 190; x < t.w; x += 180) {
      const s = (x + r) % 3 ? 9 : 15;
      ctx.moveTo(x, y - s);
      for (const [dx, dy] of [[0.24, -0.24], [1, 0], [0.24, 0.24], [0, 1], [-0.24, 0.24], [-1, 0], [-0.24, -0.24]]) ctx.lineTo(x + dx * s, y + dy * s);
      ctx.closePath();
    }
  ctx.fillStyle = 'rgba(232,190,92,.42)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,190,92,.75)';
  ctx.lineWidth = 7;
  ctx.strokeRect(40, 40, t.w - 80, t.h - 80);
  ctx.lineWidth = 2.5;
  ctx.strokeRect(54, 54, t.w - 108, t.h - 108);
}

function carton(ctx, t) {
  ctx.fillStyle = '#d9ae76';
  ctx.fillRect(0, 0, t.w, t.h);
  ctx.fillStyle = 'rgba(130,80,30,.1)';
  for (let x = 0; x < t.w; x += 18) ctx.fillRect(x, 0, 7, t.h);
  ctx.save();
  ctx.translate(t.w / 2, t.h / 2);
  ctx.strokeStyle = 'rgba(196,48,34,.6)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(0, 0, 700, 470, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(196,48,34,.62)';
  ctx.font = "112px 'Paytone One', sans-serif";
  ctx.textAlign = 'center';
  ctx.fillText('NAHAR', 0, -262);
  ctx.fillText('FASİLƏSİ', 0, 340);
  ctx.restore();
}

/** A squared sheet; the lines of the pitch are drawn on it with a pen, not quite straight. */
function squared(ctx, t) {
  const [cx, cy] = [t.w / 2, t.h / 2];
  ctx.fillStyle = '#fdfcf5';
  ctx.fillRect(0, 0, t.w, t.h);
  ctx.beginPath();
  for (let x = 40; x < t.w; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, t.h); }
  for (let y = 30; y < t.h; y += 40) { ctx.moveTo(0, y); ctx.lineTo(t.w, y); }
  ctx.strokeStyle = 'rgba(86,150,214,.34)';
  ctx.lineWidth = 2;
  ctx.stroke();
  const box = { d: 250, h: t.goal.half + 110 };
  for (const [side, color, name] of [[-1, '#e5352b', 'QIRMIZILAR'], [1, '#1f6fe0', 'GÖYLƏR']]) {
    const x = side < 0 ? 0 : t.w - box.d;
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = color;
    ctx.fillRect(x, cy - box.h, box.d, box.h * 2);
    ctx.globalAlpha = 0.16;
    ctx.save();
    ctx.translate(cx + side * 380, cy);
    ctx.rotate(side * Math.PI / 2);
    ctx.font = "400 104px 'Paytone One', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 0, 0);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  const pen = (draw, width = 6) => {
    for (const [dx, dy, a] of [[0, 0, 0.75], [1.6, -1.8, 0.35]]) {
      ctx.save();
      ctx.translate(dx, dy);
      ctx.beginPath();
      draw();
      ctx.strokeStyle = `rgba(32,58,140,${a})`;
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.restore();
    }
  };
  ctx.lineCap = 'round';
  pen(() => { ctx.moveTo(cx - 2, 10); ctx.quadraticCurveTo(cx + 7, cy, cx - 1, t.h - 10); });
  pen(() => ctx.ellipse(cx, cy, 150, 146, 0.4, 0.12, Math.PI * 2 + 0.26));
  pen(() => ctx.arc(cx, cy, 6, 0, 6.3), 9);
  for (const [x, s] of [[0, 1], [t.w, -1]]) {
    pen(() => { ctx.moveTo(x, cy - box.h - 3); ctx.lineTo(x + s * box.d, cy - box.h + 4); ctx.lineTo(x + s * (box.d + 5), cy + box.h); ctx.lineTo(x, cy + box.h - 5); });
    pen(() => ctx.arc(x + s * 170, cy, 5, 0, 6.3), 8);
    pen(() => ctx.arc(x + s * 170, cy, 120, s > 0 ? -0.84 : Math.PI - 0.84, s > 0 ? 0.84 : Math.PI + 0.84));
  }
  ctx.lineCap = 'butt';
}

/** The goals are wire baskets for waste paper, lying on their side. */
function baskets(ctx, t) {
  const { half, deep } = t.goal;
  const mid = t.h / 2;
  for (const [x, s, color] of [[0, -1, '#e5352b'], [t.w, 1, '#1f6fe0']]) {
    const [back, low] = [x + s * deep, half - 20];
    const shape = () => { ctx.beginPath(); ctx.moveTo(x - s * 9, mid - half); ctx.lineTo(back, mid - low); ctx.lineTo(back, mid + low); ctx.lineTo(x - s * 9, mid + half); ctx.closePath(); };
    shadowed(ctx, 22, () => { shape(); ctx.fillStyle = '#1b2338'; ctx.fill(); });
    ctx.save();
    shape();
    ctx.clip();
    ctx.beginPath();
    for (let i = -half * 2; i < half * 2; i += 17) { ctx.moveTo(x, mid + i); ctx.lineTo(back, mid + i + 60); ctx.moveTo(x, mid + i + 60); ctx.lineTo(back, mid + i); }
    ctx.strokeStyle = 'rgba(190,205,235,.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    shape();
    ctx.strokeStyle = '#8f9dbd';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, mid - half);
    ctx.lineTo(x, mid + half);
    ctx.stroke();
    for (const y of [mid - half, mid + half]) {
      shadowed(ctx, 16, () => disc(ctx, x, y, 13, color));
      disc(ctx, x - 3, y - 4, 5, 'rgba(255,255,255,.55)');
    }
  }
}

/** Only the stretches around the tile: the browser draws sharp bends of the whole loop with stray lines in them. */
function roadPath(ctx, line, near) {
  ctx.beginPath();
  let on = false;
  for (let i = 0; i <= line.length + 1; i++) {
    const p = line[i % line.length];
    const here = near(p);
    if (here) on ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
    on = here;
  }
}

const beside = (s, off) => ({ x: s.x - Math.sin(s.a) * off, y: s.y + Math.cos(s.a) * off });

const garlands = new WeakMap();
/** Bulbs of the garland on the outer side of the road. The wire and the glass are painted once, only the glow changes. */
export function lightsOf(t) {
  if (garlands.has(t)) return garlands.get(t);
  const { lights } = THEMES[t.theme];
  const out = [];
  t.line.forEach((s, i) => {
    if (!lights || i % 3) return;
    const p = beside(s, -t.half - 32);
    const last = out.at(-1);
    if (last && Math.hypot(last.x - p.x, last.y - p.y) < 44) return;
    if (p.x < 16 || p.y < 16 || p.x > t.w - 16 || p.y > t.h - 16 || t.line.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < t.half + 14)) return;
    if (t.solids.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < reach(o) + 14)) return;
    out.push({ ...p, c: lights[out.length % lights.length] });
  });
  garlands.set(t, out);
  return out;
}

function garland(ctx, t) {
  const bulbs = lightsOf(t);
  ctx.beginPath();
  bulbs.forEach((b, i) => {
    const n = bulbs[(i + 1) % bulbs.length];
    if (Math.hypot(n.x - b.x, n.y - b.y) > 130) return;
    ctx.moveTo(b.x, b.y);
    ctx.quadraticCurveTo((b.x + n.x) / 2 + 7, (b.y + n.y) / 2 + 13, n.x, n.y);
  });
  ctx.strokeStyle = '#0c2c22';
  ctx.lineWidth = 3.5;
  ctx.stroke();
  for (const b of bulbs) {
    disc(ctx, b.x + 2, b.y + 3, 8, 'rgba(0,20,10,.35)');
    disc(ctx, b.x, b.y, 7.5, b.c);
    disc(ctx, b.x - 2, b.y - 2.5, 2.4, 'rgba(255,255,255,.85)');
  }
}

/** Heaps of snow swept to both sides of the road. Each heap has its own dice, so every tile paints the same ones. */
function snowBanks(ctx, t, stretch) {
  for (const [color, dx, dy] of [['rgba(8,40,40,.3)', 5, 7], ['#cfe0ea', 0, 2], ['#ffffff', -1, -2]])
    t.line.forEach((s, i) => {
      if (!stretch(s)) return;
      const rng = makeRng(i * 71 + 5);
      for (const side of [-1, 1]) {
        const p = beside(s, side * (t.half + 3 + rng() * 9));
        disc(ctx, p.x + dx, p.y + dy, 9 + rng() * 10, color);
      }
    });
}

/** Traces of skates and thin cracks. */
function scratches(ctx, t, stretch) {
  t.line.forEach((s, i) => {
    if (i % 2 || !stretch(s)) return;
    const rng = makeRng(i * 37 + 11);
    for (let k = 0; k < 2; k++) {
      const p = beside(s, (rng() - 0.5) * t.half * 1.7);
      const a = s.a + (rng() - 0.5) * 0.9;
      const len = 14 + rng() * 40;
      const bend = (rng() - 0.5) * 26;
      ctx.beginPath();
      ctx.moveTo(p.x - Math.cos(a) * len, p.y - Math.sin(a) * len);
      ctx.quadraticCurveTo(p.x - Math.sin(a) * bend, p.y + Math.cos(a) * bend, p.x + Math.cos(a) * len, p.y + Math.sin(a) * len);
      ctx.strokeStyle = rng() < 0.6 ? 'rgba(255,255,255,.75)' : 'rgba(60,120,160,.22)';
      ctx.lineWidth = 1.5 + rng() * 2;
      ctx.stroke();
    }
  });
}

function road(ctx, t, th, near) {
  const w = t.half * 2;
  const stretch = (p) => near(p, t.half + 80);
  if (!t.line.some(stretch)) return;
  ctx.lineJoin = 'round';
  if (th.lights) garland(ctx, t);
  shadowed(ctx, 4, () => { roadPath(ctx, t.line, stretch); ctx.strokeStyle = th.road; ctx.lineWidth = w + 14; ctx.stroke(); });
  if (th.snow) snowBanks(ctx, t, stretch);
  if (th.curb) {
    // red and white kerbs on the inside of real bends only
    for (let i = 0; i < t.line.length; i++) {
      const a = t.line[i];
      if (!stretch(a)) continue;
      const b = t.line[(i + 6) % t.line.length];
      const turn = Math.atan2(Math.sin(b.a - a.a), Math.cos(b.a - a.a));
      if (Math.abs(turn) < 0.36) continue;
      const side = Math.sign(turn);
      const p = t.line[(i + 3) % t.line.length];
      const q = t.line[(i + 4) % t.line.length];
      const off = side * (t.half + 3);
      ctx.beginPath();
      ctx.moveTo(p.x - Math.sin(p.a) * off, p.y + Math.cos(p.a) * off);
      ctx.lineTo(q.x - Math.sin(q.a) * off, q.y + Math.cos(q.a) * off);
      ctx.strokeStyle = th.curb[(i >> 1) % 2];
      ctx.lineWidth = 15;
      ctx.stroke();
    }
  }
  roadPath(ctx, t.line, stretch);
  ctx.strokeStyle = th.edge;
  ctx.lineWidth = w;
  ctx.stroke();
  ctx.strokeStyle = th.road;
  ctx.lineWidth = w - 9;
  ctx.stroke();
  if (th.snow) scratches(ctx, t, stretch);
  ctx.setLineDash([34, 40]);
  ctx.beginPath(); // the whole loop, or the dashes of two tiles would not meet
  t.line.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.closePath();
  ctx.strokeStyle = th.dash;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

function at(ctx, p, draw) {
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.a !== undefined) ctx.rotate(p.a);
  draw();
  ctx.restore();
}

function marks(ctx, t, th, rng) {
  if (!t.arena) {
    at(ctx, t.line[0], () => {
      const n = Math.floor((t.half * 2 - 8) / 14);
      for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) { ctx.fillStyle = (r + i) % 2 ? '#15181f' : '#ffffff'; ctx.fillRect(-21 + r * 14, -t.half + 4 + i * 14, 14, 14); }
    });
    const n = t.line.length;
    for (const f of [0.03, 0.2, 0.4, 0.6, 0.8])
      at(ctx, t.line[Math.round(f * n)], () => {
        ctx.fillStyle = th.mark ?? 'rgba(255,255,255,.3)';
        ctx.beginPath();
        for (const [x, y] of [[38, 0], [8, -26], [8, -9], [-34, -9], [-34, 9], [8, 9], [8, 26]]) ctx.lineTo(x, y);
        ctx.fill();
      });
  }
  for (const p of t.pads)
    at(ctx, p, () => {
      shadowed(ctx, 2, () => rr(ctx, -p.hl, -p.hw, p.hl * 2, p.hw * 2, 4, '#ffc21f'));
      ctx.strokeStyle = '#e5352b';
      ctx.lineWidth = 9;
      ctx.lineJoin = 'miter';
      for (const x of [-26, -2, 22]) { ctx.beginPath(); ctx.moveTo(x - 8, -19); ctx.lineTo(x + 11, 0); ctx.lineTo(x - 8, 19); ctx.stroke(); }
    });
  for (const s of t.slicks)
    at(ctx, { x: s.x, y: s.y }, () => {
      blob(ctx, s.r, rng);
      ctx.fillStyle = t.theme === 'pizza' ? 'rgba(210,120,20,.5)' : 'rgba(150,215,240,.55)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.6)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-12, -14, 13, 6, -0.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.65)';
      ctx.fill();
    });
  for (const r of t.ramps) ramp(ctx, r);
}

/** A ruler leaning on an eraser. */
function ramp(ctx, r) {
  const H = 26 * K;
  const p = (u, v) => [r.x + r.cos * u - r.sin * v, r.y + r.sin * u + r.cos * v];
  const [a, b] = [p(-r.hl, -r.hw), p(-r.hl, r.hw)];
  const [c, d] = [p(r.hl, r.hw), p(r.hl, -r.hw)];
  const face = (pts, fill) => { ctx.beginPath(); pts.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
  shadowed(ctx, 26, () => face([a, b, c, d], '#8a6414'));
  face([b, c, [c[0], c[1] - H]], '#b98a1c');
  face([a, d, [d[0], d[1] - H]], '#b98a1c');
  face([c, d, [d[0], d[1] - H], [c[0], c[1] - H]], '#96701a');
  face([a, b, [c[0], c[1] - H], [d[0], d[1] - H]], '#ffd95a');
  ctx.strokeStyle = '#7a5a10';
  for (let i = 1; i < 14; i++) {
    const u = -r.hl + (i / 14) * 2 * r.hl;
    const lift = (i / 14) * H;
    const [x0, y0] = p(u, -r.hw);
    const [x1, y1] = p(u, -r.hw + (i % 5 ? 13 : 24));
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, y0 - lift);
    ctx.lineTo(x1, y1 - lift);
    ctx.stroke();
  }
}

function border(ctx, t, th) {
  if (t.edge === 'wall') {
    ctx.strokeStyle = th.side;
    ctx.lineWidth = 16;
    ctx.strokeRect(0, 0, t.w, t.h);
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(-4, -4, t.w + 8, t.h + 8);
    if (t.goal) baskets(ctx, t);
  } else {
    // the front side of the table top: a clear "you will fall here"
    ctx.fillStyle = th.side;
    ctx.fillRect(0, t.h, t.w, 26);
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.fillRect(0, t.h + 20, t.w, 6);
    ctx.strokeStyle = 'rgba(255,240,215,.5)';
    ctx.lineWidth = 5;
    ctx.strokeRect(2, 2, t.w - 4, t.h - 4);
  }
}

/** Same look for a prop in the picture and in its cut-out. */
const propRng = (o) => makeRng(Math.round(o.x * 7331 + o.y * 101));
const reach = (o) => o.r ?? Math.hypot(o.hw, o.hh);

/** Tall props also get their own cut-out, used to cover cars driving behind them. Painted when a car first gets there. */
function cutout(o, scale) {
  const pad = reach(o) + 50;
  const up = o.h * K + 40;
  let img = null;
  const paint = () => {
    const c = makeCanvas((pad * 2) * scale, (pad * 2 + up) * scale);
    const ctx = c.getContext('2d');
    ctx.scale(scale, scale);
    ctx.translate(pad, pad + up);
    PAINT[o.t](noShadow(ctx), o, propRng(o));
    return c;
  };
  return { o, x: o.x - pad, y: o.y - pad - up, w: pad * 2, h: pad * 2 + up, get img() { return (img ??= paint()); } };
}

/** Same context, but shadow settings are ignored. */
function noShadow(ctx) {
  for (const k of ['shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY']) Object.defineProperty(ctx, k, { set() {}, get: () => 0, configurable: true });
  return ctx;
}

/**
 * The picture of a track, not painted yet. All of it at once would freeze a slow computer for seconds, so the view
 * calls paintTiles in every frame until nothing is left. A smaller size of the finished picture `old` is copied from
 * it, which costs almost nothing. A copy of a copy would be blurry, so that one is painted.
 */
export function bakeTrack(t, scale, old = null) {
  const from = old && !old.left && !old.copy && old.scale > scale ? old : null;
  const w = Math.ceil((t.w + MARGIN * 2) * scale);
  const h = Math.ceil((t.h + MARGIN * 2) * scale);
  const tiles = [];
  for (let y = 0; y < h; y += TILE)
    for (let x = 0; x < w; x += TILE) tiles.push({ x, y, w: Math.min(TILE, w - x), h: Math.min(TILE, h - y), img: null });
  return { track: t, scale, w, h, floor: THEMES[t.theme].floor, tiles, left: tiles.length, from, copy: !!from, covers: t.solids.filter((o) => o.h > TALL).map((o) => cutout(o, scale)) };
}

/** Paint missing tiles for `ms` milliseconds, at least one, beginning with the nearest to (x, y) of the picture. */
export function paintTiles(baked, x, y, ms) {
  const end = performance.now() + ms;
  const far = (t) => Math.hypot(t.x + t.w / 2 - x, t.y + t.h / 2 - y);
  while (baked.left) {
    const tile = baked.tiles.filter((t) => !t.img).reduce((a, b) => (far(b) < far(a) ? b : a));
    tile.img = baked.from ? copyTile(baked, tile) : softCanvas(tile.w, tile.h, (ctx) => paintTile(ctx, baked, tile), { alpha: false });
    if (!--baked.left) baked.from = null; // give the memory back
    if (performance.now() > end) return;
  }
}

function copyTile({ from, scale }, { x, y, w, h }) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d', { alpha: false });
  ctx.imageSmoothingQuality = 'high';
  drawTiles(ctx, from, scale, x, y, w, h);
  return c;
}

/** Copies a part of the picture, resized to `scale`. Always whole pixels, or seams would show between the tiles. */
export function drawTiles(ctx, baked, scale, left, top, width, height) {
  const r = scale / baked.scale;
  for (const t of baked.tiles) {
    const x = Math.round(t.x * r);
    const y = Math.round(t.y * r);
    const w = Math.round((t.x + t.w) * r) - x;
    const h = Math.round((t.y + t.h) * r) - y;
    if (t.img && x < left + width && y < top + height && x + w > left && y + h > top) ctx.drawImage(t.img, x - left, y - top, w, h);
  }
}

/** Everything is painted for every tile again, except what surely stays outside of it. */
const PLANKS = 'rgba(255,255,255,.035)';

/** The floor further away than the picture reaches. left: the left edge of the screen in the picture. */
export function drawFloor(ctx, { floor, scale }, left, width, height) {
  ctx.fillStyle = floor;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = PLANKS;
  const pair = PLANK * 2 * scale;
  for (let x = Math.floor(left / pair) * pair - left; x < width; x += pair) ctx.fillRect(x, 0, pair / 2, height);
}

function paintTile(ctx, { track: t, scale }, tile) {
  const th = THEMES[t.theme];
  const rng = makeRng(99);
  const [x0, x1] = [tile.x, tile.x + tile.w].map((x) => x / scale - MARGIN);
  const [y0, y1] = [tile.y, tile.y + tile.h].map((y) => y / scale - MARGIN);
  const near = (p, pad) => p.x > x0 - pad && p.x < x1 + pad && p.y > y0 - pad && p.y < y1 + pad;
  ctx.fillStyle = th.floor;
  ctx.fillRect(0, 0, tile.w, tile.h);
  ctx.translate(-tile.x, -tile.y);
  ctx.scale(scale, scale);
  ctx.translate(MARGIN, MARGIN);
  if (x0 < 0 || y0 < 0 || x1 > t.w || y1 > t.h) {
    ctx.fillStyle = PLANKS;
    for (let i = -MARGIN; i < t.w + MARGIN; i += PLANK * 2) ctx.fillRect(i, -MARGIN, PLANK, t.h + MARGIN * 2);
    shadowed(ctx, 60, () => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, t.w, t.h); });
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, t.w, t.h);
  ctx.clip();
  th.ground(ctx, t, rng);
  // light falls from the top left corner
  const g = ctx.createLinearGradient(0, 0, t.w, t.h);
  g.addColorStop(0, 'rgba(255,250,230,.16)');
  g.addColorStop(0.5, 'rgba(255,250,230,0)');
  g.addColorStop(1, 'rgba(20,10,50,.16)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, t.w, t.h);
  const paintProp = (o) => { ctx.save(); ctx.translate(o.x, o.y); PAINT[o.t](ctx, o, propRng(o)); ctx.restore(); };
  const props = t.objects.filter((o) => near(o, reach(o) + o.h + 80)); // with room for the shadow
  props.filter((o) => o.flat).forEach(paintProp);
  if (!t.arena) road(ctx, t, th, near);
  marks(ctx, t, th, rng);
  ctx.restore();
  border(ctx, t, th);
  props.filter((o) => !o.flat).sort((a, b) => a.y - b.y).forEach(paintProp);
}

/** Outline used for the minimap and the track cards. */
export function drawOutline(ctx, t, w, h, color, under, thick = 5) {
  const s = Math.min((w - 16) / t.w, (h - 16) / t.h);
  const ox = (w - t.w * s) / 2;
  const oy = (h - t.h * s) / 2;
  const to = (x, y) => [ox + x * s, oy + y * s];
  if (t.arena) {
    ctx.beginPath();
    ctx.roundRect(ox, oy, t.w * s, t.h * s, 8);
    ctx.lineWidth = thick * 0.6;
    ctx.strokeStyle = color;
    ctx.stroke();
    for (const o of t.solids) if (o.r) disc(ctx, ...to(o.x, o.y), o.r * s, color);
    if (t.goal) {
      const [cx, cy] = to(t.w / 2, t.h / 2);
      ctx.beginPath();
      ctx.moveTo(cx, oy);
      ctx.lineTo(cx, oy + t.h * s);
      ctx.moveTo(cx + 170 * s, cy);
      ctx.arc(cx, cy, 170 * s, 0, 6.29);
      for (const x of [ox, ox + t.w * s]) ctx.rect(x - 5, cy - t.goal.half * s, 10, t.goal.half * 2 * s);
      ctx.lineWidth = thick * 0.45;
      ctx.stroke();
    }
    return to;
  }
  for (const [c, lw] of [[under, thick + 4], [color, thick]]) {
    if (!c) continue;
    ctx.beginPath();
    t.line.forEach((p) => ctx.lineTo(...to(p.x, p.y)));
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = c;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  return to;
}
