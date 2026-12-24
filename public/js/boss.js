/** What the boss sees: a report full of numbers. The totals are right and the cells can be selected, so it survives a second look. */
import { makeRng } from '../../shared/tracks.js';
import { makeCanvas } from './paint.js';
import { $, el } from './ui.js';

const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun', 'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr'];
const PLACES = ['Bakı, Nərimanov', 'Bakı, Yasamal', 'Bakı, Xətai', 'Sumqayıt', 'Gəncə', 'Mingəçevir', 'Şəki', 'Lənkəran', 'Quba', 'Şirvan', 'Şamaxı', 'Zaqatala'];
const MENU = ['Fayl', 'Redaktə', 'Görünüş', 'Daxil et', 'Format', 'Düstur', 'Data', 'Kömək'];
const TOOLS = ['↶', '↷', 'Arial', '10', 'B', 'I', 'U', '≡', '≣', '%', '0.00', 'Σ', '▽'];
const COLUMNS = 'ABCDEFGHIJKLMNOPQRSTU';
const ROWS = 46;
const FIRST = 4; // row of the first place
const BARS = ['#3d6fb4', '#9db8de', '#e0a13c'];
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="3" y="3" width="26" height="26" rx="3" fill="#2c7a68"/><path d="M7 8h18v16H7zM7 13.3h18M7 18.6h18M13 8v16M19 8v16" fill="none" stroke="#fff" stroke-width="1.8"/></svg>`;

const money = (n) => n.toLocaleString('ru').replace(/\s/g, ' ');

/** The report of this quarter: { A1: { text, sum, look } }, sum is what the formula line shows. */
function report(date) {
  const quarter = Math.floor(date.getMonth() / 3);
  const rng = makeRng(date.getFullYear() * 10 + quarter);
  const cells = {};
  const put = (at, text, look = '', sum = null) => (cells[at] = { text: String(text), look, sum });
  const months = MONTHS.slice(quarter * 3, quarter * 3 + 3);
  put('A1', `Satış hesabatı, ${quarter + 1}-${['ci', 'ci', 'cü', 'cü'][quarter]} rüb ${date.getFullYear()}`, 'title');
  ['Filial', ...months, 'Cəmi', 'Plan', 'İcra, %'].forEach((t, i) => put(`${COLUMNS[i]}3`, t, 'head'));
  const rows = PLACES.map(() => months.map(() => Math.round(18 + rng() * 74) * 1000 + Math.round(rng() * 99) * 10));
  const total = [0, 0, 0, 0, 0];
  const last = FIRST + rows.length - 1;
  const share = (at, is, plan) => put(at, `${((is / plan) * 100).toFixed(1)}`, is < plan * 0.92 ? 'num low' : 'num high', `=E${at.slice(1)}/F${at.slice(1)}*100`);
  rows.forEach((months3, i) => {
    const r = FIRST + i;
    const sum = months3.reduce((a, b) => a + b);
    const plan = Math.round((sum * (0.86 + rng() * 0.3)) / 5000) * 5000;
    put(`A${r}`, PLACES[i]);
    [...months3, sum, plan].forEach((n, k) => {
      total[k] += n;
      put(`${COLUMNS[k + 1]}${r}`, money(n), k === 3 ? 'num bold' : 'num', k === 3 ? `=SUM(B${r}:D${r})` : null);
    });
    share(`G${r}`, sum, plan);
  });
  const end = last + 1;
  put(`A${end}`, 'Cəmi', 'total');
  total.forEach((n, k) => put(`${COLUMNS[k + 1]}${end}`, money(n), 'num total', `=SUM(${COLUMNS[k + 1]}${FIRST}:${COLUMNS[k + 1]}${last})`));
  share(`G${end}`, total[3], total[4]);
  cells[`G${end}`].look += ' total';
  put(`A${end + 2}`, 'Qeyd: dekabr rəqəmləri ilkin məlumatdır, mühasibatlıqla dəqiqləşdirilir.'.replace('dekabr', months[2].toLowerCase()), 'note');
  return { cells, quarter, months, rows };
}

/** The chart that lies on the sheet beside the numbers. */
function chart({ months, rows }) {
  const [w, h] = [560, 320];
  const c = makeCanvas(w * 2, h * 2);
  const g = c.getContext('2d');
  g.scale(2, 2);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.font = '600 14px Arial, sans-serif';
  g.fillStyle = '#444';
  g.textAlign = 'center';
  g.fillText('Filiallar üzrə satış, min manat', w / 2, 24);
  g.font = '11px Arial, sans-serif';
  g.textAlign = 'right';
  for (let v = 0; v <= 100; v += 25) {
    const y = 236 - v * 1.8;
    g.fillStyle = '#e3e3e3';
    g.fillRect(40, y, w - 56, 1);
    g.fillStyle = '#777';
    g.fillText(v, 34, y + 4);
  }
  const step = (w - 60) / rows.length;
  rows.forEach((row, i) => {
    row.forEach((n, k) => {
      const bar = (n / 1000) * 1.8;
      g.fillStyle = BARS[k];
      g.fillRect(46 + i * step + k * (step / 4), 236 - bar, step / 4 - 1, bar);
    });
    g.save();
    g.translate(46 + (i + 0.5) * step, 246);
    g.rotate(-0.6);
    g.fillStyle = '#777';
    g.fillText(PLACES[i].replace('Bakı, ', ''), 0, 4);
    g.restore();
  });
  g.textAlign = 'left';
  months.forEach((m, k) => {
    g.fillStyle = BARS[k];
    g.fillRect(w / 2 - 130 + k * 92, 297, 11, 11);
    g.fillStyle = '#555';
    g.fillText(m, w / 2 - 114 + k * 92, 307);
  });
  return c;
}

export class BossSheet {
  /** onLeave: the player wants the game back. */
  constructor(onLeave) {
    this.box = $('sheet');
    this.onLeave = onLeave;
    this.title = document.title;
    this.icon = document.querySelector('link[rel=icon]');
    this.icons = [this.icon.href, `data:image/svg+xml,${encodeURIComponent(ICON)}`];
  }

  get open() {
    return !this.box.hidden;
  }

  show(on) {
    if (on && !this.data) this.build();
    this.box.hidden = !on;
    document.title = on ? this.file : this.title;
    this.icon.href = this.icons[on ? 1 : 0];
  }

  /** Everything is made once, when it is needed for the first time. */
  build() {
    this.data = report(new Date());
    this.file = `Q${this.data.quarter + 1}_hesabat.xlsx`;
    this.name = el('b');
    this.line = el('span');
    this.stat = el('span');
    const cell = (at) => {
      const { text = '', look = '' } = this.data.cells[at] ?? {};
      const td = el('td', { className: look, textContent: text });
      td.dataset.at = at;
      return td;
    };
    const table = el('table', {},
      el('thead', {}, el('tr', {}, el('th'), ...[...COLUMNS].map((c) => el('th', { textContent: c })))),
      el('tbody', {}, ...Array.from({ length: ROWS }, (_, r) => el('tr', {}, el('th', { textContent: r + 1 }), ...[...COLUMNS].map((c) => cell(`${c}${r + 1}`))))));
    table.onpointerdown = (e) => e.target.dataset.at && this.select(e.target.dataset.at);
    this.table = table;
    const q = this.data.quarter + 1;
    this.box.replaceChildren(
      el('header', {}, el('i'), el('b', { textContent: this.file }), el('small', { textContent: 'Bütün dəyişikliklər saxlanılıb' })),
      el('nav', {}, ...MENU.map((t) => el('span', { textContent: t }))),
      el('div', { className: 'bar' }, ...TOOLS.map((t) => el('span', { textContent: t }))),
      el('div', { className: 'line' }, this.name, el('i', { textContent: 'fx' }), this.line),
      el('div', { className: 'grid' }, table, chart(this.data)),
      el('footer', {}, ...[`Q${q}`, `Q${((q + 2) % 4) + 1}`, 'Büdcə', 'Filiallar', '+'].map((t, i) => el('span', { textContent: t, className: i ? '' : 'on' })), this.stat, el('button', { type: 'button', textContent: 'Esc: redaktəyə qayıt', onclick: this.onLeave })));
    this.select('E7');
  }

  select(at) {
    this.at = at;
    const [col, row] = [at[0], Number(at.slice(1))];
    for (const n of this.table.querySelectorAll('.at')) n.classList.remove('at');
    const td = this.table.querySelector(`[data-at=${at}]`);
    for (const n of [td, td.parentNode.firstChild, this.table.tHead.rows[0].cells[COLUMNS.indexOf(col) + 1]]) n.classList.add('at');
    td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const { text = '', sum } = this.data.cells[at] ?? {};
    this.name.textContent = at;
    this.line.textContent = sum ?? text;
    // of all numbers in this column, as if they were selected
    const list = Object.entries(this.data.cells).filter(([k, c]) => k[0] === col && c.look.startsWith('num') && !c.look.includes('total')).map(([, c]) => Number(c.text.replace(/\s/g, '')));
    this.stat.textContent = list.length && col < 'G' ? `Orta: ${money(Math.round(list.reduce((a, b) => a + b) / list.length))}     Say: ${list.length}     Cəm: ${money(list.reduce((a, b) => a + b))}` : `Sətir: ${row}`;
  }

  /** The arrow keys go from cell to cell. */
  key(e) {
    const step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], Enter: [0, 1], Tab: [1, 0] }[e.key];
    if (!step) return;
    e.preventDefault();
    const col = COLUMNS[COLUMNS.indexOf(this.at[0]) + step[0]];
    const row = Number(this.at.slice(1)) + step[1];
    if (col && row > 0 && row <= ROWS) this.select(col + row);
  }
}
