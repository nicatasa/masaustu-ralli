/** One socket that reconnects by itself and gives the same seat back after a reload. */
const KEY = 'ralli.token';

export class Net {
  constructor({ profile, on, onState }) {
    this.profile = profile;
    this.on = on;
    this.onState = onState;
    this.tries = 0;
    this.ping = 0;
    this.open();
    setInterval(() => this.send({ t: 'ping', c: Math.round(performance.now()) }), 2000);
  }

  open() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.tries = 0;
      this.send({ t: 'hello', token: sessionStorage.getItem(KEY) ?? undefined, ...this.profile() });
      this.onState(true);
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'welcome') sessionStorage.setItem(KEY, m.token);
      if (m.t === 'pong') this.ping = Math.round(performance.now() - m.c);
      this.on[m.t]?.(m);
    };
    ws.onclose = (e) => {
      if (e.code === 4000) return; // the same seat was opened in another tab
      this.onState(false);
      setTimeout(() => this.open(), Math.min(4000, 400 * 2 ** this.tries++));
    };
  }

  send = (m) => {
    if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
  };
}
