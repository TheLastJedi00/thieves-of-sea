import { describe, expect, it } from 'vitest';
import { landSpaceOf } from '../world/land-space';
import { BodySim, stepBody, type BodyInput, type Surroundings } from './body';
import { createBody, type Body } from './frames';
import { MOVE_SPEED, STEP_TIME } from './player';
import { wadeSpeed } from './water';
import { room, floor } from './test-ship';
import { shipSpace, type NavSpace } from './nav';

const DEGREE = Math.PI / 180;
const STILL: BodyInput = { moveX: 0, moveY: 0 };
const FORWARD: BodyInput = { moveX: 0, moveY: 1 };

/** Praia que desce para o norte (-Z) com `degrees` graus, a partir da beira em z = 0. */
const beach = (degrees: number, floorY = -30): NavSpace =>
  landSpaceOf({ terrainAt: (_, z) => Math.max(z * Math.tan(degrees * DEGREE), floorY), slopeAt: () => degrees * DEGREE, soilAt: () => ({ kind: 'sand', heat: 0 }) });
const calm = (land: NavSpace, height = 0): Surroundings => ({ land, waterAt: () => height });

function run(body: Body, input: BodyInput, around: Surroundings, seconds: number, visit?: (now: Body, before: Body, t: number) => void, from = 0): Body {
  for (let i = 1; i <= Math.round(seconds / STEP_TIME); i++) {
    const next = stepBody(body, input, around, from + i * STEP_TIME).body;
    visit?.(next, body, from + i * STEP_TIME);
    body = next;
  }
  return body;
}

describe('vau', () => {
  it('a velocidade cai de 0,5 m a 1,2 m de fundo, até 55%', () => {
    expect([-3, 0, 0.5, 0.85, 1.2, 2].map(wadeSpeed)).toEqual([1, 1, 1, expect.closeTo(0.775), 0.55, 0.55]);
    const flat = (y: number) => landSpaceOf({ terrainAt: () => y, slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) });
    const speed = (y: number) => -run(createBody('world', 0, y, 0), FORWARD, calm(flat(y)), 1).vz;
    expect(speed(-0.4)).toBeCloseTo(MOVE_SPEED);
    expect(speed(-1.19)).toBeCloseTo(MOVE_SPEED * wadeSpeed(1.19));
  });

  it('passa a nadar a 1,2 m de água e volta a andar a 1,0 m, com os olhos sem salto', () => {
    const around = calm(beach(12));
    const depths: number[] = [];
    const visit = (now: Body, before: Body) => {
      expect(Math.abs(now.y - before.y), `altura em z = ${now.z.toFixed(2)}`).toBeLessThan(0.07);
      if (now.mode !== before.mode) depths.push(-around.land.supportAt(now.x, now.z, 0, 0)!.y);
    };
    const out = run(createBody('world', 0, 0, 0), FORWARD, around, 6, visit);
    expect(out.mode).toBe('swim');
    const back = run({ ...out, yaw: Math.PI }, FORWARD, around, 8, visit);
    expect(back.mode).toBe('walk');
    expect(back.y).toBeGreaterThan(0);
    expect(depths).toEqual([expect.closeTo(1.2, 1), expect.closeTo(1, 1)]);
  });

  it('em praias de até 25°, com ondas, entra e sai andando sem ficar alternando', () => {
    for (const degrees of [4, 12, 25]) {
      const around: Surroundings = { ...calm(beach(degrees)), waterAt: (_, z, t) => 0.09 * Math.sin(z / 2 + 1.5 * t) };
      let changes = 0;
      const count = (now: Body, before: Body) => void (changes += now.mode === before.mode ? 0 : 1);
      const out = run(createBody('world', 0, 0.2, 1), FORWARD, around, 16, count);
      expect([out.mode, changes], `${degrees}°`).toEqual(['swim', 1]);
      const back = run({ ...out, yaw: Math.PI }, FORWARD, around, 24, count, 16);
      expect([back.mode, changes], `${degrees}°`).toEqual(['walk', 2]);
    }
  });
});

describe('sair da água numa borda', () => {
  /** Laje com a face em z = -2, a `height` metros do nível do mar, e o fundo a 5 m. */
  const quay = (height: number, extra = {}): NavSpace => shipSpace(room({ floors: [floor('bottom', -50, 50, -5, 50), floor('quay', -8, -2, height, 5)], ...extra, blocks: [{ x0: -5, x1: 5, z0: -8, z1: -2, y0: -5, y1: height }] }));
  const swimmer: Body = { ...createBody('world', 0, 0.25 - 1.7, -1.6), mode: 'swim', grounded: false };
  const climb = (height: number) => run(swimmer, { ...STILL, jump: true }, calm(quay(height)), 0.6, (now, before) => {
    expect(Math.hypot(now.x - before.x, now.y - before.y, now.z - before.z)).toBeLessThan(0.3);
  });

  it('Espaço sobe até 1,0 m acima da água, e não mais', () => {
    expect(climb(0.95)).toMatchObject({ mode: 'walk', grounded: true, y: expect.closeTo(0.95) });
    expect(climb(1.1).mode).toBe('swim');
  });

  it('só diante da borda, e só onde o corpo cabe', () => {
    expect(run({ ...swimmer, yaw: Math.PI }, { ...STILL, jump: true }, calm(quay(0.6)), 0.6).mode).toBe('swim');
    const low = { ...quay(0.6), ceilingAt: () => 2 };
    expect(run(swimmer, { ...STILL, jump: true }, calm(low), 0.6).mode).toBe('swim');
  });
});

describe('BodySim', () => {
  /** Praia, vau, nado e volta, com a entrada trocada a cada segundo do relógio do mar. */
  function trip(fps: number): Body {
    const start = 31_400_000;
    const around: Surroundings = { ...calm(beach(12)), waterAt: (_, z, t) => 0.2 * Math.sin(z / 3 + t) };
    const sim = new BodySim(createBody('world', 0, 0.2, 1), start);
    const inputs: BodyInput[] = [FORWARD, FORWARD, { moveX: 1, moveY: 1 }, { ...FORWARD, dive: true }, { moveX: -1, moveY: 0 }, { moveX: 0, moveY: -1 }, { moveX: 0, moveY: -1, jump: true }, STILL];
    inputs.forEach((input, second) => {
      for (let i = 1; i <= fps; i++) sim.update(start + second + i / fps, input, around);
    });
    return sim.body;
  }

  it('dá o mesmo corpo a 20, 60 e 144 quadros por segundo', () => {
    const reference = trip(60);
    expect(reference.z).toBeLessThan(-3);
    for (const fps of [20, 144]) expect(trip(fps), `${fps} fps`).toEqual(reference);
  });

  it('mostra o corpo no instante do quadro, entre dois passos', () => {
    const around = calm(beach(0));
    const sim = new BodySim({ ...createBody('world', 0, 0, 0), vz: -3 }, 10);
    for (const t of [10.004, 10.02, 10.0312, 10.1]) {
      sim.update(t, FORWARD, around);
      expect(sim.feet(t).z).toBeCloseTo(-3 * (t - 10), 6);
    }
  });

  it('um toque mais curto que um passo não se perde, e um quadro longo é limitado', () => {
    const around = calm(landSpaceOf({ terrainAt: () => -9, slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) }));
    const sim = new BodySim({ ...createBody('world', 0, -1.45, 0), mode: 'swim', grounded: false }, 10);
    sim.update(10.001, STILL, around);
    sim.update(10.003, { ...STILL, dive: true }, around);
    sim.update(10.005, STILL, around);
    sim.update(10.018, STILL, around);
    expect(sim.body.mode).toBe('dive');
    const far = new BodySim(createBody('world', 0, 0, 0), 10);
    far.update(70, FORWARD, calm(beach(0)));
    expect(far.body.z).toBeGreaterThan(-MOVE_SPEED * 0.3);
  });
});
