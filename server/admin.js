/**
 * The page of the owner: who is here, and what to do with those who spoil the game. The code is public, so its address
 * is not in it: the first line of the file is the address, the second one the password. Without the file there is no page.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cleanText } from '../shared/catalog.js';
import { LIMITS, range } from './guard.js';
import { LOOPBACK, addressOf } from './hub.js';

const PAGE = fileURLToPath(new URL('admin.html', import.meta.url));
const ADDRESS = /^[\w-]{8,60}$/; // one part, so that the page finds its files
const SHORTEST = 16; // the page is open to the whole internet
const MAX_BODY = 1024;
const MAX_WRONG = 3; // passwords from one address in WRONG_MS
const WRONG_MS = 15 * 60_000;
const HOURS = [1, 24, 24 * 7, 24 * 30, 0]; // 0: for ever

const hash = (text) => createHash('sha256').update(text).digest();

export class Admin {
  constructor(hub, file) {
    this.hub = hub;
    this.file = file;
    this.wrong = new Map(); // by address: { n, until }
  }

  /** { address, password }, or null while the page is closed. Read every time, so a change needs no restart. */
  door() {
    try {
      const [address, password] = readFileSync(this.file, 'utf8').split('\n').map((line) => line.trim());
      return ADDRESS.test(address) && password?.length >= SHORTEST ? { address, password } : null;
    } catch {
      return null;
    }
  }

  /** Is this the secret address? Everything else gets the same answer as if there were no such page. */
  owns(url) {
    const address = url.split('?')[0].slice(1);
    return ADDRESS.test(address) && this.door()?.address === address;
  }

  async handle(req, res) {
    if (req.method === 'GET') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' }).end(readFileSync(PAGE));
    const answer = (status, body) => res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(JSON.stringify(body));
    try {
      if (req.method !== 'POST') return answer(405, { error: 'POST lazımdır.' });
      const msg = await body(req);
      if (!msg) return answer(400, { error: 'Sorğu oxunmadı.' });
      const address = addressOf(req);
      const refused = this.check(address, msg.password);
      if (refused) return answer(...refused);
      const error = this.act(msg);
      return answer(error ? 400 : 200, error ? { error } : { ...this.state(), you: address });
    } catch (err) {
      console.error('Admin sorğusu emal olunmadı:', err);
      if (!res.headersSent) answer(500, { error: 'Serverdə xəta oldu.' });
    }
  }

  /** Why this visitor is not the owner, or nothing. */
  check(address, given) {
    const now = Date.now();
    for (const [key, w] of this.wrong) if (w.until < now) this.wrong.delete(key);
    const before = this.wrong.get(address);
    if (before?.n >= MAX_WRONG) return [429, { error: `Giriş bloklanıb. ${Math.ceil((before.until - now) / 60_000)} dəqiqədən sonra yenidən yoxlayın.` }];
    const password = this.door()?.password;
    if (password && typeof given === 'string' && timingSafeEqual(hash(given), hash(password))) return void this.wrong.delete(address);
    const n = (before?.n ?? 0) + 1;
    this.wrong.set(address, { n, until: now + WRONG_MS });
    console.log(`[admin] səhv parol: ${address}${n >= MAX_WRONG ? ', giriş 15 dəqiqə bloklandı' : ''}`);
    return n < MAX_WRONG ? [401, { error: `Parol səhvdir. ${MAX_WRONG - n} cəhd qalıb.` }] : [429, { error: 'Parol 3 dəfə səhv yazıldı. Giriş 15 dəqiqə bloklandı.' }];
  }

  /** Returns what is wrong with the request, if anything. */
  act(msg) {
    const { hub } = this;
    const { guard } = hub;
    const player = [...hub.players.values()].find((p) => p.id === msg.id);
    const gone = 'Bu oyunçu artıq burada deyil.';
    switch (msg.do) {
      case 'state':
        return null;
      case 'kick':
        if (!player?.room) return gone;
        console.log(`[admin] ${player.name} ${player.room.code} otağından çıxarıldı`);
        hub.kick(player, msg.network === true);
        return null;
      case 'ban': {
        const who = player ?? guard.gone().find((p) => p.id === msg.id);
        if (!who) return gone;
        if (!HOURS.includes(msg.hours)) return 'Müddət səhvdir.';
        if (msg.network === true && LOOPBACK.test(who.address)) return 'Bu IP bloklanmır: server oyunçuların əsl IP-sini görmür. Nginx-də X-Forwarded-For başlığını yoxlayın.';
        if (msg.network !== true && !who.device) return 'Bu brauzer özünü tanıtmır, onu yalnız IP ilə bloklamaq olar.';
        // with the address also the browser: it does not come back over another line
        const list = [who.device && ['device', who.device], msg.network === true && ['address', range(who.address)?.value]].filter(Boolean);
        if (!guard.banAll(list, msg.hours, who.name)) return 'Blok siyahısı doludur.';
        console.log(`[admin] ${who.name} bloklandı: ${msg.network === true ? who.address : 'cihaz'}, ${msg.hours || 'həmişəlik'}${msg.hours ? ' saat' : ''}`);
        hub.enforce();
        return null;
      }
      case 'shut': {
        const r = range(msg.address);
        if (!r) return 'IP düzgün deyil. Nümunə: 85.132.1.77 və ya 85.132.1.0/24. IPv4 üçün ən geniş aralıq /16, IPv6 üçün /32-dir.';
        if (!HOURS.includes(msg.hours)) return 'Müddət səhvdir.';
        if (!guard.ban('address', r.value, msg.hours)) return 'Blok siyahısı doludur.';
        console.log(`[admin] ${r.value} bloklandı`);
        hub.enforce();
        return null;
      }
      case 'unban':
        guard.unban(msg.id);
        return null;
      case 'unname':
        if (!player) return gone;
        console.log(`[admin] "${player.name}" adı sıfırlandı`);
        hub.unname(player);
        return null;
      case 'word':
        if (!guard.addWord(cleanText(msg.word, 30))) return 'Söz ən azı 3 hərf olmalıdır.';
        for (const p of hub.players.values()) if (guard.refuses(p.name)) hub.unname(p);
        return null;
      case 'unword':
        guard.removeWord(msg.word);
        return null;
      case 'limit':
        if (!guard.setLimit(msg.key, msg.n)) return 'Bu rəqəm olmaz.';
        hub.admit();
        hub.announce();
        return null;
      case 'pause':
        if (typeof msg.on !== 'boolean') return 'Belə əmr yoxdur.';
        guard.pause(msg.on);
        console.log(`[admin] yeni yarışlar ${msg.on ? 'dayandırıldı' : 'açıldı'}`);
        return null;
      case 'close': {
        const room = hub.rooms.get(msg.code);
        if (!room) return 'Bu otaq artıq yoxdur.';
        console.log(`[admin] ${room.code} otağı bağlandı`);
        hub.closeRoom(room);
        return null;
      }
      case 'forget': {
        if (typeof msg.name !== 'string' || !msg.name) return 'Ad yazılmayıb.';
        for (const store of Object.values(hub.office)) store.forget(msg.name);
        console.log(`[admin] "${msg.name}" cədvəllərdən silindi`);
        hub.tell(hub.news());
        return null;
      }
      case 'say': {
        const text = cleanText(msg.text, 140);
        if (!text) return 'Elan boşdur.';
        console.log(`[admin] elan: ${text}`);
        for (const p of hub.players.values()) p.send({ t: 'notice', m: text });
        return null;
      }
      default:
        return 'Belə əmr yoxdur.';
    }
  }

  state() {
    const { hub } = this;
    const { guard } = hub;
    const { records, daily, week } = hub.office;
    const all = [...hub.players.values()];
    const person = (p) => ({ id: p.id, name: p.name, address: p.address, device: !!p.device, same: all.filter((o) => o.address === p.address).length, on: !!p.ws, away: !!p.away, screen: !!p.screen });
    const names = new Map();
    const seen = (name, where) => names.set(name, [...(names.get(name) ?? []), where]);
    for (const [track, rows] of Object.entries(records.data)) for (const r of rows) seen(r.name, track);
    for (const r of daily.table()) seen(r.name, 'daily');
    for (const r of week.table()) seen(r.name, 'week');
    if (week.data.last) seen(week.data.last.name, 'champion');
    return {
      uptime: Math.round(process.uptime()),
      memory: Math.round(process.memoryUsage().rss / 1048576),
      online: all.length,
      waiting: hub.queue.length,
      rooms: [...hub.rooms.values()].map((r) => ({ code: r.code, solo: !!r.solo, hidden: r.opts.hidden, racing: r.racing, mode: r.opts.mode, track: r.opts.track, host: r.host, people: [...r.players.values(), ...r.screens].map(person) })),
      front: all.filter((p) => !p.room).map(person),
      left: guard.gone().map((p) => ({ ...person(p), minutes: Math.floor((Date.now() - p.at) / 60_000) })),
      bans: guard.bans().map(({ id, kind, value, name, until }) => ({ id, address: kind === 'address' ? value : null, name, minutes: until && Math.ceil((until - Date.now()) / 60_000) })),
      words: guard.data.words,
      limits: Object.keys(LIMITS).map((key) => ({ key, n: guard.limit(key), least: LIMITS[key][1], most: LIMITS[key][2] })),
      paused: guard.data.paused,
      names: [...names].map(([name, where]) => ({ name, where })).sort((a, b) => a.name.localeCompare(b.name, 'az')),
    };
  }
}

/** The JSON object that was sent, or null. */
async function body(req) {
  let text = '';
  req.setEncoding('utf8');
  for await (const part of req) {
    text += part;
    if (text.length > MAX_BODY) return null;
  }
  try {
    const msg = JSON.parse(text);
    return msg && typeof msg === 'object' && !Array.isArray(msg) ? msg : null;
  } catch {
    return null;
  }
}
