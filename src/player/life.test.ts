import { describe, expect, it } from 'vitest';
import type { NavFloor } from './nav';
import type { Island } from '../world/islands';
import { landWith } from '../world/land';
import { landSpaceOf } from '../world/land-space';
import { lavaPieces, lavaSoil } from '../world/lava';
import { SAMPLE } from '../world/sample-island';
import type { Soil } from '../world/soil';
import { solidsOf, type SolidPiece } from '../world/solids';
import { reliefOf } from '../world/terrain';
import { BodySim, stepBody, type BodyInput, type Surroundings } from './body';
import { createBody, type Body } from './frames';
import type { Ladder } from './ladder';
import { lavaWithin, onLava } from './lava';
import { stepVitals } from './life';
import { EYE_HEIGHT, MOVE_SPEED, STEP_TIME } from './player';
import { breathAt, createVitals, healthAt, type Vitals } from './vitals';

const T = 31_400_000;
const STILL: BodyInput = { moveX: 0, moveY: 0 };
const FORWARD: BodyInput = { moveX: 0, moveY: 1 };
const COLD: Soil = { kind: 'lava', heat: 0.4 };
const LIVE: Soil = { kind: 'lava', heat: 0.7 };
/** Chão plano no nível `y`, com a água em 0 e o solo que `soil` disser. */
const flat = (soil: (x: number, z: number) => Soil, y = 1): Surroundings => ({ land: landSpaceOf({ terrainAt: () => y, slopeAt: () => 0, soilAt: soil }), waterAt: () => 0 });
/** Lava viva de z = 0 a z = -`width`. */
const crack = (width: number) => flat((_, z) => (z <= 0 && z >= -width ? LIVE : COLD));

interface Run { body: Body; vitals: Vitals; t: number }
function run(from: Run, input: BodyInput | ((s: Run) => BodyInput), around: Surroundings, seconds: number, visit?: (s: Run) => void): Run {
  let s = from;
  for (let i = 1; i <= Math.round(seconds / STEP_TIME); i++) {
    const t = from.t + i * STEP_TIME;
    const step = stepBody(s.body, typeof input === 'function' ? input(s) : input, around, t);
    s = { body: step.body, vitals: stepVitals(s.vitals, step, around, t), t };
    visit?.(s);
  }
  return s;
}
const at = (x: number, y: number, z: number, more: Partial<Body> = {}): Run => ({ body: { ...createBody('world', x, y, z), ...more }, vitals: createVitals(), t: T });
const life = ({ vitals, t }: Run): number => healthAt(vitals, t);

describe('lava viva', () => {
  it('tira 20 no primeiro contato e 25 por segundo: 3,2 s até a morte', () => {
    const lava = flat(() => LIVE);
    expect(life(run(at(0, 1, 0), STILL, lava, STEP_TIME))).toBeCloseTo(80);
    expect(life(run(at(0, 1, 0), STILL, lava, 1 + STEP_TIME))).toBeCloseTo(55);
    const dead = run(at(0, 1, 0), STILL, lava, 4);
    expect(dead.vitals.death!.cause).toBe('lava');
    expect(dead.vitals.death!.t - T).toBeCloseTo(3.2 + STEP_TIME, 3);
  });

  it('só fere a partir de 0,5 de calor, e só na classe lava', () => {
    expect(life(run(at(0, 1, 0), STILL, flat(() => COLD), 5))).toBe(100);
    expect(life(run(at(0, 1, 0), STILL, flat(() => ({ kind: 'lava', heat: 0.49 })), 1))).toBe(100);
    expect(life(run(at(0, 1, 0), STILL, flat(() => ({ kind: 'lava', heat: 0.5 })), 1))).toBeLessThan(100);
    expect(life(run(at(0, 1, 0), STILL, flat(() => ({ kind: 'rock', heat: 1 })), 1))).toBe(100);
  });

  it('anda-se nela a 50% e sem correr, e o salto continua valendo', () => {
    const lava = flat(() => LIVE);
    const speed = ({ body }: Run) => Math.hypot(body.vx, body.vz);
    expect(speed(run(at(0, 1, 0), FORWARD, lava, 1))).toBeCloseTo(MOVE_SPEED / 2);
    const running = run(at(0, 1, 0), { ...FORWARD, run: true }, lava, 1);
    expect(speed(running)).toBeCloseTo(MOVE_SPEED / 2);
    expect(running.body.running).toBe(false);
    let top = 0;
    run(at(0, 1, 0), { ...STILL, jump: true }, lava, 1, ({ body }) => void (top = Math.max(top, body.y - 1)));
    expect(top).toBeCloseTo(0.9, 1);
  });

  it('salta-se uma fenda de até 4 m correndo, sem dano; andando por cima, não', () => {
    const start = at(0, 1, 3);
    const leap = run(start, ({ body }) => ({ ...FORWARD, run: true, jump: body.z < 0.15 && body.z > -1 }), crack(3.9), 1.8);
    expect(leap.body.z).toBeLessThan(-4);
    expect(life(leap)).toBe(100);
    expect(life(run(start, FORWARD, crack(1), 3))).toBeLessThan(80);
  });

  it('os 20 só voltam a valer depois de 1 s fora dela', () => {
    /** O chão troca de solo por instantes: lava, `out` segundos fora, e lava de novo. */
    const cost = (out: number) => {
      const first = run(at(0, 1, 0), STILL, flat(() => LIVE), 0.5);
      const away = run(first, STILL, flat(() => COLD), out);
      return life(away) - life(run(away, STILL, flat(() => LIVE), STEP_TIME));
    };
    expect(cost(0.9)).toBeCloseTo(0);
    expect(cost(1)).toBeCloseTo(20);
    expect(cost(5)).toBeCloseTo(20);
  });

  it('saltar sem sair dela não cobra o primeiro contato de novo', () => {
    const hop = run(at(0, 1, 0), { ...STILL, jump: true }, flat(() => LIVE), 1.2);
    expect(life(hop)).toBeGreaterThan(80 - 25 * 0.6);
    expect(life(hop)).toBeLessThan(80);
  });

  it('dá o mesmo dano a 20, 60 e 144 quadros por segundo', () => {
    const ends = [20, 60, 144].map((fps) => {
      const around = crack(1.5);
      const sim = new BodySim(createBody('world', 0, 1, 1), T);
      let vitals = createVitals();
      for (let i = 1; i <= 3 * fps; i++) sim.update(T + i / fps, FORWARD, around, (step, t) => void (vitals = stepVitals(vitals, step, around, t)));
      return { vitals, z: sim.body.z };
    });
    expect(healthAt(ends[0].vitals, T + 3)).toBeLessThan(80);
    expect(ends[1]).toEqual(ends[0]);
    expect(ends[2]).toEqual(ends[0]);
  });
});

describe('lava de uma ilha', () => {
  const FIELD: Island = {
    ...SAMPLE, id: 'campo', region: 'embers', height: 3, forms: [], plaza: undefined, channels: [], trails: [], plants: undefined, animals: undefined,
    soils: [{ kind: 'cinder', x: 95, z: 35, radius: 60 }], lava: [{ points: [[110, 60]], width: 12 }],
  };
  const spot = { x: FIELD.x + 90, z: FIELD.z - 40 };
  const floor: NavFloor = { id: 'tubo', z0: -10, z1: 10, height: () => 0, halfWidth: () => 2, holes: [] };
  const tube: SolidPiece = {
    id: 'campo.gruta', island: 'campo', kind: 'grotto', ...spot, y: -4, heading: 0, obstacles: [], holes: [],
    nav: { floors: [floor], ramps: [], walls: [], blocks: [] },
    soil: lavaSoil([{ points: [[0, -10], [0, 10]], width: 3 }], spot, { kind: 'basalt', heat: 0 }),
    soilArea: { x0: -2, x1: 2, z0: -10, z1: 10 },
  };
  const land = landWith([FIELD]);
  const space = landSpaceOf(land, solidsOf(reliefOf([FIELD]), land, { pieces: [lavaPieces, () => [tube]], obstacles: [] }));
  const around: Surroundings = { land: space, waterAt: () => -20 };
  const standing = (x: number, z: number, y: number) => at(x, space.supportAt(x, z, y, 0.3)!.y, z);

  it('fere no lago, e não na pedra morna da beira', () => {
    expect(life(run(standing(FIELD.x + 110, FIELD.z + 60, 50), STILL, around, 1))).toBeLessThan(60);
    expect(life(run(standing(FIELD.x + 117, FIELD.z + 60, 50), STILL, around, 1))).toBe(100);
  });

  it('a de uma gruta fere quem está nela, e não quem anda por cima', () => {
    expect(life(run(standing(spot.x, spot.z, 50), STILL, around, 1))).toBe(100);
    expect(life(run(standing(spot.x, spot.z, -4), STILL, around, 1))).toBeLessThan(60);
    expect(lavaWithin(standing(spot.x, spot.z, 50).body, space)).toBeNull();
  });
});

describe('aviso de lava', () => {
  it('diz a distância até 3 m, com um corte de até 1 m de largura', () => {
    const { land } = crack(1);
    const body = (z: number, y = 1) => ({ ...createBody('world', 0, y, z) });
    expect(lavaWithin(body(-0.5), land)).toBe(0);
    expect(lavaWithin(body(0.9), land)).toBeCloseTo(1);
    expect(lavaWithin(body(2.5), land)).toBeCloseTo(3);
    expect(lavaWithin(body(3.2), land)).toBeNull();
    expect(lavaWithin(body(0.5, 9), land)).toBeNull();
  });

  it('só no mundo, e o pé conta até 0,1 m acima dela', () => {
    const { land } = flat(() => LIVE);
    const body = createBody('world', 0, 1, 0);
    expect(onLava(body, land)).toBe(true);
    expect(onLava({ ...body, y: 1.09, mode: 'air', grounded: false }, land)).toBe(true);
    expect(onLava({ ...body, y: 1.11, mode: 'air', grounded: false }, land)).toBe(false);
    expect(onLava({ ...body, frame: 'sloop' }, land)).toBe(false);
    expect(onLava({ ...body, mode: 'swim' }, land)).toBe(false);
    expect(lavaWithin({ ...body, frame: 'sloop' }, land)).toBeNull();
  });
});

describe('queda e água', () => {
  const SAND: Soil = { kind: 'sand', heat: 0 };

  it('cair em terra fere pela altura, com a causa, e uma vez só', () => {
    const fall = (height: number, ground = 1) => run(at(0, ground + height, 0, { mode: 'air', grounded: false }), STILL, flat(() => SAND, ground), 3);
    expect(life(fall(3.5))).toBe(100);
    // O passo da batida ainda não conta: até 0,2 m a menos de altura.
    expect(life(fall(6))).toBeGreaterThanOrEqual(62);
    expect(life(fall(6))).toBeLessThan(66);
    expect(fall(11).vitals.death?.cause).toBe('fall');
    // Um palmo de água não amortece, nem o fundo cobra de novo.
    expect(life(fall(6, -0.6))).toBeGreaterThanOrEqual(62);
    expect(life(fall(6, -0.6))).toBeLessThan(76);
  });

  it('cair na água funda não fere até 10 m, e o fôlego corre só debaixo dela', () => {
    const sea = flat(() => SAND, -20);
    const dropped = run(at(0, 9.9, 0, { mode: 'air', grounded: false }), { ...STILL, dive: true }, sea, 3);
    expect(life(dropped)).toBe(100);
    expect(breathAt(dropped.vitals, dropped.t)).toBeLessThan(29.5);
    const up = run(dropped, { ...STILL, jump: true }, sea, 12);
    expect(up.body.mode).toBe('swim');
    expect(breathAt(up.vitals, up.t)).toBe(30);
  });

  it('na escada, com os olhos debaixo da onda, não se respira', () => {
    const ladder: Ladder = { id: 'cais', foot: { x: 0, y: -3, z: 0 }, top: { x: 0, y: 3, z: 0 }, out: { x: 0, y: 0, z: 1 }, landing: { x: 0, y: 2, z: -0.6 } };
    const around: Surroundings = { ...flat(() => SAND, -20), ladders: [ladder] };
    const hold = (y: number) => stepVitals(createVitals(), { body: { ...createBody('world', 0, y - EYE_HEIGHT, 0), mode: 'ladder', ladder: 'cais' }, contact: null }, around, T);
    expect(hold(-0.1).under).toBe(true);
    expect(hold(0.1).under).toBe(false);
  });
});
