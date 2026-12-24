/** Everything lying on the desks, drawn once into the track picture. Each painter works around its own origin. */
import { K, blob, box, cylinder, disc, onTop, prism, rectPoly, ringLine, rr, shadowed, tint } from './paint.js';

const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const INK = ['#d8342b', '#1f5fd0', '#16915a', '#e08a12', '#7a3fc0'];

const lines = (ctx, x, y, w, gap, n, rng, color, lw = 2) => {
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    ctx.moveTo(x, y + i * gap);
    ctx.lineTo(x + w * (0.55 + rng() * 0.45), y + i * gap);
  }
  ctx.stroke();
};

function stick(ctx, o, color, tip) {
  box(ctx, o, o.h, color, 2);
  onTop(ctx, o, o.h, () => {
    rr(ctx, -o.hw, -o.hh * 0.45, o.hw * 2 - 16, o.hh * 0.5, 1, 'rgba(255,255,255,.35)');
    tip?.(ctx);
  });
}

export const PAINT = {
  mug(ctx, o, rng) {
    const c = pick(rng, ['#f2efe6', '#e5352b', '#1f6fe0', '#ffc21f']);
    const s = Math.sin(o.a) > 0 ? 1 : -1;
    const top = -o.h * K;
    ctx.lineCap = 'round';
    shadowed(ctx, 20, () => {
      ctx.beginPath();
      ctx.ellipse(s * 48, top * 0.45, 17, 15, 0, 0, Math.PI * 2);
      ctx.strokeStyle = tint(c, -0.25);
      ctx.lineWidth = 9;
      ctx.stroke();
    });
    cylinder(ctx, o.r * 0.94, o.r, o.h, c);
    disc(ctx, 0, top, o.r - 5, tint(c, -0.45));
    disc(ctx, 0, top + 3, o.r - 8, '#4a2a16');
    ctx.beginPath();
    ctx.ellipse(-10, top - 6, 17, 9, -0.6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,225,190,.22)';
    ctx.fill();
  },
  plant(ctx, o, rng) {
    cylinder(ctx, o.r * 0.7, o.r * 0.86, 40, '#d9774a');
    disc(ctx, 0, -40 * K, o.r * 0.74, '#3a2a20');
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4 + rng();
      const d = (1 - i / 30) * o.r * 1.02;
      const lift = -o.h * K * (0.65 + (i / 26) * 0.6);
      ctx.save();
      ctx.translate(Math.cos(a) * d * 0.55, lift + Math.sin(a) * d * 0.5);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.quadraticCurveTo(14, -13, 36, 0);
      ctx.quadraticCurveTo(14, 13, -4, 0);
      ctx.fillStyle = tint('#2f9e55', -0.35 + (i / 26) * 0.55);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,40,20,.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(30, 0);
      ctx.stroke();
      ctx.restore();
    }
  },
  can(ctx, o) {
    const top = -o.h * K;
    cylinder(ctx, o.r, o.r, o.h, '#d6262e');
    ctx.save();
    ctx.beginPath();
    ctx.rect(-o.r, top + 14, o.r * 2, 14);
    ctx.clip();
    cylinder(ctx, o.r, o.r, o.h, '#f4f4f0', false);
    ctx.restore();
    disc(ctx, 0, top, o.r, '#c9ced6');
    ringLine(ctx, 0, top, o.r - 4, 2, '#8f97a3');
    rr(ctx, -5, top - 9, 10, 16, 5, '#8f97a3');
    disc(ctx, 0, top + 10, 6, '#3b3f48');
  },
  tape(ctx, o, rng) {
    const c = pick(rng, ['#f0b429', '#5bb0e8', '#e8e2cf']);
    cylinder(ctx, o.r, o.r, o.h, c);
    disc(ctx, 0, -o.h * K, o.r * 0.66, tint(c, -0.35));
    disc(ctx, 0, -o.h * K + 4, o.r * 0.58, '#241d1a');
    ringLine(ctx, 0, -o.h * K, o.r * 0.82, 1.5, tint(c, -0.15));
  },
  book(ctx, o, rng) {
    const c = pick(rng, ['#b3262b', '#1c4f9c', '#1b7a5a', '#4b2f7f', '#d98a1b']);
    box(ctx, o, 4, c, 3);
    box(ctx, { ...o, hw: o.hw - 4, hh: o.hh - 4 }, o.h - 4, '#efe7d2', 1, false);
    ctx.save();
    ctx.translate(0, -(o.h - 4) * K);
    box(ctx, o, 4, c, 3, false);
    ctx.restore();
    onTop(ctx, o, o.h, () => {
      rr(ctx, -o.hw, -o.hh, 13, o.hh * 2, 2, tint(c, -0.25));
      rr(ctx, -o.hw + 34, -o.hh + 20, o.hw * 1.35, 30, 2, 'rgba(255,255,255,.88)');
      lines(ctx, -o.hw + 42, -o.hh + 30, o.hw * 1.1, 10, 2, rng, tint(c, -0.3), 4);
      rr(ctx, -o.hw + 34, o.hh - 26, 46, 5, 2, 'rgba(255,255,255,.5)');
    });
  },
  laptop(ctx, o) {
    box(ctx, o, o.h, '#aeb5c0', 10);
    onTop(ctx, o, o.h, () => {
      rr(ctx, -o.hw + 14, -o.hh + 14, o.hw * 2 - 28, 110, 6, '#3a404c');
      for (let r = 0; r < 5; r++) for (let i = 0; i < 13; i++) rr(ctx, -o.hw + 19 + i * 20.2, -o.hh + 19 + r * 20.5, 17, 17, 3, i + r === 7 ? '#ffc21f' : '#1f232c');
      rr(ctx, -46, o.hh - 72, 92, 58, 6, '#9aa2ae');
      ctx.strokeStyle = 'rgba(255,255,255,.4)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-46, o.hh - 72, 92, 58);
      rr(ctx, o.hw - 52, o.hh - 44, 36, 28, 3, '#1f6fe0');
      rr(ctx, -o.hw + 16, o.hh - 40, 40, 22, 3, '#e5352b');
    });
  },
  keyboard(ctx, o) {
    box(ctx, o, o.h, '#e7e6e1', 9);
    onTop(ctx, o, o.h, () => {
      for (let r = 0; r < 4; r++)
        for (let i = 0; i < 14; i++) {
          if (r === 3 && i > 3 && i < 9) continue;
          const c = i === 0 && r === 0 ? '#e5352b' : i === 13 && r === 2 ? '#1f6fe0' : i > 11 ? '#b9bcc4' : '#fbfbf8';
          rr(ctx, -o.hw + 11 + i * 22.8, -o.hh + 10 + r * 25, 20, 22, 4, '#a7a9ad');
          rr(ctx, -o.hw + 11 + i * 22.8, -o.hh + 8 + r * 25, 20, 20, 4, c);
        }
      rr(ctx, -o.hw + 11 + 4 * 22.8, -o.hh + 85, 111, 22, 4, '#a7a9ad');
      rr(ctx, -o.hw + 11 + 4 * 22.8, -o.hh + 83, 111, 20, 4, '#fbfbf8');
    });
  },
  mouse(ctx, o) {
    prism(ctx, rectPoly(o.hw, o.hh, o.a, 22), o.h, '#2f3440');
    onTop(ctx, o, o.h, () => {
      ctx.strokeStyle = '#151820';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(6, -o.hh);
      ctx.lineTo(6, o.hh);
      ctx.moveTo(6, 0);
      ctx.lineTo(o.hw, 0);
      ctx.stroke();
      rr(ctx, 14, -4, 14, 8, 4, '#ffc21f');
      rr(ctx, -26, -15, 22, 8, 4, 'rgba(255,255,255,.16)');
    });
  },
  phone(ctx, o) {
    box(ctx, o, o.h, '#1a1d26', 8);
    onTop(ctx, o, o.h, () => {
      rr(ctx, -o.hw + 4, -o.hh + 4, o.hw * 2 - 8, o.hh * 2 - 8, 6, '#1f5fd0');
      rr(ctx, -30, -20, 62, 18, 5, 'rgba(255,255,255,.92)');
      rr(ctx, -24, -14, 40, 5, 2, '#8896b0');
      disc(ctx, 38, 14, 8, '#e5352b');
      disc(ctx, 12, 14, 8, '#17a35b');
    });
  },
  stapler(ctx, o, rng) {
    const c = pick(rng, ['#e5352b', '#1f6fe0', '#2b2f3a']);
    box(ctx, { ...o, hh: o.hh * 0.86 }, 7, '#565c68', 5);
    prism(ctx, rectPoly(o.hw - 4, o.hh * 0.8, o.a, 9), o.h, c, false);
    onTop(ctx, o, o.h, () => {
      rr(ctx, -o.hw + 12, -5, o.hw * 1.5, 5, 2, 'rgba(255,255,255,.35)');
      disc(ctx, -o.hw + 14, 0, 4, '#c9ced6');
    });
  },
  eraser(ctx, o) {
    box(ctx, o, o.h, '#f3f1ea', 3);
    onTop(ctx, o, o.h, () => rr(ctx, -6, -o.hh, o.hw + 6, o.hh * 2, 2, '#1f6fe0'));
  },
  pen(ctx, o, rng) {
    const c = pick(rng, INK);
    stick(ctx, o, c, () => {
      rr(ctx, o.hw - 26, -o.hh, 18, o.hh * 2, 1, '#d7dbe2');
      rr(ctx, o.hw - 9, -2.5, 12, 5, 2, '#d7dbe2');
      rr(ctx, -o.hw + 4, -2, 40, 3, 1, '#d7dbe2');
    });
  },
  pencil(ctx, o, rng) {
    stick(ctx, o, pick(rng, ['#ffc21f', '#17a35b', '#ff7a1a']), () => {
      rr(ctx, -o.hw, -o.hh, 11, o.hh * 2, 2, '#ef8a9c');
      rr(ctx, -o.hw + 11, -o.hh, 7, o.hh * 2, 0, '#c9ced6');
      ctx.beginPath();
      ctx.moveTo(o.hw - 16, -o.hh);
      ctx.lineTo(o.hw + 6, 0);
      ctx.lineTo(o.hw - 16, o.hh);
      ctx.fillStyle = '#ecc897';
      ctx.fill();
      disc(ctx, o.hw + 3, 0, 1.8, '#2b2f3a');
    });
  },
  calc(ctx, o) {
    box(ctx, o, o.h, '#3a4150', 7);
    onTop(ctx, o, o.h, () => {
      rr(ctx, -34, -53, 68, 24, 3, '#b9d3b0');
      ctx.fillStyle = '#2b3a2b';
      ctx.font = '700 17px Onest, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('1500', 29, -35);
      for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) rr(ctx, -34 + i * 17.7, -20 + r * 18.5, 14.5, 14.5, 3, i === 3 ? '#ff7a1a' : '#e7e9ee');
    });
  },
  plate(ctx, o, rng) {
    shadowed(ctx, o.h, () => disc(ctx, 0, 0, o.r, '#9fb4c9'));
    cylinder(ctx, o.r * 0.9, o.r, o.h, '#f7fafc', false);
    const y = -o.h * K;
    ringLine(ctx, 0, y, o.r - 7, 3, '#1c5fae');
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      disc(ctx, Math.cos(a) * (o.r - 17), y + Math.sin(a) * (o.r - 17), 3.6, i % 2 ? '#1c5fae' : '#d8342b');
    }
    ringLine(ctx, 0, y + 1.5, o.r * 0.72, 3, '#d3dee9');
    disc(ctx, 0, y + 2, o.r * 0.71, '#eef3f8');
    ctx.save();
    ctx.translate(0, y);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + rng();
      const d = i ? 40 : 0;
      ctx.save();
      ctx.translate(Math.cos(a) * d, Math.sin(a) * d * 0.9);
      PAINT.baklava(ctx, { hw: 26, hh: 17, h: 15, a: rng() * 3 }, rng);
      ctx.restore();
    }
    ctx.restore();
  },
  baklava(ctx, o) {
    const c = Math.cos(o.a);
    const s = Math.sin(o.a);
    const pts = [[o.hw, 0], [0, o.hh], [-o.hw, 0], [0, -o.hh]].map(([x, y]) => [x * c - y * s, x * s + y * c]);
    prism(ctx, pts, o.h, '#d9962f');
    onTop(ctx, o, o.h, () => {
      ctx.strokeStyle = 'rgba(120,60,10,.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-o.hw * 0.7, 0);
      ctx.lineTo(0, -o.hh * 0.7);
      ctx.moveTo(-o.hw * 0.3, o.hh * 0.4);
      ctx.lineTo(o.hw * 0.4, -o.hh * 0.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, 7, 4, 0.4, 0, Math.PI * 2);
      ctx.fillStyle = '#6fa03a';
      ctx.fill();
    });
  },
  armudu(ctx, o) {
    // pear-shaped tea glass on its saucer
    shadowed(ctx, 6, () => disc(ctx, 0, 0, o.r * 1.35, '#a9bccd'));
    disc(ctx, 0, -2, o.r * 1.35, '#f4f8fb');
    ringLine(ctx, 0, -2, o.r * 1.2, 2.4, '#d8342b');
    // silhouette: round belly, narrow waist, open rim
    const profile = [[0, 0.5], [0.12, 0.74], [0.3, 0.8], [0.5, 0.62], [0.66, 0.5], [0.82, 0.58], [1, 0.74]];
    const radius = (t) => {
      const i = Math.max(1, profile.findIndex(([p]) => p >= t));
      const [[t0, r0], [t1, r1]] = [profile[i - 1], profile[i]];
      return o.r * (r0 + ((r1 - r0) * (t - t0)) / (t1 - t0));
    };
    const tall = o.h * K * 1.35;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) ctx.lineTo(-radius(i / 40), -4 - (i / 40) * tall);
    for (let i = 40; i >= 0; i--) ctx.lineTo(radius(i / 40), -4 - (i / 40) * tall);
    ctx.closePath();
    const g = ctx.createLinearGradient(-o.r * 0.8, 0, o.r * 0.8, 0);
    g.addColorStop(0, '#a8350c');
    g.addColorStop(0.3, '#f08a2a');
    g.addColorStop(1, '#8a2608');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -4, o.r * 0.5, o.r * 0.24, 0, 0, Math.PI);
    ctx.fill();
    const y = -4 - tall;
    disc(ctx, 0, y, o.r * 0.76, '#eaf2f7');
    disc(ctx, 0, y + 1.5, o.r * 0.62, '#c14e12');
    ringLine(ctx, 0, y, o.r * 0.76, 2.4, '#e3b23a');
    ctx.beginPath();
    ctx.ellipse(-o.r * 0.42, -4 - tall * 0.3, 2.6, 7, 0.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,240,210,.7)';
    ctx.fill();
  },
  teapot(ctx, o) {
    const c = '#f6f3ea';
    const dir = Math.cos(o.a) > 0 ? 1 : -1;
    ctx.lineCap = 'round';
    shadowed(ctx, 40, () => {
      ctx.strokeStyle = tint(c, -0.15);
      ctx.lineWidth = 17;
      ctx.beginPath();
      ctx.moveTo(dir * 46, -14);
      ctx.quadraticCurveTo(dir * 84, -20, dir * 92, -58);
      ctx.stroke();
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.ellipse(-dir * 62, -32, 25, 27, 0, 0, Math.PI * 2);
      ctx.stroke();
    });
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const r = o.r * Math.sqrt(1 - (t * 1.35 - 0.55) ** 2);
      const g = ctx.createLinearGradient(-r, 0, r, 0);
      const band = t > 0.36 && t < 0.62;
      const base = band ? '#c92a2e' : c;
      g.addColorStop(0, tint(base, -0.08));
      g.addColorStop(0.35, tint(base, 0.2));
      g.addColorStop(1, tint(base, -0.35));
      disc(ctx, 0, -t * o.h * K, r, g);
    }
    const y = -o.h * K;
    disc(ctx, 0, y, 38, c);
    ringLine(ctx, 0, y, 38, 3, '#e3b23a');
    disc(ctx, 0, y - 9, 10, '#c92a2e');
    disc(ctx, -3, y - 12, 3.4, 'rgba(255,255,255,.7)');
  },
  sugar(ctx, o) {
    box(ctx, o, o.h, '#fbfbf9', 2);
    onTop(ctx, o, o.h, () => { for (let i = 0; i < 5; i++) disc(ctx, -8 + i * 4, (i % 3) * 5 - 5, 0.9, 'rgba(120,140,170,.4)'); });
  },
  lemon(ctx, o) {
    ctx.save();
    ctx.rotate(o.a);
    shadowed(ctx, 2, () => disc(ctx, 0, 0, o.r, '#f2c414'));
    disc(ctx, 0, 0, o.r - 4, '#fff6cf');
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.arc(0, 0, o.r - 7, -0.31, 0.31);
      ctx.closePath();
      ctx.fillStyle = '#ffdf4d';
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  },
  spoon(ctx, o) {
    ctx.save();
    ctx.rotate(o.a);
    shadowed(ctx, 3, () => {
      rr(ctx, -o.hw, -3.5, o.hw * 1.5, 7, 4, '#b9c0ca');
      ctx.beginPath();
      ctx.ellipse(o.hw - 20, 0, 24, 14, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#c9cfd8';
      ctx.fill();
    });
    ctx.beginPath();
    ctx.ellipse(o.hw - 20, 1, 18, 9.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#9ba4b1';
    ctx.fill();
    rr(ctx, -o.hw + 6, -2, o.hw, 2, 1, '#eef1f5');
    ctx.restore();
  },
  board(ctx, o, rng) {
    box(ctx, o, o.h, '#0f6b4a', 6);
    onTop(ctx, o, o.h, () => {
      ctx.strokeStyle = '#2f9c6e';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const y = -o.hh + 12 + i * 11;
        const x = -o.hw + 10 + rng() * 70;
        ctx.moveTo(x, y);
        ctx.lineTo(x + 50 + rng() * 60, y);
        ctx.lineTo(x + 90 + rng() * 50, Math.min(o.hh - 8, y + 24));
      }
      ctx.stroke();
      rr(ctx, -36, -40, 72, 72, 4, '#20252f');
      rr(ctx, -28, -32, 56, 56, 3, '#c3c9d2');
      for (let i = 0; i < 4; i++) rr(ctx, 60 + i * 20, -70, 13, 104, 2, i % 2 ? '#1f6fe0' : '#20252f');
      for (let i = 0; i < 5; i++) disc(ctx, -120 + i * 19, 62, 7, '#d7b257');
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) disc(ctx, x * (o.hw - 9), y * (o.hh - 9), 4.5, '#e3c668');
    });
  },
  switch(ctx, o) {
    box(ctx, o, o.h, '#39424f', 4);
    onTop(ctx, o, o.h, () => {
      rr(ctx, -o.hw + 10, -o.hh + 10, 70, 13, 3, '#12b5c9');
      for (let i = 0; i < 12; i++) rr(ctx, -o.hw + 13 + i * 23.2, 2, 18, 17, 2, '#11151c');
      for (let i = 0; i < 12; i++) disc(ctx, -o.hw + 22 + i * 23.2, 30, 3.2, i % 4 === 2 ? '#ffb020' : '#3ee07f');
    });
  },
  rack(ctx, o) {
    box(ctx, o, o.h, '#262d3a', 5);
    onTop(ctx, o, o.h, () => {
      rr(ctx, -o.hw + 8, -o.hh + 8, o.hw * 2 - 16, o.hh * 2 - 16, 4, '#313a4a');
      for (let i = 0; i < 9; i++) rr(ctx, -o.hw + 22, -o.hh + 20 + i * 14, 92, 6, 3, '#171c26');
      ringLine(ctx, 58, 0, 36, 5, '#171c26');
      ringLine(ctx, 58, 0, 22, 5, '#171c26');
      disc(ctx, 58, 0, 7, '#12b5c9');
    });
  },
  fan(ctx, o) {
    box(ctx, o, o.h, '#20252f', 8);
    onTop(ctx, o, o.h, () => {
      disc(ctx, 0, 0, 48, '#0f131a');
      for (let i = 0; i < 7; i++) {
        ctx.save();
        ctx.rotate((i / 7) * Math.PI * 2);
        ctx.beginPath();
        ctx.moveTo(10, -4);
        ctx.quadraticCurveTo(32, -26, 45, -8);
        ctx.quadraticCurveTo(34, 2, 10, 7);
        ctx.fillStyle = '#4b5667';
        ctx.fill();
        ctx.restore();
      }
      disc(ctx, 0, 0, 14, '#ff7a1a');
    });
  },
  chip(ctx, o) {
    onTop(ctx, o, 0, () => { for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { rr(ctx, -33 + i * 10, s * 44 - 5, 5, 10, 1, '#c3c9d2'); rr(ctx, s * 44 - 5, -33 + i * 10, 10, 5, 1, '#c3c9d2'); } });
    box(ctx, o, o.h, '#171b23', 4);
    onTop(ctx, o, o.h, () => {
      disc(ctx, -28, -28, 4, '#4b5667');
      ctx.fillStyle = '#8b97aa';
      ctx.font = '700 13px Onest, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('AZ-2107', 0, 5);
    });
  },
  usb(ctx, o, rng) {
    box(ctx, { ...o }, o.h, pick(rng, ['#e5352b', '#ffc21f', '#12b5c9']), 3);
    onTop(ctx, o, o.h, () => rr(ctx, o.hw - 15, -o.hh + 2, 17, o.hh * 2 - 4, 1, '#c9ced6'));
  },
  cable(ctx, o, rng) {
    const c = pick(rng, ['#1f6fe0', '#ffc21f', '#e5352b', '#17a35b']);
    ctx.save();
    ctx.rotate(o.a);
    ctx.lineCap = 'round';
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(-o.hw, 0);
      ctx.bezierCurveTo(-60, -80, -20, 80, 40, 0);
      ctx.bezierCurveTo(70, -40, 90, -20, o.hw, 10);
      ctx.stroke();
    };
    shadowed(ctx, 4, () => { ctx.strokeStyle = tint(c, -0.25); ctx.lineWidth = 9; path(); });
    ctx.strokeStyle = tint(c, 0.25);
    ctx.lineWidth = 3;
    path();
    rr(ctx, -o.hw - 14, -8, 20, 16, 2, '#dfe5ec');
    rr(ctx, o.hw - 6, 2, 20, 16, 2, '#dfe5ec');
    ctx.restore();
  },
  marker(ctx, o, rng) {
    const c = pick(rng, INK);
    stick(ctx, o, '#fafafa', () => {
      rr(ctx, o.hw - 42, -o.hh, 42, o.hh * 2, 4, c);
      rr(ctx, -o.hw, -o.hh, 10, o.hh * 2, 3, c);
      rr(ctx, -o.hw + 24, -4, 44, 8, 2, tint(c, 0.4));
    });
  },
  magnet(ctx, o, rng) {
    const c = pick(rng, INK);
    cylinder(ctx, o.r, o.r * 0.92, o.h, c);
    disc(ctx, -5, -o.h * K - 5, 4, 'rgba(255,255,255,.55)');
  },
  duster(ctx, o) {
    box(ctx, o, 12, '#5d6675', 3);
    prism(ctx, rectPoly(o.hw, o.hh, o.a, 6), o.h, '#1f6fe0', false);
    onTop(ctx, o, o.h, () => { for (let i = 0; i < 4; i++) rr(ctx, -o.hw + 14, -15 + i * 9, o.hw * 2 - 28, 3, 1, 'rgba(255,255,255,.25)'); });
  },
  pizza(ctx, o, rng) {
    cylinder(ctx, o.r, o.r, o.h, '#cf8a3d');
    const y = -o.h * K;
    disc(ctx, 0, y, o.r - 12, '#c8371f');
    blobAt(ctx, 0, y, o.r - 16, rng, '#f5c451');
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4;
      const d = 18 + Math.sqrt(i / 13) * 105;
      const [x, yy] = [Math.cos(a) * d, y + Math.sin(a) * d];
      disc(ctx, x + 1, yy + 2, 17, '#8e1f16');
      disc(ctx, x, yy, 16, '#c9372a');
      disc(ctx, x - 4, yy - 4, 4, '#dd6a55');
    }
    for (let i = 0; i < 16; i++) {
      const a = i * 1.9 + 1;
      const d = 25 + rng() * 95;
      ringLine(ctx, Math.cos(a) * d, y + Math.sin(a) * d, 6, 3, i % 2 ? '#2e7d3a' : '#2b2f3a');
    }
    ctx.strokeStyle = 'rgba(110,40,10,.4)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a = o.a + (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * o.r, y + Math.sin(a) * o.r);
      ctx.lineTo(-Math.cos(a) * o.r, y - Math.sin(a) * o.r);
      ctx.stroke();
    }
  },
  sauce(ctx, o, rng) {
    const c = pick(rng, ['#d6262e', '#f7f3e6']);
    cylinder(ctx, o.r * 0.8, o.r, o.h, '#e9edf2');
    disc(ctx, 0, -o.h * K + 2, o.r - 5, tint(c, -0.1));
    disc(ctx, -8, -o.h * K - 3, 7, 'rgba(255,255,255,.35)');
  },
  fir(ctx, o, rng) {
    cylinder(ctx, o.r * 0.3, o.r * 0.4, 24, '#b3262b');
    const tiers = 6;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const r = o.r * (1 - t * 0.8);
      const n = 22 - i * 2;
      const y = -(18 + t * (o.h - 40)) * K;
      const branches = (color, grow, dy) => {
        ctx.beginPath();
        for (let k = 0; k < n; k++) {
          const a = o.a + i * 0.5 + (k / n) * Math.PI * 2;
          const d = (k % 2 ? r * 0.7 : r) * grow;
          ctx.lineTo(Math.cos(a) * d, y + dy + Math.sin(a) * d);
        }
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      };
      // each tier: its shade on the one below, snow on the tips, green on top
      if (i) branches('rgba(0,28,14,.45)', 1.04, 7);
      else shadowed(ctx, 60, () => branches('#0d3a24', 1, 0));
      branches('#eaf4f2', 1, 0);
      branches(tint('#1f8450', -0.42 + t * 0.5), 0.9, 1.5);
      for (let k = 0; k < 4 - i / 2; k++) {
        const a = rng() * 6.28;
        const [x, yy, c] = [Math.cos(a) * r * 0.66, y + Math.sin(a) * r * 0.66, pick(rng, ['#e5352b', '#ffc21f', '#5ab4ff', '#ff7a1a'])];
        disc(ctx, x, yy, 5.6, tint(c, -0.2));
        disc(ctx, x - 1, yy - 1, 4.4, c);
        disc(ctx, x - 2, yy - 2.4, 1.5, '#ffffff');
      }
    }
    const top = -(o.h - 8) * K;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k / 10) * Math.PI * 2;
      const d = k % 2 ? 7 : 17;
      ctx.lineTo(Math.cos(a) * d, top + Math.sin(a) * d);
    }
    ctx.closePath();
    ctx.fillStyle = '#ffd23f';
    ctx.fill();
    ctx.strokeStyle = '#b98200';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  },
  gift(ctx, o, rng) {
    const [c, ribbon] = pick(rng, [['#e5352b', '#ffe7a3'], ['#1f6fe0', '#ffffff'], ['#6d3bb8', '#ffc21f'], ['#f2efe6', '#e5352b'], ['#17a35b', '#ffe7a3']]);
    box(ctx, o, o.h - 9, c, 2);
    ctx.save();
    ctx.translate(0, -(o.h - 9) * K);
    box(ctx, { ...o, hw: o.hw + 3, hh: o.hh + 3 }, 9, tint(c, 0.1), 2, false);
    ctx.restore();
    onTop(ctx, o, o.h, () => {
      rr(ctx, -7, -o.hh - 3, 14, o.hh * 2 + 6, 0, ribbon);
      rr(ctx, -o.hw - 3, -7, o.hw * 2 + 6, 14, 0, ribbon);
      ctx.strokeStyle = tint(ribbon, -0.12);
      ctx.fillStyle = ribbon;
      ctx.lineWidth = 2;
      for (const a of [-0.5, 0.5, Math.PI - 0.5, Math.PI + 0.5]) {
        ctx.save();
        ctx.rotate(a);
        ctx.beginPath();
        ctx.ellipse(17, 0, 16, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      disc(ctx, 0, 0, 7, tint(ribbon, -0.12));
    });
  },
  tangerine(ctx, o, rng) {
    ball(ctx, o, '#ff9a1f');
    const y = -o.h * K * 0.5;
    for (let i = 0; i < 9; i++) disc(ctx, (rng() - 0.5) * o.r * 1.3, y + (rng() - 0.5) * o.r * 1.3, 0.9, 'rgba(150,70,0,.35)');
    ctx.save();
    ctx.translate(0, y - 5);
    ctx.rotate(o.a);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(13, -14, 30, -3);
    ctx.quadraticCurveTo(15, 9, 0, 0);
    ctx.fillStyle = '#2f9e55';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,50,20,.4)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    disc(ctx, 0, 0, 3.4, '#4c6b2a');
    ctx.restore();
  },
  bauble(ctx, o, rng) {
    const c = pick(rng, ['#e5352b', '#ffc21f', '#1f6fe0', '#b8c4d6', '#c2378f']);
    ball(ctx, o, c);
    const y = -o.h * K * 0.5;
    ctx.save();
    ctx.translate(0, y);
    ctx.rotate(o.a);
    rr(ctx, o.r - 3, -5, 9, 10, 2, '#d9b45a');
    ringLine(ctx, o.r + 9, 0, 4, 2, '#d9b45a');
    ctx.beginPath();
    ctx.ellipse(0, 0, o.r * 0.3, o.r * 0.94, 0, 0, Math.PI * 2);
    ctx.strokeStyle = tint(c, 0.55);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(-o.r * 0.38, y - o.r * 0.42, 6, 3.6, -0.7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.fill();
  },
  cone(ctx, o) {
    shadowed(ctx, 10, () => disc(ctx, 0, -3, o.r * 0.9, '#4a2c17'));
    for (const [n, d, s] of [[11, 0.78, 1], [9, 0.52, 0.86], [6, 0.26, 0.72], [1, 0, 0.6]])
      for (let i = 0; i < n; i++) {
        const a = o.a + d * 3 + (i / n) * Math.PI * 2;
        ctx.save();
        ctx.translate(Math.cos(a) * o.r * d, -3 - (1 - d) * 9 + Math.sin(a) * o.r * d);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.ellipse(0, 0, 7.5 * s, 5.4 * s, 0, 0, Math.PI * 2);
        ctx.fillStyle = tint('#8a5a30', (1 - d) * 0.3 - 0.12);
        ctx.fill();
        ctx.strokeStyle = 'rgba(50,25,8,.55)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
  },
  candle(ctx, o, rng) {
    disc(ctx, 0, -o.h * K - 13, 34, 'rgba(255,190,70,.16)');
    cylinder(ctx, o.r, o.r, o.h, pick(rng, ['#f6efe0', '#c92a2e', '#f6efe0']));
    const y = -o.h * K;
    disc(ctx, 0, y, o.r - 5, 'rgba(255,214,120,.75)');
    ctx.beginPath();
    ctx.moveTo(0, y - 26);
    ctx.quadraticCurveTo(10, y - 8, 0, y);
    ctx.quadraticCurveTo(-10, y - 8, 0, y - 26);
    ctx.fillStyle = '#ff9a1f';
    ctx.fill();
    disc(ctx, 0, y - 6, 4.2, '#fff3b0');
  },
  cane(ctx, o, rng) {
    ctx.save();
    ctx.rotate(o.a);
    if (rng() < 0.5) ctx.scale(1, -1);
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(-54, 12);
      ctx.lineTo(26, 12);
      ctx.arc(26, -6, 18, Math.PI / 2, -Math.PI * 0.62, true);
      ctx.stroke();
    };
    ctx.lineCap = 'round';
    shadowed(ctx, 4, () => { ctx.strokeStyle = '#e9e4dc'; ctx.lineWidth = 15; path(); });
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 12;
    path();
    ctx.lineCap = 'butt';
    ctx.setLineDash([8, 11]);
    ctx.strokeStyle = '#e5352b';
    ctx.lineWidth = 14;
    path();
    ctx.setLineDash([]);
    ctx.restore();
  },
  snowflake(ctx, o) {
    ctx.save();
    ctx.rotate(o.a);
    ctx.lineCap = 'round';
    shadowed(ctx, 2, () => {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const [c, s] = [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)];
        const at = (u, v) => [c * u - s * v, s * u + c * v];
        ctx.moveTo(0, 0);
        ctx.lineTo(...at(o.r - 4, 0));
        for (const d of [0.4, 0.68]) for (const side of [-1, 1]) { ctx.moveTo(...at(o.r * d, 0)); ctx.lineTo(...at(o.r * (d + 0.2), side * o.r * 0.2)); }
      }
      ctx.strokeStyle = '#f4f9fc';
      ctx.lineWidth = 4.5;
      ctx.stroke();
    });
    disc(ctx, 0, 0, 6, '#f4f9fc');
    ctx.restore();
  },
  card(ctx, o) {
    ctx.save();
    ctx.rotate(o.a);
    shadowed(ctx, 4, () => rr(ctx, -o.hw, -o.hh, o.hw * 2, o.hh * 2, 3, '#fdfaf2'));
    ctx.strokeStyle = '#c92a2e';
    ctx.lineWidth = 4;
    ctx.strokeRect(-o.hw + 8, -o.hh + 8, o.hw * 2 - 16, o.hh * 2 - 16);
    ctx.fillStyle = '#c92a2e';
    ctx.textAlign = 'center';
    ctx.font = "400 25px 'Paytone One', sans-serif";
    ctx.fillText('Yeni iliniz', 0, -10);
    ctx.fillText('mübarək!', 0, 18);
    ctx.fillStyle = '#1c5a48';
    ctx.font = '700 15px Onest, sans-serif';
    ctx.fillText('həmkarlarınızdan', 0, 39);
    ctx.restore();
  },
  ruler(ctx, o) {
    box(ctx, o, o.h, '#ffd95a', 2);
    onTop(ctx, o, o.h, () => {
      ctx.strokeStyle = '#7a5a10';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 1; i < 44; i++) {
        const x = -o.hw + (i / 44) * o.hw * 2;
        ctx.moveTo(x, -o.hh);
        ctx.lineTo(x, -o.hh + (i % 5 ? 6 : 12));
      }
      ctx.stroke();
      rr(ctx, -o.hw + 5, o.hh - 6, o.hw * 2 - 10, 3, 1, 'rgba(255,255,255,.55)');
    });
  },
  note(ctx, o, rng) {
    const c = pick(rng, ['#ffe15a', '#ff9fc2', '#9be28a', '#8fd3ff', '#ffbe6b']);
    ctx.save();
    ctx.rotate(o.a);
    shadowed(ctx, 4, () => rr(ctx, -o.hw, -o.hh, o.hw * 2, o.hh * 2, 1, c));
    rr(ctx, -o.hw, -o.hh, o.hw * 2, 14, 1, 'rgba(0,0,0,.05)');
    ctx.fillStyle = 'rgba(30,30,60,.75)';
    ctx.font = '700 15px Onest, sans-serif';
    ctx.textAlign = 'center';
    const [a, b] = pick(rng, [['Zəng', 'et!'], ['Çay', 'fasiləsi'], ['Hesabat', 'cümə'], ['Görüş', '15:00'], ['Prod-a', 'toxunma'], ['Şifrə:', '12345'], ['Su al', ''], ['Tətil', 'nə vaxt?']]);
    ctx.fillText(a, 0, -2);
    ctx.fillText(b, 0, 18);
    ctx.restore();
  },
  paper(ctx, o, rng) {
    ctx.save();
    ctx.rotate(o.a);
    shadowed(ctx, 3, () => rr(ctx, -o.hw, -o.hh, o.hw * 2, o.hh * 2, 1, '#f8f8f5'));
    rr(ctx, -o.hw + 14, -o.hh + 16, 74, 10, 1, '#2b3a5c');
    lines(ctx, -o.hw + 14, -o.hh + 44, o.hw * 2 - 28, 12, 8, rng, '#b3b9c6', 3);
    for (let i = 0; i < 6; i++) {
      const h = 18 + rng() * 52;
      rr(ctx, -o.hw + 20 + i * 25, o.hh - 20 - h, 17, h, 1, INK[i % INK.length]);
    }
    ctx.restore();
  },
  clip(ctx, o, rng) {
    ctx.save();
    ctx.rotate(o.a);
    ctx.lineCap = 'round';
    shadowed(ctx, 1, () => {
      ctx.strokeStyle = pick(rng, ['#c9ced6', '#e5352b', '#1f6fe0', '#17a35b']);
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-12, 6);
      ctx.lineTo(13, 6);
      ctx.arc(13, 0, 6, Math.PI / 2, -Math.PI / 2, true);
      ctx.lineTo(-13, -6);
      ctx.arc(-13, -1.5, 4.5, -Math.PI / 2, Math.PI / 2, true);
      ctx.lineTo(9, 3);
      ctx.stroke();
    });
    ctx.restore();
  },
  ring(ctx, o) {
    for (const [r, w, al] of [[o.r, 5, 0.2], [o.r - 3, 2, 0.25]]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, o.a, o.a + 5.2);
      ctx.strokeStyle = `rgba(74,38,14,${al})`;
      ctx.lineWidth = w;
      ctx.stroke();
    }
  },
  doodle(ctx, o, rng) {
    ctx.save();
    ctx.rotate(o.a % 0.5);
    ctx.strokeStyle = pick(rng, INK);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 4.5;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.85;
    const kind = Math.floor(rng() * 4);
    ctx.beginPath();
    if (kind === 0) {
      ctx.moveTo(-75, -55); ctx.lineTo(-75, 50); ctx.lineTo(80, 50);
      ctx.moveTo(-60, 30); ctx.lineTo(-25, 5); ctx.lineTo(5, 18); ctx.lineTo(60, -45);
      ctx.moveTo(38, -45); ctx.lineTo(60, -45); ctx.lineTo(60, -22);
    } else if (kind === 1) {
      ctx.rect(-80, -50, 60, 38); ctx.rect(22, -50, 60, 38); ctx.rect(-30, 25, 60, 36);
      ctx.moveTo(-20, -31); ctx.lineTo(22, -31); ctx.moveTo(-50, -12); ctx.lineTo(-10, 25); ctx.moveTo(50, -12); ctx.lineTo(12, 25);
    } else if (kind === 2) {
      ctx.arc(0, 0, 46, 0, 6.2); ctx.moveTo(-15, -12); ctx.lineTo(-15, -11); ctx.moveTo(15, -12); ctx.lineTo(15, -11);
      ctx.moveTo(-22, 12); ctx.quadraticCurveTo(0, 34, 22, 12);
    }
    ctx.stroke();
    if (kind === 3) {
      ctx.font = '700 34px Onest, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('KPI = ?', 0, -6);
      ctx.fillText('Q4 plan', 0, 34);
    }
    ctx.restore();
  },
};

/** A round fruit or a glass ball lying on the desk. */
function ball(ctx, o, color) {
  const y = -o.h * K * 0.5;
  shadowed(ctx, 16, () => disc(ctx, 0, y + 5, o.r * 0.94, tint(color, -0.55)));
  const g = ctx.createRadialGradient(-o.r * 0.4, y - o.r * 0.45, 1, 0, y, o.r);
  g.addColorStop(0, tint(color, 0.5));
  g.addColorStop(0.45, color);
  g.addColorStop(1, tint(color, -0.42));
  disc(ctx, 0, y, o.r, g);
}

function blobAt(ctx, x, y, r, rng, fill) {
  ctx.save();
  ctx.translate(x, y);
  blob(ctx, r, rng, 0.1);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}
