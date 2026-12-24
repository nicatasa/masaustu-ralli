/** QR codes for short texts: bytes, level M (readable with 15 % of it damaged), versions 1 to 6. */

// blocks, then data bytes and check bytes of each block
const SIZES = [[1, 16, 10], [1, 28, 16], [1, 44, 26], [2, 32, 18], [2, 43, 24], [4, 27, 16]];
const MASKS = [
  (x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3),
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];

// multiplication in the field of 256 numbers that the check bytes are made in
const EXP = [];
const LOG = [];
for (let i = 0, v = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = v;
  LOG[v] = i;
  v = (v << 1) ^ (v & 128 ? 0x11d : 0);
}
const times = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** What is left after dividing the data by the polynomial (x - 1)(x - 2)(x - 4)... with `count` factors. */
function checkBytes(data, count) {
  let by = [1];
  for (let i = 0; i < count; i++) {
    const next = [...by, 0];
    by.forEach((v, j) => (next[j + 1] ^= times(v, EXP[i])));
    by = next;
  }
  const rest = [...data, ...Array(count).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const f = rest[i];
    by.forEach((v, j) => (rest[i + j] ^= times(v, f)));
  }
  return rest.slice(data.length);
}

/** All bytes of the code in the order they are painted: the blocks take turns, so that a stain hits all of them a little. */
function stream(bytes, [blocks, data, check]) {
  const halves = [4, bytes.length >> 4, bytes.length & 15, ...bytes.flatMap((b) => [b >> 4, b & 15]), 0];
  const all = Array.from({ length: halves.length / 2 }, (_, i) => (halves[i * 2] << 4) | halves[i * 2 + 1]);
  for (let fill = 0xec; all.length < blocks * data; fill ^= 0xec ^ 0x11) all.push(fill);
  const parts = Array.from({ length: blocks }, (_, b) => all.slice(b * data, (b + 1) * data));
  const checks = parts.map((p) => checkBytes(p, check));
  return [[parts, data], [checks, check]].flatMap(([list, n]) => Array.from({ length: n }, (_, i) => list.map((p) => p[i])).flat());
}

/** The fixed patterns. null is a place for data. */
function frame(version) {
  const n = version * 4 + 17;
  const m = Array.from({ length: n }, () => Array(n).fill(null));
  const square = (cx, cy, size, white) => {
    for (let y = -size; y <= size; y++)
      for (let x = -size; x <= size; x++) if (m[cy + y]?.[cx + x] !== undefined) m[cy + y][cx + x] = !white.includes(Math.max(Math.abs(x), Math.abs(y)));
  };
  for (let i = 0; i < n; i++) m[6][i] = m[i][6] = i % 2 === 0;
  for (const [x, y] of [[3, 3], [n - 4, 3], [3, n - 4]]) square(x, y, 4, [2, 4]);
  if (version > 1) square(n - 7, n - 7, 2, [1]);
  sign(m, 0);
  return m;
}

/** The number of the mask with its own check bits, written twice. */
function sign(m, mask) {
  const n = m.length;
  let rest = mask;
  for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
  const bits = ((mask << 10) | rest) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const on = !!((bits >> i) & 1);
    const [x, y] = i < 6 ? [8, i] : i < 8 ? [8, i + 1] : i === 8 ? [7, 8] : [14 - i, 8];
    const [x2, y2] = i < 8 ? [n - 1 - i, 8] : [8, n - 15 + i];
    m[y][x] = m[y2][x2] = on;
  }
  m[n - 8][8] = true;
}

/** How hard the picture is to read: long lines, blocks, shapes like a corner, too much of one colour. */
function trouble(m) {
  const rows = m.map((r) => r.map(Number).join(''));
  const columns = m.map((_, x) => m.map((r) => Number(r[x])).join(''));
  let sum = 0;
  for (const s of [...rows, ...columns]) {
    for (const run of s.match(/0{5,}|1{5,}/g) ?? []) sum += run.length - 2;
    sum += (s.match(/(?=10111010000|00001011101)/g) ?? []).length * 40;
  }
  for (let y = 1; y < m.length; y++) for (let x = 1; x < m.length; x++) if (m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) sum += 3;
  const dark = m.flat().filter(Boolean).length / m.length ** 2;
  return sum + Math.floor(Math.abs(dark - 0.5) * 20) * 10;
}

/** Rows of true (dark) and false, without the white border; null if the text is too long. */
export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const version = SIZES.findIndex(([blocks, data]) => blocks * data >= bytes.length + 2) + 1;
  if (!version) return null;
  const bits = stream(bytes, SIZES[version - 1]).flatMap((b) => Array.from({ length: 8 }, (_, i) => !!((b >> (7 - i)) & 1)));
  const empty = frame(version);
  const n = empty.length;
  // up and down in columns of two, beginning in the lower right corner
  const places = [];
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < n; i++) for (const x of [right, right - 1]) if (empty[up ? n - 1 - i : i][x] === null) places.push([x, up ? n - 1 - i : i]);
  }
  const all = MASKS.map((mask, k) => {
    const m = empty.map((r) => [...r]);
    places.forEach(([x, y], i) => (m[y][x] = (bits[i] ?? false) !== (mask(x, y) === 0)));
    sign(m, k);
    return m;
  });
  const cost = all.map(trouble);
  return all[cost.indexOf(Math.min(...cost))];
}
