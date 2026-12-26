/** Connections, rooms and the clock that drives every running race. */
import { randomInt, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { WebSocketServer } from 'ws';
import { CARS, COLORS, MAX_PLAYERS, PHRASES, cleanName, nth } from '../shared/catalog.js';
import { DEVICE, Guard } from './guard.js';
import { Room, randomCar } from './room.js';
import { Solo } from './solo.js';
import { LATE_MS } from './stalls.js';

const LETTERS = 'ABCDEFHKLMNPRSTUXYZ';
const MAX_SCREENS = 8; // per room
const COMEBACK_MS = 25_000;
const MSG_PER_SECOND = 200;
const DRAW_MS = 500; // between two drawings of one player: a road is work for the server
const GRACE_MS = 6; // after a stall: read the waiting inputs first, then catch up
const MAX_BACKLOG = 64 * 1024;
const DEAD_BACKLOG = 1024 * 1024; // the other side stopped reading
const MAX_MISSES = 30; // wrong room codes from one address between two pulses: a hidden room must not be found by trying

const MAX_QUEUE = 200; // people who wait for a seat
const SPARE = 20; // sockets that may stay a second longer, to hear why they cannot come in
const FEW = 0.2; // so little of all seats is worth a warning

const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);

export class Hub {
  /** guard: what the owner has decided. */
  constructor(office, urls = [], guard = new Guard()) {
    this.office = office;
    this.guard = guard;
    this.day = office.daily.today().day;
    this.urls = urls;
    this.rooms = new Map();
    this.players = new Map(); // by token
    this.misses = new Map(); // wrong codes by address
    this.nextId = 1;
    this.queue = []; // sockets, whoever came first is the first
    this.told = 0; // people here, as the front pages know it
    this.clock = null;
  }

  attach(server) {
    this.wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024, verifyClient: ({ origin, req }) => sameHost(origin, req.headers.host) });
    this.wss.on('error', () => {}); // reported by the http server
    this.wss.on('connection', (ws, req) => {
      ws.on('error', () => ws.terminate()); // first: an unhandled socket error would stop the process
      ws.address = addressOf(req);
      const [near, most] = [this.fromAddress(ws.address), this.guard.limit('perAddress')];
      if (this.wss.clients.size > this.guard.limit('clients') + MAX_QUEUE + SPARE || near > most + SPARE) return ws.terminate();
      if (this.guard.shuts(ws.address)) return turnAway(ws);
      if (near > most) return noSeat(ws, 'address');
      ws.alive = true;
      ws.on('pong', () => (ws.alive = true));
      this.welcome(ws);
    });
    this.pulse = setInterval(() => {
      this.misses.clear();
      for (const ws of this.wss.clients) {
        if (!ws.alive) ws.terminate();
        ws.alive = false;
        ws.ping();
      }
      const { day } = this.office.daily.today();
      if (day !== this.day) this.tell(this.news()); // a page left open overnight
      this.day = day;
      this.wake();
      this.admit();
      if (this.told !== this.players.size) this.announce();
    }, 15_000);
    this.pulse.unref();
  }

  close() {
    clearInterval(this.pulse);
    clearTimeout(this.clock);
    for (const p of this.players.values()) clearTimeout(p.bye);
    for (const ws of this.wss?.clients ?? []) ws.terminate();
    this.wss?.close();
  }

  /** Puts out everybody who is here although the guard does not let them in any more. */
  enforce() {
    for (const p of [...this.players.values()].filter((o) => this.guard.shuts(o.address, o.device))) {
      const { ws } = p;
      this.remove(p);
      if (ws) turnAway(ws);
    }
    for (const ws of this.wss?.clients ?? []) if (ws.readyState === 1 && this.guard.shuts(ws.address, ws.device)) turnAway(ws);
    this.admit();
    this.announce();
  }

  /** The only way out of players: the seat is free at once, and the owner can still ban whoever had it. */
  remove(player) {
    clearTimeout(player.bye);
    player.ws = null;
    this.leave(player);
    this.players.delete(player.token);
    this.guard.goodbye(player);
  }

  /** Out of the room, this browser or everybody from this address. A new browser is a new person, so a hidden room also gets a new code. */
  kick(player, network = false) {
    const { room } = player;
    room.barred.add(player.id).add(player.device);
    if (network) room.barred.add(player.address);
    const out = this.members(room).filter((p) => p === player || isBarred(room, p)); // also a second tab
    for (const p of out) this.putOut(p, 'Sizi bu otaqdan çıxarıblar.');
    if (!room.opts.hidden || room.empty) return;
    this.recode(room);
    room.sync();
  }

  members(room) {
    return [...room.players.values(), ...room.screens];
  }

  /** The owner does not like the name: this person gets another one and cannot take it back. */
  unname(player) {
    player.refused = player.name;
    player.name = `Qonaq ${player.id}`;
    const row = player.room?.roster.find((r) => r.id === player.id);
    if (row) row.name = player.name; // the tables get the new one
    player.room?.sync();
    player.send({ t: 'notice', m: 'Adınız dəyişdirildi. Başqa ad seçin.' });
    this.announce();
  }

  /** No new races, for example before an update. What has begun goes on. */
  paused(player) {
    if (!this.guard.data.paused) return false;
    player.send({ t: 'err', m: 'Yeni yarışlar müvəqqəti dayandırılıb. Bir azdan yenidən yoxlayın.' });
    return true;
  }

  closeRoom(room) {
    for (const p of this.members(room)) this.putOut(p, 'Bu otaq bağlandı.');
  }

  putOut(player, why) {
    this.leave(player);
    player.send({ t: 'out', m: why });
    player.send(this.news());
    this.announce();
  }

  fromAddress(address) {
    const open = [...this.wss.clients].filter((c) => c.address === address).length;
    const kept = [...this.players.values()].filter((p) => !p.ws && p.address === address).length;
    return open + kept;
  }

  /** A seat for whoever comes, or a place in the queue. Somebody whose seat is still kept goes past it. */
  knock(ws, msg) {
    ws.device = typeof msg.device === 'string' && DEVICE.test(msg.device) ? msg.device : null;
    if (this.guard.shuts(null, ws.device)) return turnAway(ws);
    if (this.players.has(msg.token) || (!this.queue.length && this.players.size < this.guard.limit('clients'))) return void (ws.player = this.hello(ws, msg));
    if (this.queue.length >= MAX_QUEUE) return noSeat(ws, 'queue');
    ws.hello = msg;
    this.queue.push(ws);
    this.call();
  }

  /** Lets in as many from the queue as there are seats. */
  admit() {
    if (!this.queue.length) return;
    while (this.queue.length && this.players.size < this.guard.limit('clients')) {
      const ws = this.queue.shift();
      if (ws.readyState === 1) ws.player = this.hello(ws, ws.hello);
    }
    this.call();
  }

  /** Tells those who wait which place they have now. */
  call() {
    this.queue = this.queue.filter((ws) => ws.readyState === 1);
    this.queue.forEach((ws, i) => {
      if (ws.place === i + 1) return;
      ws.place = i + 1;
      ws.send(JSON.stringify({ t: 'full', n: ws.place }));
    });
  }

  /** While others wait, a front page where nobody does anything gives its seat away: the longest asleep first, no more than are needed. */
  wake() {
    const minutes = this.guard.limit('idle');
    if (!minutes || !this.queue.length) return;
    const asleep = [...this.players.values()].filter((p) => p.ws && !p.room && Date.now() - p.seen > minutes * 60_000).sort((a, b) => a.seen - b.seen);
    for (const p of asleep.slice(0, this.queue.length)) {
      const { ws } = p;
      this.remove(p);
      noSeat(ws, 'idle');
    }
  }

  welcome(ws) {
    ws.player = null;
    let budget = MSG_PER_SECOND;
    let since = Date.now();
    ws.on('message', (data) => {
      const now = Date.now();
      if (now - since > 1000) {
        since = now;
        budget = MSG_PER_SECOND;
      }
      if (--budget < 0) return;
      let msg;
      try {
        msg = JSON.parse(data);
      } catch {
        return; // not ours, ignore
      }
      if (!msg || typeof msg !== 'object') return;
      const { player } = ws;
      try {
        if (Array.isArray(msg)) {
          const [seq, steer, keys] = msg;
          if (player?.room && int(seq, 1, 1e9) !== null && int(steer, -100, 100) !== null && int(keys, 0, 31) !== null) player.room.input(player, seq, steer, keys);
        } else if (msg.t === 'hello') {
          if (!player && !ws.hello && ws.readyState === 1) this.knock(ws, msg);
        } else if (player && player.ws === ws) {
          if (msg.t !== 'ping') player.seen = now; // the page pings by itself
          this.handle(player, msg);
        }
      } catch (err) {
        console.error('Mesaj emal olunmadı:', err); // one bad message must not stop everybody's game
      }
    });
    ws.on('close', () => {
      if (ws.player?.ws === ws) this.lost(ws.player);
      else if (this.queue.includes(ws)) this.call();
    });
  }

  hello(ws, msg) {
    const device = typeof msg.device === 'string' && DEVICE.test(msg.device) ? msg.device : null;
    let player = typeof msg.token === 'string' ? this.players.get(msg.token) : null;
    if (player) {
      clearTimeout(player.bye);
      if (player.ws) {
        player.sendRaw('{"t":"moved"}');
        player.ws.close(4000);
      }
    } else {
      player = { id: this.nextId++, token: randomUUID(), name: '', car: randomCar(), color: 0, room: null, saidAt: 0, drewAt: 0, pad: false, screen: false };
      player.sendRaw = (text, droppable = false) => {
        const { ws: sock } = player;
        if (sock?.readyState !== 1 || (droppable && sock.bufferedAmount > MAX_BACKLOG)) return;
        if (sock.bufferedAmount > DEAD_BACKLOG) return void sock.terminate();
        sock.send(text);
      };
      player.send = (m) => player.sendRaw(JSON.stringify(m));
      this.players.set(player.token, player);
    }
    player.ws = ws;
    player.address = ws.address;
    player.seen = Date.now();
    player.device = device; // the browser, as long as it keeps its storage
    player.away = msg.away === true; // the spreadsheet stays open over a lost connection, not over a reload
    if (player.room && player.screen !== (msg.tv === true)) { // the tab of a big screen became a player, or the other way round
      this.leave(player);
      this.announce();
    }
    this.profile(player, msg);
    player.send({ t: 'welcome', id: player.id, token: player.token, room: player.room?.code ?? null, urls: LOOPBACK.test(ws.address) ? this.urls : [], rooms: this.list(), here: this.here(), news: this.news() });
    if (player.room) {
      player.room.resume(player);
      this.announce(); // a room nobody is in is not listed, so it may have just come back
    }
    return player;
  }

  lost(player) {
    player.ws = null;
    player.room?.detach(player);
    player.bye = setTimeout(() => {
      this.remove(player);
      this.admit();
      this.announce();
    }, COMEBACK_MS).unref(); // the process may end without waiting for them
    this.announce();
  }

  profile(player, { name, car, color, pad }) {
    const wished = cleanName(name);
    const refused = !!wished && (wished === player.refused || this.guard.refuses(wished));
    player.name = (!refused && wished) || player.name || `Qonaq ${player.id}`;
    if (refused && player.told !== wished) player.send({ t: 'notice', m: 'Bu ad olmaz, başqa ad yazın.' });
    player.told = refused ? wished : null;
    player.car = int(car, 0, CARS.length - 1) ?? player.car;
    player.pad = pad === true; // a phone without a picture: this person looks at the big screen
    const wish = int(color, 0, COLORS.length - 1) ?? player.color;
    if (!player.room?.taken(wish, player)) player.color = wish; // a browser always asks for its favourite, even after a reload
  }

  handle(player, msg) {
    const { room } = player;
    switch (msg.t) {
      case 'profile':
        this.profile(player, msg);
        room?.sync();
        break;
      case 'create':
        this.create(player);
        break;
      case 'daily':
        if (this.paused(player)) break;
        this.solo(player);
        break;
      case 'quick': {
        const open = [...this.rooms.values()].filter((r) => r.audience().length && !r.full && !r.opts.hidden && !isBarred(r, player)).sort((a, b) => a.racing - b.racing || b.online().length - a.online().length);
        if (open[0]) this.enter(player, open[0]);
        else this.create(player);
        break;
      }
      case 'join': {
        const target = this.find(msg.code, player);
        if (target) this.enter(player, target);
        else if (this.guessing(player)) player.send({ t: 'err', m: 'Çox sayda səhv kod yazılıb. Bir az sonra yenidən yoxlayın.' });
        else player.send({ t: 'err', m: 'Bu kodla otaq tapılmadı. Kodu yoxlayın və ya yeni otaq yaradın.' });
        break;
      }
      case 'watch': {
        const target = this.find(msg.code, player);
        if (target) this.enter(player, target, true);
        else this.create(player, Room, true);
        break;
      }
      case 'leave':
        this.leave(player);
        this.announce();
        player.send(this.news());
        break;
      case 'opts':
        if (room?.host === player.id && !room.busy) {
          if (msg.own) {
            if (Date.now() - player.drewAt < DRAW_MS) break;
            player.drewAt = Date.now();
          }
          if (Array.isArray(msg.names) && msg.names.length === 2) msg.names = msg.names.map((n) => (this.guard.refuses(cleanName(n)) ? '' : n));
          if (msg.hidden === true && !room.opts.hidden) { // everybody has seen the old code in the list
            this.recode(room);
          }
          room.setOpts(msg);
          this.announce();
        }
        break;
      case 'away':
        if (typeof msg.on !== 'boolean') break;
        if (room) room.hide(player, msg.on);
        else player.away = msg.on;
        break;
      case 'team':
        if (room && !room.cup && int(msg.i, 1, 2) !== null) {
          player.team = msg.i; // counts from the next start
          room.sync();
        }
        break;
      case 'start':
        if (room?.host === player.id && (room.cup || !this.paused(player))) {
          const problem = room.start();
          if (problem) player.send({ t: 'err', m: problem });
          else this.run();
          this.announce();
        }
        break;
      case 'stop':
        if (room?.host === player.id) room.stop();
        break;
      case 'say': {
        const now = Date.now();
        if (room && int(msg.i, 0, PHRASES.length - 1) !== null && now - player.saidAt > 900) {
          player.saidAt = now;
          room.cast({ t: 'say', id: player.id, i: msg.i });
        }
        break;
      }
      case 'stat': {
        // sent once after a race: shows whether hitches come from the computer or the network
        const n = ['fps', 'slow', 'frame', 'gaps', 'gap', 'ping', 'frameAt', 'gapAt'].map((k) => int(msg[k], 0, 1e6));
        const code = room?.code ?? player.ran;
        player.ran = null;
        if (!code || n.includes(null)) break;
        const [fps, slow, frame, gaps, gap, ping, frameAt, gapAt] = n;
        console.log(`[${code}] ${player.name}: ${fps} fps | kompüter: ${slow} yavaş kadr, ən uzunu ${frame} ms${slow ? ` (${nth(frameAt)} saniyədə)` : ''} | şəbəkə: ${gaps} fasilə, ən uzunu ${gap} ms${gaps ? ` (${nth(gapAt)} saniyədə)` : ''}, ping ən çox ${ping} ms`);
        break;
      }
      case 'ping':
        if (Number.isFinite(msg.c)) player.send({ t: 'pong', c: msg.c });
        break;
      default:
    }
  }

  /** A room by the code that somebody typed. */
  find(code, player) {
    if (typeof code !== 'string' || this.guessing(player)) return null;
    const room = this.rooms.get(code.toUpperCase());
    if (room && !room.solo) return room;
    this.misses.set(player.address, (this.misses.get(player.address) ?? 0) + 1);
    return null;
  }

  guessing(player) {
    return this.misses.get(player.address) >= MAX_MISSES;
  }

  create(player, Kind = Room, screen = false) {
    if (this.paused(player)) return;
    if (this.rooms.size >= this.guard.limit('rooms')) return player.send({ t: 'err', m: 'Server doludur. Açıq otaqlardan birinə qoşulun.' });
    this.enter(player, new Kind(this.newCode(), this.office), screen);
  }

  recode(room) {
    this.rooms.delete(room.code);
    room.code = this.newCode();
    this.rooms.set(room.code, room);
  }

  newCode() {
    let code;
    do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    while (this.rooms.has(code));
    return code;
  }

  /** The race of the day: a room for one run. Asked again during the run it starts over. */
  solo(player) {
    if (!player.room?.solo) this.create(player, Solo);
    if (!player.room?.solo) return; // no place left
    player.room.start();
    this.run();
  }

  /** As a player, or as a big screen that only shows the room. */
  enter(player, room, screen = false) {
    if (player.room === room && player.screen === screen) return room.sync();
    if (isBarred(room, player)) return player.send({ t: 'err', m: 'Sizi bu otaqdan çıxarıblar.' });
    // checked before leaving: nobody should lose their own room because of a full one
    if (screen ? room.screens.size >= MAX_SCREENS : room.full) return player.send({ t: 'err', m: screen ? 'Bu otaq artıq kifayət qədər ekranda göstərilir.' : `Otaq doludur (${MAX_PLAYERS} nəfər).` });
    this.leave(player);
    this.rooms.set(room.code, room); // new, or closed because this was the only one in it
    if (screen) room.show(player);
    else room.add(player);
    this.announce();
  }

  leave(player) {
    const { room } = player;
    if (!room) return;
    const { racing } = room;
    room.remove(player);
    player.seen = Date.now();
    if (room.empty) this.rooms.delete(room.code);
    if (racing && !room.racing) this.tell(this.news()); // the last one has left, but what was decided counts
  }

  /** For the front page. A hidden room is open only to those who have its code. */
  list() {
    return [...this.rooms.values()].filter((r) => r.audience().length && !r.solo && !r.opts.hidden).map((r) => r.summary());
  }

  /** The tables on the front page. */
  news() {
    const { records, daily, week } = this.office;
    return { t: 'news', records: records.data, daily: { ...daily.today(), table: daily.table() }, week: week.news() };
  }

  /** To everybody on the front page. */
  tell(msg) {
    const text = JSON.stringify(msg);
    for (const p of this.players.values()) if (p.ws && !p.room) p.sendRaw(text);
  }

  /** Rooms open and fill up live. */
  announce() {
    this.told = this.players.size;
    this.tell({ t: 'rooms', l: this.list(), here: this.here() });
  }

  /** How many people are here, and how many seats are left if there are only few. */
  here() {
    const [n, most] = [this.players.size, this.guard.limit('clients')];
    const free = Math.max(0, most - n);
    return { n, free: free < most * FEW ? free : null };
  }

  run() {
    if (this.clock) return;
    let last = performance.now();
    let work = process.cpuUsage();
    let graced = false;
    const loop = () => {
      const now = performance.now();
      if (now - last > LATE_MS && !graced) {
        const used = process.cpuUsage(work);
        for (const room of this.rooms.values()) if (room.racing) room.stalls.add(now - last, (used.user + used.system) / 1000);
        graced = true;
        this.clock = setTimeout(loop, GRACE_MS);
        return;
      }
      graced = false;
      const dt = (now - last) / 1000;
      last = now;
      work = process.cpuUsage();
      let busy = false;
      for (const room of this.rooms.values()) {
        if (!room.busy) continue;
        const raced = room.racing;
        try {
          room.advance(dt);
        } catch (err) {
          console.error(`Otaq ${room.code} dayandı:`, err);
          room.world = room.cup = null;
          room.cast({ t: 'err', m: 'Yarış serverdəki xətaya görə dayandı. Yenidən başladın.' });
          room.sync();
        }
        if (room.busy) busy = true;
        if (!raced && room.racing) this.announce(); // the next race of a cup
        if (raced && !room.racing) {
          console.log(`[${room.code}] yarış bitdi | ${room.stalls.describe()}`);
          if (room.solo)
            for (const p of [...room.players.values()]) {
              this.leave(p);
              p.ran = room.code; // the report of the browser is still to come
            }
          this.announce();
          this.tell(this.news());
        }
      }
      this.clock = busy ? setTimeout(loop, 4) : null;
    };
    this.clock = setTimeout(loop, 4);
  }
}

export const LOOPBACK = /^(::1|(::ffff:)?127\.[\d.]+)$/;

/**
 * Behind a proxy on this computer every socket comes from here, and the proxy says for whom. Only the last address
 * is its own word, a visitor can send the ones before it. From anywhere else the header is not believed at all.
 */
export function addressOf({ socket, headers }) {
  const direct = socket.remoteAddress;
  if (!LOOPBACK.test(direct)) return network(direct);
  const told = headers['x-forwarded-for']?.split(',').at(-1).trim();
  return isIP(told ?? '') ? network(told) : direct;
}

/** What one visitor cannot change at will: the IPv4 address, or the first half of an IPv6 one. */
function network(ip) {
  const v4 = /^::ffff:([\d.]+)$/i.exec(ip)?.[1];
  if (v4 || isIP(ip) !== 6) return v4 ?? ip;
  const [head, tail] = ip.split('::').map((part) => part.split(':').filter(Boolean));
  const all = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return `${all.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::`;
}

const isBarred = (room, { id, device, address }) => room.barred.has(id) || (!!device && room.barred.has(device)) || room.barred.has(address);

/** 4003 tells the browser not to try again. */
function turnAway(ws) {
  shut(ws, 4003, { t: 'out', m: 'Sizin üçün giriş bağlanıb.' });
}

/** 4004 as well, but the page offers to try once more. why: 'address', 'queue' or 'idle'. */
function noSeat(ws, why) {
  shut(ws, 4004, { t: 'full', why });
}

function shut(ws, code, msg) {
  ws.send(JSON.stringify(msg));
  ws.close(code);
  setTimeout(() => ws.terminate(), 1000).unref(); // whoever does not answer must not keep the place of somebody else
}

function sameHost(origin, host) {
  if (!origin) return true; // not a browser
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
