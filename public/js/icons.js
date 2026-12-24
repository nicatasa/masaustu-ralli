/** Item art, shared by the HUD and the track. Drawn in a 64 x 64 box centred on the origin. */
import { ITEM } from '../../shared/sim.js';
import { blob, disc, makeCanvas, ringLine, rr } from './paint.js';
import { makeRng } from '../../shared/tracks.js';

export const ITEM_NAMES = { [ITEM.coffee]: 'Qəhvə', [ITEM.spill]: 'Dağılmış çay', [ITEM.band]: 'Rezin', [ITEM.shield]: 'Qovluq', [ITEM.deadline]: 'Deadline' };

export const ITEM_ART = {
  [ITEM.coffee](ctx) {
    ctx.beginPath();
    ctx.moveTo(-17, -14); ctx.lineTo(17, -14); ctx.lineTo(13, 27); ctx.lineTo(-13, 27); ctx.closePath();
    ctx.fillStyle = '#e3c49a';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-16, -3); ctx.lineTo(16, -3); ctx.lineTo(14, 15); ctx.lineTo(-14, 15); ctx.closePath();
    ctx.fillStyle = '#a5602f';
    ctx.fill();
    rr(ctx, -20, -21, 40, 9, 3, '#e5352b');
    rr(ctx, -14, -27, 28, 7, 3, '#e5352b');
  },
  [ITEM.spill](ctx) {
    blob(ctx, 27, makeRng(4), 0.4);
    ctx.fillStyle = '#8a3d12';
    ctx.fill();
    blob(ctx, 20, makeRng(4), 0.4);
    ctx.fillStyle = '#b75a1f';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-7, -8, 8, 4, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,240,220,.75)';
    ctx.fill();
  },
  [ITEM.band](ctx) {
    ctx.save();
    ctx.rotate(-0.5);
    ctx.scale(1, 0.62);
    ringLine(ctx, 0, 0, 22, 10, '#0d6f43');
    ringLine(ctx, 0, -1, 22, 6, '#2fd07f');
    ctx.restore();
  },
  [ITEM.shield](ctx) {
    rr(ctx, -25, -20, 24, 12, 4, '#d99a12');
    rr(ctx, -25, -14, 50, 36, 4, '#d99a12');
    rr(ctx, -20, -17, 40, 20, 2, '#ffffff');
    rr(ctx, -25, -7, 50, 30, 4, '#ffc21f');
    rr(ctx, -9, 4, 18, 6, 3, '#b57c08');
  },
  [ITEM.deadline](ctx) {
    disc(ctx, 0, 2, 25, '#e5352b');
    disc(ctx, 0, 2, 19, '#ffffff');
    ctx.strokeStyle = '#1a2340';
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, -9); ctx.lineTo(0, 2); ctx.lineTo(9, 7);
    ctx.stroke();
    rr(ctx, -20, -28, 11, 8, 4, '#e5352b');
    rr(ctx, 9, -28, 11, 8, 4, '#e5352b');
  },
};

export function itemCanvas(item, px) {
  const c = makeCanvas(px, px);
  const ctx = c.getContext('2d');
  ctx.scale(px / 64, px / 64);
  ctx.translate(32, 32);
  ITEM_ART[item]?.(ctx);
  return c;
}

export function boxCanvas(s) {
  const c = makeCanvas(64 * s, 64 * s);
  const ctx = c.getContext('2d');
  ctx.scale(s, s);
  ctx.translate(32, 32);
  ctx.shadowColor = 'rgba(10,8,20,.45)';
  ctx.shadowBlur = 6 * s;
  ctx.shadowOffsetX = ctx.shadowOffsetY = 3 * s;
  rr(ctx, -16, -16, 32, 32, 6, '#e5352b');
  ctx.shadowColor = 'transparent';
  rr(ctx, -13, -13, 26, 26, 4, '#ff5a4e');
  rr(ctx, -4, -16, 8, 32, 0, '#ffc21f');
  rr(ctx, -16, -4, 32, 8, 0, '#ffc21f');
  disc(ctx, 0, 0, 7, '#ffffff');
  return c;
}

export function bombCanvas(s) {
  const c = makeCanvas(56 * s, 56 * s);
  const ctx = c.getContext('2d');
  ctx.scale(s, s);
  ctx.translate(28, 32);
  ctx.strokeStyle = '#c99a5a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(8, -14);
  ctx.quadraticCurveTo(13, -26, 22, -22);
  ctx.stroke();
  disc(ctx, 0, 0, 18, '#1a1d27');
  rr(ctx, 2, -20, 12, 8, 2, '#3a4152');
  disc(ctx, -6, -6, 5, 'rgba(255,255,255,.5)');
  disc(ctx, 22, -22, 5, '#ffc21f');
  disc(ctx, 22, -22, 2.5, '#ff4a3d');
  return c;
}
