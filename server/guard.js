/** What the owner has decided: who may not come in, which words may not be names, and how many may be here. Outlives a restart. */
import { BlockList, isIP } from 'node:net';
import { letters } from '../shared/rude.js';
import { Store } from './store.js';

const KEEP = 1000; // bans
const MAX_WORDS = 300;
const LEFT = 100; // people who have gone and can still be banned, only in memory
const LEFT_MS = 24 * 3600_000;
export const DEVICE = /^[\w-]{16,40}$/;

/** key: [default, least, most]. */
export const LIMITS = { clients: [300, 10, 2000], perAddress: [40, 1, 2000], rooms: [60, 1, 500], idle: [10, 0, 240] }; // idle: minutes, 0 for never

/** "1.2.3.4", "1.2.3.0/24" or the same with IPv6 as it is kept, or null. Whole countries cannot be shut out by a slip of the finger. */
export function range(text) {
  if (typeof text !== 'string') return null;
  const [ip, bits, more] = text.trim().split('/');
  const v = isIP(ip);
  if (!v || more !== undefined || (bits !== undefined && !/^\d{1,3}$/.test(bits))) return null;
  const [least, most] = v === 4 ? [16, 32] : [32, 64]; // half of an IPv6 address belongs to one visitor
  const n = bits === undefined ? most : Number(bits);
  if (n < least || n > (v === 4 ? 32 : 128)) return null;
  const list = new BlockList();
  list.addSubnet(ip, Math.min(n, most), `ipv${v}`);
  if (list.check('127.0.0.1') || list.check('::1', 'ipv6')) return null; // the proxy: that would be everybody
  return { value: v === 4 && n === 32 ? ip : `${ip}/${Math.min(n, most)}`, list };
}

export class Guard extends Store {
  constructor(file) {
    super(file);
    const { bans, words, limits, paused } = this.data; // the file may have been edited by hand
    this.data = { bans: [], words: Array.isArray(words) ? words.filter((w) => typeof w === 'string' && letters(w).length > 2) : [], limits: {}, paused: paused === true };
    this.lists = new Map(); // by the value of a ban
    this.left = [];
    this.fold();
    for (const [key, n] of Object.entries(limits ?? {})) this.setLimit(key, n);
    for (const b of Array.isArray(bans) ? bans : []) if (b && Number.isInteger(b.until) && this.keeps(b.kind, b.value)) this.data.bans.push({ id: this.nextId(), kind: b.kind, value: b.value, name: String(b.name ?? ''), until: b.until });
  }

  nextId() {
    return Math.max(0, ...this.data.bans.map((b) => b.id)) + 1;
  }

  keeps(kind, value) {
    if (kind === 'device') return typeof value === 'string' && DEVICE.test(value);
    const r = kind === 'address' && range(value);
    if (r) this.lists.set(value, r.list);
    return !!r;
  }

  /** Bans that are not over. until: 0 for ever. */
  bans() {
    const now = Date.now();
    if (this.data.bans.some((b) => b.until && b.until <= now)) {
      this.data.bans = this.data.bans.filter((b) => !b.until || b.until > now);
      this.save();
    }
    return this.data.bans;
  }

  /** All of these [kind, value] or none: half a ban must not look like a whole one. */
  banAll(list, hours, name) {
    const fresh = list.filter(([kind, value]) => !this.bans().some((b) => b.kind === kind && b.value === value));
    if (this.data.bans.length + fresh.length > KEEP) return false;
    return list.map(([kind, value]) => this.ban(kind, value, hours, name)).every(Boolean);
  }

  /** hours: 0 for ever. The same one again only changes how long. */
  ban(kind, value, hours, name = '') {
    if (!this.keeps(kind, value)) return false;
    const until = hours ? Date.now() + hours * 3600_000 : 0;
    const old = this.bans().find((b) => b.kind === kind && b.value === value);
    if (old) old.until = until;
    else if (this.data.bans.length >= KEEP) return false;
    else this.data.bans.push({ id: this.nextId(), kind, value, name, until });
    this.save();
    return true;
  }

  unban(id) {
    this.data.bans = this.bans().filter((b) => b.id !== id);
    this.save();
  }

  shuts(address, device = null) {
    const v = isIP(address ?? '');
    return this.bans().some((b) => (b.kind === 'device' ? b.value === device : v && this.lists.get(b.value).check(address, `ipv${v}`)));
  }

  addWord(word) {
    if (typeof word !== 'string' || letters(word).length < 3 || word.length > 30 || this.data.words.length >= MAX_WORDS) return false;
    if (!this.data.words.includes(word)) this.data.words.push(word);
    this.fold();
    this.save();
    return true;
  }

  removeWord(word) {
    this.data.words = this.data.words.filter((w) => w !== word);
    this.fold();
    this.save();
  }

  /** Once per change of the list, not once per name. */
  fold() {
    this.folded = this.data.words.map(letters);
  }

  refuses(name) {
    const text = letters(name);
    return this.folded.some((w) => text.includes(w));
  }

  limit(key) {
    return this.data.limits[key] ?? LIMITS[key][0];
  }

  setLimit(key, n) {
    if (!Object.hasOwn(LIMITS, key) || !Number.isInteger(n) || n < LIMITS[key][1] || n > LIMITS[key][2]) return false;
    this.data.limits[key] = n;
    this.save();
    return true;
  }

  pause(on) {
    this.data.paused = on;
    this.save();
  }

  /** Somebody has gone: the owner may notice only later what they did. */
  goodbye({ id, name, address, device }) {
    this.left = [{ id, name, address, device, at: Date.now() }, ...this.gone().filter((p) => !device || p.device !== device || p.name !== name || p.address !== address)];
    if (this.left.length <= LEFT) return;
    // the oldest of the address with the most: nobody pushes others off the list by coming and going
    const count = new Map();
    for (const p of this.left) count.set(p.address, (count.get(p.address) ?? 0) + 1);
    const most = Math.max(...count.values());
    this.left.splice(this.left.findLastIndex((p) => count.get(p.address) === most), 1);
  }

  gone() {
    return this.left.filter((p) => p.at > Date.now() - LEFT_MS);
  }
}
