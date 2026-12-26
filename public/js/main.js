/** Ties everything together: screens, the socket and the frame loop. */
import { CAT } from '../../shared/alive.js';
import { MATCH } from '../../shared/ball.js';
import { CARS, COLORS, PHRASES, cleanName, festive, nth } from '../../shared/catalog.js';
import { GAS, ITEM } from '../../shared/sim.js';
import { getTrack, trackInfo } from '../../shared/tracks.js';
import { engineSound, play, setVolume, wakeAudio } from './audio.js';
import { BossSheet } from './boss.js';
import { Director } from './director.js';
import { Editor } from './draw.js';
import { WAYS, askTilt, canTilt, initInput, isTouch, readInput, releaseAll, setAuto, setWay } from './input.js';
import { Meter } from './meter.js';
import { Net } from './net.js';
import { Demo, Race } from './session.js';
import { showScreen } from './tv.js';
import { $, banner, buildColors, buildHelp, buildLobby, buildTabs, cover, drawGarage, drawMap, lobbySay, markColor, resetHud, showCup, showDay, showFull, showHere, showNews, showPause, showResults, showRoom, showRooms, showTargets, toast, updateHud, winner } from './ui.js';
import { View } from './view.js';

const load = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(`ralli.${k}`)) ?? d;
  } catch {
    return d;
  }
};
const save = (k, v) => localStorage.setItem(`ralli.${k}`, JSON.stringify(v));

/** The saved choice, or a random one if nothing is saved or the list has become shorter since. */
const pick = (k, list) => {
  const i = load(k, -1);
  return list[i] ? i : Math.floor(Math.random() * list.length);
};

const HOME = festive() ? 'ny' : 'desk'; // the table behind the front page
const query = new URLSearchParams(location.search);
let tv = query.has('tv'); // this page is the big screen of a room: it shows everything and drives nothing
// pad: the picture is on the big screen, this phone only steers
const me = { given: 0, name: cleanName(load('name', '')), car: pick('car', CARS), color: pick('color', COLORS), pad: query.has('pult'), way: load('way', null), auto: load('auto', false) === true };
// a television is nobody, even if this tab has just driven in the same race
Object.defineProperty(me, 'id', { get: () => (tv ? null : me.given) });
let room = null;
let race = null;
let demo = null;
let urls = [];
let invited = location.hash.slice(1).toUpperCase();
let quality = load('quality', 'auto');
let meter = null;
let sound = load('sound', true);
let crown = null; // the name of the champion of the week
let closing = 0; // the big screen puts the results away by itself
const director = new Director();
let full = null; // why there is no seat for us, as the server said it
const boss = new BossSheet(() => hideGame(false));
const editor = new Editor((own) => {
  save('own', own);
  net.send({ t: 'opts', own });
});

await Promise.all([document.fonts.load("20px 'Paytone One'", 'AƏ'), document.fonts.load('700 20px Onest', 'aə')]).catch(() => {});
const view = new View($('game'));

/* ---------- screens ---------- */

function screen(name) {
  document.body.dataset.screen = name;
  $('hud').hidden = name !== 'race';
  if (name !== 'race') engineSound(null);
  carry();
}

/** The buttons at the top move away with the page: on a phone they would cover what is under them. */
function carry() {
  document.querySelector('.tools').style.transform = `translateY(${-($(document.body.dataset.screen)?.scrollTop ?? 0)}px)`;
}
addEventListener('scroll', carry, { capture: true, passive: true });

/** own: the drawing, if the track is a drawn one. */
function backdrop(trackId, own) {
  const track = getTrack(trackId, own);
  if (demo?.world.track === track) return;
  demo = new Demo(trackId, trackInfo(trackId).arena ?? 'race', own);
  if (!race) view.setTrack(track);
}

const profile = () => ({ name: me.name, car: me.car, color: me.color, pad: me.pad, tv, away: boss.open });

/** The address of the game as other people in the office can open it. */
const home = () => (/^(localhost|127\.|\[::1\])/.test(location.hostname) && urls[0] ? urls[0] : location.origin);

/** Loading the page again leads back to the same place. The room of a run alone has no address. */
const setAddress = () => history.replaceState(null, '', `${location.pathname}${tv ? '?tv' : me.pad ? '?pult' : ''}${room && !room.solo ? `#${room.code}` : ''}`);

/** Is this phone a controller now? Without a big screen it needs its own picture. */
const remote = () => me.pad && room?.screens > 0;

/** The big screen shows the whole table when somebody drives by looking at it, else the closest duel. */
function arrange() {
  const whole = tv && !!room && (!race || race.world.track.arena || room.players.some((p) => p.on && p.pad));
  view.setWhole(whole ? { left: race ? 0 : 0.25, right: 0.19 } : null);
  view.covered = race && isTouch && !tv && !remote() ? 0.42 : 0;
  for (const [name, on] of Object.entries({ tv, whole, remote: remote() })) document.body.classList.toggle(name, on);
  $('pad').hidden = !room?.screens || !(isTouch || me.pad);
  $('pad').setAttribute('aria-pressed', me.pad);
  $('pad').textContent = me.pad ? 'Telefon pultdur, şəkil böyük ekrandadır' : 'Telefonu pulta çevir';
  // on the big screen the whole table lies still, and a direction there is the same direction on the phone
  const way = WAYS.includes(me.way) && (me.way !== 'tilt' || canTilt()) ? me.way : remote() ? 'keys' : 'wheel';
  setWay(way);
  document.body.dataset.way = way;
  const auto = me.auto && (isTouch || remote());
  setAuto(auto);
  document.body.classList.toggle('auto', auto);
  $('steering').hidden = !(isTouch || remote());
  for (const b of $('steering').querySelectorAll('button')) {
    b.hidden = b.value === 'tilt' && !canTilt();
    b.setAttribute('aria-pressed', b.value === 'auto' ? me.auto : b.value === way);
  }
}

/* ---------- server messages ---------- */

function news(m) {
  crown = m.week.crown;
  showNews(m, me.name);
}

const net = new Net({
  profile,
  onState: (ok) => ($('offline').hidden = ok),
  on: {
    full(m) {
      full = m;
      if (!boss.open) showFull(full);
    },
    welcome(m) {
      showFull(full = null);
      me.given = m.id;
      urls = m.urls;
      news(m.news);
      showRooms(m.rooms, join, watch);
      showHere(m.here, m.rooms.length);
      if (tv) net.send({ t: 'watch', code: room?.code ?? invited });
      else if (invited && me.name) join(invited);
      else if (invited) {
        $('play').textContent = `${invited} otağına qoşul`;
        $('name').focus();
      } else if (room && !m.room) {
        // we were away for too long or the server restarted: try to walk back in
        const { code, solo } = room;
        const done = race?.me?.fin && !race.msg.helped; // only the results were still to come
        leaveRoom();
        if (solo) toast(done ? 'Əlaqə kəsildi, amma vaxtınız cədvələ yazıldı.' : 'Əlaqə kəsildi, bu cəhd sayılmır. Yenidən başlayın.');
        else join(code);
      }
    },
    news,
    rooms(m) {
      showRooms(m.l, join, watch);
      showHere(m.here, m.l.length);
    },
    room(m) {
      const stopped = room?.cup && !m.cup && !m.racing;
      if (m.code !== room?.code) cover(false); // a link was opened while the results of another room were shown
      room = { ...m, at: performance.now() };
      forgetInvite();
      setAddress();
      if (m.solo) return; // no lobby: the run starts at once
      if (!m.racing && race) race = demo = null; // the race we were showing no longer exists
      if (tv) showScreen(m, home());
      else showRoom(m, me.id, `${home()}/#${m.code}`);
      if (m.host !== me.id) stopDrawing();
      if (!m.racing) backdrop(m.cup?.next ?? m.opts.track, m.opts.own); // else the race itself follows at once
      demo?.liven(m.opts.alive);
      if (!race) screen(tv ? 'tv' : 'lobby');
      arrange();
      if (m.cup && $('results').hidden) showCup(m.cup, me.id, m); // the page was loaded again
      if (m.cup) showPause(room, me.id, 0);
      if (stopped) {
        cover(false);
        toast('Kubok dayandırıldı.');
      }
    },
    race(m) {
      cover(false);
      $('helpBox').close();
      editor.close();
      if (!race) releaseAll(); // else the connection was lost for a moment: same race, same keys down
      document.activeElement?.blur();
      race = new Race(m, me.id, net.send, readInput);
      view.setTrack(race.world.track);
      meter = new Meter();
      clearTimeout(closing);
      arrange();
      resetHud(race);
      counted = 99;
      lapShown = 0;
      rested = 0;
      golden = false;
      document.body.classList.toggle('solo', !!m.solo);
      document.body.classList.toggle('unarmed', !m.items);
      if (m.solo) showTargets(race.ghosts, me.name);
      screen('race');
      if (m.cup && race.world.time < -3) banner(`${nth(m.cup.n)} yarış: ${trackInfo(m.track).name}`, 1100);
      if (m.helped) banner('Bu cəhd sayılmır, yenidən başlayın', 3000);
      if (!race.me && !tv && !remote()) banner('Yarış gedir, növbətiyə qoşulacaqsınız', 3000); // a controller says it all the time
    },
    s(m) {
      if (!race) return;
      if (m.tm > 0) meter.onSnap(performance.now()); // loading before the start does not count
      race.onSnap(m);
    },
    ev: (m) => race && m.l.forEach(serverEvent),
    say(m) {
      const text = PHRASES[m.i];
      if (race) race.say(m.id, text);
      else lobbySay(m.id, text);
    },
    results(m) {
      if (race?.me) net.send(meter.report());
      race = null;
      demo = null;
      if (m.solo) {
        room = null; // the room was there for this run only
        backdrop(m.track);
        screen('home');
        showDay(m, me.name);
        if (m.run?.better) play('win');
        return;
      }
      screen(tv ? 'tv' : 'lobby');
      arrange();
      if (m.cup) showCup(m.cup, me.id, m);
      else showResults(m, me.id);
      if (tv && !m.cup?.next) closing = setTimeout(() => cover(false), 20_000);
      if (m.cup && !m.cup.next) return; // the podium has its own sounds
      if (m.score ? m.rows.find((r) => r.id === me.id)?.team === winner(m.score) : m.rows[0]?.id === me.id) play('win');
    },
    err(m) {
      toast(m.m);
      if (invited) forgetInvite(); // a dead link must not block the play button
      if (tv && !room) leaveRoom();
      setAddress(); // nor stay in the address bar
    },
    out(m) {
      if (room) leaveRoom();
      toast(m.m, 8000);
    },
    notice: (m) => toast(m.m, 12000),
    moved: () => toast('Oyun başqa vərəqdə açıldı. Bu vərəqi bağlaya bilərsiniz.'),
  },
});

function forgetInvite() {
  invited = '';
  $('play').textContent = 'Oyna';
}

const join = (code) => {
  if (!room && !saveName()) return;
  wakeAudio();
  net.send({ t: 'join', code });
};

/** This page becomes the big screen of a room; without a code it opens a new one. */
function watch(code) {
  tv = true;
  wakeAudio();
  document.documentElement.requestFullscreen?.().catch(() => {});
  net.send({ t: 'watch', code });
}

function leaveRoom() {
  room = null;
  race = null;
  tv = false;
  setAddress();
  cover(false);
  stopDrawing();
  arrange();
  if (demo) view.setTrack(demo.world.track);
  else backdrop(HOME);
  screen('home');
}

/** The room has another leader now, or is gone. The drawing is there again when the window opens the next time. */
function stopDrawing() {
  if (!$('drawBox').open) return;
  if (editor.own) save('own', editor.own);
  editor.close();
  toast('Otağı indi başqası idarə edir. Çəkdiyiniz yol yadda saxlanıldı.');
}

/* ---------- race moments ---------- */

let counted = 99;
let lapShown = 0;
let rested = 0; // football: seconds until the kick-off after a goal
let golden = false;

const nameOf = (id) => race.look.get(id)?.name ?? '';
const carOf = (id) => race.world.cars.find((c) => c.id === id);
/** Is it in the picture, or just beside it? */
const close = (o) => {
  const t = tv && !view.whole ? director.last : race.target();
  return !!(o && t) && Math.hypot(o.x - t.x, o.y - t.y) < 750;
};
const near = (id) => view.whole || (remote() ? id === me.id : close(carOf(id)));

/** A controller tells the hand what the eyes may miss on the big screen. */
const buzz = (pattern) => remote() && navigator.vibrate?.(pattern);
const BUZZ = { box: 35, use: 45, spin: 260, lap: [60, 60, 60], fin: [80, 60, 80, 60, 220], pass: [130, 60, 130], out: 420, block: 90, meet: [180, 80, 180], swap: [60, 40, 60, 40, 160] };
const WHITE = 1; // of the confetti: for letters

/** Things only the server decides. */
function serverEvent(e) {
  const mine = e.id === me.id;
  if (e.e === 'goal') {
    const b = race.ball();
    view.confetti(b.x, b.y, 46);
    view.shake = 0.8;
    play('goal');
    buzz(220);
    banner(`${e.own ? 'Öz qapısına!' : 'QOL!'} ${nameOf(e.id)}`, 1900);
    return;
  }
  const c = carOf(e.id);
  if (!c) return;
  if (mine && BUZZ[e.e]) buzz(BUZZ[e.e]);
  switch (e.e) {
    case 'box': if (mine) play('box'); break;
    case 'use':
      if (e.i === ITEM.deadline) {
        play('alarm');
        if (!mine && c) banner(`${nameOf(e.id)}: DEADLINE!`, 1200);
      } else if (near(e.id) && e.i < ITEM.deadline) play({ [ITEM.coffee]: 'boost', [ITEM.band]: 'shoot', [ITEM.spill]: 'splash', [ITEM.shield]: 'block' }[e.i]);
      break;
    case 'meet':
      view.mail(e.by, e.id);
      if (near(e.id) || e.by === me.id) play('meet');
      if (mine) banner(`${nameOf(e.by)} sizi toplantıya çağırdı!`, 2000);
      else if (e.by === me.id) banner(`${nameOf(e.id)} toplantıdadır!`, 1300);
      break;
    case 'swap':
      race.jump([e.id, e.to], e.k);
      for (const p of [c, carOf(e.to)]) view.confetti(p.x, p.y, 18, WHITE);
      if (near(e.id) || near(e.to)) play('swap');
      if (mine) banner(`${nameOf(e.to)} ilə yer dəyişdiniz!`, 1500);
      if (e.to !== me.id) break;
      buzz(BUZZ.swap);
      banner(`Reply all! ${nameOf(e.id)} yerinizi aldı`, 2000);
      break;
    case 'none':
      if (!mine) break;
      play('none');
      banner('Hələ hədəf yoxdur', 900);
      break;
    case 'spin':
      if (near(e.id)) play(e.by === CAT ? 'meow' : 'spin');
      view.burst(c.x, c.y, 10, { size: 0.8 });
      if (mine && e.by === CAT) banner('Miyav!', 900);
      if (mine) view.shake = 1;
      else if (e.by === me.id) banner('Dəydi!', 900);
      break;
    case 'block':
      if (near(e.id)) play('block');
      if (e.by === me.id) banner(`${nameOf(e.id)} qovluqla qorundu!`, 1200);
      break;
    case 'lap': {
      const { laps } = race.world;
      if (!(mine || tv) || e.n >= laps || e.n <= lapShown) break; // on the big screen: whoever is there first
      lapShown = e.n;
      play('lap');
      banner(e.n === laps - 1 ? 'Son dövrə!' : `${nth(e.n + 1)} dövrə`, 1300);
      break;
    }
    case 'fin':
      if (mine) {
        banner('FİNİŞ!', 2400);
        play('win');
      } else if (tv && race.ranking()[0] === c) {
        banner(`${nameOf(e.id)} birincidir!`, 2800);
        view.confetti(c.x, c.y, 60);
        play('win');
      }
      break;
    case 'pass':
      play('pass');
      if (mine) banner('Bomba sizdədir, ötürün!', 1400);
      break;
    case 'out':
      if (e.why === 'bomb') {
        play('boom');
        view.shake = 1;
        view.burst(c.x, c.y, 34, { speed: 330, kind: 'fire', size: 2, life: 0.9 });
      } else play('fall');
      banner(mine ? 'Çıxdınız!' : `${nameOf(e.id)} çıxdı`, 1600);
      break;
    default:
  }
}

/** The paw comes down, or the phone shakes. */
function tableMoves(e, session) {
  const paw = e.e === 'paw';
  if (paw) view.burst(e.x, e.y, 16, { speed: 240 });
  if (session !== race || !(view.whole || close(e))) return;
  if (remote()) return void buzz(paw ? 70 : [25, 35, 25]);
  play(e.e);
  if (paw) view.shake = Math.max(view.shake, 0.6);
}

/** Things our own simulation already knows, so they sound without delay. */
function localEvent(e, session) {
  if (e.e === 'paw' || e.e === 'wave') return tableMoves(e, session);
  const c = session.world.cars.find((o) => o.id === e.id);
  if (e.e === 'hit' || e.e === 'bump') view.burst(c.x, c.y, 4, { size: 0.5, life: 0.25 });
  if (e.e === 'fall') view.burst(c.x, c.y, 6, {});
  if (e.e === 'kick') return void (session === race && play('kick', e.p));
  if (session !== race || (e.id !== me.id && e.id2 !== me.id)) return;
  if (e.e === 'hit' || e.e === 'bump') {
    buzz(20 + e.p * 70);
    play(e.e, e.p);
    view.shake = Math.max(view.shake, e.p * 0.7);
  } else play({ pad: 'boost', turbo: 'boost', land: 'land', fall: 'fall' }[e.e]);
}

function countdown() {
  const t = race.world.time;
  const n = Math.ceil(-t);
  if (n === counted) return;
  if (n > 0 && n <= 3) {
    banner(String(n), 800);
    buzz(40);
    play('count');
  } else if (n <= 0 && counted > 0 && counted < 99) {
    banner('GETDİK!', 900);
    buzz(200);
    play('go');
  }
  counted = Math.max(0, n);
}

/** Football: the whistle after the pause, and the last minute of a draw. */
function matchMoments() {
  const { ball, time } = race.world;
  if (!ball) return;
  if (rested > 0 && !ball.rest) play('whistle');
  rested = ball.rest;
  if (golden || time < MATCH || ball.score[0] !== ball.score[1]) return;
  golden = true;
  play('alarm');
  banner('Qızıl qol! Vuran udur', 2200);
}

let fuseTick = 0;
function raceSounds() {
  const c = race.me;
  if (race.driving && !remote()) {
    const slide = c.z < 2 ? Math.min(1, Math.max(0, Math.abs(-c.vx * Math.sin(c.a) + c.vy * Math.cos(c.a)) - 110) / 200) : 0;
    engineSound({ speed: Math.min(1.4, Math.hypot(c.vx, c.vy) / 520), gas: c.keys & GAS ? 1 : 0, slide });
  } else engineSound(null);
  const { bomb } = race.world;
  const sec = Math.ceil(bomb.fuse * (bomb.fuse < 5 ? 3 : 1));
  if (bomb.id && sec !== fuseTick) play('tick');
  fuseTick = sec;
}

/* ---------- frame loop ---------- */

const pace = { ms: 16, bad: 0 };

/**
 * Slow computer: drop to the light picture by itself, without asking. The lobby costs as much as a race, so it often
 * happens there. The front page does not count, its spinning car costs more.
 */
function watchPace(raw) {
  if (document.body.dataset.screen === 'home' || document.hidden || raw > 0.4 || view.painting) return;
  pace.ms += (raw * 1000 - pace.ms) * 0.04;
  pace.bad = pace.ms > 24 ? pace.bad + raw : 0;
  if (quality === 'auto' && view.quality === 'high' && pace.bad > 1.5) {
    save('slow', Date.now()); // start light for a day, then give the full picture another chance
    applyQuality();
  }
}

let last = performance.now();
let frames = 0;
document.addEventListener('visibilitychange', () => {
  last = performance.now(); // time spent in another tab is not a frozen frame
  meter?.pause();
  applySound();
});
let garageAngle = 0.5;

function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000;
  last = now;
  if (boss.open) return;
  const dt = Math.min(0.1, raw);
  frames++;
  watchPace(raw);
  if (race?.world.time > 0) {
    meter.onFrame(raw * 1000, race.world.time);
    meter.ping = Math.max(meter.ping, net.ping);
  }
  const session = race ?? demo;
  if (session) {
    session.frame(Math.min(0.25, raw));
    for (const e of session.takeEvents()) localEvent(e, session);
    const { world } = session;
    const target = tv && race && !view.whole ? director.target(race, now / 1000) : session.target();
    if (tv && director.cut) view.cam.set = false;
    if (!race || !remote()) view.draw(session.poses(), { boxes: world.items ? world.boxes : [], ents: world.ents, ghosts: race ? race.shadows() : [], ball: session.ball(), alive: session.alive(), time: now / 1000, early: world.time < 0 }, target, dt);
  }
  if (race) {
    countdown();
    matchMoments();
    raceSounds();
    if (frames % 6 === 0) updateHud(race, remote());
    if (frames % 4 === 0) drawMap(race);
  } else if (document.body.dataset.screen === 'home' && frames % 2 === 0) {
    garageAngle += dt * 1.1;
    drawGarage(me.car, me.color, garageAngle, !!me.name && me.name === crown);
  }
  if (room?.cup && !race && frames % 10 === 0) showPause(room, me.id, (now - room.at) / 1000);
  if (frames % 60 === 0) $('net').textContent = race ? `${Math.round(1000 / pace.ms)} fps, ${net.ping} ms` : '';
}

/* ---------- controls ---------- */

function changeProfile(next) {
  Object.assign(me, next);
  for (const k of ['name', 'car', 'color']) save(k, me[k]);
  markColor(me.color);
  net.send({ t: 'profile', ...profile() });
}

/** False if the name was refused. */
function saveName() {
  const name = cleanName($('name').value);
  if (!name && $('name').value.trim()) {
    toast('Bu ad olmaz, başqa ad yazın.');
    $('name').focus();
    return false;
  }
  changeProfile({ name });
  return true;
}

function say(i) {
  wakeAudio();
  net.send({ t: 'say', i });
}

/** The boss is coming: a spreadsheet covers everything and a bot drives, until the key is pressed again. */
function hideGame(on = !boss.open) {
  if (tv || on === boss.open) return;
  if (on) document.activeElement?.blur(); // or typing on the sheet would press a button of the game or change a name
  boss.show(on);
  showFull(on ? null : full);
  releaseAll();
  meter?.pause();
  if (race) race.asleep = true; // when the player is back the server sends the race again
  net.send({ t: 'away', on });
  applySound();
}

/** The host draws a track: the last drawing is a good place to begin. */
function draw() {
  const { own, track } = room.opts;
  editor.open(own ?? load('own', null), track, { car: me.car, color: COLORS[me.color] });
}

function applyQuality() {
  const slow = Date.now() - load('slow', 0) < 24 * 3600_000;
  view.setQuality(quality === 'low' || (quality === 'auto' && slow) ? 'low' : 'high');
  Object.assign(pace, { ms: 16, bad: 0 });
  const names = { auto: view.quality === 'low' ? 'Avto (yüngül)' : 'Avto', high: 'Yüksək', low: 'Yüngül' };
  $('quality').textContent = `Qrafika: ${names[quality]}`;
}

function applySound() {
  setVolume(sound && !document.hidden && !boss.open ? 0.5 : 0);
  $('sound').innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/>${sound ? '<path d="M17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11"/>' : '<path d="M17 9l5 6M22 9l-5 6"/>'}</svg>`;
  $('sound').setAttribute('aria-pressed', sound);
}

const toggleSound = () => {
  sound = !sound;
  save('sound', sound);
  wakeAudio();
  applySound();
};
function toggleHelp() {
  const box = $('helpBox');
  if (box.open) return box.close();
  box.showModal();
  box.scrollTop = 0; // the button at the end has the focus, but reading begins at the top
}

function enter(message) {
  if (invited) return join(invited);
  if (!saveName()) return;
  wakeAudio();
  net.send(message);
}

$('playForm').onsubmit = (e) => {
  e.preventDefault();
  enter({ t: 'quick' });
};
$('newRoom').onclick = () => {
  forgetInvite();
  enter({ t: 'create' });
};
$('bigScreen').onclick = () => watch();
$('steering').onclick = async (e) => {
  const { value } = e.target.closest('button') ?? {};
  if (!value) return;
  if (value === 'auto') {
    me.auto = !me.auto;
    save('auto', me.auto);
    return arrange();
  }
  if (value === 'tilt' && !(await askTilt())) return toast('Telefon hərəkət sensoruna icazə vermədi. Brauzerin ayarlarından icazə verin və ya başqa üsul seçin.');
  me.way = value;
  save('way', value);
  arrange();
};
$('pad').onclick = () => {
  me.pad = !me.pad;
  net.send({ t: 'profile', ...profile() });
  setAddress();
  arrange();
};
$('full').hidden = !document.fullscreenEnabled;
$('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
$('codeForm').onsubmit = (e) => {
  e.preventDefault();
  const code = $('code').value.trim();
  if (code) join(code);
};
const daily = () => {
  if ($('name').value.trim()) {
    forgetInvite();
    return enter({ t: 'daily' });
  }
  toast('Cədvəl adla gedir: əvvəlcə adınızı yazın.');
  $('name').focus();
};
$('daily').onclick = daily;
$('restart').onclick = () => net.send({ t: 'daily' });
$('carPrev').onclick = () => changeProfile({ car: (me.car + CARS.length - 1) % CARS.length });
$('carNext').onclick = () => changeProfile({ car: (me.car + 1) % CARS.length });
const quit = () => {
  net.leave();
  leaveRoom();
};
$('leave').onclick = $('quit').onclick = quit;
$('start').onclick = () => {
  wakeAudio();
  net.send({ t: 'start' });
};
$('copy').onclick = async () => {
  $('link').select();
  try {
    await navigator.clipboard.writeText($('link').value);
  } catch {
    document.execCommand('copy'); // plain http on the local network has no clipboard API
  }
  toast('Link kopyalandı.');
};
$('again').onclick = () => {
  if (room?.cup) return net.send({ t: 'start' });
  cover(false);
  if (!room) daily(); // after the race of the day there is no room to go back to
};
$('enough').onclick = () => {
  if (!room?.cup) cover(false);
  else if (room.host === me.id) net.send({ t: 'stop' });
  else quit();
};
$('help').onclick = toggleHelp;
$('noSeat').onclose = () => full && !boss.open && showFull(full); // Escape does not make a seat
$('retry').onclick = () => location.reload();
$('boss').onclick = () => hideGame();
$('sound').onclick = toggleSound;
$('quality').onclick = () => {
  quality = { auto: 'high', high: 'low', low: 'auto' }[quality];
  save('quality', quality);
  save('slow', 0); // whoever comes back to automatic wants it to try again
  applyQuality();
};

initInput({
  isActive: () => !!race && !$('helpBox').open,
  onKey(code) {
    if (code === 'KeyM') toggleSound();
    else if (code === 'KeyH') toggleHelp();
    else if (code === 'KeyY' && room?.solo) net.send({ t: 'daily' });
    else if (/^Digit[1-8]$/.test(code) && room) say(Number(code[5]) - 1);
    else if (race && !race.driving && (code === 'ArrowLeft' || code === 'ArrowRight')) race.watch(code === 'ArrowLeft' ? -1 : 1);
    else return false;
    return true;
  },
});

// before everything else, and also while somebody is typing: there is no time to look where the focus is
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !e.repeat && !document.querySelector('dialog[open]')) hideGame();
  else if (!boss.open) return;
  else boss.key(e);
  e.stopImmediatePropagation(); // the game does not hear the keys that are meant for the sheet
}, true);

for (const type of ['keydown', 'pointerdown']) addEventListener(type, wakeAudio);

// a friend's link pasted into this tab changes only the part after #
addEventListener('hashchange', () => {
  const code = location.hash.slice(1).toUpperCase();
  if (!code || code === room?.code) return;
  invited = code; // without a connection it has to wait for the next welcome
  if (tv) net.send({ t: 'watch', code });
  else join(code);
});

// nobody wants to see a mouse pointer and buttons on a television
let idle = 0;
function stir() {
  document.body.classList.remove('idle');
  clearTimeout(idle);
  idle = setTimeout(() => document.body.classList.add('idle'), 2500);
}
addEventListener('pointermove', stir);
stir();

let resizeTimer = 0;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => view.fit(), 200);
});

buildColors((color) => changeProfile({ color }));
buildLobby({ onOpt: (o) => net.send({ t: 'opts', ...o }), onSay: say, onTeam: (i) => net.send({ t: 'team', i }), onDraw: draw });
buildHelp();
buildTabs();
$('name').value = me.name;
markColor(me.color);
applyQuality();
applySound();
backdrop(HOME);
arrange();
requestAnimationFrame(frame);
