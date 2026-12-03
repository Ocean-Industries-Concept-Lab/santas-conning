import { fmtPos } from './geo';
import { deerPower, HIT_KM, mergeInputs, teamPower, wasteEffect, noInput, Sim, type Action, type Input, type SimEvent, type Snapshot } from './sim';
import type { SkyScene } from './scene';
import { Gamepads, PAD_NAME, padKind, type PadKind } from './gamepad';

/** Which part of the app this window shows. */
export type View = 'combined' | 'view' | 'conning' | 'ballast' | 'ecdis';
export type Theme = 'bright' | 'day' | 'dusk' | 'night';
export const THEMES: Theme[] = ['bright', 'day', 'dusk', 'night'];

type Msg =
  | { t: 'hello'; from: string; view: View }
  | { t: 'bye'; from: string }
  | { t: 'state'; from: string; snap: Snapshot }
  | { t: 'events'; from: string; ev: SimEvent[] }
  | { t: 'input'; from: string; inp: Input }
  | { t: 'action'; from: string; a: Action }
  | { t: 'theme'; from: string; v: Theme };

export interface Ui {
  started: boolean; auto: boolean;
  hdg: number; brg: number; rot: number; v: number; alt: number;
  thrust: number; thrustCmd: number; rud: number; rudCmd: number;
  pitch: number; roll: number; t: number;
  dist: number; eta: number | null; inZone: boolean; home: boolean;
  target: string; targetSub: string; leg: number; pos: string;
  sack: number; delivered: number; missed: number; done: boolean[];
  /** The three stops after the current target: city indexes, -1 for the North Pole. */
  upcoming: number[];
  /** Seconds on the clock, and whether every city has its gift so the clock has stopped. */
  time: number; finished: boolean;
  /** Per deer: lichen in the stomach (kg) and waste in the bladder (l). */
  food: number[]; waste: number[]; flushing: boolean;
  /** How hard each deer can pull (0–1), and the team together. */
  power: number[]; teamPower: number;
  /** Top speed lost to the waste (0–1), and the heel and trim it gives (deg). */
  speedLoss: number; heel: number; trimDeg: number;
}

const CHANNEL = 'santas-conning';
const LOCK = 'santas-conning-sim';
const KEYMAP: Record<string, keyof Input> = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'thrUp', ArrowDown: 'thrDown',
  w: 'climb', W: 'climb', PageUp: 'climb', s: 'sink', S: 'sink', PageDown: 'sink'
};
const ACTIONS: Record<string, Action> = { ' ': 'drop', a: 'auto', A: 'auto', t: 'next', T: 'next', p: 'flush', P: 'flush' };

/**
 * Runs the game in this window and keeps it in step with other windows of the same app.
 *
 * Exactly one window owns the simulation at a time (a Web Lock decides which). It applies
 * input from every window and broadcasts snapshots ~30 times a second; the other windows run
 * the same physics between snapshots so motion stays smooth. A window that is hidden hands
 * the simulation over to a visible one, because hidden windows get no animation frames.
 */
class Game {
  readonly id = Math.random().toString(36).slice(2);
  readonly sim = new Sim();
  view = $state<View>('combined');
  role = $state<'leader' | 'follower'>('follower');
  peers = $state<{ id: string; view: View }[]>([]);
  theme = $state<Theme>('night');
  toastText = $state('');
  toastOn = $state(false);
  ui = $state<Ui>(this.makeUi());
  /** Kind of the first connected game controller, or null when none is connected. */
  pad = $state<PadKind | null>(null);

  private ch: BroadcastChannel | null = null;
  private scene: SkyScene | null = null;
  private localKeys = noInput();
  private padKeys = noInput();
  private gamepads = new Gamepads();
  private padList: Gamepad[] = [];
  private remote = new Map<string, { inp: Input; at: number }>();
  private peerSeen = new Map<string, { view: View; at: number }>();
  private release: (() => void) | null = null;
  private abort: AbortController | null = null;
  private contending = false;
  private last = 0;
  private sendAcc = 0;
  private uiAcc = 0;
  private toastTimer = 0;
  private started = false;

  init(view: View) {
    if (this.started) { this.view = view; this.hello(); return; }
    this.started = true;
    this.view = view;
    try {
      const t = localStorage.getItem('santas-conning-theme') as Theme | null;
      if (t && THEMES.includes(t)) this.theme = t;
    } catch { /* storage unavailable */ }
    document.documentElement.setAttribute('data-obc-theme', this.theme);

    if ('BroadcastChannel' in window) {
      this.ch = new BroadcastChannel(CHANNEL);
      this.ch.onmessage = e => this.onMessage(e.data as Msg);
    }
    this.hello();
    setInterval(() => this.heartbeat(), 1000);
    addEventListener('pagehide', () => { this.post({ t: 'bye', from: this.id }); this.release?.(); });
    document.addEventListener('visibilitychange', () => this.onVisibility());
    addEventListener('keydown', e => this.onKey(e, true));
    addEventListener('keyup', e => this.onKey(e, false));
    addEventListener('blur', () => { this.localKeys = noInput(); this.sendInput(); });
    addEventListener('gamepadconnected', e => {
      this.handle([{ type: 'toast', text: `${PAD_NAME[padKind(e.gamepad.id)]} controller connected` }]);
    });
    addEventListener('gamepaddisconnected', () => this.handle([{ type: 'toast', text: 'Controller disconnected' }]));
    this.contend();
    requestAnimationFrame(t => { this.last = t; this.frame(t); });
  }

  attachScene(s: SkyScene | null) { this.scene = s; }

  /** Split this window into two: this one shows the 3D view, a new window shows the conning. */
  openSplit(other: 'conning' | 'view') {
    const url = location.href.split('#')[0] + '#' + other;
    window.open(url, 'santas-conning-' + other, 'popup=yes,width=1280,height=800');
    location.hash = other === 'conning' ? 'view' : 'conning';
  }

  setTheme(v: Theme, broadcast = true) {
    if (!THEMES.includes(v)) return;
    this.theme = v;
    document.documentElement.setAttribute('data-obc-theme', v);
    try { localStorage.setItem('santas-conning-theme', v); } catch { /* ignore */ }
    if (broadcast) this.post({ t: 'theme', from: this.id, v });
  }

  /** Touch controls and buttons. */
  press(k: keyof Input, down: boolean) {
    if (down && !this.sim.started) this.action('start');
    this.localKeys[k] = down;
    this.sendInput();
  }

  action(a: Action) {
    if (this.role === 'leader') this.emit(this.sim.act(a));
    else this.post({ t: 'action', from: this.id, a });
  }

  // ---------- internals ----------

  private post(m: Msg) { this.ch?.postMessage(m); }

  private hello() { this.post({ t: 'hello', from: this.id, view: this.view }); }

  private heartbeat() {
    this.hello();
    const now = performance.now();
    for (const [id, p] of this.peerSeen) if (now - p.at > 3500) this.peerSeen.delete(id);
    this.updatePeers();
    if (this.role !== 'leader') this.sendInput(); // keep held keys alive at the owner
  }

  private updatePeers() {
    this.peers = [...this.peerSeen].map(([id, p]) => ({ id, view: p.view }));
  }

  private onMessage(m: Msg) {
    if (m.from === this.id) return;
    const now = performance.now();
    switch (m.t) {
      case 'hello': {
        const known = this.peerSeen.has(m.from);
        this.peerSeen.set(m.from, { view: m.view, at: now });
        if (!known) {
          this.updatePeers();
          this.hello();
          if (this.role === 'leader') this.post({ t: 'state', from: this.id, snap: this.sim.snapshot() });
          if (this.role === 'leader' && document.hidden) this.handOver();
        }
        break;
      }
      case 'bye':
        this.peerSeen.delete(m.from);
        this.remote.delete(m.from);
        this.updatePeers();
        break;
      case 'state':
        if (this.role !== 'leader') this.sim.load(m.snap);
        break;
      case 'events':
        this.handle(m.ev);
        break;
      case 'input':
        this.remote.set(m.from, { inp: m.inp, at: now });
        break;
      case 'action':
        if (this.role === 'leader') this.emit(this.sim.act(m.a));
        break;
      case 'theme':
        this.setTheme(m.v, false);
        break;
    }
  }

  private async contend() {
    if (this.contending || document.hidden) return;
    const locks = (navigator as Navigator & { locks?: LockManager }).locks;
    if (!locks) { this.role = 'leader'; return; }
    this.contending = true;
    this.abort = new AbortController();
    try {
      await locks.request(LOCK, { signal: this.abort.signal }, () => {
        this.role = 'leader';
        this.remote.clear();
        return new Promise<void>(res => (this.release = res));
      });
    } catch { /* aborted while waiting */ }
    this.release = null;
    this.contending = false;
    this.role = 'follower';
    this.sendInput(); // keys still held here now go to the new owner
  }

  private handOver() {
    if (this.role !== 'leader' || !this.release) return;
    this.post({ t: 'state', from: this.id, snap: this.sim.snapshot() });
    this.release();
  }

  private onVisibility() {
    if (document.hidden) {
      if (this.role === 'leader' && this.peerSeen.size) this.handOver();
      else if (this.role !== 'leader') this.abort?.abort();
    } else {
      this.last = performance.now();
      this.contend();
    }
  }

  private onKey(e: KeyboardEvent, down: boolean) {
    const k = KEYMAP[e.key], a = ACTIONS[e.key];
    if (!k && !a) return;
    e.preventDefault();
    if (down && !this.sim.started) this.action('start');
    if (k) {
      if (this.localKeys[k] !== down) { this.localKeys[k] = down; this.sendInput(); }
    } else if (down && !e.repeat && a) {
      this.action(a);
    }
  }

  private sendInput() {
    if (this.role !== 'leader') this.post({ t: 'input', from: this.id, inp: this.myInput() });
  }

  /** Keyboard, touch and game controllers in this window together. */
  private myInput(): Input {
    return mergeInputs([this.localKeys, this.padKeys]);
  }

  private pollPads() {
    const { inp, actions, pads } = this.gamepads.poll();
    this.padList = pads;
    const kind = pads.length ? padKind(pads[0].id) : null;
    if (kind !== this.pad) this.pad = kind;
    const moved = (Object.keys(inp) as (keyof Input)[]).some(k => inp[k] !== this.padKeys[k]);
    if (!this.sim.started) {
      if (actions.length || Object.values(inp).some(Boolean)) this.action('start');
    } else {
      for (const a of actions) if (a !== 'start') this.action(a);
    }
    if (moved) { this.padKeys = inp; this.sendInput(); }
  }

  private emit(ev: SimEvent[]) {
    if (!ev.length) return;
    this.handle(ev);
    this.post({ t: 'events', from: this.id, ev });
  }

  private handle(ev: SimEvent[]) {
    for (const e of ev) {
      if (e.type === 'gift') this.gamepads.rumble(this.padList);
      if (e.type === 'toast') {
        this.toastText = e.text;
        this.toastOn = true;
        clearTimeout(this.toastTimer);
        this.toastTimer = window.setTimeout(() => (this.toastOn = false), 2600);
      } else {
        this.scene?.handle(e);
      }
    }
  }

  private frame(now: number) {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.pollPads();
    if (this.role === 'leader') {
      const t = performance.now();
      for (const [id, r] of this.remote) if (t - r.at > 2500) this.remote.delete(id);
      const inp = mergeInputs([this.myInput(), ...[...this.remote.values()].map(r => r.inp)]);
      this.emit(this.sim.step(dt, inp, true));
      this.sendAcc += dt;
      if (this.sendAcc > 0.033 && this.peerSeen.size) {
        this.sendAcc = 0;
        this.post({ t: 'state', from: this.id, snap: this.sim.snapshot() });
      }
    } else {
      this.sim.step(dt, this.sim.inp, false);
    }
    this.scene?.render(this.sim, dt);
    this.uiAcc += dt;
    if (this.uiAcc > 0.08) { this.uiAcc = 0; this.ui = this.makeUi(); }
    requestAnimationFrame(t => this.frame(t));
  }

  private makeUi(): Ui {
    const s = this.sim, d = s.derived(), we = wasteEffect(s.waste);
    return {
      started: s.started, auto: s.auto,
      hdg: d.hdg, brg: d.brg, rot: s.rot, v: s.v, alt: s.alt,
      thrust: s.thrust, thrustCmd: s.thrustCmd, rud: s.rud, rudCmd: s.rudCmd,
      pitch: s.pitch, roll: s.roll, t: s.t,
      dist: d.dist, eta: s.v >= 1 ? Math.min(9999, d.dist / s.v) : null,
      inZone: !d.home && d.dist <= HIT_KM, home: d.home,
      target: d.target.n, targetSub: d.home ? d.target.c : `${d.target.c} · drop within ${HIT_KM} km`,
      leg: s.leg, pos: fmtPos(d.lat, d.lon),
      sack: s.sack, delivered: s.delivered, missed: s.missed, done: [...s.done],
      upcoming: s.upcoming(3),
      time: s.time, finished: s.finished,
      food: [...s.food], waste: [...s.waste], flushing: s.flushing,
      power: s.food.map(deerPower), teamPower: teamPower(s.food),
      speedLoss: 1 - we.speed, heel: we.heel, trimDeg: we.trimDeg
    };
  }
}

export const game = new Game();
