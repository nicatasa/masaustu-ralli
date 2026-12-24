import assert from 'node:assert/strict';
import { test } from 'node:test';
import { qr } from '../public/js/qr.js';

const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];
const BLOCKS = [[1, 16, 10], [1, 28, 16], [1, 44, 26], [2, 32, 18], [2, 43, 24], [4, 27, 16]]; // blocks, data and check bytes per block for level M

const times = (a, b) => {
  let r = 0;
  for (let i = 7; i >= 0; i--) {
    r = (r << 1) ^ (r & 128 ? 0x11d : 0);
    if ((b >> i) & 1) r ^= a;
  }
  return r;
};

/** Reads a code the way a phone does, without the camera: a wrong module makes a check sum differ from zero. */
function read(m) {
  const n = m.length;
  const version = (n - 17) / 4;
  let format = 0;
  for (let i = 0; i < 15; i++) {
    const [x, y] = i < 6 ? [8, i] : i < 8 ? [8, i + 1] : i === 8 ? [7, 8] : [14 - i, 8];
    const [x2, y2] = i < 8 ? [n - 1 - i, 8] : [8, n - 15 + i];
    assert.equal(!!m[y][x], !!m[y2][x2], 'both copies of the format');
    if (m[y][x]) format |= 1 << i;
  }
  format ^= 0x5412;
  assert.equal(format >> 13, 0, 'level M');
  const mask = MASKS[(format >> 10) & 7];
  const align = version > 1 ? n - 7 : -9;
  const fixed = (x, y) => (x < 9 && y < 9) || (x > n - 9 && y < 9) || (x < 9 && y > n - 9) || x === 6 || y === 6 || (Math.abs(x - align) < 3 && Math.abs(y - align) < 3);
  const bits = [];
  let up = true;
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < n; i++)
      for (const x of [right, right - 1]) {
        const y = up ? n - 1 - i : i;
        if (!fixed(x, y)) bits.push(m[y][x] ^ (mask(x, y) === 0));
      }
    up = !up;
  }
  const [blocks, data, check] = BLOCKS[version - 1];
  const bytes = Array.from({ length: blocks * (data + check) }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));
  const text = [];
  for (let b = 0; b < blocks; b++) {
    const block = [...Array.from({ length: data }, (_, i) => bytes[i * blocks + b]), ...Array.from({ length: check }, (_, i) => bytes[(data + i) * blocks + b])];
    for (let root = 1, k = 0; k < check; k++, root = times(root, 2)) assert.equal(block.reduce((s, v) => times(s, root) ^ v, 0), 0, 'check bytes');
    text.push(...block.slice(0, data));
  }
  const stream = text.map((v) => v.toString(2).padStart(8, '0')).join('');
  assert.equal(stream.slice(0, 4), '0100');
  const length = parseInt(stream.slice(4, 12), 2);
  return Buffer.from(Array.from({ length }, (_, i) => parseInt(stream.slice(12 + i * 8, 20 + i * 8), 2))).toString('utf8');
}

test('a phone reads what was written, whatever the length', () => {
  const link = 'http://192.168.100.24:5050/?pult#BMXM';
  assert.equal(read(qr(link)), link);
  for (let n = 1; n <= 106; n++) {
    const text = Array.from({ length: n }, (_, i) => String.fromCharCode(33 + ((i * 7 + n * 13) % 90))).join('');
    assert.equal(read(qr(text)), text);
  }
  assert.equal(read(qr('Şəkil böyük ekranda')), 'Şəkil böyük ekranda');
});

test('the smallest code that is big enough; nothing for a text that does not fit', () => {
  assert.deepEqual([14, 15, 42, 43, 106].map((n) => qr('a'.repeat(n)).length), [21, 25, 29, 33, 41]);
  assert.equal(qr('a'.repeat(107)), null);
});

test('the three corners and the dotted lines between them', () => {
  const m = qr('http://10.0.0.5:5050/?pult#ABCD');
  const n = m.length;
  for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]])
    for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) assert.equal(!!m[y + i][x + j], Math.max(Math.abs(i - 3), Math.abs(j - 3)) !== 2);
  for (let i = 8; i < n - 8; i++) assert.deepEqual([!!m[6][i], !!m[i][6]], [i % 2 === 0, i % 2 === 0]);
  assert.ok(m[n - 8][8]);
});
