import { describe, expect, it } from 'vitest';
import { canReturn, CURRENT_HOLD, CURRENT_WAIT, holdCurrent, isBusy, offersCurrent, returnLeft, stepReturn, type Return, type Waiting } from './current';
import { createBody, WORLD, type Body, type Frame } from './frames';
import type { HoldTask } from './hold-task';
import { breathe, burn, createVitals, heal, hurt } from './vitals';

const T = 31_400_000;
const ship: Frame = { id: 'mine', poseAt: () => ({ x: 1000, y: 0, z: -500, heading: 1, pitch: 0, roll: 0 }) };
const swimmer = (away: number, mode: Body['mode'] = 'swim'): Body => ({ ...createBody(WORLD.id, 1000 + away, -1.4, -500), mode, grounded: false });
const calm: Waiting = { vitals: createVitals(), away: true, moved: false, fought: false };

describe('oferta da corrente', () => {
  it('na água, a mais de 60 m do navio', () => {
    expect(offersCurrent(swimmer(61), ship, T)).toBe(true);
    expect(offersCurrent(swimmer(61, 'dive'), ship, T)).toBe(true);
    expect(offersCurrent(swimmer(59), ship, T)).toBe(false);
    expect(offersCurrent({ ...swimmer(900), mode: 'walk' }, ship, T)).toBe(false);
  });

  it('pelo botão, a qualquer distância, mas só vivo e fora do próprio navio', () => {
    expect(canReturn(swimmer(3), 'mine', createVitals())).toBe(true);
    expect(canReturn(createBody('other', 0, 0, 0), 'mine', createVitals())).toBe(true);
    expect(canReturn(createBody('mine', 0, 0, 0), 'mine', createVitals())).toBe(false);
    expect(canReturn(swimmer(900), 'mine', hurt(createVitals(), 100, 'fall', T))).toBe(false);
  });

  it('pede 2 s segurando E, com toque novo; sair do lugar da oferta cancela', () => {
    const start = () => holdCurrent(null, true, { pressed: true, held: true }, T).task;
    const held = { pressed: false, held: true };
    expect(holdCurrent(start(), true, held, T + CURRENT_HOLD - 0.05)).toMatchObject({ done: false, task: { startedAt: T } });
    expect(holdCurrent(start(), true, held, T + CURRENT_HOLD)).toEqual({ task: null, done: true });
    expect(holdCurrent(start(), false, held, T + 1)).toEqual({ task: null, done: false });
    expect(holdCurrent(start(), true, { pressed: false, held: false }, T + 1)).toEqual({ task: null, done: false });
    const none: HoldTask | null = null;
    expect(holdCurrent(none, true, held, T).task).toBeNull();
  });
});

describe('espera', () => {
  const trip: Return = { since: T };

  it('dura 10 s, em qualquer taxa de quadros, e chega uma vez', () => {
    for (const fps of [20, 60, 144]) {
      let now: Return | null = trip;
      const arrivals: number[] = [];
      for (let i = 1; i <= 12 * fps; i++) {
        const step = stepReturn(now, calm, T + i / fps);
        now = step.trip;
        if (step.arrived) arrivals.push(i / fps);
      }
      expect(arrivals, `${fps}`).toHaveLength(1);
      expect(arrivals[0]).toBeGreaterThanOrEqual(CURRENT_WAIT - 1e-6);
      expect(arrivals[0]).toBeLessThan(CURRENT_WAIT + 1 / fps + 1e-6);
    }
    expect(returnLeft(trip, T + 4)).toBeCloseTo(6);
    expect(returnLeft(trip, T + 40)).toBe(0);
  });

  it('mover-se, lutar, subir ao navio e morrer a cancelam', () => {
    const cancel: Partial<Waiting>[] = [{ moved: true }, { fought: true }, { away: false }, { vitals: hurt(createVitals(), 100, 'fall', T - 1) }];
    for (const change of cancel) expect(stepReturn(trip, { ...calm, ...change }, T + 5)).toEqual({ trip: null, arrived: false });
  });

  it('o dano sofrido na espera a cancela, mesmo curado depois; o de antes, não', () => {
    const before = hurt(createVitals(), 30, 'fall', T - 1);
    expect(stepReturn(trip, { ...calm, vitals: before }, T + CURRENT_WAIT)).toEqual({ trip: null, arrived: true });
    const during = heal(hurt(createVitals(), 30, 'ball', T + 2), 50, T + 3);
    expect(stepReturn(trip, { ...calm, vitals: during }, T + 5)).toEqual({ trip: null, arrived: false });
    // Lava e afogamento, que ferem por segundo.
    const drowning = breathe(createVitals(), true, T - 25);
    expect(stepReturn(trip, { ...calm, vitals: drowning }, T + 4).trip).toBe(trip);
    expect(stepReturn(trip, { ...calm, vitals: drowning }, T + 6)).toEqual({ trip: null, arrived: false });
    expect(stepReturn(trip, { ...calm, vitals: burn(createVitals(), true, T + 1) }, T + 1).trip).toBeNull();
  });

  it('andar, saltar e mergulhar são mover-se; olhar em volta, não', () => {
    expect(isBusy({ moveX: 0, moveY: 0 })).toBe(false);
    for (const input of [{ moveX: 0.2, moveY: 0 }, { moveX: 0, moveY: -1 }, { moveX: 0, moveY: 0, jump: true }, { moveX: 0, moveY: 0, dive: true }]) expect(isBusy(input)).toBe(true);
  });
});
