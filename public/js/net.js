/** One socket that reconnects by itself and gives the same seat back after a reload. */
const KEY = 'ralli.token';
const DEVICE = 'ralli.device';
const OF_ROOM = new Set(['room', 'race', 's', 'ev', 'say', 'results']);

/** Tells this browser from the others behind the same address. Not crypto.randomUUID: that needs https. */
function device() {
  try {
    let id = localStorage.getItem(DEVICE);
    if (!id) localStorage.setItem(DEVICE, (id = [...crypto.getRandomValues(new Uint8Array(12))].map((n) => n.toString(16).padStart(2, '0')).join('')));
    return id;
  } catch {
    return undefined; // no storage: the server only knows the address
  }
}

export class Net {
  constructor({ profile, on, onState }) {
    this.profile = profile;
    this.on = on;
    this.onState = onState;
    this.tries = 0;
    this.ping = 0;
    this.leaving = false;
    this.open();
    setInterval(() => this.send({ t: 'ping', c: Math.round(performance.now()) }), 2000);
  }

  open() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.tries = 0;
      this.send({ t: 'hello', token: sessionStorage.getItem(KEY) ?? undefined, device: device(), ...this.profile() });
      this.onState(true);
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'welcome') sessionStorage.setItem(KEY, m.token);
      if (m.t === 'pong') this.ping = Math.round(performance.now() - m.c);
      if (m.t === 'rooms') this.leaving = false; // only people without a room get the list
      if (this.leaving && m.t === 'welcome') this.leave(); // there was no connection when we left
      if (this.leaving && OF_ROOM.has(m.t)) return;
      this.on[m.t]?.(m);
    };
    ws.onclose = (e) => {
      if ([4000, 4003, 4004].includes(e.code)) return; // the same seat was opened in another tab, the door is closed, there is no seat
      this.onState(false);
      setTimeout(() => this.open(), Math.min(4000, 400 * 2 ** this.tries++));
    };
  }

  /** Out of the room. Until the server hears it, messages of this room are still on the way: nobody wants them any more. */
  leave() {
    this.leaving = true;
    this.send({ t: 'leave' });
  }

  send = (m) => {
    if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
  };
}
