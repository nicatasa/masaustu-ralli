/** Menus, lobby, HUD and results. Text from other people only ever goes through textContent. */
import { MATCH } from '../../shared/ball.js';
import { AWARDS, CARS, COLORS, FILL, LAPS, LEVELS, MODES, PHRASES, POINTS, TEAMS, carsLeft, nth, teamPoints } from '../../shared/catalog.js';
import { ITEM, timeLeft } from '../../shared/sim.js';
import { TRACK_LIST, getTrack, trackInfo } from '../../shared/tracks.js';
import { drawOutline } from './bake.js';
import { crownSpot, drawCar } from './cars.js';
import { ITEM_NAMES, drawCrown, itemCanvas } from './icons.js';
import { makeCanvas } from './paint.js';
import { showPodium } from './podium.js';
import { PAINT } from './props.js';

export const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('aria') || k === 'role' ? n.setAttribute(k, v) : (n[k] = v);
  n.append(...kids.filter((k) => k !== null && k !== undefined));
  return n;
}

export const formatTime = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}` : s.toFixed(2));
const trackName = (id) => trackInfo(id)?.name ?? '';
const modeName = (id) => MODES.find((m) => m.id === id)?.name ?? '';

/** The crown on a car that is drawn at the origin of the context. */
function crownOn(ctx, car, angle, s, size) {
  const [x, y] = crownSpot(car, angle);
  ctx.save();
  ctx.translate(x * s, y * s);
  drawCrown(ctx, size);
  ctx.restore();
}

const thumbs = new Map();
export function carThumb(car, color, crown = false) {
  const key = `${car}-${color}`;
  if (!thumbs.has(key)) {
    const c = makeCanvas(140, 112);
    const ctx = c.getContext('2d');
    ctx.translate(70, 67);
    drawCar(ctx, car, COLORS[color], 0.45, 2.15);
    thumbs.set(key, c);
  }
  const copy = makeCanvas(140, 112);
  copy.className = 'thumb';
  const ctx = copy.getContext('2d');
  ctx.drawImage(thumbs.get(key), 0, 0);
  if (crown) {
    ctx.translate(70, 67);
    crownOn(ctx, car, 0.45, 2.15, 1.6);
    copy.title = 'Həftənin çempionu';
  }
  return copy;
}

/* ---------- home ---------- */

/** What the sheet with the tables shows. All tables take the room of the biggest, so that nothing jumps. */
export function buildTabs() {
  const tabs = [...$('tabs').children];
  const show = (tab) => {
    for (const t of tabs) {
      t.setAttribute('aria-pressed', t === tab);
      $(t.dataset.shows).classList.toggle('back', t !== tab);
    }
  };
  for (const t of tabs) t.onclick = () => show(t);
  show(tabs[0]);
  const ctx = $('weekArt').getContext('2d');
  ctx.translate(90, 99);
  drawCrown(ctx, 4.2);
}

export function drawGarage(car, color, angle, crown) {
  const c = $('garage');
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.save();
  ctx.translate(c.width / 2, c.height * 0.5);
  ctx.beginPath();
  ctx.ellipse(6, 10, 150, 104, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(23,64,154,.16)';
  ctx.fill();
  drawCar(ctx, car, COLORS[color], angle, 5);
  if (crown) crownOn(ctx, car, angle, 5, 5);
  ctx.restore();
  $('carName').textContent = CARS[car].name;
}

export function buildColors(onPick) {
  $('colors').replaceChildren(...COLORS.map((c, i) => {
    const b = el('button', { type: 'button', role: 'radio', 'aria-label': `Rəng ${i + 1}`, onclick: () => onPick(i) });
    b.style.background = c;
    return b;
  }));
}

export const markColor = (color) => [...$('colors').children].forEach((b, i) => b.setAttribute('aria-checked', i === color));

export function showRooms(list, onJoin, onWatch) {
  const items = list.map((r) =>
    el('li', {}, el('button', { onclick: () => onJoin(r.code) },
      el('b', { textContent: r.host || (r.screens ? 'Böyük ekran' : r.code) }),
      el('small', { textContent: `${r.racing ? 'Yarış gedir' : 'Gözləyir'}: ${modeName(r.mode)}, ${trackName(r.track)}` }),
      el('em', { textContent: `${r.count}/${r.max}` })),
    el('button', { className: 'watch', textContent: 'İzlə', title: 'Bu otağı böyük ekranda göstər', onclick: () => onWatch(r.code) })));
  $('rooms').replaceChildren(...(items.length ? items : [el('li', { className: 'empty', textContent: 'Hələ açıq otaq yoxdur. «Oyna» düyməsi sizin üçün otaq açacaq.' })]));
}

/** How many people are here. The seats are only worth a word when few are left. */
export function showHere({ n, free }, rooms) {
  $('here').textContent = [`${n} nəfər buradadır`, rooms && `${rooms} otaq açıqdır`, free !== null && (free ? `az yer qalıb: ${free}` : 'bütün yerlər doludur')].filter(Boolean).join(', ');
}

const NO_SEAT = {
  address: ['Bu şəbəkədən çox adam qoşulub', 'Bir şəbəkədən qoşulanların sayı məhduddur. Kimsə çıxandan sonra yenidən yoxlayın.'],
  queue: ['Bütün yerlər doludur', 'Növbə də dolub. Bir az sonra yenidən yoxlayın.'],
  idle: ['Yeriniz başqasına verildi', 'Bütün yerlər dolu idi, siz isə bir müddət oynamırdınız. Qayıtmaq üçün yenidən yoxlayın.'],
};

/** There is no seat: { n } is our place in the queue, { why } means that nobody waits for us. null closes it. */
export function showFull(m) {
  const box = $('noSeat');
  if (!m) return box.close();
  const [title, note] = NO_SEAT[m.why] ?? ['Bütün yerlər doludur', `Növbədə ${nth(m.n)} yerdəsiniz. Yer açılan kimi oyun özü açılacaq, bu vərəqi bağlamayın.`];
  $('fullTitle').textContent = title;
  $('fullNote').textContent = note;
  $('retry').hidden = !m.why;
  if (!box.open) box.showModal();
}

/** The tables on the front page. */
export function showNews({ records, daily, week }, name) {
  showRecords(records);
  showWeek(week, name);
  const { track, car, table } = daily;
  const map = $('dailyMap');
  map.getContext('2d').clearRect(0, 0, map.width, map.height);
  drawOutline(map.getContext('2d'), getTrack(track), map.width, map.height, '#1a2340', null, 8);
  $('dailyTrack').textContent = trackName(track);
  $('dailyNote').textContent = `${CARS[car].name}, 2 dövrə. Hamıya eyni trek, eyni maşın.`;
  const rows = table.map((r, i) => ({ ...r, i })).filter((r) => r.i < 3 || r.name === name);
  $('dailyTop').replaceChildren(...rows.map((r) => el('div', { className: r.name === name ? 'me' : '' }, el('span', { textContent: `${r.i + 1}. ${r.name}` }), el('b', { textContent: formatTime(r.s) }))));
  if (!rows.length) $('dailyTop').append(el('p', { className: 'empty', textContent: 'Bu gün hələ heç kim sürməyib. Birinci siz olun!' }));
}

function showWeek({ table, last, crown }, name) {
  if (last) {
    $('weekTitle').textContent = `Çempion: ${last.name}`;
    $('weekNote').textContent = `Çempion olduğu həftə ${last.pts} xal yığdı, tac indi onun maşınındadır.`;
  } else {
    $('weekTitle').textContent = crown ? `Lider: ${crown}` : 'Tac sahibsizdir';
    $('weekNote').textContent = crown ? 'Tac indi ondadır. Həftəni kim birinci bitirsə, tac ona qalacaq.' : 'Həftəni birinci bitirən maşınında tac gəzdirəcək.';
  }
  const rows = table.map((r, i) => el('div', { className: r.name === name ? 'me' : '' }, el('span', { textContent: `${i + 1}. ${r.name}` }), el('span', { textContent: `${r.races} yarış` }), el('b', { textContent: String(r.pts) })));
  const list = $('weekTop');
  list.replaceChildren(...(rows.length ? rows : [el('p', { className: 'empty', textContent: 'Bu həftə hələ heç kimin xalı yoxdur.' })]));
  const mine = rows.find((r) => r.className);
  if (mine) list.scrollTop = mine.offsetTop - list.offsetTop - list.clientHeight / 2;
}

function showRecords(records) {
  const rows = TRACK_LIST.filter((t) => records[t.id]?.length).map((t) => {
    const [best] = records[t.id];
    return el('div', {}, el('span', { textContent: t.name }), el('span', { textContent: best.name }), el('b', { textContent: formatTime(best.s) }));
  });
  $('records').replaceChildren(...(rows.length ? rows : [el('p', { className: 'empty', textContent: 'Hələ rekord yoxdur. Birinci siz qoyun!' })]));
}

/* ---------- lobby ---------- */

let setOpt = () => {};
let setTeam = () => {};

const segment = (id, options, key) => {
  $(id).replaceChildren(...options.map(([value, text]) => {
    const b = el('button', { type: 'button', textContent: text, onclick: () => setOpt({ [key]: value }) });
    b.dataset.value = String(value);
    return b;
  }));
};

const EXTRAS = [['items', 'Silahlar'], ['teams', 'Komanda'], ['alive', 'Canlı masa'], ['hidden', 'Gizli otaq']]; // what can be switched on and off

/** The card of the track that the host draws: the drawing, or a pencil that has just begun. */
function sketch(own) {
  const card = $('tracks').querySelector('[data-value=own] canvas');
  const key = own ? `${own.th} ${own.p}` : 'none';
  if (card.dataset.shows === key) return;
  card.dataset.shows = key;
  const ctx = card.getContext('2d');
  ctx.clearRect(0, 0, card.width, card.height);
  if (own) return void drawOutline(ctx, getTrack('own', own), card.width, card.height, '#1a2340', null, 9);
  ctx.beginPath();
  ctx.moveTo(96, 92);
  ctx.bezierCurveTo(150, 128, 206, 74, 160, 40);
  ctx.bezierCurveTo(118, 8, 24, 14, 20, 62);
  ctx.bezierCurveTo(18, 92, 44, 104, 66, 98);
  Object.assign(ctx, { lineWidth: 9, lineCap: 'round', strokeStyle: '#8f9cbd' });
  ctx.setLineDash([1, 17]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.translate(108, 60);
  ctx.scale(0.72, 0.72);
  PAINT.pencil(ctx, { hw: 70, hh: 9, h: 8, a: 2.35 }, () => 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

export function buildLobby({ onOpt, onSay, onTeam, onDraw }) {
  setOpt = onOpt;
  setTeam = onTeam;
  segment('modes', MODES.map((m) => [m.id, m.name]), 'mode');
  segment('laps', LAPS.map((n) => [n, String(n)]), 'laps');
  segment('fill', FILL.map((n) => [n, n ? String(n) : 'Botsuz']), 'fill');
  segment('levels', LEVELS.map((l) => [l.id, l.name]), 'level');
  $('extras').replaceChildren(...EXTRAS.map(([key, text]) => {
    const b = el('button', { type: 'button', textContent: text, onclick: () => setOpt({ [key]: b.getAttribute('aria-pressed') !== 'true' }) });
    b.dataset.key = key;
    return b;
  }));
  const sides = [$('team1'), $('team2')];
  sides.forEach((input, i) => {
    input.placeholder = TEAMS[i].name;
    input.style.borderColor = COLORS[TEAMS[i].color];
    input.onchange = () => setOpt({ names: sides.map((s) => s.value) });
  });
  $('tracks').replaceChildren(...[...TRACK_LIST, trackInfo('own')].map((t) => {
    const c = makeCanvas(200, 130);
    const own = t.id === 'own';
    if (!own) drawOutline(c.getContext('2d'), getTrack(t.id), 200, 130, '#1a2340', null, 9);
    const b = el('button', { type: 'button', onclick: () => (own ? onDraw() : setOpt({ track: t.id })) }, c, t.name);
    b.dataset.value = t.id;
    return b;
  }));
  $('phrases').replaceChildren(...PHRASES.map((p, i) => el('button', { type: 'button', textContent: p, onclick: () => onSay(i) })));
}

/** The people in the room, team by team if there are teams. */
export function crewList(room, meId) {
  const row = (p) => {
    const notes = [p.id === meId && 'siz', p.id === room.host && 'otaq sahibi', !p.on ? 'əlaqə kəsilib' : p.away && 'iclasdadır'].filter(Boolean).join(', ');
    const li = el('li', { className: p.on ? '' : 'off' }, carThumb(p.car, room.teams ? TEAMS[p.team - 1].color : p.color, p.crown), el('span', {}, p.name, notes ? el('small', { textContent: ` ${notes}` }) : null), el('em', { textContent: String(p.score), title: 'Bu otaqda yığılan xal' }));
    li.dataset.id = p.id;
    return li;
  };
  const players = [...room.players].sort((a, b) => b.score - a.score);
  if (!room.teams) return players.map(row);
  return room.teams.flatMap((t, i) => {
    const members = players.filter((p) => p.team === i + 1);
    const elsewhere = players.some((p) => p.id === meId && p.team !== i + 1);
    const head = el('li', { className: 'team' }, el('b', { textContent: t.name }), elsewhere ? el('button', { type: 'button', className: 'plain', textContent: 'Bura keç', onclick: () => setTeam(i + 1) }) : null, el('em', { textContent: String(t.score), title: 'Komandanın bu otaqda yığdığı xal' }));
    head.style.background = COLORS[TEAMS[i].color];
    return [head, ...members.map(row)];
  });
}

const whatStarts = (room) => MODES.find((m) => m.id === room.opts.mode).what ?? 'Yarışı';
export const whoStarts = (room) => `${whatStarts(room)} ${room.players.find((p) => p.id === room.host)?.name ?? 'otaq sahibi'} başladacaq.`;

export function showRoom(room, meId, link) {
  const host = room.host === meId;
  const { opts } = room;
  const mode = MODES.find((m) => m.id === opts.mode);
  const { arena, note } = trackInfo(opts.track);
  $('lobby').classList.toggle('guest', !host);
  $('roomCode').textContent = room.code;
  $('link').value = link;
  $('players').replaceChildren(...crewList(room, meId));
  for (const [id, value] of [['modes', opts.mode], ['laps', opts.laps], ['fill', opts.fill], ['levels', opts.level], ['tracks', opts.track]])
    for (const b of $(id).children) {
      b.setAttribute('aria-pressed', b.dataset.value === String(value));
      b.disabled = !host;
    }
  for (const b of $('extras').children) {
    b.setAttribute('aria-pressed', opts[b.dataset.key]);
    b.disabled = !host;
    b.hidden = b.dataset.key === 'teams' && !!mode.teams;
  }
  $('namesGroup').hidden = !room.teams || !host;
  opts.names.forEach((name, i) => {
    const input = $(`team${i + 1}`);
    if (input !== document.activeElement) input.value = name; // somebody may be typing
  });
  // only what can be chosen in this mode: its arena, or the circuits
  for (const b of $('tracks').children) b.hidden = trackInfo(b.dataset.value).arena !== arena;
  sketch(opts.own);
  $('hiddenNote').hidden = !opts.hidden;
  $('modeNote').textContent = mode.note;
  $('trackNote').textContent = host && opts.track === 'own' ? 'Yolu dəyişmək üçün üstünə basın. Burada dövrə rekordu yazılmır.' : note;
  $('lapsGroup').hidden = !['race', 'cup'].includes(opts.mode);
  $('start').textContent = `${whatStarts(room)} başlat`;
  $('start').hidden = !host;
  $('waiting').textContent = host ? '' : whoStarts(room);
}

export function lobbySay(id, text) {
  for (const li of document.querySelectorAll(`.people [data-id="${id}"]`)) {
    li.querySelector('q')?.remove();
    const q = el('q', { textContent: text });
    li.querySelector('span').append(' ', q);
    setTimeout(() => q.remove(), 3500);
  }
}

/* ---------- HUD ---------- */

const set = (id, text) => {
  const n = $(id);
  if (n.textContent !== text) n.textContent = text;
};

let shownItem = -1;
let bannerTimer = 0;

export function banner(text, ms = 1500) {
  const b = $('banner');
  b.textContent = text;
  b.classList.toggle('long', text.length > 24);
  b.classList.remove('show');
  void b.offsetWidth; // restart the animation
  b.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => b.classList.remove('show'), ms);
}

/** Two halves in the colours of the teams. */
const sidesOf = (node) => [...node.querySelectorAll('b')].map((b, i) => {
  b.style.background = COLORS[TEAMS[i].color];
  return b;
});

export function resetHud(race) {
  shownItem = -1;
  $('sums').hidden = !race.me?.team && !race.world.cars[0]?.team;
  if (race.world.ball) $('sums').hidden = true; // the board says it all
  sidesOf($('sums'));
  $('board').hidden = !race.world.ball;
  const mine = race.msg.roster.find((r) => r.id === race.meId);
  $('mine').replaceChildren(...(mine ? [carThumb(mine.car, mine.color), el('span', { textContent: mine.name })] : []));
  document.body.dataset.mode = race.world.mode;
  for (const id of ['place', 'placeOf', 'lap', 'clock', 'watching']) set(id, '');
  $('banner').classList.remove('show');
  $('order').replaceChildren();
  for (const id of ['lap', 'clock']) $(id).classList.remove('hot');
}

const slotArt = new Map(); // item: its picture, large enough for a television
function showItem(item) {
  if (item === shownItem) return;
  shownItem = item;
  if (item && !slotArt.has(item)) slotArt.set(item, itemCanvas(item, 160));
  $('slot').classList.toggle('full', item > 0);
  $('slot').firstElementChild.replaceChildren(...(item ? [slotArt.get(item)] : []));
  set('slotName', ITEM_NAMES[item] ?? '');
}

/** The race of the day has no rivals to list: show the times to beat. */
export function showTargets(ghosts, name) {
  $('order').replaceChildren(...ghosts.map((g) => {
    const dot = el('i');
    dot.style.background = g.color;
    return el('li', { className: g.name === name ? 'me' : '' }, dot, el('span', { textContent: g.name === name ? 'Rekordunuz' : `${g.place}. ${g.name}` }), el('b', { textContent: formatTime(g.s) }));
  }));
}

/** Football: the score and the clock. */
function showBoard({ ball, time }) {
  const left = Math.ceil(MATCH - Math.max(0, time));
  ball.score.forEach((n, i) => set(`score${i + 1}`, String(n)));
  set('matchClock', left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Qızıl qol');
  $('matchClock').classList.toggle('hot', left <= 10);
}

function showPlaces(race) {
  const { world, look, me, meId } = race;
  const { solo, cup } = race.msg;
  const list = race.ranking();
  const alive = list.filter((c) => !c.out).length;
  const { mode } = world;
  const time = Math.max(0, world.time);
  set('place', me && !solo ? (mode === 'bomb' ? String(me.out ? list.indexOf(me) + 1 : alive) : String(list.indexOf(me) + 1)) : '');
  set('placeOf', me && !solo ? (mode === 'bomb' && !me.out ? 'qalıb' : `/${list.length}`) : '');
  const n = world.track.line.length;
  const lead = race.me && !race.me.out ? race.me : list[0];
  if (!$('sums').hidden) {
    const score = mode === 'bomb' ? carsLeft(list) : teamPoints(list.map((c, i) => ({ team: c.team, pts: POINTS[i] ?? 0 })));
    score.forEach((n, i) => {
      const b = $('sums').children[i];
      if (b.textContent !== String(n)) b.textContent = n;
    });
  }
  if (mode === 'race') {
    set('lap', `${cup ? `Kubok ${cup.n}/${cup.of}, d` : 'D'}övrə ${Math.min(world.laps, Math.max(1, Math.floor(lead.total / n) + 1))}/${world.laps}`);
    // the winner is in: whoever still drives has to know that the race is about to close
    const left = race.driving ? timeLeft(world) : Infinity;
    set('clock', left < Infinity ? `Bitməyə ${Math.max(0, Math.ceil(left))} san` : formatTime(me?.fin || time));
    $('clock').classList.toggle('hot', left < 10);
  } else if (mode === 'knock') {
    set('lap', `Sonuncu çıxır: ${Math.max(0, Math.ceil(world.knock))} san`);
    $('lap').classList.toggle('hot', world.knock < 5 && me === list[alive - 1]);
    set('clock', `${alive} maşın qalıb`);
  } else if (mode === 'bomb') {
    const holder = look.get(world.bomb.id);
    set('lap', holder ? (world.bomb.id === meId ? 'Bomba sizdədir!' : `Bomba: ${holder.name}`) : 'Bomba hazırlanır');
    $('lap').classList.toggle('hot', world.bomb.id === meId);
    set('clock', holder ? `${Math.max(0, Math.ceil(world.bomb.fuse))} san` : '');
  }
}

/** For whoever does not drive at the moment. pad: this phone has no picture, only buttons. */
function watchText(race, pad) {
  const { me } = race;
  if (race.driving) return '';
  if (me?.fin) return 'Finiş! Qalanları gözləyirik.';
  if (pad) return me ? 'Çıxdınız. Sonunu böyük ekranda izləyin.' : 'Oyun gedir, böyük ekrana baxın. Növbətiyə qoşulacaqsınız.';
  const seen = !race.world.ball && race.look.get(race.target()?.id);
  return seen ? `İzləyirsiniz: ${seen.name}. ← → ilə dəyişin.` : '';
}

export function updateHud(race, pad) {
  const { world, look, me, meId } = race;
  const { solo } = race.msg;
  const list = race.ranking();
  if (world.ball) showBoard(world);
  else showPlaces(race);
  showItem(race.driving ? me.item : 0);
  $('slot').hidden = !race.driving || !world.items;
  if (solo) return;
  set('watching', watchText(race, pad));

  const order = $('order');
  while (order.children.length < list.length) order.append(el('li', {}, el('i'), el('span'), el('b')));
  list.forEach((c, i) => {
    const li = order.children[i];
    const l = look.get(c.id);
    const cls = `${c.id === meId ? 'me' : ''}${c.out ? ' out' : ''}`;
    if (li.className !== cls) li.className = cls;
    const goals = c.goals ? String(c.goals) : '';
    if (li.lastChild.textContent !== goals) li.lastChild.textContent = goals;
    if (li.dataset.id === String(c.id)) return;
    li.dataset.id = c.id;
    li.firstChild.style.background = l.color;
    li.children[1].textContent = l.name;
  });
}

const mapCache = { id: '', img: null, to: null };
export function drawMap(race) {
  const c = $('map');
  const ctx = c.getContext('2d');
  const { track, bomb } = race.world;
  if (mapCache.track !== track) {
    mapCache.img = makeCanvas(c.width, c.height);
    mapCache.to = drawOutline(mapCache.img.getContext('2d'), track, c.width, c.height, '#ffffff', 'rgba(0,0,0,.35)', 6);
    mapCache.track = track;
  }
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.drawImage(mapCache.img, 0, 0);
  ctx.globalAlpha = 0.65;
  for (const g of race.shadows()) {
    ctx.beginPath();
    ctx.arc(...mapCache.to(g.x, g.y), 4.5, 0, 6.29);
    ctx.fillStyle = g.color;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const car of [...race.world.cars].sort((a) => (a.id === race.meId ? 1 : -1))) {
    if (car.out) continue;
    const [x, y] = mapCache.to(car.x, car.y);
    const mine = car.id === race.meId;
    ctx.beginPath();
    ctx.arc(x, y, mine || bomb.id === car.id ? 7 : 5, 0, 6.29);
    ctx.fillStyle = bomb.id === car.id ? '#e5352b' : race.look.get(car.id).color;
    ctx.fill();
    ctx.lineWidth = mine ? 3 : 1.5;
    ctx.strokeStyle = mine ? '#ffc21f' : '#1a2340';
    ctx.stroke();
  }
}

/* ---------- results, help, messages ---------- */

/** The results lie on a page. What is under them is out of reach for the keyboard too. */
export function cover(on) {
  $('results').hidden = !on;
  for (const page of document.querySelectorAll('main')) page.inert = on;
}

/** After a run in the race of the day: my time and today's table. */
export function showDay({ track, car, time, helped, run, best, record, table }, name) {
  const { place, better } = run ?? {};
  let title = 'Vaxt bitdi';
  let note = 'Finişə çatmadınız, bu cəhd cədvələ düşmür.';
  if (run && better) {
    title = place === 1 ? 'Günün lideri sizsiniz!' : `Günün ${nth(place)} nəticəsi sizdədir!`;
    note = `Vaxtınız ${formatTime(time)}.`;
  } else if (run) {
    title = `Vaxtınız ${formatTime(time)}`;
    note = `Ən yaxşınız ${formatTime(run.best)} qalır, ${nth(place)} yer.`;
  } else if (helped) {
    title = 'Bu cəhd sayılmadı';
    note = 'Yarışın bir hissəsində maşını bot sürdü, ona görə vaxt cədvələ düşmür.';
  } else if (time) {
    title = `Vaxtınız ${formatTime(time)}`;
    note = 'Yarış vaxtı gün dəyişdi. Yeni günün yarışı artıq açıqdır.';
  }
  if (record === 1) note += ` ${trackName(track)} üçün yeni dövrə rekordu: ${formatTime(best)}!`;
  $('resultTitle').textContent = title;
  $('resultNote').textContent = note;
  const rows = table.map((r, i) => ({ ...r, i })).filter((r) => r.i < 8 || r.name === name);
  $('resultRows').replaceChildren(...rows.map((r) => el('li', { className: r.name === name ? 'me' : '' }, el('b', { textContent: String(r.i + 1) }), carThumb(car, r.color), el('span', { textContent: r.name }), el('small', { textContent: formatTime(r.s) }), el('em'))));
  $('awards').replaceChildren();
  resultButtons('Yenidən sür', 'Ana səhifə');
  $('podium').hidden = true;
  showVersus();
  cover(true);
}

/** Without a text there is no button. */
function resultButtons(main, extra) {
  for (const [id, text] of [['again', main], ['enough', extra]]) {
    $(id).textContent = text;
    $(id).hidden = !text;
  }
}

const recordMark = (r) => (r?.record === 1 ? [' ', el('mark', { textContent: `Rekord ${formatTime(r.best)}` })] : []);
const resultRow = (r, place, mine, info, sum) =>
  el('li', { className: mine ? 'me' : '' }, el('b', { textContent: place }), carThumb(r.car, r.color), el('span', { textContent: r.name }), el('small', {}, ...info), el('em', { textContent: sum }));

function cupTitle({ table: [best], score }, meId, teams, rows) {
  if (!score) return best.id === meId ? 'Kubok sizindir!' : `Kubokun qalibi: ${best.name}`;
  const won = winner(score);
  if (!won) return 'Kubok heç-heçə bitdi!';
  return rows.find((r) => r.id === meId)?.team === won ? 'Kubok komandanızındır!' : `Kubokun qalibi: ${teams[won - 1].name}`;
}

/** What the race has changed in the table of the week. */
function weekNote(rows, meId) {
  const mine = rows.find((r) => r.id === meId);
  if (!mine || rows.filter((r) => !r.bot).length < 2) return '';
  if (!mine.week) return `${mine.mostlyBot ? 'Yarışın çoxunu' : 'Rəqiblərinizin maşınını'} bot sürdü, xallar həftənin cədvəlinə yazılmadı.`;
  const { place, pts } = mine.week;
  return place === 1 ? `Həftənin lideri sizsiniz: ${pts} xal.` : `Həftənin cədvəli: ${nth(place)} yer, ${pts} xal.`;
}

/** Between two races of a cup, and after the last one. msg: the results of the race, or the state of the room after a reload. */
export function showCup(cup, meId, { teams, ...msg }) {
  $('resultTitle').textContent = cup.next ? `Kubok: ${cup.n}/${cup.of}` : cupTitle(cup, meId, teams, msg.rows);
  showVersus(teams, cup.score);
  $('resultNote').textContent = cup.next ? '' : weekNote(msg.rows, meId);
  $('resultRows').replaceChildren(...cup.table.map((r, i) => resultRow(r, String(i + 1), r.id === meId, [r.pts ? `+${r.pts}` : '', ...recordMark(msg.rows?.find((x) => x.id === r.id))], String(r.total))));
  $('podium').hidden = !!cup.next;
  if (cup.next) showAwards(msg);
  else {
    $('awards').replaceChildren();
    resultButtons('Otağa qayıt', '');
  }
  cover(true);
  if (!cup.next) showPodium($('podium'), cup.table);
}

/** What comes next in the cup. Only the host can hurry it up or stop it. */
export function showPause({ cup, host }, meId, since) {
  if (host === meId) resultButtons('Növbəti yarışı başlat', 'Kuboku dayandır');
  else resultButtons('', 'Otaqdan çıx');
  const won = cup.table.reduce((a, b) => (b.pts > a.pts ? b : a));
  set('resultNote', `Bu yarışı ${won.name} uddu. Növbəti trek: ${trackName(cup.next)}, ${Math.max(0, Math.ceil(cup.wait - since))} san sonra.`);
}

/** Which team won: 1, 2 or 0 for a draw. */
export const winner = ([a, b]) => (a === b ? 0 : a > b ? 1 : 2);

function resultTitle({ rows, teams, score }, meId) {
  const mine = rows.find((r) => r.id === meId);
  if (!score) return mine === rows[0] ? 'Qalib sizsiniz!' : `Qalib: ${rows[0].name}`;
  const won = winner(score);
  if (!won) return 'Heç-heçə!';
  return mine?.team === won ? 'Komandanız uddu!' : `Qalib: ${teams[won - 1].name}`;
}

/** Both teams side by side. Nothing to show without teams. */
function showVersus(teams, score) {
  $('versus').hidden = !score;
  if (!score) return;
  const cell = (tag, i, text) => {
    const n = el(tag, { textContent: text });
    n.style.background = COLORS[TEAMS[i].color];
    return n;
  };
  $('versus').replaceChildren(cell('span', 0, teams[0].name), cell('b', 0, score[0]), cell('b', 1, score[1]), cell('span', 1, teams[1].name));
}

export function showResults(msg, meId) {
  $('resultNote').textContent = weekNote(msg.rows, meId);
  resultButtons('Otağa qayıt', '');
  $('podium').hidden = true;
  showVersus(msg.teams, msg.score);
  $('resultTitle').textContent = resultTitle(msg, meId);
  $('resultRows').replaceChildren(...msg.rows.map((r, i) => {
    let info = '';
    if (msg.mode === 'race') info = r.time ? formatTime(r.time) : 'bitirmədi';
    else if (r.goals) info = `${r.goals} qol`;
    else if (r.out) info = `${Math.round(r.out)} san dözdü`;
    else if (msg.mode === 'bomb') info = 'axıra qaldı';
    return resultRow(r, msg.mode === 'ball' ? '' : String(i + 1), r.id === meId, [info, ...recordMark(r)], r.pts ? `+${r.pts}` : '');
  }));
  showAwards(msg);
  cover(true);
}

function showAwards({ awards = [], rows }) {
  $('awards').replaceChildren(...awards.filter((a) => AWARDS[a.k]).map((a) => {
    const { name, color } = rows.find((r) => r.id === a.id);
    const medal = el('i', { textContent: '★' });
    medal.style.background = COLORS[color];
    return el('li', {}, medal, el('p', {}, el('b', { textContent: AWARDS[a.k].name }), el('span', { textContent: name }), ' ', el('small', { textContent: AWARDS[a.k].text(a) })));
  }));
}

const ITEM_HELP = {
  [ITEM.coffee]: 'güclü sürətlənmə',
  [ITEM.spill]: 'arxanıza tökülür, üstündən keçən fırlanır',
  [ITEM.band]: 'irəli atılır, öndəki maşını izləyir',
  [ITEM.shield]: 'bir zərbəni saxlayır (9 san)',
  [ITEM.deadline]: 'sizdən öndə olan hamını yavaşladır',
  [ITEM.meet]: 'öndəki maşını 2 saniyə dayandırır',
  [ITEM.swap]: 'öndəki maşınla yerinizi dəyişir',
};

export function buildHelp() {
  $('itemHelp').replaceChildren(...Object.entries(ITEM_HELP).map(([i, text]) => el('li', {}, itemCanvas(Number(i), 34), el('span', {}, el('b', { textContent: ITEM_NAMES[i] }), ` ${text}`))));
}

let toastTimer = 0;
export function toast(text, ms = 3800) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').hidden = true), ms);
}
