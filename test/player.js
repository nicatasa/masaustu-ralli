/** Not a test: people without a socket that drive like bots, and a virtual clock for their room. */
import { botDrive, makeBrain } from '../shared/bots.js';
import { DT } from '../shared/sim.js';
import { makeRng } from '../shared/tracks.js';

export function person(id, name = `P${id}`) {
  const inbox = [];
  const p = {
    id, name, car: 0, color: id, room: null, ws: {}, inbox,
    sendRaw: (text) => inbox.push(JSON.parse(text)),
    send: (m) => p.sendRaw(JSON.stringify(m)),
    got: (type) => inbox.findLast((m) => m.t === type),
  };
  return p;
}

/** Plays until the race is over (or `until` says so), as fast as the computer can. */
export function playRoom(room, people, { seconds = 300, until = () => !room.racing, each = () => {} } = {}) {
  const rng = makeRng(5);
  const brains = new Map(people.map((p) => [p.id, makeBrain(rng)]));
  for (let i = 1; i <= seconds * 60 && !until(); i++) {
    for (const p of people) {
      const car = p.ws && room.world?.cars.find((c) => c.id === p.id);
      if (!car) continue;
      const c = { ...car };
      botDrive(room.world, c, brains.get(p.id), DT);
      room.input(p, i, Math.round(c.steer * 100), c.keys);
    }
    room.advance(DT);
    each(i);
  }
}
