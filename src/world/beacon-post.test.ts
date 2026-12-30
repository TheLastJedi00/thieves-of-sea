import { describe, expect, it } from 'vitest';
import { nextDawn } from '../atmosphere/day';
import { stepBody, type Surroundings } from '../player/body';
import { createBody } from '../player/frames';
import type { HoldTask } from '../player/hold-task';
import { EYE_HEIGHT, STEP_TIME } from '../player/player';
import { targetFor } from '../player/targets';
import type { Burden } from '../player/water';
import { beaconPrompt, FIXTURES, LIGHTING_TIME, tendBeacon } from './beacon-post';
import { landSpace } from './land-space';
import { BEACON, type LitAt } from './lighthouse';
import { CHAMBER, FIRE } from './pieces/tower';

const MIDNIGHT = 24 * 60 * 21_500;
const BEACON_POST = { kind: 'beacon', index: 0, frame: 'world' } as const;

/** Segura por `seconds` a partir de `from`, a 60 quadros por segundo, com o alvo que `aim` diz. */
function hold(seconds: number, { litAt = null, burden = 'free', from = MIDNIGHT, aim = () => true }: { litAt?: LitAt; burden?: Burden; from?: number; aim?: (s: number) => boolean } = {}) {
  let state: { task: HoldTask | null; litAt: LitAt } = { task: null, litAt };
  for (let i = 0; i <= Math.round(seconds * 60); i++) state = tendBeacon(state.task, state.litAt, burden, { target: aim(i / 60) ? BEACON_POST : null, pressed: i === 0, held: true }, from + i / 60);
  return state;
}

describe('acender o farol', () => {
  it('leva 3 s segurando, com as mãos livres ou um item, e guarda o instante', () => {
    for (const burden of ['free', 'item'] as const) {
      expect(hold(LIGHTING_TIME - 0.05, { burden })).toMatchObject({ litAt: null, task: { startedAt: MIDNIGHT } });
      const lit = hold(LIGHTING_TIME, { burden });
      expect(lit).toEqual({ task: null, litAt: expect.closeTo(MIDNIGHT + LIGHTING_TIME, 3) });
      expect(JSON.parse(JSON.stringify(lit))).toEqual(lit);
    }
  });

  it('soltar ou sair da mira cancela e zera', () => {
    expect(hold(3.2, { aim: (s) => s < 1.5 || s > 1.6 })).toEqual({ task: null, litAt: null });
    const { task } = hold(2);
    const released = tendBeacon(task, null, 'free', { target: BEACON_POST, pressed: false, held: false }, MIDNIGHT + 2.1);
    expect(released.task).toBeNull();
    const again = tendBeacon(null, null, 'free', { target: BEACON_POST, pressed: true, held: true }, MIDNIGHT + 2.2);
    expect(again.task!.startedAt).toBe(MIDNIGHT + 2.2);
  });

  it('com carga nas mãos, não acende nem oferece', () => {
    expect(hold(5, { burden: 'cargo' })).toEqual({ task: null, litAt: null });
    expect(beaconPrompt(null, 'cargo', MIDNIGHT)).toEqual({ title: 'Farol do Norte · apagado' });
  });

  it('aceso, não oferece ação nem se renova; no amanhecer seguinte, volta a se oferecer', () => {
    const litAt = MIDNIGHT + 60;
    expect(hold(5, { litAt, from: litAt + 10 })).toEqual({ task: null, litAt });
    expect(beaconPrompt(litAt, 'free', litAt + 10)).toEqual({ title: 'Farol do Norte · aceso' });
    const dawn = nextDawn(litAt);
    expect(beaconPrompt(litAt, 'free', dawn)).toEqual({ title: 'Farol do Norte · apagado', interact: { label: 'Acender', hold: true } });
    expect(hold(LIGHTING_TIME, { litAt, from: dawn + 1 }).litAt).toBeCloseTo(dawn + 1 + LIGHTING_TIME, 3);
  });
});

describe('o posto na câmara do fogo', () => {
  /** Em pé na câmara, a `side` metros do fogo para leste, olhando para ele. */
  const beside = (side: number) => {
    const b = createBody('world', BEACON!.x + side, BEACON!.y - FIRE + CHAMBER, BEACON!.z, (Math.sign(side) * Math.PI) / 2);
    return { ...b, pitch: -0.2 };
  };

  it('responde a quem está em pé junto da fogueira, dos dois lados, e não a quem está de costas ou em baixo', () => {
    for (const side of [1.3, -1.3]) {
      const body = beside(side);
      expect(targetFor(body, null, [], FIXTURES, MIDNIGHT)).toMatchObject(BEACON_POST);
      expect(targetFor({ ...body, yaw: -body.yaw }, null, [], FIXTURES, MIDNIGHT)).toBeNull();
      expect(targetFor({ ...body, y: body.y - CHAMBER, pitch: 1.3 }, null, [], FIXTURES, MIDNIGHT)).toBeNull();
    }
  });

  it('há piso ali, e o corpo fica em pé', () => {
    const around: Surroundings = { land: landSpace(), waterAt: () => 0 };
    let body = beside(1.3);
    for (let i = 1; i < 60; i++) ({ body } = stepBody(body, { moveX: 0, moveY: 0 }, around, i * STEP_TIME));
    expect(body.grounded).toBe(true);
    expect(body.y + EYE_HEIGHT).toBeCloseTo(BEACON!.y - FIRE + CHAMBER + EYE_HEIGHT, 1);
  });
});
