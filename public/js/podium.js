/** The end of a cup: the best three stand on piles of books. */
import { COLORS } from '../../shared/catalog.js';
import { play } from './audio.js';
import { drawCar } from './cars.js';
import { K, box, cylinder, disc, onTop, rr, softCanvas } from './paint.js';

const W = 1040;
const H = 470;
const FLOOR = 428; // where the front edge of the piles stands
const DEEP = 50; // half depth of a book
const THICK = 92;
const RISE = THICK * K; // of one book on the screen
const FALL = 0.32; // seconds
const DROP = 420; // from how high things fall
const CAR = 3.7; // pixels per unit

// in the order in which they appear, the winner last
const PILES = [
  { place: 2, x: 862, at: 0.2, tag: '#d08a4e', books: [['KPI', '#16707e', 146]] },
  { place: 1, x: 178, at: 0.9, tag: '#c9d1de', books: [['BİZNES PLAN', '#4b2f7f', 146], ['PROTOKOL', '#d98a1b', 138]] },
  { place: 0, x: 520, at: 1.8, tag: '#ffc21f', books: [['ƏMƏK MƏCƏLLƏSİ', '#1b7a5a', 156], ['Q4 HESABAT', '#b3262b', 146], ['TƏLİMAT', '#1c4f9c', 150]] },
];
const PAPER = ['#ffc21f', '#ffffff', '#e5352b', '#1f6fe0', '#17a35b'];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Pictures have their origin in the middle of the front edge at the bottom. */
const picture = (w, h, draw) => softCanvas(w, h, (ctx) => {
  ctx.translate(w / 2, h - 30);
  draw(ctx);
});

const bookPicture = ([title, color, hw]) => picture(hw * 2 + 20, DEEP * 2 + RISE + 60, (ctx) => {
  const o = { hw, hh: DEEP, a: 0 };
  ctx.translate(0, -DEEP);
  box(ctx, o, THICK, color, 7, false);
  onTop(ctx, o, THICK, () => {
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.lineWidth = 3;
    ctx.strokeRect(-hw + 14, -DEEP + 12, hw * 2 - 28, DEEP * 2 - 24);
  });
  const y = DEEP - RISE;
  for (const x of [-hw + 14, hw - 21]) rr(ctx, x, y + 3, 7, RISE - 6, 2, 'rgba(255,221,140,.9)');
  ctx.font = "400 25px 'Paytone One', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText(title, 0, y + RISE / 2 + 1);
});

/** Every office has a cup, so this is the cup: a golden coffee mug with two handles. */
const mugPicture = () => picture(130, 120, (ctx) => {
  ctx.translate(0, -26);
  ctx.strokeStyle = '#c98d0a';
  ctx.lineWidth = 8;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * 26, -22, 13, 15, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  cylinder(ctx, 25, 28, 76, '#ffc21f');
  disc(ctx, 0, -76 * K, 22, '#5a3418');
  ctx.font = "400 30px 'Paytone One', sans-serif";
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7a4f00';
  ctx.fillText('1', 0, 8);
});

const shadowPicture = (hw) => picture(hw * 2 + 150, 190, (ctx) => {
  ctx.filter = 'blur(12px)';
  rr(ctx, -hw + 16, -DEEP * 2 + 24, hw * 2 + 8, DEEP * 2 - 14, 12, 'rgba(20,28,60,.5)');
});

const carPicture = ({ car, color }) => picture(240, 190, (ctx) => {
  ctx.translate(0, -50);
  const shade = ctx.createRadialGradient(0, 0, 20, 0, 0, 105);
  shade.addColorStop(0, 'rgba(10,8,30,.45)');
  shade.addColorStop(1, 'rgba(10,8,30,0)');
  ctx.save();
  ctx.scale(1, 0.5);
  disc(ctx, 8, 14, 105, shade);
  ctx.restore();
  drawCar(ctx, car, COLORS[color], 0.4, CAR);
});

function tag(ctx, text, x, y, fill) {
  ctx.font = '700 27px Onest, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 30;
  rr(ctx, x - w / 2, y - 21, w, 42, 9, fill);
  ctx.fillStyle = '#1a2340';
  ctx.fillText(text, x, y + 1);
}

const put = (ctx, img, x, y) => ctx.drawImage(img, x - img.width / 2, y - img.height + 30);

/** What falls down and when: [picture, x, y, second, sound]. */
function plan(best) {
  const things = [];
  const tags = [];
  for (const { place, x, at, tag: fill, books } of PILES) {
    const driver = best[place];
    if (!driver) continue;
    things.push([shadowPicture(books[0][2]), x, FLOOR, at + FALL, '']);
    books.forEach((b, i) => things.push([bookPicture(b), x + (i % 2 ? 5 : -3), FLOOR - i * RISE, at + i * 0.16, 'land']));
    const top = FLOOR - books.length * RISE;
    const landed = at + books.length * 0.16 + 0.12;
    things.push([carPicture(driver), x - (place ? 0 : 26), top - 10, landed, place ? 'land' : 'win']);
    if (!place) things.push([mugPicture(), x + 104, top - 22, landed + 0.3, 'land']);
    tags.push([`${place + 1}. ${driver.name}`, x, top - DEEP * 2 - 62, landed + FALL, fill]);
  }
  return { things, tags };
}

let run = 0; // only the latest podium is drawn

/** best: the drivers, the winner first. */
export function showPodium(canvas, best) {
  const ctx = canvas.getContext('2d');
  const { things, tags } = plan(best);
  const confetti = Array.from({ length: 90 }, (_, i) => ({ x: Math.random() * W, y: -Math.random() * 460 - 10, v: 150 + Math.random() * 130, w: 9 + Math.random() * 8, k: Math.random() * 6, c: PAPER[i % PAPER.length] }));
  const party = Math.max(...tags.map((t) => t[3]));
  const mine = ++run;
  const start = performance.now();
  let before = 0;
  const frame = (now) => {
    if (mine !== run || !canvas.isConnected || canvas.hidden) return;
    const t = calm.matches ? 99 : (now - start) / 1000;
    ctx.clearRect(0, 0, W, H);
    rr(ctx, 0, FLOOR - 70, W, H, 0, '#d3dff5');
    for (const [img, x, y, at, sound] of things) {
      if (t < at) continue;
      const p = sound ? Math.min(1, (t - at) / FALL) : 1; // a shadow does not fall
      put(ctx, img, x, y - DROP * (1 - p * p));
      if (before < at + FALL && t >= at + FALL && t < 90 && sound) play(sound, 0.6);
    }
    for (const [text, x, y, at, fill] of tags) if (t >= at) tag(ctx, text, x, y, fill);
    const since = t - party;
    if (since > 0 && t < 90)
      for (const c of confetti) {
        ctx.fillStyle = c.c;
        ctx.fillRect(c.x + Math.sin(since * 2 + c.k) * 16, c.y + c.v * since, c.w, 9 * Math.abs(Math.cos(since * 6 + c.k)));
      }
    before = t;
    if (t < party + 6) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
