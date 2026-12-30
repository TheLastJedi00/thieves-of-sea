import { describe, expect, it } from 'vitest';
import { holdProgress, stepHold, type Hold, type HoldTask } from './hold-task';

const BEACON = { kind: 'beacon', index: 0, frame: 'world' } as const;
const press: Hold = { target: BEACON, pressed: true, held: true, duration: 3 };
const hold: Hold = { ...press, pressed: false };
const started = stepHold(null, press, 100).task;

describe('segurar para concluir', () => {
  it('conclui uma vez, no fim do tempo, em qualquer taxa de quadros', () => {
    expect(started).toEqual({ station: BEACON, startedAt: 100, duration: 3 });
    for (const fps of [20, 60, 144]) {
      let task: HoldTask | null = started;
      let done = 0;
      for (let i = 1; i <= 5 * fps; i++) {
        const step = stepHold(task, hold, 100 + i / fps);
        task = step.task;
        if (step.done) {
          done++;
          expect(i / fps).toBeGreaterThanOrEqual(3 - 1e-6);
          expect(i / fps).toBeLessThan(3 + 1 / fps + 1e-6);
        }
      }
      expect(done, `${fps} fps`).toBe(1);
    }
    expect(holdProgress(started!, 101.5)).toBeCloseTo(0.5);
    expect(holdProgress(started!, 200)).toBe(1);
  });

  it('soltar, sair da mira ou trocar de alvo cancela e zera', () => {
    for (const change of [{ held: false }, { target: null }, { target: { ...BEACON, index: 1 } }, { target: { ...BEACON, frame: 'sloop' } }]) {
      expect(stepHold(started, { ...hold, ...change }, 102.9)).toEqual({ task: null, done: false });
    }
  });

  it('só começa com um toque novo sobre o alvo', () => {
    expect(stepHold(null, hold, 100).task).toBeNull();
    expect(stepHold(null, { ...press, target: null }, 100).task).toBeNull();
  });
});
