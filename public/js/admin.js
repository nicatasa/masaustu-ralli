/** The page of the owner. Asks the server every few seconds and shows what it answers. */
import { MODES } from '../../shared/catalog.js';
import { trackInfo } from '../../shared/tracks.js';

const EVERY = 3000;
const KEY = 'ralli.admin'; // until the tab is closed
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null));
  return node;
};
const button = (text, onclick, red = true) => el('button', { type: 'button', className: red ? 'plain red' : 'plain', textContent: text, onclick });
const none = (text) => el('li', { className: 'none', textContent: text });

let password = sessionStorage.getItem(KEY);
let state = null;
let shown = '';

let toastTimer = 0;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').hidden = true), 5000);
}

function door(open) {
  $('login').hidden = open;
  $('panel').hidden = !open;
  if (!open) $('password').focus();
}

function logout() {
  password = state = null;
  shown = '';
  sessionStorage.removeItem(KEY);
  $('password').value = '';
  if ($('ask').open) $('ask').close();
  door(false);
}

/** Sends one order. True if it was carried out. */
async function send(order) {
  const asked = password;
  let status = 0;
  let answer;
  try {
    const res = await fetch(location.pathname, { method: 'POST', body: JSON.stringify({ ...order, password: asked }) });
    status = res.status;
    answer = await res.json();
  } catch {
    answer = { error: status ? 'Bu ünvan artıq işləmir.' : 'Server cavab vermir.' };
  }
  if (asked !== password) return false; // logged out in the meantime
  if (answer.error) {
    toast(answer.error);
    if ([401, 429].includes(status)) logout();
    return false;
  }
  sessionStorage.setItem(KEY, password);
  state = answer;
  show();
  return true;
}

/** Asks before something that others will notice. answers: [text, order] */
function ask(question, answers) {
  $('question').textContent = question;
  $('answers').replaceChildren(
    ...answers.map(([text, order]) => {
      const b = button(text, () => send(order));
      b.type = 'submit';
      return b;
    }),
    el('button', { className: 'plain', textContent: 'Ləğv et' }),
  );
  $('ask').showModal();
  $('answers').lastChild.focus();
}

const banning = (p) => {
  const others = p.same > 1 ? ` Bu IP-dən ${p.same} nəfər var, hamısı çıxacaq.` : '';
  ask(`${p.name} (${p.address}) bloklansın? Bu IP-dən heç kim girə bilməyəcək.${others}`, [['1 saat', { do: 'ban', id: p.id, hours: 1 }], ['1 gün', { do: 'ban', id: p.id, hours: 24 }]]);
};

function person(p, room) {
  const notes = [p.screen && 'televizor', room?.host === p.id && 'otaq sahibi', !p.on && 'əlaqə kəsilib', p.away && 'iclasdadır', p.address, p.same > 1 && `bu IP-dən ${p.same} nəfər`].filter(Boolean);
  return el('li', {},
    el('span', {}, p.name, el('small', { textContent: notes.join(', ') })),
    room ? button('Çıxar', () => ask(`${p.name} ${room.code} otağından çıxarılsın?`, [['Çıxar', { do: 'kick', id: p.id }]])) : null,
    button('Blokla', () => banning(p)));
}

function card(r) {
  const what = r.solo ? 'Günün yarışı' : MODES.find((m) => m.id === r.mode).name;
  const notes = [what, trackInfo(r.track).name, r.racing ? 'yarış gedir' : 'gözləyir', r.hidden && 'gizli'].filter(Boolean).join(', ');
  return el('div', { className: 'card' },
    el('header', {}, el('div', {}, el('b', { textContent: r.code }), el('small', { textContent: notes })), button('Otağı bağla', () => ask(`${r.code} otağı bağlansın? İçindəki ${r.people.length} nəfər ana səhifəyə qayıdacaq.`, [['Bağla', { do: 'close', code: r.code }]]))),
    el('ul', { className: 'folk' }, ...r.people.map((p) => person(p, r))));
}

const WHERE = { daily: 'günün yarışı', week: 'həftə', champion: 'keçən həftənin çempionu' };

function showNames() {
  const part = $('find').value.trim().toLocaleLowerCase('az');
  const rows = state.names.filter((n) => n.name.toLocaleLowerCase('az').includes(part));
  $('names').replaceChildren(...(rows.length ? rows.map(({ name, where }) => el('li', {},
    el('span', {}, name, el('small', { textContent: where.map((w) => WHERE[w] ?? trackInfo(w).name).join(', ') })),
    button('Sil', () => ask(`"${name}" bütün cədvəllərdən silinsin? Vaxtları və xalları geri qaytarmaq olmayacaq.`, [['Sil', { do: 'forget', name }]])))) : [none(part ? 'Belə ad yoxdur.' : 'Cədvəllər boşdur.')]));
}

function show() {
  door(true);
  const { uptime, memory, online, ...rest } = state;
  const hours = Math.floor(uptime / 3600);
  $('stats').textContent = `${online} nəfər, ${rest.rooms.length} otaq. Server ${hours >= 48 ? `${Math.floor(hours / 24)} gündür` : hours ? `${hours} saatdır` : `${Math.floor(uptime / 60)} dəqiqədir`} işləyir, ${memory} MB.`;
  const now = JSON.stringify(rest);
  if (now === shown) return; // the button under the finger stays where it is
  shown = now;
  $('rooms').replaceChildren(...(rest.rooms.length ? rest.rooms.map(card) : [el('p', { className: 'none', textContent: 'Açıq otaq yoxdur.' })]));
  $('front').replaceChildren(...(rest.front.length ? rest.front.map((p) => person(p)) : [none('Heç kim yoxdur.')]));
  $('banned').replaceChildren(...(rest.banned.length ? rest.banned.map((b) => el('li', {}, el('span', {}, b.address, el('small', { textContent: b.minutes > 90 ? `${Math.round(b.minutes / 60)} saat qalıb` : `${b.minutes} dəqiqə qalıb` })), button('Bloku aç', () => send({ do: 'unban', address: b.address }), false))) : [none('Bloklanan yoxdur.')]));
  showNames();
}

$('login').onsubmit = (e) => {
  e.preventDefault();
  password = $('password').value.trim();
  send({ do: 'state' });
};
$('logout').onclick = logout;
$('find').oninput = showNames;
$('sayForm').onsubmit = async (e) => {
  e.preventDefault();
  if (await send({ do: 'say', text: $('say').value })) {
    $('say').value = '';
    toast('Elan göndərildi.');
  }
};
setInterval(() => password && state && !document.hidden && send({ do: 'state' }), EVERY);

if (password) send({ do: 'state' });
else door(false);
