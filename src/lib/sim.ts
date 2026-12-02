import { Vector3 } from 'three';
import { CITIES, NORTH, type Place } from './cities';
import { bearing, clamp, D2R, gcDist, headingOf, latlon, RKM, vec, wrap180 } from './geo';

export const MAXV = 200;     // km/s at full thrust
export const HIT_KM = 120;   // drop-zone radius
export const SACK = 24;      // gifts per load
export const MIN_ALT = 8, MAX_ALT = 250;
export const MAX_ROLL = 26;   // deg bank at full rudder
export const BANK_WARN = 15;  // deg bank that raises a warning
/** Rate of turn at full rudder (deg/s): nimble when slow, sluggish at full speed. */
export const rotMax = (v: number) => 40 - 28 * Math.min(1, Math.max(0, v) / MAXV);

/** Held controls. Arrow keys steer the reindeer (left/right) and set thrust (up/down); W/S climb and sink. */
export interface Input {
  left: boolean;
  right: boolean;
  thrUp: boolean;
  thrDown: boolean;
  climb: boolean;
  sink: boolean;
}
export const noInput = (): Input => ({ left: false, right: false, thrUp: false, thrDown: false, climb: false, sink: false });
export function mergeInputs(list: Iterable<Input>): Input {
  const out = noInput();
  for (const i of list) for (const k of Object.keys(out) as (keyof Input)[]) out[k] ||= i[k];
  return out;
}

export type Action = 'start' | 'drop' | 'auto' | 'next' | 'restart' | 'flush';

/** The team, sleigh first: Rudolf in front, then the pairs from the front, port deer before starboard. */
export const DEER = ['Rudolf', 'Dasher', 'Dancer', 'Prancer', 'Vixen', 'Comet', 'Cupid', 'Donner', 'Blitzen'];
export const STOMACH_KG = 12;  // lichen a full stomach holds
export const WASTE_L = 3;      // waste a full bladder holds
export const FLUSH_V = 20;     // km/s: the team must be this slow to empty their bladders
/** Share of the team's thrust each deer pulls (Rudolf leads, the front pairs swing the most). */
const PULL = [1.15, 1.05, 1.05, 1, 1, 0.97, 0.97, 0.92, 0.92];
/** Each deer burns and fills a little differently. */
const APPETITE = [1, 1.08, 0.94, 1.03, 0.97, 1.12, 0.9, 1.05, 1.01];
const KIDNEY = [1, 0.92, 1.1, 1.04, 0.95, 1.07, 1.12, 0.9, 1];
const BURN_IDLE = 0.004, BURN_FULL = 0.04; // kg/s at rest and at full thrust (a full stomach lasts ~5 min flat out)
const WASTE_PER_KG = 0.28;                 // litres of waste per kg digested
const FEED_RATE = 1.5, FLUSH_RATE = 0.6;   // kg/s at the North Pole, l/s when emptying
/** Lichen deer i digests at a given thrust (kg/s), and the waste that makes (l/s). */
export const burnRate = (i: number, thrust: number) => (BURN_IDLE + BURN_FULL * (thrust / 100) * PULL[i]) * APPETITE[i];
export const wasteRate = (i: number, thrust: number) => burnRate(i, thrust) * WASTE_PER_KG * KIDNEY[i];

/** How hard a deer can pull (0–1): full strength until the last 15 % of the stomach, then weaker,
 *  and only a fifth with an empty stomach (enough to limp home to the North Pole). */
export const EMPTY_POWER = 0.2;
export const deerPower = (food: number) =>
  food <= 0.01 ? EMPTY_POWER : Math.min(1, EMPTY_POWER + ((1 - EMPTY_POWER) * food) / (STOMACH_KG * 0.15));
/** The team's pull (0–1), each deer weighted by its share of the work. */
export const teamPower = (food: number[]) =>
  food.reduce((a, f, i) => a + PULL[i] * deerPower(f), 0) / PULL.reduce((a, p) => a + p, 0);

/** What the waste does to the sleigh: every bladder full costs a fifth of the top speed and two fifths
 *  of the climb rate, and waste on one side or one end heels or trims the sleigh. */
export const SPEED_LOSS = 0.2, CLIMB_LOSS = 0.4;
export const HEEL_PER_L = 0.8, TRIM_PER_L = 0.6; // degrees per litre more on one side / one end
const PORT = [1, 3, 5, 7], STBD = [2, 4, 6, 8];
export function wasteEffect(waste: number[]) {
  const load = waste.reduce((a, w) => a + w, 0) / (WASTE_L * DEER.length);
  const list = PORT.reduce((a, i) => a + waste[i], 0) - STBD.reduce((a, i) => a + waste[i], 0); // + = port heavier
  // Rudolf sits on the middle; half of him counts forward, half aft
  const trim = [1, 2, 3, 4].reduce((a, i) => a + waste[i], 0) - [5, 6, 7, 8].reduce((a, i) => a + waste[i], 0); // + = bow heavier
  return {
    load, list, trim,
    speed: 1 - SPEED_LOSS * load, climb: 1 - CLIMB_LOSS * load,
    heel: -list * HEEL_PER_L,  // deg, + = starboard down
    trimDeg: -trim * TRIM_PER_L // deg, + = nose up
  };
}

export type SimEvent =
  | { type: 'toast'; text: string }
  | { type: 'gift'; p: number[]; f: number[]; alt: number; v: number; color: number };

/** Everything needed to continue the simulation in another window. */
export interface Snapshot {
  p: number[]; f: number[];
  alt: number; v: number; thrust: number; thrustCmd: number;
  rud: number; rudCmd: number; rot: number; climb: number; pitch: number; roll: number;
  auto: boolean; sack: number; delivered: number; missed: number;
  target: number; done: boolean[]; started: boolean; t: number; leg: number;
  time: number; finished: boolean;
  /** Per deer, in DEER order: lichen in the stomach (kg) and waste in the bladder (l). */
  food: number[]; waste: number[]; flushing: boolean;
  inp: Input;
}

export interface Derived {
  lat: number; lon: number; hdg: number; brg: number; dist: number; target: Place; home: boolean;
}

const CITY_V = CITIES.map(c => vec(c.lat, c.lon));
const NORTH_V = vec(NORTH.lat, NORTH.lon);
const placeOf = (i: number) => (i < 0 ? NORTH : CITIES[i]);
const vOf = (i: number) => (i < 0 ? NORTH_V : CITY_V[i]);
export const cityVector = vOf;

export class Sim {
  p = vec(89.4, 8);
  f = new Vector3();
  alt = 40; v = 0; thrust = 0; thrustCmd = 15;
  rud = 0; rudCmd = 0; rot = 0; climb = 0; pitch = 0; roll = 0;
  auto = false; sack = SACK; delivered = 0; missed = 0;
  target = -1; done = CITIES.map(() => false); started = false; t = 0; leg = 1;
  /** Seconds on the clock: runs from the start until the last city has its gift. */
  time = 0;
  /** Every city has its gift; the clock has stopped. */
  finished = false;
  /** Lichen in each deer's stomach (kg) and waste in its bladder (l), in DEER order. */
  food = DEER.map((_, i) => STOMACH_KG * (0.93 + 0.07 * Math.cos(i * 1.9)));
  waste = DEER.map((_, i) => WASTE_L * (0.08 + 0.06 * Math.sin(i * 2.3 + 1)));
  /** The team is emptying their bladders. */
  flushing = false;
  inp: Input = noInput();

  constructor() {
    const n = vec(88.4, 8);
    this.f.copy(n.sub(this.p.clone().multiplyScalar(n.dot(this.p)))).normalize();
    this.pickTarget();
  }

  derived(): Derived {
    const [lat, lon] = latlon(this.p);
    const target = placeOf(this.target);
    return {
      lat, lon, target, home: this.target < 0,
      hdg: headingOf(this.p, this.f),
      brg: bearing(lat, lon, target.lat, target.lon),
      dist: gcDist(this.p, vOf(this.target))
    };
  }

  /** Advance the physics. Only the window that owns the simulation passes authoritative = true;
   *  the others run the same physics between snapshots so motion stays smooth, without game events. */
  step(dt: number, inp: Input, authoritative: boolean): SimEvent[] {
    const ev: SimEvent[] = [];
    this.inp = inp;
    this.t += dt;
    if (this.started && !this.finished) this.time += dt;
    if (this.started) {
      if (inp.thrUp) this.thrustCmd = clamp(this.thrustCmd + 45 * dt, 0, 100);
      if (inp.thrDown) this.thrustCmd = clamp(this.thrustCmd - 45 * dt, 0, 100);
    }
    // climb/sink: W/S command a vertical rate; the sleigh pitches nose up/down with it
    const we = wasteEffect(this.waste);
    // a heavy team climbs slower; sinking is as quick as ever
    const climbCmd = this.started ? (inp.climb ? 30 * we.climb : 0) - (inp.sink ? 30 : 0) : 0;
    this.climb += (climbCmd - this.climb) * Math.min(1, dt * 3);
    this.alt = clamp(this.alt + this.climb * dt, MIN_ALT, MAX_ALT);
    if ((this.alt <= MIN_ALT && this.climb < 0) || (this.alt >= MAX_ALT && this.climb > 0)) this.climb *= 0.5;

    const d = this.derived();
    if (inp.left || inp.right) this.rudCmd = (inp.right ? 35 : 0) - (inp.left ? 35 : 0);
    else if (this.auto && this.started) this.rudCmd = clamp(wrap180(d.brg - d.hdg) * 1.4, -35, 35);
    else this.rudCmd = 0;
    this.rud += clamp(this.rudCmd - this.rud, -90 * dt, 90 * dt);
    this.thrust += clamp(this.thrustCmd - this.thrust, -40 * dt, 40 * dt);
    const vT = this.started ? (this.thrust / 100) * MAXV * teamPower(this.food) * we.speed : 0;
    this.v += (vT - this.v) * Math.min(1, dt * 0.8);
    this.rot = (this.rud / 35) * rotMax(this.v); // deg/s

    const sway = this.started ? Math.sin(this.t * 1.7) * (0.5 + this.thrust / 100) : 0;
    this.pitch = (this.climb / 30) * 14 + sway + we.trimDeg;                           // + = nose up
    this.roll = (this.rud / 35) * MAX_ROLL + (this.started ? Math.sin(this.t * 1.3) * 0.8 : 0) + we.heel; // + = starboard down

    // integrate on the sphere
    this.f.applyAxisAngle(this.p, -this.rot * D2R * dt);
    const axis = new Vector3().crossVectors(this.p, this.f).normalize();
    const ang = (this.v * dt) / RKM;
    this.p.applyAxisAngle(axis, ang).normalize();
    this.f.applyAxisAngle(axis, ang);
    this.f.addScaledVector(this.p, -this.f.dot(this.p)).normalize();

    ev.push(...this.metabolism(dt, authoritative));

    if (authoritative && this.target < 0 && this.sack < SACK && gcDist(this.p, NORTH_V) < 200) {
      this.sack = SACK;
      ev.push({ type: 'toast', text: 'The sack is filled with 24 new gifts' });
      ev.push(...this.pickTarget());
    }
    return ev;
  }

  act(a: Action): SimEvent[] {
    switch (a) {
      case 'start': return this.start();
      case 'drop': return this.drop();
      case 'auto':
        this.auto = !this.auto;
        return this.auto ? [{ type: 'toast', text: 'Rudolf has taken the helm' }] : [];
      case 'next': return this.pickTarget(this.target);
      case 'restart': return this.restart();
      case 'flush': return this.flush();
    }
  }

  /** Each deer digests lichen in proportion to how hard it pulls, and the waste ends up in its bladder.
   *  At the North Pole the team eats and empties their bladders. */
  private metabolism(dt: number, authoritative: boolean): SimEvent[] {
    const ev: SimEvent[] = [];
    // fed only when called home (not while waiting for take-off), and only once the sleigh has slowed down
    const atPole = this.target < 0 && this.v < FLUSH_V * 2 && gcDist(this.p, NORTH_V) < 200;
    if (this.flushing && this.v > FLUSH_V) {
      this.flushing = false;
      if (authoritative) ev.push({ type: 'toast', text: 'Too fast – the reindeer stopped flushing waste' });
    }
    for (let i = 0; i < DEER.length; i++) {
      if (this.started) {
        const burn = Math.min(this.food[i], burnRate(i, this.thrust) * dt);
        this.food[i] -= burn;
        this.waste[i] = Math.min(WASTE_L, this.waste[i] + burn * WASTE_PER_KG * KIDNEY[i]);
      }
      if (atPole) this.food[i] = Math.min(STOMACH_KG, this.food[i] + FEED_RATE * dt);
      if (atPole || this.flushing) this.waste[i] = Math.max(0, this.waste[i] - FLUSH_RATE * dt);
    }
    if (this.flushing && this.waste.every(w => w <= 0)) {
      this.flushing = false;
      if (authoritative) ev.push({ type: 'toast', text: 'All the reindeer have flushed their waste' });
    }
    return ev;
  }

  private flush(): SimEvent[] {
    if (this.flushing) { this.flushing = false; return []; }
    if (this.v > FLUSH_V) return [{ type: 'toast', text: `Slow below ${FLUSH_V} km/s to flush waste` }];
    this.flushing = true;
    return [{ type: 'toast', text: 'The reindeer are flushing waste' }];
  }

  /** Back to the North Pole with a full sack, every city waiting and the clock at zero. */
  private restart(): SimEvent[] {
    const t = this.t;
    this.load(new Sim().snapshot());
    this.t = t; // the animation clock keeps running
    return [];
  }

  private start(): SimEvent[] {
    if (this.started) return [];
    this.started = true;
    this.pickTarget();
    return [{ type: 'toast', text: `First stop: ${placeOf(this.target).n}` }];
  }

  /**
   * The stops after the current target, as the game will pick them: each time the nearest city
   * without a gift, and the North Pole when the sack runs out. A city index, or -1 for the North Pole.
   */
  upcoming(n = 3): number[] {
    const out: number[] = [];
    const done = [...this.done];
    let at = this.target, sack = this.sack;
    if (at < 0 && done.every(Boolean)) return out;
    while (out.length < n) {
      if (at >= 0) { done[at] = true; sack--; }
      else sack = SACK; // refilled at the North Pole
      let next = -1;
      if (sack > 0) {
        const from = vOf(at);
        let best = Infinity;
        done.forEach((d, i) => {
          if (d) return;
          const km = gcDist(from, CITY_V[i]);
          if (km < best) { best = km; next = i; }
        });
        if (next < 0) break; // every city has its gift
      }
      out.push(next);
      at = next;
    }
    return out;
  }

  private pickTarget(skip?: number): SimEvent[] {
    if (this.sack <= 0) { this.target = -1; return []; }
    const open = CITIES.map((_, i) => i).filter(i => !this.done[i] && i !== skip);
    if (!open.length) {
      this.target = -1;
      return [{ type: 'toast', text: 'Every city has its gifts – merry Christmas!' }];
    }
    open.sort((a, b) => gcDist(this.p, CITY_V[a]) - gcDist(this.p, CITY_V[b]));
    this.target = open[0];
    return [];
  }

  private drop(): SimEvent[] {
    if (!this.started) return [];
    if (this.sack <= 0) return [{ type: 'toast', text: 'The sack is empty – fly to the North Pole for more' }];
    this.sack--;
    const ev: SimEvent[] = [{
      type: 'gift', p: this.p.toArray(), f: this.f.toArray(), alt: this.alt, v: this.v,
      color: [0x2f9e5b, 0x2f6ad1, 0xc21a26][this.sack % 3]
    }];
    const place = placeOf(this.target), d = gcDist(this.p, vOf(this.target));
    if (this.target < 0) {
      ev.push({ type: 'toast', text: 'The gift landed at the workshop – it does not count' });
    } else if (d <= HIT_KM) {
      this.done[this.target] = true;
      this.delivered++;
      this.leg++;
      ev.push({ type: 'toast', text: `Gift delivered in ${place.n}!` });
      ev.push(...this.pickTarget());
      if (this.done.every(Boolean)) this.finished = true;
    } else {
      this.missed++;
      ev.push({ type: 'toast', text: `Missed – ${Math.round(d)} km from ${place.n}. Get inside the ring.` });
    }
    if (this.sack === 0 && this.target >= 0) {
      this.target = -1;
      ev.push({ type: 'toast', text: 'The sack is empty – heading for the North Pole' });
    }
    return ev;
  }

  snapshot(): Snapshot {
    return {
      p: this.p.toArray(), f: this.f.toArray(),
      alt: this.alt, v: this.v, thrust: this.thrust, thrustCmd: this.thrustCmd,
      rud: this.rud, rudCmd: this.rudCmd, rot: this.rot, climb: this.climb, pitch: this.pitch, roll: this.roll,
      auto: this.auto, sack: this.sack, delivered: this.delivered, missed: this.missed,
      target: this.target, done: [...this.done], started: this.started, t: this.t, leg: this.leg,
      time: this.time, finished: this.finished,
      food: [...this.food], waste: [...this.waste], flushing: this.flushing,
      inp: { ...this.inp }
    };
  }

  load(s: Snapshot) {
    const { p, f, done, inp, food, waste, ...rest } = s;
    this.p.fromArray(p);
    this.f.fromArray(f);
    this.done = [...done];
    if (food) this.food = [...food];
    if (waste) this.waste = [...waste];
    this.inp = { ...inp };
    Object.assign(this, rest);
  }
}
