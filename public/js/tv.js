/** The big screen between two races: how to join, who is here and what comes next. */
import { MODES } from '../../shared/catalog.js';
import { trackInfo } from '../../shared/tracks.js';
import { qr } from './qr.js';
import { $, crewList, whoStarts } from './ui.js';

const BORDER = 4; // white modules around a code, less is not readable

function drawCode(canvas, text) {
  const m = qr(text);
  canvas.hidden = !m;
  if (!m || canvas.dataset.text === text) return;
  canvas.dataset.text = text;
  canvas.width = canvas.height = m.length + BORDER * 2; // one pixel per module, the style sheet makes it big
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#1a2340';
  m.forEach((row, y) => row.forEach((on, x) => on && ctx.fillRect(x + BORDER, y + BORDER, 1, 1)));
}

/** home: the address of the game for other devices in the office. */
export function showScreen(room, home) {
  const { opts, players, cup } = room; // cup: only between two of its races
  const mode = MODES.find((m) => m.id === opts.mode);
  for (const id of ['tvQr', 'hudQr']) drawCode($(id), `${home}/?pult#${room.code}`);
  for (const id of ['tvCode', 'hudCode']) $(id).textContent = room.code;
  $('tvHome').textContent = home.replace(/^https?:\/\//, '');
  $('tvMode').textContent = mode.name;
  const laps = ['race', 'cup'].includes(mode.id) ? `, ${opts.laps} dövrə` : '';
  $('tvTrack').textContent = `${trackInfo(cup?.next ?? opts.track).name}${laps}`;
  $('tvPlayers').replaceChildren(...crewList(room, 0));
  $('tvWait').textContent = cup ? '' : players.length ? whoStarts(room) : 'Hələ heç kim qoşulmayıb. Oyunu birinci qoşulan idarə edəcək.';
}
