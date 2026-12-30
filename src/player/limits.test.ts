import { describe, expect, it } from 'vitest';
import { landSpaceOf } from '../world/land-space';
import { stepBody, type BodyInput, type Host, type Surroundings } from './body';
import { createBody, type Body, type Frame } from './frames';
import { withHands } from './limits';
import { MOVE_SPEED, RUN_SPEED, STEP_TIME } from './player';
import { floor, wall } from './test-ship';
import { CARGO_WALK } from './water';

const RUN: BodyInput = { moveX: 0, moveY: 1, run: true };
const land = landSpaceOf({ terrainAt: () => -30, slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) });
const deck = { floors: [floor('main', -20, 20, 2, 3)], ramps: [], walls: [wall(3, -20, 3, 20, 1.5, 3), wall(-3, -20, -3, 20, 1.5, 3)], blocks: [] };
/** Convés comprido, com amurada de 1 m, num navio a 7 m/s que balança. */
const rolling: Frame = { id: 'ship', poseAt: (t) => ({ x: 0, z: -7 * t, heading: 0.1 * Math.sin(t / 5), y: Math.sin(t), pitch: 0.1 * Math.sin(t), roll: 0.2 * Math.sin(0.9 * t) }) };
const ship = (frame: Frame): Host => ({ frame, solid: null, space: deck, holds: (x, _, z) => Math.abs(x) < 3 && Math.abs(z) < 20, brim: () => 3 });
const around: Surroundings = { land, waterAt: () => 0, hosts: [ship(rolling)] };

function run(body: Body, input: BodyInput, seconds: number, from = 0, visit?: (now: Body) => void): Body {
  for (let i = 1; i <= Math.round(seconds / STEP_TIME); i++) {
    ({ body } = stepBody(body, input, around, from + i * STEP_TIME));
    visit?.(body);
  }
  return body;
}

describe('o que as mãos deixam o corpo fazer', () => {
  it('com um posto assumido, nada: as teclas são dele', () => {
    expect(withHands({ ...RUN, jump: true, dive: true, use: true, burden: 'item' }, 'held')).toEqual({ input: { moveX: 0, moveY: 0, burden: 'item' }, letsGo: false });
  });

  it('puxando algo, anda-se como antes, e correr ou saltar larga o trabalho', () => {
    const letsGo = (input: BodyInput) => withHands(input, 'work').letsGo;
    expect(letsGo({ moveX: 0, moveY: 1 })).toBe(false);
    expect(letsGo({ moveX: 0, moveY: 0, run: true })).toBe(false);
    expect(letsGo(RUN)).toBe(true);
    expect(letsGo({ moveX: 0, moveY: 0, jump: true })).toBe(true);
    expect(withHands(RUN, null)).toEqual({ input: RUN, letsGo: false });
  });

  it('com um item se corre e se salta; com carga, só se anda, a 70%', () => {
    const body = createBody('ship', 0, 2, 10);
    expect(-run(body, { ...RUN, burden: 'item' }, 0.5).vz).toBeCloseTo(RUN_SPEED);
    expect(run(body, { ...RUN, jump: true, burden: 'item' }, 0.3).y).toBeGreaterThan(2.7);
    const cargo = run(body, { ...RUN, jump: true, burden: 'cargo' }, 0.5);
    expect(-cargo.vz).toBeCloseTo(MOVE_SPEED * CARGO_WALK);
    expect(cargo.y).toBe(2);
  });
});

describe('salto no navio em marcha e balanço', () => {
  it('quem salta parado cai no mesmo lugar', () => {
    for (const t of [0, 1.7, 4]) expect(run(createBody('ship', 1, 2, 0), { moveX: 0, moveY: 0, jump: true }, 1, t)).toMatchObject({ x: 1, y: 2, z: 0, grounded: true });
  });

  it('por cima da amurada, vai ao mundo com a velocidade do navio e não a perde no ar', () => {
    const east = createBody('ship', 1.2, 2, 0, -Math.PI / 2);
    const out = run(run(east, RUN, 0.1), { ...RUN, jump: true }, 0.6, 0.1);
    expect(out).toMatchObject({ frame: 'world', mode: 'air' });
    expect(out.vz).toBeLessThan(-6);
    expect(run(out, { moveX: 0, moveY: 0 }, 0.3, 0.7).vz).toBeLessThan(-6);
  });

  it('andando ou correndo contra a amurada, ninguém sai', () => {
    run(createBody('ship', 0, 2, 0, -1), RUN, 6, 0, (now) => expect(now.frame).toBe('ship'));
  });

  it('com carga, só junto da amurada e olhando para fora se passa ao mar', () => {
    const jump: BodyInput = { moveX: 0, moveY: 0, jump: true, burden: 'cargo' };
    expect(run(createBody('ship', 2.7, 2, 0, -Math.PI / 2), jump, 0.7).frame).toBe('world');
    expect(run(createBody('ship', 2.7, 2, 0, Math.PI / 2), jump, 0.7)).toMatchObject({ frame: 'ship', y: 2 });
    expect(run(createBody('ship', 1, 2, 0, -Math.PI / 2), jump, 0.7)).toMatchObject({ frame: 'ship', y: 2 });
  });
});
