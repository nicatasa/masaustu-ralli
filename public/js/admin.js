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

/**
 * The owner decides how far something goes. choices: [key, label, [[value, text], ...]] for the order;
 * hint(order) says what the choice means for others.
 */
function ask(question, text, order, choices = [], hint = () => '') {
  const chosen = { ...order };
  const tell = () => ($('hint').textContent = hint(chosen));
  $('question').textContent = question;
  $('fields').replaceChildren(...choices.map(([key, label, options]) => {
    const list = el('select', { onchange: () => ((chosen[key] = options[list.selectedIndex][0]), tell()) }, ...options.map(([, t]) => el('option', { textContent: t })));
    chosen[key] = options[0][0];
    return el('label', {}, label, list);
  }));
  tell();
  const yes = button(text, () => send(chosen));
  yes.type = 'submit';
  $('answers').replaceChildren(yes, el('button', { className: 'plain', textContent: 'Ləğv et' }));
  $('ask').showModal();
  $('answers').lastChild.focus();
}

const HOW_LONG = ['hours', 'Müddət', [[1, '1 saat'], [24, '1 gün'], [168, '1 həftə'], [720, '30 gün'], [0, 'Həmişəlik']]];
const everybody = (p) => `${p.same > 1 ? `Bu IP-dən hazırda ${p.same} nəfər var, hamısına aiddir. ` : ''}Eyni evdən, ofisdən və ya mobil operatordan olan başqaları da girə bilməz.${p.address === state.you ? ' Bu, sizin öz IP-nizdir!' : ''}`;

function banning(p) {
  const whom = [p.device && [false, 'Yalnız bu cihaz (brauzer)'], [true, `Cihaz və bütün IP (${p.address})`]].filter(Boolean);
  ask(`${p.name} bloklansın?`, 'Blokla', { do: 'ban', id: p.id }, [['network', 'Kimə aiddir', whom], HOW_LONG],
    ({ network }) => (network ? everybody(p) : 'Başqalarına toxunmur, amma brauzerin yaddaşını silən və ya başqa brauzer açan adam qayıda bilər.'));
}

const kicking = (p, room) => ask(`${p.name} ${room.code} otağından çıxarılsın?`, 'Çıxar', { do: 'kick', id: p.id }, [['network', 'Bu otağa bir daha girə bilməsin', [[false, 'Yalnız bu cihaz'], [true, 'Bu IP-dən heç kim']]]],
  ({ network }) => [network && everybody(p), room.hidden && 'Gizli otaq yeni kod alacaq, köhnə link işləməyəcək.'].filter(Boolean).join(' '));

function person(p, room, gone = false) {
  const notes = [p.screen && 'televizor', room?.host === p.id && 'otaq sahibi', gone ? `${p.minutes} dəqiqə əvvəl` : !p.on && 'əlaqə kəsilib', p.away && 'iclasdadır', p.address, p.same > 1 && `bu IP-dən ${p.same} nəfər`].filter(Boolean);
  return el('li', {},
    el('span', {}, p.name, el('small', { textContent: notes.join(', ') })),
    el('div', { className: 'acts' }, gone || p.screen ? null : button('Adını sil', () => ask(`"${p.name}" adı "Qonaq" ilə əvəz olunsun? Bu vərəqdə həmin adı yenidən götürə bilməyəcək.`, 'Əvəz et', { do: 'unname', id: p.id }), false),
    room ? button('Çıxar', () => kicking(p, room)) : null,
    button('Blokla', () => banning(p))));
}

function card(r) {
  const what = r.solo ? 'Günün yarışı' : MODES.find((m) => m.id === r.mode).name;
  const notes = [what, trackInfo(r.track).name, r.racing ? 'yarış gedir' : 'gözləyir', r.hidden && 'gizli'].filter(Boolean).join(', ');
  return el('div', { className: 'card' },
    el('header', {}, el('div', {}, el('b', { textContent: r.code }), el('small', { textContent: notes })), button('Otağı bağla', () => ask(`${r.code} otağı bağlansın? İçindəki ${r.people.length} nəfər ana səhifəyə qayıdacaq.`, 'Bağla', { do: 'close', code: r.code }))),
    el('ul', { className: 'folk' }, ...r.people.map((p) => person(p, r))));
}

const howLong = (minutes) => (!minutes ? 'həmişəlik' : minutes > 2880 ? `${Math.round(minutes / 1440)} gün qalıb` : minutes > 90 ? `${Math.round(minutes / 60)} saat qalıb` : `${minutes} dəqiqə qalıb`);
const LIMIT_NAMES = { clients: ['Eyni anda adam', 'dolanda qalanlar növbə gözləyir. 300 nəfərlə ölçülüb, daha çoxu serveri yükləyə bilər'], perAddress: ['Bir IP-dən qoşulma', 'böyük ofis, məktəb və mobil operatorlar üçün artırın'], rooms: ['Eyni anda otaq', ''], idle: ['Boş oturana verilən vaxt, dəqiqə', 'yalnız növbə olanda, ana səhifədə heç nə etməyənlərə aiddir. 0: heç vaxt'] };

function settings({ paused, limits }) {
  $('settings').replaceChildren(
    el('li', {}, el('span', {}, `Yeni yarışlar: ${paused ? 'dayandırılıb' : 'açıqdır'}`, el('small', { textContent: 'Yeniləmədən əvvəl dayandırın: gedən yarışlar və kuboklar bitir, yenisi başlamır.' })), button(paused ? 'Aç' : 'Dayandır', () => send({ do: 'pause', on: !paused }), !paused)),
    ...limits.map(({ key, n, least, most }) => {
      const input = el('input', { type: 'number', value: n, min: least, max: most, ariaLabel: LIMIT_NAMES[key][0] });
      return el('li', {}, el('span', {}, LIMIT_NAMES[key][0], el('small', { textContent: [`${least}-${most}`, LIMIT_NAMES[key][1]].filter(Boolean).join(', ') })), input,
        button('Saxla', async () => (await send({ do: 'limit', key, n: Number(input.value) })) && toast('Yadda saxlanıldı.'), false));
    }));
}

const WHERE = { daily: 'günün yarışı', week: 'həftə', champion: 'keçən həftənin çempionu' };

function showNames() {
  const part = $('find').value.trim().toLocaleLowerCase('az');
  const rows = state.names.filter((n) => n.name.toLocaleLowerCase('az').includes(part));
  $('names').replaceChildren(...(rows.length ? rows.map(({ name, where }) => el('li', {},
    el('span', {}, name, el('small', { textContent: where.map((w) => WHERE[w] ?? trackInfo(w).name).join(', ') })),
    button('Sil', () => ask(`"${name}" bütün cədvəllərdən silinsin? Vaxtları və xalları geri qaytarmaq olmayacaq.`, 'Sil', { do: 'forget', name })))) : [none(part ? 'Belə ad yoxdur.' : 'Cədvəllər boşdur.')]));
}

function show() {
  door(true);
  const { uptime, memory, online, waiting, ...rest } = state;
  const races = rest.rooms.filter((r) => r.racing).length;
  const hours = Math.floor(uptime / 3600);
  const most = Object.fromEntries(rest.limits.map((l) => [l.key, l.n]));
  $('stats').textContent = [`${online} / ${most.clients} nəfər`, `${rest.rooms.length} / ${most.rooms} otaq`, waiting && `${waiting} nəfər növbədə`, `${races} yarış gedir`, `${hours >= 48 ? `${Math.floor(hours / 24)} gündür` : hours ? `${hours} saatdır` : `${Math.floor(uptime / 60)} dəqiqədir`} işləyir`, `${memory} MB`].filter(Boolean).join(', \n');
  $('nLive').textContent = online;
  $('nBans').textContent = rest.bans.length || '';
  $('nNames').textContent = rest.names.length || '';
  $('stopped').hidden = !rest.paused;
  const now = JSON.stringify(rest);
  if (now === shown) return; // the button under the finger stays where it is
  shown = now;
  $('rooms').replaceChildren(...(rest.rooms.length ? rest.rooms.map(card) : [el('p', { className: 'none', textContent: 'Açıq otaq yoxdur.' })]));
  $('front').replaceChildren(...(rest.front.length ? rest.front.map((p) => person(p)) : [none('Heç kim yoxdur.')]));
  $('left').replaceChildren(...(rest.left.length ? rest.left.map((p) => person(p, null, true)) : [none('Son 24 saatda heç kim çıxmayıb.')]));
  $('banned').replaceChildren(...(rest.bans.length ? rest.bans.map((b) => el('li', {}, el('span', {}, b.address ?? 'Cihaz', el('small', { textContent: [b.name, howLong(b.minutes)].filter(Boolean).join(', ') })), button('Bloku aç', () => send({ do: 'unban', id: b.id }), false))) : [none('Bloklanan yoxdur.')]));
  $('words').replaceChildren(...rest.words.map((word) => el('li', {}, button(`${word} ×`, () => send({ do: 'unword', word }), false))));
  if (!$('settings').contains(document.activeElement)) settings(rest); // a number may be half typed
  showNames();
}

/** One view at a time; the address remembers which. */
function turn() {
  const links = [...document.querySelectorAll('nav a')];
  const here = links.find((a) => a.hash === location.hash) ?? links[0];
  for (const a of links) {
    $(a.hash.slice(1)).hidden = a !== here;
    if (a === here) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}
addEventListener('hashchange', turn);
turn();

$('login').onsubmit = (e) => {
  e.preventDefault();
  password = $('password').value.trim();
  send({ do: 'state' });
};
$('logout').onclick = logout;
$('find').oninput = showNames;
$('shutForm').onsubmit = (e) => {
  e.preventDefault();
  const address = $('shut').value.trim();
  if (address) ask(`${address} bloklansın?`, 'Blokla', { do: 'shut', address }, [HOW_LONG], () => 'Bu ünvandan heç kim girə bilməyəcək, orada olanlar dərhal çıxacaq.');
};
$('wordForm').onsubmit = async (e) => {
  e.preventDefault();
  if (await send({ do: 'word', word: $('word').value })) $('word').value = '';
};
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
