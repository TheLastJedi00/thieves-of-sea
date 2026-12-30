import { describe, expect, it } from 'vitest';
import { NO_ACTIONS, type ActionStates } from '../input/actions';
import { OPEN_HANDS, stepGrasp, type Grasp } from './grasp';

const act = (held: boolean, pressed = false): ActionStates => ({ ...NO_ACTIONS, interact: { held, pressed } });
const HELM = { kind: 'helm' } as const;
const LADDER = { kind: 'ladder' } as const;

describe('a tecla de usar, entre a escada e os postos', () => {
  it('apertada sem posto na mira ou diante de uma escada, agarra, e segue agarrando enquanto segura', () => {
    for (const target of [null, LADDER]) {
      const first = stepGrasp(OPEN_HANDS, act(true, true), target, false);
      expect(first.use).toBe(true);
      // Um posto que passa pela mira não a tira da escada que vem chegando.
      const next = stepGrasp(first.grasp, act(true), HELM, false);
      expect(next.use).toBe(true);
      expect(stepGrasp(next.grasp, act(false), null, false).use).toBe(false);
    }
  });

  it('apertada num posto, é dele, mesmo que a mira escape para uma escada', () => {
    const first = stepGrasp(OPEN_HANDS, act(true, true), HELM, false);
    expect(first).toMatchObject({ use: false, actions: act(true, true) });
    expect(stepGrasp(first.grasp, act(true), LADDER, false).use).toBe(false);
  });

  it('um toque mais curto que o quadro ainda agarra, uma vez', () => {
    const tap = stepGrasp(OPEN_HANDS, act(false, true), null, false);
    expect(tap.use).toBe(true);
    expect(stepGrasp(tap.grasp, act(false), null, false).use).toBe(false);
  });

  it('quem larga o trabalho para correr só o retoma apertando de novo', () => {
    const slipped = stepGrasp(OPEN_HANDS, act(true), HELM, true);
    expect(slipped.actions).toBe(NO_ACTIONS);
    let grasp: Grasp = slipped.grasp;
    for (let i = 0; i < 3; i++) {
      const next = stepGrasp(grasp, act(true), HELM, false);
      expect(next.actions).toBe(NO_ACTIONS);
      grasp = next.grasp;
    }
    expect(stepGrasp(grasp, act(true, true), HELM, false).actions.interact.pressed).toBe(true);
    expect(stepGrasp(stepGrasp(grasp, act(false), HELM, false).grasp, act(true), HELM, false).actions.interact.held).toBe(true);
  });
});
