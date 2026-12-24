/** The window in which the host draws a road with the mouse or a finger. */
import { invent, lengthOf, problem, tidy } from '../../shared/drawing.js';
import { DESK, OWN_WIDTH, SPACING, TRACK_LIST, getTrack } from '../../shared/tracks.js';
import { MARGIN, bakeTrack, drawTiles, paintTiles } from './bake.js';
import { CarSprites } from './cars.js';
import { $, el } from './ui.js';

const SLIP = 500; // a shorter line is a slip of the hand: the road stays as it was
const SPEED = 480; // units per second in an average lap
const CAR = 2.2; // in its true size it would be a crumb on this picture
const HOW = 'Siçanla və ya barmaqla masanın üstündə bir halqa çəkin. Başladığınız yer start olacaq, maşınlar çəkdiyiniz istiqamətdə gedəcək.';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** The table with nothing on it. */
const bare = (th) => ({ ...getTrack(th), arena: true, line: [], objects: [], solids: [], pads: [], ramps: [], slicks: [] });

export class Editor {
  /** onUse gets the finished drawing. */
  constructor(onUse) {
    this.box = $('drawBox');
    this.canvas = $('drawing');
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.own = null; // the drawing as it goes to the server, if it is a good one
    this.hand = []; // the line as it was drawn: while it is being drawn, and when no road came out of it
    this.finger = null; // the pointer that is drawing
    const { canvas } = this;
    canvas.onpointerdown = (e) => {
      if (e.button || this.finger !== null) return;
      canvas.setPointerCapture(e.pointerId);
      this.finger = e.pointerId;
      this.line = [this.at(e)];
    };
    canvas.onpointermove = (e) => {
      if (e.pointerId !== this.finger) return;
      const all = e.getCoalescedEvents?.() ?? [];
      this.line.push(...(all.length ? all : [e]).map((p) => this.at(p)));
      if (lengthOf(this.line) > SLIP) this.show(null, this.line);
    };
    canvas.onpointerup = canvas.onpointercancel = (e) => {
      if (e.pointerId !== this.finger) return;
      this.finger = null;
      if (this.hand === this.line) this.show(tidy(this.line, this.th), this.line);
    };
    $('drawTables').replaceChildren(...TRACK_LIST.filter((t) => !t.arena).map((t) => {
      const b = el('button', { type: 'button', textContent: t.name, onclick: () => this.setTable(t.id) });
      b.dataset.value = t.id;
      return b;
    }));
    $('drawDice').onclick = () => this.show(invent(Math.random, this.th));
    $('drawClose').onclick = () => this.close();
    $('drawUse').onclick = () => {
      onUse(this.own);
      this.close();
    };
    addEventListener('resize', () => this.box.open && this.fit());
  }

  /** own: the drawing to begin with. th: the table, if there is none. look: { car, color } of the host. */
  open(own, th, look) {
    const good = problem(own) ? null : own;
    this.look = look;
    this.finger = null;
    this.box.showModal();
    this.setTable(good?.th ?? th);
    this.show(good);
    requestAnimationFrame(this.frame);
  }

  close() {
    this.box.close();
  }

  at(e) {
    const { left, top, width } = this.canvas.getBoundingClientRect();
    const s = (DESK.w + MARGIN * 2) / width;
    return [(e.clientX - left) * s - MARGIN, (e.clientY - top) * s - MARGIN];
  }

  fit() {
    const { canvas } = this;
    canvas.width = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    this.scale = canvas.width / (DESK.w + MARGIN * 2);
    canvas.height = Math.round((DESK.h + MARGIN * 2) * this.scale);
    this.cars = new CarSprites(this.scale * CAR);
    this.empty = bakeTrack(bare(this.th), this.scale);
    this.road = this.own && bakeTrack(getTrack('own', this.own), this.scale);
  }

  setTable(th) {
    this.th = th;
    if (this.own) this.own = { ...this.own, th };
    for (const b of $('drawTables').children) b.setAttribute('aria-pressed', b.dataset.value === th);
    this.fit();
  }

  /** A new drawing, or a line that is not one, or not yet. */
  show(own, hand = []) {
    const why = own || this.finger === null ? problem(own) : null;
    this.own = why ? null : own;
    this.hand = this.own ? [] : hand;
    this.road = this.own && bakeTrack(getTrack('own', own), this.scale);
    this.since = performance.now();
    const note = $('drawNote');
    if (this.own) note.textContent = `Yol hazırdır. Bir dövrə təxminən ${Math.round((getTrack('own', own).line.length * SPACING) / SPEED)} saniyə çəkəcək. Bəyənmədinizsə, yenidən çəkin.`;
    else note.textContent = hand.length && why ? why : HOW;
    note.classList.toggle('bad', !!hand.length && !!why);
    $('drawUse').disabled = !this.own;
  }

  frame = (now) => {
    if (!this.box.open) return;
    requestAnimationFrame(this.frame);
    const { ctx, canvas, scale } = this;
    const picture = this.road ?? this.empty;
    const next = [picture, this.empty].find((b) => b.left);
    if (next) paintTiles(next, 0, 0, 10);
    drawTiles(ctx, picture.left ? this.empty : picture, scale, 0, 0, canvas.width, canvas.height);
    if (this.road) this.drive(now);
    else if (this.hand.length) this.stroke();
  };

  /** A little car shows which way the road goes. */
  drive(now) {
    const { line } = getTrack('own', this.own);
    const u = calm.matches ? line.length - 4 : (Math.max(0, now - this.since) / 1000) * (SPEED / SPACING); // a frame may be older than the last event
    const s = line[Math.floor(u) % line.length];
    const on = (u % 1) * SPACING;
    const [x, y] = [s.x + Math.cos(s.a) * on, s.y + Math.sin(s.a) * on].map((v) => (v + MARGIN) * this.scale);
    this.cars.drawShadow(this.ctx, s.a, x, y);
    this.cars.draw(this.ctx, this.look.car, this.look.color, s.a, x, y);
  }

  /** The line under the hand, as wide as the road will be. */
  stroke() {
    const { ctx, hand, scale } = this;
    const [x, y] = hand[0];
    const [ex, ey] = hand.at(-1);
    const drawing = this.finger !== null;
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(MARGIN, MARGIN);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const p of hand) ctx.lineTo(...p);
    for (const [color, w] of [['#1a2340', OWN_WIDTH], [drawing ? '#ffc21f' : '#e5352b', OWN_WIDTH - 24]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.stroke();
    }
    const home = Math.hypot(ex - x, ey - y) < OWN_WIDTH && lengthOf(hand) > OWN_WIDTH * 8;
    ctx.beginPath();
    ctx.arc(x, y, OWN_WIDTH * 0.36, 0, 6.29);
    ctx.fillStyle = home ? '#17a35b' : '#ffffff';
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#1a2340';
    ctx.stroke();
    ctx.restore();
  }
}
