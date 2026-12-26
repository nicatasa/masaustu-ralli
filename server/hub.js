/** Connections, rooms and the clock that drives every running race. */
import { randomInt, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { WebSocketServer } from 'ws';
import { CARS, COLORS, MAX_PLAYERS, PHRASES, cleanName, nth } from '../shared/catalog.js';
import { Room, randomCar } from './room.js';
import { Solo } from './solo.js';
import { LATE_MS } from './stalls.js';

const LETTERS = 'ABCDEFHKLMNPRSTUXYZ';
const MAX_ROOMS = 60;
const MAX_CLIENTS = 300;
const MAX_SCREENS = 8; // per room
const COMEBACK_MS = 25_000;
const MSG_PER_SECOND = 200;
const DRAW_MS = 500; // between two drawings of one player: a road is work for the server
const GRACE_MS = 6; // after a stall: read the waiting inputs first, then catch up
const MAX_BACKLOG = 64 * 1024;
const DEAD_BACKLOG = 1024 * 1024; // the other side stopped reading
const MAX_PER_ADDRESS = 40; // open sockets plus seats kept for people who dropped; a whole office may share one address

const MAX_MISSES = 30; // wrong room codes from one address between two pulses: a hidden room must not be found by trying

const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);

export class Hub {
  constructor(office, urls = []) {
    this.office = office;
    this.day = office.daily.today().day;
    this.urls = urls;
    this.rooms = new Map();
    this.players = new Map(); // by token
    this.misses = new Map(); // wrong codes by address
    this.banned = new Map(); // address: until when. A restart forgets it
    this.nextId = 1;
    this.clock = null;
  }

  attach(server) {
    this.wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024, verifyClient: ({ origin, req }) => sameHost(origin, req.headers.host) });
    this.wss.on('error', () => {}); // reported by the http server
    this.wss.on('connection', (ws, req) => {
      ws.on('error', () => ws.terminate()); // first: an unhandled socket error would stop the process
      ws.address = addressOf(req);
      if (this.wss.clients.size > MAX_CLIENTS || this.fromAddress(ws.address) > MAX_PER_ADDRESS) return ws.terminate();
      if (this.isBanned(ws.address)) return turnAway(ws);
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

  isBanned(address) {
    if (this.banned.get(address) > Date.now()) return true;
    this.banned.delete(address);
    return false;
  }

  /** The owner closes the door to an address. False if it is this computer: then a proxy hides who is who. */
  ban(address, hours) {
    if (LOOPBACK.test(address)) return false;
    this.banned.set(address, Date.now() + hours * 3600_000);
    for (const p of [...this.players.values()].filter((o) => o.address === address)) {
      clearTimeout(p.bye);
      p.ws = null; // its seat is not kept
      this.leave(p);
      this.players.delete(p.token);
    }
    for (const ws of this.wss?.clients ?? []) if (ws.address === address) turnAway(ws);
    this.announce();
    return true;
  }

  /** Out of the room. A new tab is a new person, so a hidden room also gets a new code; from a listed one only a ban keeps them away. */
  kick(player) {
    const { room } = player;
    room.barred.add(player.id);
    this.putOut(player, 'Sizi bu otaqdan çıxarıblar.');
    if (!room.opts.hidden || room.empty) return;
    this.recode(room);
    room.sync();
  }

  closeRoom(room) {
    for (const p of [...room.players.values(), ...room.screens]) this.putOut(p, 'Bu otaq bağlandı.');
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

  welcome(ws) {
    let player = null;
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
      try {
        if (Array.isArray(msg)) {
          const [seq, steer, keys] = msg;
          if (player?.room && int(seq, 1, 1e9) !== null && int(steer, -100, 100) !== null && int(keys, 0, 31) !== null) player.room.input(player, seq, steer, keys);
        } else if (msg.t === 'hello') player ??= this.hello(ws, msg);
        else if (player && player.ws === ws) this.handle(player, msg);
      } catch (err) {
        console.error('Mesaj emal olunmadı:', err); // one bad message must not stop everybody's game
      }
    });
    ws.on('close', () => player && player.ws === ws && this.lost(player));
  }

  hello(ws, msg) {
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
    player.away = msg.away === true; // the spreadsheet stays open over a lost connection, not over a reload
    if (player.room && player.screen !== (msg.tv === true)) { // the tab of a big screen became a player, or the other way round
      this.leave(player);
      this.announce();
    }
    this.profile(player, msg);
    player.send({ t: 'welcome', id: player.id, token: player.token, room: player.room?.code ?? null, urls: LOOPBACK.test(ws.address) ? this.urls : [], rooms: this.list(), news: this.news() });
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
      this.leave(player);
      this.players.delete(player.token);
      this.announce();
    }, COMEBACK_MS).unref(); // the process may end without waiting for them
    this.announce();
  }

  profile(player, { name, car, color, pad }) {
    player.name = cleanName(name) || player.name || `Qonaq ${player.id}`;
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
        this.solo(player);
        break;
      case 'quick': {
        const open = [...this.rooms.values()].filter((r) => r.audience().length && !r.full && !r.opts.hidden && !r.barred.has(player.id)).sort((a, b) => a.racing - b.racing || b.online().length - a.online().length);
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
        if (room?.host === player.id) {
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
    if (this.rooms.size >= MAX_ROOMS) return player.send({ t: 'err', m: 'Server doludur. Açıq otaqlardan birinə qoşulun.' });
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
    if (room.barred.has(player.id)) return player.send({ t: 'err', m: 'Sizi bu otaqdan çıxarıblar.' });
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
    this.tell({ t: 'rooms', l: this.list() });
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

const LOOPBACK = /^(::1|(::ffff:)?127\.[\d.]+)$/;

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

/** 4003 tells the browser not to try again. */
function turnAway(ws) {
  ws.send('{"t":"out","m":"Sizin üçün giriş müvəqqəti bağlanıb."}');
  ws.close(4003);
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
