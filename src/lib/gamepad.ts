import { noInput, type Action, type Input } from './sim';

export type PadKind = 'xbox' | 'nintendo' | 'annen';

/**
 * Buttons by the letter printed on them. With the browser's "standard" mapping the index
 * follows the button's position, and Nintendo controllers have A/B and X/Y swapped
 * compared with Xbox: Xbox has A at the bottom, Nintendo has A on the right.
 */
const FACE: Record<PadKind, { a: number; x: number; y: number }> = {
  xbox: { a: 0, x: 2, y: 3 },
  nintendo: { a: 1, x: 3, y: 2 },
  annen: { a: 0, x: 2, y: 3 }
};
const LB = 4, RB = 5, LT = 6, RT = 7, START = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
const DEAD = 0.5;

export function padKind(id: string): PadKind {
  if (/nintendo|057e|pro controller|joy-?con|switch/i.test(id)) return 'nintendo';
  if (/xbox|xinput|045e|microsoft/i.test(id)) return 'xbox';
  return 'annen';
}

export const PAD_NAME: Record<PadKind, string> = { xbox: 'Xbox', nintendo: 'Nintendo', annen: 'Spill' };

/**
 * Reads every connected gamepad each frame and turns it into the same held controls and
 * one-shot actions the keyboard gives.
 *
 * Left stick or d-pad: left/right steers, up/down sets thrust. RB/RT or right stick up climbs,
 * LB/LT or right stick down sinks. A drops a gift, X toggles autopilot, Y picks the next
 * target and Start/+ starts the journey.
 */
export class Gamepads {
  private prev = new Map<number, boolean[]>();

  poll(): { inp: Input; actions: Action[]; pads: Gamepad[] } {
    const inp = noInput();
    const actions: Action[] = [];
    const pads = (navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p && p.connected);
    const seen = new Set<number>();
    for (const p of pads) {
      seen.add(p.index);
      const btn = (i: number) => {
        const b = p.buttons[i];
        return !!b && (b.pressed || b.value > DEAD);
      };
      const ax = (i: number) => p.axes[i] ?? 0;
      const std = p.mapping === 'standard';
      const f = FACE[padKind(p.id)];

      inp.left ||= ax(0) < -DEAD || (std && btn(LEFT));
      inp.right ||= ax(0) > DEAD || (std && btn(RIGHT));
      inp.thrUp ||= ax(1) < -DEAD || (std && btn(UP));
      inp.thrDown ||= ax(1) > DEAD || (std && btn(DOWN));
      if (std) {
        inp.climb ||= btn(RB) || btn(RT) || ax(3) < -DEAD;
        inp.sink ||= btn(LB) || btn(LT) || ax(3) > DEAD;
      }

      // Without the standard mapping we cannot know the layout, so only the face buttons are used.
      const now = p.buttons.map((_, i) => btn(i));
      const was = this.prev.get(p.index) ?? [];
      const hit = (i: number) => now[i] && !was[i];
      if (hit(f.a)) actions.push('drop');
      if (hit(f.x)) actions.push('auto');
      if (hit(f.y)) actions.push('next');
      if (std && hit(START)) actions.push('start');
      if (!actions.length && now.some((b, i) => b && !was[i])) actions.push('start');
      this.prev.set(p.index, now);
    }
    for (const i of this.prev.keys()) if (!seen.has(i)) this.prev.delete(i);
    return { inp, actions, pads };
  }

  /** A short buzz on controllers that support it. */
  rumble(pads: Gamepad[], ms = 90, strength = 0.5) {
    for (const p of pads) {
      const v = (p as Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }).vibrationActuator;
      v?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength })?.catch(() => {});
    }
  }
}
