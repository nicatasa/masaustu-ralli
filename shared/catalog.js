/** Choices shown in the menus and checked by the server. */
import { rude } from './rude.js';

/** 3-cü, 6-cı, 20-ci: the ending follows the last spoken word of the number. */
export function nth(n) {
  const ends = n % 10 ? ['', 'ci', 'ci', 'cü', 'cü', 'ci', 'cı', 'ci', 'ci', 'cu'][n % 10] : n % 100 ? ['', 'cu', 'ci', 'cu', 'cı', 'ci', 'cı', 'ci', 'ci', 'cı'][(n % 100) / 10] : n ? 'cü' : 'cı';
  return `${n}-${ends}`;
}

/** The New Year table stands behind the menu from the middle of December to the middle of January. */
export const festive = (date = new Date()) => (date.getMonth() === 11 && date.getDate() >= 15) || (date.getMonth() === 0 && date.getDate() <= 15);

/** One line of text without anything that could hide or break it. */
export const cleanText = (v, max) => (typeof v === 'string' ? v.replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max).trim() : '');

/** What is left of a name that somebody typed, nothing if it is a swear word. The browser needs the same result to find its own rows in the tables. */
export function cleanName(v) {
  const name = cleanText(v, 14);
  return rude(name) ? '' : name;
}

export const CARS = [
  { id: 'yeddi', name: 'Yeddi' },
  { id: 'badimcan', name: 'Badımcan taksi' },
  { id: 'niva', name: 'Niva' },
  { id: 'marsrut', name: 'Marşrut' },
  { id: 'formula', name: 'Bolid' },
  { id: 'kabrio', name: 'Kabrio' },
];

export const COLORS = ['#e5352b', '#ffc21f', '#1f6fe0', '#17a35b', '#6d3bb8', '#ff7a1a', '#12b5c9', '#ef4f97', '#f4f4ef', '#2b2f3a'];

export const MODES = [
  { id: 'race', name: 'Yarış', note: 'Dövrələri birinci bitirin.' },
  { id: 'knock', name: 'Sonuncu çıxır', note: 'Hər 13 saniyədə sonuncu maşın oyundan çıxır.' },
  { id: 'bomb', name: 'Bomba', note: 'Bombanı toxunub ötürün. Sizdə partlasa, çıxırsınız.' },
  { id: 'ball', name: 'Kağız top', note: 'Komanda ilə futbol, 3 dəqiqə. 5 qol vuran dərhal udur.', teams: true, what: 'Oyunu' },
  { id: 'cup', name: 'Kubok', note: 'Dörd trek dalbadal, xallar toplanır. Birincini siz seçin, qalanı püşk.', what: 'Kuboku' },
];

/** color: which of COLORS the cars of the team wear. */
export const TEAMS = [
  { name: 'Qırmızılar', color: 0 },
  { name: 'Göylər', color: 2 },
];

export const PHRASES = ['Yol ver!', 'Bağışla!', 'Çata bilməzsən', 'Deadline yanır!', 'Call-dayam', 'Əla!', 'Ay aman!', 'Revanş?'];

/** Titles after a race, counted by server/awards.js. */
export const AWARDS = {
  goals: { name: 'Bombardir', text: (a) => `${a.n} qol` },
  own: { name: 'Öz qapısına', text: (a) => (a.n > 1 ? `${a.n} dəfə` : 'olur belə şeylər') },
  cat: { name: 'Pişiyin sevimlisi', text: (a) => `${a.n} pəncə` },
  climb: { name: 'Geridən gələn', text: (a) => `${nth(a.n)} yerdən ${nth(a.to)} yerə` },
  fall: { name: 'Masadan ən çox düşən', text: (a) => `${a.n} dəfə` },
  sniper: { name: 'Ofis snayperi', text: (a) => `${a.n} dəqiq zərbə` },
  meet: { name: 'Əvəzolunmaz işçi', text: (a) => `${a.n} toplantı` },
  dizzy: { name: 'Fırfıra', text: (a) => `${a.n} dəfə fırlandı` },
  bomb: { name: 'Qaynar əllər', text: (a) => `bombanı ${a.n} dəfə ötürdü` },
  drift: { name: 'Drift ustası', text: (a) => `${a.n} turbo` },
  coffee: { name: 'Qəhvə aludəçisi', text: (a) => `${a.n} stəkan` },
  crash: { name: 'Bamper düşməni', text: (a) => `${a.n} zərbə` },
  polite: { name: 'Ən nəzakətli sürücü', text: (a) => (a.n ? `cəmi ${a.n} toqquşma` : 'heç kimə dəymədi') },
};

export const LAPS = [2, 3, 5];
export const FILL = [0, 4, 6, 8];
export const LEVELS = [
  { id: 'easy', name: 'Asan' },
  { id: 'normal', name: 'Normal' },
  { id: 'hard', name: 'Çətin' },
];
export const MAX_PLAYERS = 12;
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

/** Points of both teams, from rows like { team, pts }. In a smaller team every car counts for more, or it could never win. */
export function teamPoints(rows) {
  const sides = [1, 2].map((t) => rows.filter((r) => r.team === t));
  const most = Math.max(...sides.map((s) => s.length));
  return sides.map((s) => Math.round((s.reduce((sum, r) => sum + r.pts, 0) * most) / (s.length || 1)));
}

/** The score of the bomb mode: the team that is still there wins. */
export const carsLeft = (cars) => [1, 2].map((t) => cars.filter((c) => c.team === t && !c.out).length);
