/** Choices shown in the menus and checked by the server. */

/** 3-cü, 6-cı, 20-ci: the ending follows the last spoken word of the number. */
export function nth(n) {
  const ends = n % 10 ? ['', 'ci', 'ci', 'cü', 'cü', 'ci', 'cı', 'ci', 'ci', 'cu'][n % 10] : n % 100 ? ['', 'cu', 'ci', 'cu', 'cı', 'ci', 'cı', 'ci', 'ci', 'cı'][(n % 100) / 10] : n ? 'cü' : 'cı';
  return `${n}-${ends}`;
}

/** The New Year table stands behind the menu from the middle of December to the middle of January. */
export const festive = (date = new Date()) => (date.getMonth() === 11 && date.getDate() >= 15) || (date.getMonth() === 0 && date.getDate() <= 15);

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
];

export const PHRASES = ['Yol ver!', 'Bağışla!', 'Çata bilməzsən', 'Deadline yanır!', 'Call-dayam', 'Əla!', 'Ay aman!', 'Revanş?'];

/** Titles after a race, counted by server/awards.js. */
export const AWARDS = {
  climb: { name: 'Geridən gələn', text: (a) => `${nth(a.n)} yerdən ${nth(a.to)} yerə` },
  fall: { name: 'Masadan ən çox düşən', text: (a) => `${a.n} dəfə` },
  sniper: { name: 'Ofis snayperi', text: (a) => `${a.n} dəqiq zərbə` },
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
