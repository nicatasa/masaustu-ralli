/** Track geometry. Pure data plus deterministic set-up: the server and every browser build the same track. */
import { touch } from './shapes.js';

export const SPACING = 24; // distance between two centreline samples
const UPRIGHT = new Set(['note', 'paper', 'calc', 'book', 'laptop', 'keyboard', 'doodle', 'board', 'card']); // has text: keep it readable
const CELL = 8; // road mask resolution

/**
 * Props that can stand on a desk. r = round, hw/hh = half sizes of a box, h = height.
 * flat: only painted, cars drive over it.
 */
export const PROPS = {
  mug: { r: 46, h: 62 },
  plant: { r: 58, h: 74 },
  can: { r: 31, h: 76 },
  tape: { r: 40, h: 24 },
  book: { hw: 92, hh: 66, h: 26 },
  laptop: { hw: 150, hh: 104, h: 12 },
  keyboard: { hw: 170, hh: 58, h: 12 },
  mouse: { hw: 38, hh: 24, h: 18 },
  phone: { hw: 62, hh: 31, h: 7 },
  stapler: { hw: 62, hh: 17, h: 32 },
  eraser: { hw: 24, hh: 13, h: 14 },
  pen: { hw: 72, hh: 6, h: 9 },
  pencil: { hw: 78, hh: 5, h: 8 },
  calc: { hw: 44, hh: 62, h: 12 },
  plate: { r: 104, h: 12 },
  armudu: { r: 27, h: 56 },
  teapot: { r: 62, h: 78 },
  sugar: { hw: 13, hh: 13, h: 20 },
  baklava: { hw: 30, hh: 20, h: 18 },
  board: { hw: 150, hh: 92, h: 10 },
  switch: { hw: 150, hh: 48, h: 30 },
  rack: { hw: 112, hh: 82, h: 66 },
  fan: { hw: 54, hh: 54, h: 22 },
  chip: { hw: 40, hh: 40, h: 9 },
  usb: { hw: 26, hh: 10, h: 9 },
  marker: { hw: 66, hh: 10, h: 17 },
  magnet: { r: 17, h: 13 },
  duster: { hw: 58, hh: 25, h: 30 },
  pizza: { r: 150, h: 10 },
  sauce: { r: 34, h: 26 },
  ruler: { hw: 112, hh: 15, h: 9 },
  fir: { r: 68, h: 190 },
  gift: { hw: 54, hh: 42, h: 44 },
  tangerine: { r: 24, h: 34 },
  bauble: { r: 23, h: 36 },
  cone: { r: 20, h: 26 },
  candle: { r: 21, h: 58 },
  note: { hw: 38, hh: 38, h: 0, flat: true },
  paper: { hw: 92, hh: 126, h: 0, flat: true },
  clip: { hw: 20, hh: 7, h: 0, flat: true },
  lemon: { r: 30, h: 0, flat: true },
  spoon: { hw: 74, hh: 15, h: 0, flat: true },
  cable: { hw: 120, hh: 40, h: 0, flat: true },
  doodle: { hw: 90, hh: 70, h: 0, flat: true },
  ring: { r: 48, h: 0, flat: true },
  cane: { hw: 62, hh: 26, h: 0, flat: true },
  snowflake: { r: 42, h: 0, flat: true },
  card: { hw: 86, hh: 58, h: 0, flat: true },
};

const DEFS = [
  {
    id: 'desk',
    name: 'Müdirin masası',
    note: 'Geniş yol, uzun düzlər. Başlamaq üçün ən rahatı.',
    w: 3400, h: 2200, width: 176, edge: 'fall', seed: 11,
    pts: [[1000, 1950], [1700, 1960], [2400, 1940], [2950, 1820], [3120, 1450], [2880, 1120], [2420, 1080], [2180, 820], [2420, 560], [2850, 420], [2700, 210], [2100, 220], [1650, 420], [1600, 820], [1560, 1240], [1200, 1440], [900, 1200], [1100, 820], [1020, 430], [680, 250], [330, 420], [330, 900], [480, 1300], [300, 1650], [520, 1900]],
    pads: [[0.1, 0], [0.47, 30], [0.86, -20]],
    ramps: [[0.115, 0]],
    boxes: [0.07, 0.3, 0.52, 0.74, 0.93],
    slicks: [[0.62, 40]],
    blocks: [[0.4, -62, 'eraser']],
    scatter: { laptop: 1, keyboard: 1, plant: 1, mug: 2, book: 3, paper: 4, calc: 1, phone: 1, mouse: 1, tape: 1, stapler: 2, pen: 5, pencil: 5, eraser: 4, note: 8, clip: 12, ring: 3 },
  },
  {
    id: 'tea',
    name: 'Çay süfrəsi',
    note: 'Sürətli dönmələr, sürüşkən limonlar.',
    w: 3400, h: 2200, width: 170, edge: 'fall', seed: 23,
    pts: [[800, 250], [1500, 230], [2200, 300], [2600, 620], [3050, 720], [3150, 1150], [2800, 1420], [2300, 1250], [1950, 900], [1500, 740], [1130, 980], [1350, 1330], [1850, 1500], [2200, 1800], [1750, 1990], [1000, 1930], [600, 1650], [780, 1250], [620, 900], [280, 700], [380, 350]],
    pads: [[0.06, 0], [0.38, 0], [0.71, -25]],
    ramps: [[0.735, 0]],
    boxes: [0.1, 0.27, 0.45, 0.66, 0.88],
    slicks: [[0.2, -30], [0.52, 30], [0.93, -20]],
    blocks: [[0.33, 60, 'sugar'], [0.57, -60, 'sugar']],
    scatter: { teapot: 1, plate: 4, armudu: 7, baklava: 12, sugar: 16, lemon: 10, spoon: 7, ring: 6 },
  },
  {
    id: 'server',
    name: 'Server otağı',
    note: 'Yol özünü kəsir. Kəsişmədə toqquşma qaçılmazdır.',
    w: 3400, h: 2200, width: 160, edge: 'wall', seed: 37,
    pts: [[700, 260], [1300, 280], [1620, 560], [1700, 1040], [1800, 1560], [2200, 1930], [2800, 1900], [3120, 1550], [2800, 1230], [3000, 850], [3080, 400], [2600, 230], [2200, 480], [2350, 850], [2130, 1050], [1700, 1040], [1200, 1040], [880, 1350], [1250, 1680], [1100, 1970], [560, 1940], [270, 1500], [430, 1050], [260, 560]],
    pads: [[0.05, 0], [0.18, 0], [0.61, 0]],
    ramps: [[0.255, 0]],
    boxes: [0.08, 0.3, 0.48, 0.68, 0.87],
    slicks: [],
    blocks: [[0.43, 55, 'usb'], [0.78, -55, 'usb']],
    scatter: { rack: 4, board: 4, switch: 4, fan: 7, chip: 12, usb: 14, cable: 12 },
  },
  {
    id: 'board',
    name: 'İclas lövhəsi',
    note: 'Dar yol, sərt döngələr. Drift bilən qazanır.',
    w: 3400, h: 2200, width: 150, edge: 'wall', seed: 41,
    pts: [[600, 1950], [1250, 1960], [1560, 1720], [1400, 1370], [1650, 1080], [2020, 1250], [2050, 1650], [2350, 1950], [2900, 1900], [3120, 1550], [2950, 1200], [2500, 1050], [2450, 700], [2850, 540], [2880, 260], [2300, 220], [1900, 450], [1520, 690], [1150, 560], [1190, 250], [750, 220], [330, 420], [420, 850], [850, 980], [820, 1350], [380, 1450], [280, 1780]],
    pads: [[0.04, 0], [0.3, 0], [0.6, 0]],
    ramps: [[0.57, 0]],
    boxes: [0.07, 0.23, 0.42, 0.65, 0.84],
    slicks: [],
    blocks: [[0.36, 50, 'magnet'], [0.75, -50, 'magnet']],
    scatter: { doodle: 9, duster: 3, marker: 9, note: 16, magnet: 18 },
  },
  {
    id: 'ny',
    name: 'Yeni il masası',
    note: 'Yol buzdur: tormoz uzanır, maşın sürüşür. Döngəyə erkən girin.',
    w: 3400, h: 2200, width: 176, edge: 'fall', seed: 2027, grip: 0.5,
    // a fir tree, tip at the top
    pts: [[2285, 2010], [1895, 2010], [1505, 2010], [1115, 2010], [730, 2010], [340, 2010], [260, 1980], [220, 1900], [220, 1850], [240, 1770], [310, 1725], [595, 1665], [875, 1605], [945, 1555], [955, 1465], [890, 1405], [835, 1385], [775, 1325], [780, 1240], [845, 1185], [1045, 1130], [1250, 1070], [1320, 1015], [1325, 925], [1265, 860], [1130, 800], [1075, 745], [1065, 665], [1105, 600], [1345, 400], [1590, 200], [1700, 160], [1810, 200], [2055, 400], [2295, 600], [2335, 665], [2325, 745], [2270, 800], [2135, 860], [2075, 925], [2080, 1015], [2150, 1070], [2355, 1130], [2555, 1185], [2620, 1240], [2625, 1325], [2565, 1385], [2510, 1405], [2445, 1465], [2455, 1555], [2525, 1605], [2805, 1665], [3090, 1725], [3160, 1770], [3180, 1850], [3180, 1900], [3140, 1980], [3060, 2010], [2670, 2010]],
    pads: [[0.03, 0], [0.45, 0], [0.86, 0]],
    ramps: [[0.1, 0]],
    boxes: [0.06, 0.255, 0.43, 0.6, 0.8],
    slicks: [],
    blocks: [[0.24, -58, 'tangerine'], [0.575, 58, 'tangerine']],
    scatter: { fir: 3, plate: 2, gift: 8, candle: 4, card: 2, armudu: 4, bauble: 12, tangerine: 14, cone: 8, baklava: 5, cane: 7, snowflake: 12 },
  },
  {
    id: 'pizza',
    name: 'Pizza qutusu',
    note: 'Qapalı meydan. Bomba rejimi burada oynanılır.',
    w: 1900, h: 1300, width: 0, edge: 'wall', seed: 5, arena: 'bomb',
    pts: [], pads: [], ramps: [], boxes: [], slicks: [], blocks: [], scatter: {},
    objects: [
      ['pizza', 950, 650, 0.3], ['sauce', 420, 380, 0], ['sauce', 1490, 930, 0], ['can', 1470, 350, 0], ['can', 430, 930, 0],
      ['sugar', 950, 300, 0.5], ['sugar', 950, 1010, 0.2], ['eraser', 660, 860, 0.6], ['eraser', 1240, 440, 0.6],
    ],
    boxSpots: [[250, 650], [1650, 650], [950, 160], [950, 1150], [640, 330], [1260, 980]],
    slickSpots: [[660, 520], [1250, 760]],
    padSpots: [[300, 200, 0], [1600, 1100, Math.PI], [1720, 260, Math.PI / 2], [180, 1040, -Math.PI / 2]],
  },
  {
    id: 'pitch',
    name: 'Kağız meydança',
    note: 'Damalı vərəqdə futbol. Qapılar kağız səbətləridir.',
    w: 1800, h: 1100, width: 0, edge: 'wall', seed: 6, arena: 'ball', zoom: 1.35,
    goal: { half: 150, deep: 90 }, // half of the opening in the left and the right wall, and the space behind it
    pts: [], pads: [], ramps: [], boxes: [], slicks: [], blocks: [], scatter: {},
    // rulers across the corners, or the ball would get stuck there
    objects: [['ruler', 72, 72, -Math.PI / 4], ['ruler', 1728, 72, Math.PI / 4], ['ruler', 72, 1028, Math.PI / 4], ['ruler', 1728, 1028, -Math.PI / 4]],
    boxSpots: [[480, 210], [480, 890], [1320, 210], [1320, 890], [900, 250], [900, 850]],
    slickSpots: [],
    padSpots: [[900, 75, 0], [900, 1025, Math.PI]],
  },
];

/** arena: the only mode that is played there; circuits serve all the others. */
export const TRACK_LIST = DEFS.map(({ id, name, note, arena = null }) => ({ id, name, note, arena }));

/** The circuit that the host has drawn, see drawing.js. It stands in no list and has no records. */
const OWN = { id: 'own', name: 'Öz trekimiz', note: 'Yolu otaq sahibi çəkib. Burada dövrə rekordu yazılmır.', arena: null };
export const OWN_WIDTH = 170;
export const DESK = { w: 3400, h: 2200 }; // the size of all circuits

export const trackInfo = (id) => (id === OWN.id ? OWN : TRACK_LIST.find((t) => t.id === id));

export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Closed Catmull-Rom through the control points, resampled to equal steps. */
export function sampleLoop(pts) {
  const fine = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
    for (let k = 0; k < 40; k++) {
      const t = k / 40;
      const f = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      fine.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  const at = [0];
  for (let i = 1; i <= fine.length; i++) {
    const a = fine[i - 1];
    const b = fine[i % fine.length];
    at.push(at[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = at[fine.length];
  const count = Math.round(length / SPACING);
  const xy = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const d = (i * length) / count;
    while (at[j + 1] < d) j++;
    const u = (d - at[j]) / (at[j + 1] - at[j] || 1); // in a drawing two points may be the same
    const a = fine[j];
    const b = fine[(j + 1) % fine.length];
    xy.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
  }
  return xy.map(([x, y], i) => {
    const a = xy[(i + count - 1) % count];
    const b = xy[(i + 1) % count];
    return { x, y, a: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  });
}

const reach = (p) => p.r ?? Math.hypot(p.hw, p.hh);

function placeObject(t, x, y, a) {
  const p = PROPS[t];
  return { t, x, y, a, cos: Math.cos(a), sin: Math.sin(a), ...p };
}

/** Fill the free desk space: big things first, always clear of the road. */
function scatter(def, line, rng) {
  const out = [];
  const zones = [];
  const roadGap = (x, y) => Math.sqrt(line.reduce((m, s) => Math.min(m, (s.x - x) ** 2 + (s.y - y) ** 2), Infinity));
  for (const [t, count] of Object.entries(def.scatter)) {
    const p = PROPS[t];
    const size = reach(p);
    for (let n = 0; n < count; n++) {
      for (let tries = 0; tries < 90; tries++) {
        const x = size + 20 + rng() * (def.w - 2 * size - 40);
        const y = size + 20 + rng() * (def.h - 2 * size - 40);
        const turn = p.r ? rng() * 6.28 : Math.round(rng() * 4) * (Math.PI / 2) + (rng() - 0.5) * 0.7;
        const a = UPRIGHT.has(t) ? (rng() - 0.5) * 0.6 : turn;
        if (roadGap(x, y) < def.width / 2 + size + 16) continue;
        if (zones.some((z) => Math.hypot(z.x - x, z.y - y) < z.s + size + 6)) continue;
        zones.push({ x, y, s: size });
        out.push(placeObject(t, x, y, a));
        break;
      }
    }
  }
  return out;
}

/** A phone right beside the road, as near to the middle of the lap as there is room for one. null: there is none. */
function layPhone(def, line, objects) {
  const n = line.length;
  const { hw, hh } = PROPS.phone;
  const solid = objects.filter((o) => !o.flat);
  for (let k = 0; k < n * 0.7; k++) {
    const s = line[(Math.round(n / 2) + (k % 2 ? -1 : 1) * Math.ceil(k / 2) + n) % n];
    for (const side of [1, -1]) {
      const off = side * (def.width / 2 + hh + 22);
      const o = placeObject('phone', s.x - Math.sin(s.a) * off, s.y + Math.cos(s.a) * off, Math.atan(Math.tan(s.a))); // never upside down
      const free = [-hh, 0, hh].every((d) => {
        const [x, y] = [o.x + o.cos * d, o.y + o.sin * d];
        return x > hw && y > hw && x < def.w - hw && y < def.h - hw && !solid.some((p) => touch(p, x, y, hh + 6));
      });
      if (free && !line.some((p) => touch(o, p.x, p.y, def.width / 2 + 8))) return o;
    }
  }
  return null;
}

function roadMask(def, line) {
  const cols = Math.ceil(def.w / CELL);
  const rows = Math.ceil(def.h / CELL);
  const mask = new Uint8Array(cols * rows);
  const R = def.width / 2;
  const span = Math.ceil(R / CELL);
  for (const s of line) {
    const cx = Math.floor(s.x / CELL);
    const cy = Math.floor(s.y / CELL);
    for (let j = Math.max(0, cy - span); j <= Math.min(rows - 1, cy + span); j++)
      for (let i = Math.max(0, cx - span); i <= Math.min(cols - 1, cx + span); i++)
        if (((i + 0.5) * CELL - s.x) ** 2 + ((j + 0.5) * CELL - s.y) ** 2 <= R * R) mask[j * cols + i] = 1;
  }
  return { mask, cols, rows };
}

/**
 * The things on a drawn road: jumps and arrows where it is straight, boxes all around the lap. Places are given as in DEFS,
 * as parts of the lap.
 */
function furnish(line) {
  const n = line.length;
  const bends = line.map((s, i) => { const d = line[(i + 1) % n].a - s.a; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); });
  const turn = (i, count) => {
    let sum = 0;
    for (let k = 0; k < count; k++) sum += bends[(i + k) % n];
    return sum;
  };
  const taken = [];
  const apart = (i, j) => Math.min(Math.abs(i - j), n - Math.abs(i - j));
  const free = (i, gap) => i > 6 && i < n - 24 && taken.every((j) => apart(i, j) > gap); // behind the line stands the start grid
  const straightest = (count, most, gap) => {
    let best = null;
    for (let i = 0; i < n; i++) {
      const sum = free(i, gap) ? turn(i, count) : Infinity;
      if (sum <= most && sum < (best?.sum ?? Infinity)) best = { i, sum };
    }
    if (!best) return [];
    taken.push(best.i);
    return [[best.i / n, 0]];
  };
  const ramps = straightest(18, 0.5, 0);
  const pads = [straightest(14, Infinity, 16), straightest(14, 0.8, n / 6), straightest(14, 0.8, n / 6)].flat();
  const rows = Math.min(6, Math.max(2, Math.round(n / 75)));
  const boxes = Array.from({ length: rows }, (_, k) => {
    const wish = Math.round(((k + 0.6) / rows) * n);
    for (let d = 0; d < n; d++) for (const i of [wish + d, wish - d]) if (free(i, 5)) return taken.push(i), i / n;
    return 0.5;
  });
  return { ramps, pads, boxes };
}

/** A drawing on the table of one of the circuits: { p: [x, y, x, y, ...] in tens of units, th: the id of that circuit }. */
function ownDef({ p, th }) {
  const { scatter: things, edge, grip } = DEFS.find((d) => d.id === th);
  const pts = Array.from({ length: p.length / 2 }, (_, i) => [p[i * 2] * 10, p[i * 2 + 1] * 10]);
  const seed = p.reduce((s, v) => (Math.imul(s, 31) + v) >>> 0, 7);
  return { ...OWN, ...DESK, theme: th, edge, grip, seed, pts, width: OWN_WIDTH, slicks: [], blocks: [], scatter: things };
}

function build(def) {
  const line = def.arena ? [] : sampleLoop(def.pts);
  if (def.id === OWN.id) Object.assign(def, furnish(line));
  const n = line.length;
  const at = (f, off = 0) => {
    const s = line[Math.round(f * n) % n];
    return { x: s.x - Math.sin(s.a) * off, y: s.y + Math.cos(s.a) * off, a: s.a };
  };
  const rng = makeRng(def.seed);
  const objects = def.arena
    ? def.objects.map((o) => placeObject(...o))
    : [...def.blocks.map(([f, off, t]) => { const p = at(f, off); return placeObject(t, p.x, p.y, p.a + 0.4); }), ...scatter(def, line, rng)];
  const phone = def.arena ? null : layPhone(def, line, objects); // the one that rings on a living table
  if (phone) objects.push(phone);
  const lanes = [-0.3, 0, 0.3];
  const boxes = def.arena
    ? def.boxSpots.map(([x, y]) => ({ x, y }))
    : def.boxes.flatMap((f) => lanes.map((l) => { const p = at(f, l * def.width); return { x: p.x, y: p.y }; }));
  const zone = (p, hl, hw) => ({ ...p, hl, hw, cos: Math.cos(p.a), sin: Math.sin(p.a) });
  return {
    id: def.id, name: def.name, theme: def.theme ?? def.id, w: def.w, h: def.h, edge: def.edge, arena: !!def.arena, half: def.width / 2, grip: def.grip ?? 1, zoom: def.zoom ?? 1, goal: def.goal ?? null,
    line, objects, boxes, phone,
    solids: objects.filter((o) => !o.flat),
    pads: (def.arena ? def.padSpots.map(([x, y, a]) => ({ x, y, a })) : def.pads.map(([f, o]) => at(f, o))).map((p) => zone(p, 44, 30)),
    ramps: def.ramps.map(([f, o]) => zone(at(f, o), 58, 52)),
    slicks: def.arena ? def.slickSpots.map(([x, y]) => ({ x, y, r: 46 })) : def.slicks.map(([f, o]) => ({ ...at(f, o), r: 44 })),
    road: def.arena ? null : roadMask(def, line),
  };
}

const cache = new Map();
const drawn = new Map(); // the last few drawings
const KEEP_DRAWN = 8;

function ownTrack(own) {
  const key = `${own.th} ${own.p}`;
  const track = drawn.get(key) ?? { ...build(ownDef(own)), own };
  drawn.delete(key);
  drawn.set(key, track); // the newest one is the last
  if (drawn.size > KEEP_DRAWN) drawn.delete(drawn.keys().next().value);
  return track;
}

/** The same track is built once. own: the drawing, for the track 'own'; it has to be checked before. */
export function getTrack(id, own) {
  if (id === OWN.id) return ownTrack(own);
  if (!cache.has(id)) {
    const def = DEFS.find((d) => d.id === id);
    if (!def) throw new Error(`Unknown track: ${id}`);
    cache.set(id, build(def));
  }
  return cache.get(id);
}

export function onRoad(track, x, y) {
  if (!track.road) return true;
  const i = Math.floor(x / CELL);
  const j = Math.floor(y / CELL);
  const { mask, cols, rows } = track.road;
  return i >= 0 && j >= 0 && i < cols && j < rows && mask[j * cols + i] === 1;
}

/** Start slots: two columns behind the line, or a ring facing the middle in the arena. */
export function startSlot(track, i, total) {
  if (track.arena) {
    const a = (i / total) * Math.PI * 2;
    return { x: track.w / 2 + Math.cos(a) * 760, y: track.h / 2 + Math.sin(a) * 490, a: a + Math.PI, idx: 0 };
  }
  const n = track.line.length;
  const idx = (n - 3 - Math.floor(i * 1.5)) % n;
  const s = track.line[idx];
  const off = (i % 2 ? 1 : -1) * track.half * 0.42;
  return { x: s.x - Math.sin(s.a) * off, y: s.y + Math.cos(s.a) * off, a: s.a, idx };
}
