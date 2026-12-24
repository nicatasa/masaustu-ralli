/** A run in the race of the day: one driver and no rivals, only the ghosts of colleagues. Exists for one run. */
import { DT, wrapAngle } from '../shared/sim.js';
import { Room } from './room.js';

const LAPS = 2;
const STEP = 6; // ticks between two places of the path: 10 places a second
const AFTER_FINISH = 1.6;

export class Solo extends Room {
  constructor(code, office) {
    super(code, office);
    this.solo = true;
    Object.assign(this.opts, { mode: 'race', laps: LAPS, fill: 0, items: false, alive: false });
  }

  get full() {
    return this.players.size > 0;
  }

  /** Also starts over in the middle of a run. A second click during the countdown changes nothing. */
  start() {
    const [p] = this.online();
    if (!p || (this.racing && this.world.time < 0)) return null;
    if (this.decided) this.keep(); // only the results were still to come
    const { day, track, car } = this.office.daily.today();
    this.opts.track = track;
    this.run = { day, path: [] };
    this.ghosts = this.office.daily.ghosts(p.name);
    this.begin([{ id: p.id, name: p.name, car, color: p.color, bot: false }]);
    return null;
  }

  raceMsg() {
    return { ...super.raceMsg(), solo: true, ghosts: this.ghosts, helped: !!this.world.cars[0].led };
  }

  tick() {
    super.tick();
    const { world } = this;
    if (!world) return;
    const [car] = world.cars;
    if (world.time > -DT / 2 && world.tick % STEP === 0 && !car.fin) this.run.path.push(Math.round(car.x), Math.round(car.y), Math.round(wrapAngle(car.a) * 100));
    if (car.fin && world.time > car.fin + AFTER_FINISH) this.finish();
  }

  /** The run goes into the tables. Returns what the driver reads about it. */
  keep() {
    const { office, world } = this;
    const [{ fin, best, led }] = world.cars;
    const [{ name, color, car }] = this.roster;
    const time = Math.round(fin * 100) / 100;
    const clean = time > 0 && !led;
    const run = clean ? office.daily.add({ ...this.run, name, color, s: time }) : null;
    const record = clean && best ? office.records.add(world.track.id, name, best) : 0;
    return { t: 'results', solo: true, track: world.track.id, car, time, helped: !!led, run, record, best, table: office.daily.table() };
  }

  finish() {
    const results = this.keep();
    this.world = null;
    this.brains.clear();
    this.cast(results);
  }
}
