import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanName, festive, nth } from '../shared/catalog.js';

test('ordinal numbers get the ending that is spoken', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(nth), ['1-ci', '2-ci', '3-cü', '4-cü', '5-ci', '6-cı', '7-ci', '8-ci', '9-cu']);
  assert.deepEqual([10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(nth), ['10-cu', '20-ci', '30-cu', '40-cı', '50-ci', '60-cı', '70-ci', '80-ci', '90-cı', '100-cü']);
  assert.deepEqual([13, 26, 0].map(nth), ['13-cü', '26-cı', '0-cı']);
});

test('names are cleaned; cleaning a clean name changes nothing, so a browser knows its own rows in a table', () => {
  assert.equal(cleanName('  <b>Əli\n\u0000  '), 'bƏli');
  assert.equal(cleanName('x'.repeat(50)).length, 14);
  assert.equal(cleanName(null), '');
  for (const name of ['Əli  <3 Vəli', '  Nigar  ', 'Konstantin A bcd', '\u200bRauf']) assert.equal(cleanName(cleanName(name)), cleanName(name));
});

test('a swear word is no name, however it is typed', () => {
  for (const name of ['Siktir', 'SİKDİR', 's.i.k.t.i.r', 's1kt1r', 'Qəhbə', 'qehbe', 'göt', 'Oğraş Əli', 'fuuuck', 'xXfuckXx', 'Хуйло', 'пиздец', 'blyat', 'a$$ bitch']) assert.equal(cleanName(name), '', name);
});

test('decent names pass, also those that contain a swear word', () => {
  for (const name of ['Sikorski', 'Klassikdir', 'Klasiktir', 'Doğrasan', 'Götürən', 'Got fan', 'Musiqi', 'Nazim', 'Nəsib', 'Fəxri', 'Hüseyn', 'Huseyn', 'Xuraman', 'Bicən', 'Peyman', 'Amil', 'Əmcə', 'Zeynig Gara', 'Nigar', 'Niger', 'Шабан', 'Себастьян', 'Хуршид', 'Ashit', 'Ali 55', 'A B C', 'Kanan1905']) assert.equal(cleanName(name), name);
});

test('the New Year table stands behind the menu only around the New Year', () => {
  const on = (m, d) => festive(new Date(2026, m - 1, d));
  assert.deepEqual([on(12, 14), on(12, 15), on(12, 31), on(1, 1), on(1, 15), on(1, 16), on(7, 1)], [false, true, true, true, true, false, false]);
});
