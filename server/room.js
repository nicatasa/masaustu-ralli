/** One room: lobby, the running race and the points table. */
import { BOT_NAMES, BOT_PACE, botDrive, makeBrain } from '../shared/bots.js';
import { CARS, COLORS, FILL, LAPS, LEVELS, MAX_PLAYERS, MODES, PHRASES, POINTS, TEAMS, carsLeft, cleanName, teamPoints } from '../shared/catalog.js';
import { problem } from '../shared/drawing.js';
import { DT, USE, addCar, createWorld, packWorld, standings, stepWorld } from '../shared/sim.js';
import { TRACK_LIST, trackInfo } from '../shared/tracks.js';
import { Tally } from './awards.js';
import { Cup, shuffle } from './cup.js';
import { Stalls } from './stalls.js';

const MAX_LAG = 0.25; // seconds of simulation we are willing to catch up after a stall
const BUFFER = 2; // inputs held back so that small delays go unnoticed
const QUEUE_DEEP = 4; // longer than this for DEEP_TICKS: the driver is too far behind, skip one
const DEEP_TICKS = 20;
const QUEUE_HARD = 60;
const LATE_RESYNC = 20; // this many late inputs in a row: the line got slower for good
const LINGER = 2.5;
const SILENT_TICKS = 30; // half a second without input (hidden tab): let go of the pedals
const LOCAL_EVENTS = new Set(['hit', 'bump', 'pad', 'land', 'turbo', 'fall', 'kick', 'paw', 'wave']); // browsers predict these themselves

const ON_A_CALL = PHRASES.indexOf('Call-dayam'); // what the others read when somebody hides the game
const MATCH_POINTS = { won: 8, draw: 5, lost: 3 }; // and one for every goal

export class Room {
  /** office: what is kept between races, { records, daily, week }. */
  constructor(code, office) {
    this.code = code;
    this.office = office;
    this.players = new Map();
    this.screens = new Set(); // big screens: they see everything and drive nothing
    this.barred = new Set(); // ids, devices and addresses that the owner of the server has put out
    this.host = 0;
    this.opts = { track: 'desk', own: null, mode: 'race', laps: 3, fill: 6, level: 'normal', items: true, teams: false, alive: true, hidden: false, names: ['', ''] };
    this.circuit = 'desk'; // to come back to after an arena
    this.world = null;
    this.cup = null; // from its first race to its last
    this.roster = [];
    this.bots = 0; // so far, for their ids
    this.sums = [0, 0]; // points of both teams from all races
    this.brains = new Map();
    this.stalls = null; // of the current race
    this.tally = null; // what happened in it
    this.left = 0;
    this.ending = 0;
  }

  get racing() {
    return !!this.world;
  }

  /** Racing or between two races of a cup: the options are fixed and the clock has to run. */
  get busy() {
    return this.racing || !!this.cup;
  }

  /** Has the race ended for at least one person? Then it counts, even if everybody leaves before the results. */
  get decided() {
    const { world } = this;
    return !!world && (world.over || world.cars.some((c) => (c.fin || c.out) && !this.roster.find((r) => r.id === c.id).bot));
  }

  get full() {
    return this.players.size >= MAX_PLAYERS;
  }

  online() {
    return [...this.players.values()].filter((p) => p.ws);
  }

  /** Everybody who sees the race. */
  audience() {
    return [...this.online(), ...[...this.screens].filter((p) => p.ws)];
  }

  get empty() {
    return !this.players.size && !this.screens.size;
  }

  /** Two teams against each other. */
  get teamed() {
    return !!MODES.find((m) => m.id === this.opts.mode).teams || this.opts.teams;
  }

  teams() {
    return this.teamed ? TEAMS.map((t, i) => ({ name: this.opts.names[i] || t.name, score: this.sums[i] })) : null;
  }

  /** Does somebody else in the room already drive this colour? */
  taken(color, player) {
    return [...this.players.values()].some((p) => p !== player && p.color === color);
  }

  add(player) {
    const free = COLORS.findIndex((_, i) => !this.taken(i));
    const inTeam = (t) => [...this.players.values()].filter((p) => p.team === t).length;
    Object.assign(player, { room: this, score: 0, team: inTeam(1) > inTeam(2) ? 2 : 1 });
    this.takeSeat(player);
    if (this.taken(player.color) && free >= 0) player.color = free;
    this.players.set(player.id, player);
    this.fixHost();
    this.sync();
    if (this.racing) this.sendRace(player);
  }

  show(player) {
    Object.assign(player, { room: this, screen: true, ack: 0 });
    this.screens.add(player);
    this.sync();
    if (this.racing) this.sendRace(player);
  }

  remove(player) {
    this.players.delete(player.id);
    this.screens.delete(player);
    Object.assign(player, { room: null, screen: false });
    this.takeOver(player.id);
    if (!this.players.size) { // only a television may still be here: the next ones begin anew
      if (this.decided) this.finish();
      this.world = this.cup = null;
      this.sums = [0, 0];
    }
    this.fixHost();
    this.sync();
  }

  /** The connection dropped: a bot drives until the player is back. */
  detach(player) {
    this.takeOver(player.id);
    this.fixHost();
    this.sync();
  }

  resume(player) {
    this.takeSeat(player);
    this.fixHost();
    this.sync();
    if (this.racing) this.sendRace(player);
  }

  /** The boss is coming: a bot drives while a spreadsheet covers the game. Afterwards the browser begins anew. */
  hide(player, away) {
    if (away && player.away) return;
    player.away = away;
    this.takeSeat(player);
    this.sync();
    if (away) this.cast({ t: 'say', id: player.id, i: ON_A_CALL });
    else if (this.racing) this.sendRace(player);
  }

  /** Fresh input state; if a bot was minding this player's car, give it back. */
  takeSeat(player) {
    Object.assign(player, { queue: [], ack: 0, last: [0, 0], synced: false, silent: 0, late: 0, deep: 0, tapped: 0 });
    const car = !player.screen && this.world?.cars.find((c) => c.id === player.id);
    if (!car) return;
    if (player.away) return void this.takeOver(car.id);
    car.bot = false;
    this.brains.delete(car.id);
  }

  takeOver(id) {
    const car = this.world?.cars.find((c) => c.id === id);
    if (!car) return;
    car.bot = true;
    this.brains.set(id, makeBrain());
  }

  /** Whoever came first leads the room. While their line is down the next one does. */
  fixHost() {
    this.host = this.online()[0]?.id ?? 0;
  }

  setOpts(next) {
    const o = { ...this.opts };
    if (next.own && !problem(next.own)) Object.assign(o, { own: { p: next.own.p, th: next.own.th }, track: 'own' });
    else if (TRACK_LIST.some((t) => t.id === next.track) || (next.track === 'own' && o.own)) o.track = next.track;
    if (MODES.some((m) => m.id === next.mode)) o.mode = next.mode;
    if (LAPS.includes(next.laps)) o.laps = next.laps;
    if (FILL.includes(next.fill)) o.fill = next.fill;
    if (LEVELS.some((l) => l.id === next.level)) o.level = next.level;
    for (const k of ['items', 'teams', 'alive', 'hidden']) if (typeof next[k] === 'boolean') o[k] = next[k];
    if (Array.isArray(next.names) && next.names.length === 2) o.names = next.names.map(cleanName);
    // an arena belongs to one mode: the track follows the mode, or the mode the track
    const { arena } = trackInfo(o.track);
    const home = TRACK_LIST.find((t) => t.arena === o.mode);
    if (arena ? arena !== o.mode : home) {
      if ((next.track || next.own) && !next.mode) o.mode = arena ?? 'race';
      else o.track = home?.id ?? this.circuit;
    }
    if (!trackInfo(o.track).arena) this.circuit = o.track;
    this.opts = o;
    this.sync();
  }

  /* ---------- race ---------- */

  start() {
    if (this.racing) return 'Yarış artıq gedir.';
    if (this.cup) {
      // the leader starts from the back
      const place = (r) => this.cup.table.findIndex((o) => o.id === r.id) + 1 || Infinity;
      this.begin(this.crew(this.roster.filter((r) => r.bot)).sort((a, b) => place(b) - place(a) || 0));
      return null;
    }
    const crew = this.crew();
    if (this.teamed && [1, 2].some((t) => !crew.some((c) => c.team === t))) return 'Hər komandada ən azı bir maşın olmalıdır. Bot əlavə edin və ya kimsə o biri komandaya keçsin.';
    if (this.opts.mode !== 'race' && crew.length < 2) return 'Bu rejim üçün ən azı iki maşın lazımdır. Bot əlavə edin.';
    if (this.opts.mode === 'cup') this.cup = new Cup(this.opts.track);
    this.begin(this.grid(crew));
    return null;
  }

  /** The order at the start is drawn by lot, teams take turns. */
  grid(crew) {
    const lot = shuffle(crew);
    if (!this.teamed) return lot;
    const [more, less] = shuffle([1, 2]).map((t) => lot.filter((c) => c.team === t)).sort((a, b) => b.length - a.length);
    return more.flatMap((c, i) => (less[i] ? [c, less[i]] : [c]));
  }

  /** Everybody who is here, then the bots of the last race of a cup, then new bots for the empty places. */
  crew(bots = []) {
    const { fill } = this.opts;
    // the next race of a cup begins by itself: it does not forget those whose line has just dropped
    const crew = (this.cup ? [...this.players.values()] : this.online()).map(({ id, name, car, color, team }) => ({ id, name, car, color, bot: false, team: this.teamed ? team : 0 }));
    const people = crew.length;
    const inTeam = (t) => crew.filter((c) => c.team === t).length;
    // bots even out the teams, but do not change sides without need
    const side = (t = 1) => (this.teamed ? (inTeam(t) > inTeam(3 - t) ? 3 - t : t) : 0);
    for (const b of bots.slice(0, MAX_PLAYERS - people)) crew.push({ ...b, team: side(b.team) });
    const names = shuffle(BOT_NAMES.filter((n) => !bots.some((b) => b.name === n)));
    const want = this.teamed && fill ? Math.max(inTeam(1), inTeam(2), fill / 2) * 2 : fill;
    for (let i = 0; crew.length < Math.min(MAX_PLAYERS, want); i++) crew.push({ id: --this.bots, name: names[i % names.length], car: randomCar(), color: -1, bot: true, team: side() });
    if (this.teamed) for (const c of crew) c.color = TEAMS[c.team - 1].color;
    else {
      const used = new Set(crew.slice(0, people).map((c) => c.color));
      for (const b of crew.slice(people)) {
        const free = COLORS.findIndex((_, i) => !used.has(i));
        if (b.color < 0 || used.has(b.color)) b.color = free < 0 ? crew.indexOf(b) % COLORS.length : free;
        used.add(b.color);
      }
    }
    return crew;
  }

  /** The cars in the order of the start grid. */
  begin(roster) {
    const { track, own, mode, laps, items, alive, level } = this.opts;
    const { crown } = this.office.week;
    this.roster = roster.map((r) => ({ ...r, crown: !r.bot && r.name === crown }));
    this.world = createWorld({ trackId: this.cup?.next ?? track, own, mode: this.cup ? 'race' : mode, laps, items, alive });
    this.stalls = new Stalls();
    this.brains.clear();
    const [lo, hi] = BOT_PACE[level];
    this.roster.forEach((r, i) => {
      const car = addCar(this.world, r.id, i, this.roster.length, r.bot ? lo + Math.random() * (hi - lo) : 1, r.team);
      car.bot = r.bot;
      if (r.bot) this.brains.set(r.id, makeBrain());
    });
    this.tally = new Tally(this.world);
    for (const p of this.players.values()) p.ws ? this.takeSeat(p) : this.takeOver(p.id);
    this.left = 0;
    this.ending = 0;
    this.sync();
    for (const p of this.audience()) this.sendRace(p);
  }

  raceMsg() {
    const { track, mode, laps, items } = this.world;
    return { t: 'race', track: track.id, own: track.own, mode, laps, items, roster: this.roster, snap: packWorld(this.world), cup: this.cup && { n: this.cup.done + 1, of: this.cup.tracks.length } };
  }

  sendRace(player) {
    player.send(this.raceMsg());
  }

  input(player, seq, steer, keys) {
    if (!this.racing || player.screen) return;
    const p = player;
    if (p.synced && seq <= p.ack) {
      // its tick is already played with a guess; replaying it would move the car twice
      p.last = [steer / 100, keys];
      p.tapped |= keys & USE;
      if (++p.late > LATE_RESYNC) this.unsync(p);
      return;
    }
    p.late = 0;
    if (!p.synced && !p.queue.length) p.ack = seq - 1;
    p.queue.push([seq, steer / 100, keys]);
    if (p.queue.length > QUEUE_HARD) p.ack = p.queue.shift()[0];
  }

  unsync(p) {
    Object.assign(p, { synced: false, late: 0, deep: 0, queue: [] });
  }

  /**
   * Exactly one numbered input is used up per tick. When it has not arrived yet the last one is repeated and
   * the number still counts as played, so the browser knows how many of its inputs are left to replay.
   */
  nextInput(p) {
    const { queue } = p;
    if (!p.synced) {
      if (queue.length < BUFFER) return;
      p.synced = true;
      p.silent = 0;
      for (const [seq, , keys] of queue.splice(0, queue.length - BUFFER)) {
        p.ack = seq;
        p.tapped |= keys & USE;
      }
    }
    p.deep = queue.length > QUEUE_DEEP ? p.deep + 1 : 0;
    if (p.deep > DEEP_TICKS) {
      p.deep = 0;
      p.tapped |= queue.shift()[2] & USE;
    }
    const next = queue.shift();
    if (next) {
      p.ack = next[0];
      p.last = [next[1], next[2]];
      p.silent = 0;
      return;
    }
    p.ack++;
    if (++p.silent > SILENT_TICKS) {
      p.last = [0, 0];
      this.unsync(p);
    }
  }

  feed(car) {
    const p = this.players.get(car.id);
    if (car.bot || car.fin || !p?.ws) {
      if (!car.fin && this.world.time > 0) car.led = (car.led ?? 0) + DT; // seconds with a bot at the wheel: no personal record any more
      if (p?.queue.length) p.ack = p.queue.at(-1)[0];
      if (p) this.unsync(p);
      if (!this.brains.has(car.id)) this.brains.set(car.id, makeBrain());
      botDrive(this.world, car, this.brains.get(car.id), DT);
      return;
    }
    this.nextInput(p);
    car.steer = p.last[0];
    car.keys = p.last[1] | p.tapped;
    p.tapped = 0;
  }

  /** Between two races of a cup. While nobody is there the cup waits. */
  rest(seconds) {
    if (!this.cup || !this.online().length) return;
    this.cup.wait -= seconds;
    if (this.cup.wait <= 0) this.start();
  }

  /** The host has had enough of the cup. */
  stop() {
    if (this.racing || !this.cup) return;
    this.cup = null;
    this.sync();
  }

  advance(seconds) {
    if (!this.world) return void this.rest(seconds);
    this.left = Math.min(MAX_LAG, this.left + seconds);
    while (this.left >= DT && this.world) {
      this.left -= DT;
      this.tick();
    }
  }

  tick() {
    const { world } = this;
    for (const car of world.cars) if (!car.out) this.feed(car);
    stepWorld(world);
    this.tally.see();
    const events = world.events.filter((e) => !LOCAL_EVENTS.has(e.e));
    world.events.length = 0;
    if (events.length) this.cast({ t: 'ev', l: events });
    if (world.tick % 2 === 0) this.castSnap();
    if (!world.over) return;
    this.ending += DT;
    if (this.ending >= LINGER) this.finish();
  }

  castSnap() {
    const rest = JSON.stringify(packWorld(this.world)).slice(1);
    for (const p of this.audience()) p.sendRaw(`{"t":"s","a":${p.ack},${rest}`, true);
  }

  /** Points for the room's table. */
  worth(c, place) {
    const { ball } = this.world;
    if (!ball) return POINTS[place] ?? 0;
    const lead = (ball.score[0] - ball.score[1]) * (c.team === 1 ? 1 : -1);
    return MATCH_POINTS[lead > 0 ? 'won' : lead < 0 ? 'lost' : 'draw'] + c.goals;
  }

  finish() {
    const { world } = this;
    const { records, week } = this.office;
    const earned = []; // who has earned something for the week: alone against bots nobody does, and a bot at the wheel does not either
    let drivers = 0; // people who really took part
    const rows = standings(world).map((c, i) => {
      const r = this.roster.find((x) => x.id === c.id);
      const player = this.players.get(c.id);
      const pts = this.worth(c, i);
      if (player) player.score += pts;
      const clean = !r.bot && !c.led && c.best > 0 && !world.track.own;
      const led = (c.led ?? 0) / (c.fin || c.out || world.time); // part of the race
      const row = { id: c.id, name: r.name, car: r.car, color: r.color, bot: r.bot, time: c.fin, out: c.out, best: c.best, pts, record: clean ? Infinity : 0, team: r.team, goals: c.goals, week: null, mostlyBot: led >= 0.5 };
      if (!r.bot && led < 0.9) drivers++;
      if (!r.bot && !row.mostlyBot) earned.push(row);
      return row;
    });
    if (drivers > 1) {
      for (const r of earned) week.add(r.name, r.pts);
      for (const r of earned) r.week = week.of(r.name);
    }
    // the fastest lap first: only one of them can be the new record
    for (const r of rows.filter((x) => x.record).sort((x, y) => x.best - y.best)) r.record = records.add(world.track.id, r.name, r.best);
    const sums = this.teamed ? teamPoints(rows) : null;
    sums?.forEach((n, i) => (this.sums[i] += n));
    this.cup?.add(rows, sums);
    const cup = this.cup?.state();
    if (!cup?.next) this.cup = null;
    this.world = null;
    this.brains.clear();
    this.cast({ t: 'results', cup, mode: world.mode, track: world.track.id, rows, awards: this.tally.awards(), teams: this.teams(), score: world.ball?.score ?? (sums && world.mode === 'bomb' ? carsLeft(world.cars) : sums) });
    this.sync();
  }

  /* ---------- messages ---------- */

  cast(msg) {
    const text = JSON.stringify(msg);
    for (const p of this.audience()) p.sendRaw(text);
  }

  sync() {
    const { crown } = this.office.week;
    this.cast({
      t: 'room', code: this.code, solo: this.solo, host: this.host, opts: this.opts, teams: this.teams(), racing: this.racing, cup: this.cup && !this.racing ? this.cup.state() : null,
      screens: this.audience().length - this.online().length,
      players: [...this.players.values()].map(({ id, name, car, color, score, team, pad, away, ws }) => ({ id, name, car, color, score, team, pad, away: !!away, on: !!ws, crown: name === crown })),
    });
  }

  summary() {
    return { code: this.code, host: this.players.get(this.host)?.name ?? '', count: this.online().length, max: MAX_PLAYERS, screens: this.audience().length - this.online().length, racing: this.racing, track: this.opts.track, mode: this.opts.mode };
  }
}

export const randomCar = () => Math.floor(Math.random() * CARS.length);
