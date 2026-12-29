import { describe, expect, it } from 'vitest';
import type { NavFloor } from '../player/nav';
import { GLOW_REACH, HEAT } from './heat';
import type { Island, LavaRun } from './islands';
import { landWith } from './land';
import { landSpaceOf } from './land-space';
import { isLavaPiece, lavaEdge, lavaPieces, lavaSoil, liveHeat, warmthOf } from './lava';
import { SAMPLE } from './sample-island';
import { soilFrom } from './soil';
import { solidsOf, type SolidPiece, type SolidSources } from './solids';
import { reliefOf } from './terrain';
import { finish } from './work-queue';

const CRACK: LavaRun = { points: [[80, 10], [92, 22], [92, 40]], width: 1 };
const POOL: LavaRun = { points: [[110, 60]], width: 12 };
/** Campo de lava plano, com uma fenda de 1 m em cotovelo e uma poça. */
const FIELD: Island = {
  ...SAMPLE, id: 'campo', region: 'embers', height: 3, forms: [], plaza: undefined, channels: [], trails: [], plants: undefined, animals: undefined,
  soils: [{ kind: 'cinder', x: 95, z: 35, radius: 60 }, { kind: 'lava', heat: 0.2, x: 110, z: 90, radius: 12 }], lava: [CRACK, POOL],
};
const land = landWith([FIELD]);
const spaceOf = (more: SolidSources['pieces'] = []) => landSpaceOf(land, solidsOf(reliefOf([FIELD]), land, { pieces: [lavaPieces, ...more], obstacles: [] }));
const space = spaceOf();
/** Solo debaixo do pé, num ponto da ilha. */
const under = (dx: number, dz: number, on = space) => on.supportAt(FIELD.x + dx, FIELD.z + dz, 50, 0)!.soil!;

describe('contorno da lava', () => {
  it('a viva vai de 0,7 na beira a 1 no meio, e a morna acaba onde acaba o clarão', () => {
    expect(liveHeat([POOL], 110, 60)).toBe(1);
    expect(liveHeat([POOL], 116, 60)).toBeCloseTo(0.7);
    expect(liveHeat([POOL], 116.001, 60)).toBe(0);
    expect(warmthOf([POOL], 116, 60, GLOW_REACH.piece)).toBeCloseTo(HEAT.warm);
    expect(warmthOf([POOL], 119, 60, GLOW_REACH.piece)).toBeCloseTo(0.3);
    for (const x of [122, 130]) expect(warmthOf([POOL], x, 60, GLOW_REACH.piece)).toBe(0);
    expect(lavaEdge([CRACK, POOL], 113, 60)).toBeCloseTo(-3);
  });

  it('numa fenda de 1 m, o que fere acaba a 50 cm do meio, com erro de até 1 cm', () => {
    for (const z of [26, 30, 35]) {
      for (const side of [-1, 1]) {
        expect(under(92 + side * 0.49, z).heat).toBeGreaterThanOrEqual(0.7);
        expect(under(92 + side * 0.51, z).heat).toBeLessThanOrEqual(HEAT.warm);
      }
    }
    // Ponta e cotovelo, redondos.
    expect(under(92, 40.49).heat).toBeGreaterThanOrEqual(0.7);
    expect(under(92, 40.51).heat).toBeLessThanOrEqual(HEAT.warm);
    expect(under(92.3, 21.7).heat).toBeGreaterThanOrEqual(0.7);
  });
});

describe('calor do piso', () => {
  it('não há nada entre 0,4 e 0,7, e só a viva fere', () => {
    for (let dx = 70; dx <= 130; dx += 0.37) {
      for (let dz = 0; dz <= 105; dz += 0.41) {
        const { kind, heat } = under(dx, dz);
        expect(heat >= 0.5).toBe(lavaEdge(FIELD.lava!, dx, dz) <= 0);
        if (heat > 0) expect(kind).toBe('lava');
        if (heat < 0.7) expect(heat).toBeLessThanOrEqual(HEAT.warm);
      }
    }
  });

  it('é morno em volta da viva, frio longe dela, e o derrame morno continua', () => {
    expect(under(117, 60).heat).toBeGreaterThan(0.2);
    expect(under(135, 60)).toEqual({ kind: 'cinder', heat: 0 });
    expect(under(110, 92).heat).toBeCloseTo(0.2, 1);
  });

  it('a folha nunca passa do morno, com ou sem ela carregada', () => {
    const sheet = finish(land.build(FIELD, 257));
    const heats = [...sheet.soil].map((node) => soilFrom('embers', node).heat);
    expect(Math.max(...heats)).toBeGreaterThan(0.35);
    expect(Math.max(...heats)).toBeLessThanOrEqual(HEAT.warm);
    const [x, z] = [FIELD.x + 117, FIELD.z + 60];
    const before = land.soilAt(x, z);
    land.keep(sheet);
    expect(land.soilAt(x, z)).toEqual(before);
    land.drop(FIELD);
  });
});

describe('peças de lava', () => {
  it('são uma por trecho, só com solo', () => {
    const pieces = lavaPieces(FIELD, land);
    expect(pieces.map(({ id }) => id)).toEqual(['campo.lava.1.1', 'campo.lava.1.2', 'campo.lava.2.1']);
    expect(pieces.every(isLavaPiece)).toBe(true);
    expect(lavaPieces(SAMPLE, land)).toEqual([]);
    expect(space.resolve(FIELD.x + 110, FIELD.z + 60, 2.5)).toMatchObject({ clear: true });
  });

  it('quem anda na encosta não lê o calor da gruta quente embaixo, e quem está nela lê', () => {
    const at = { x: FIELD.x + 90, z: FIELD.z - 40 };
    const floor: NavFloor = { id: 'tubo', z0: -10, z1: 10, height: () => 0, halfWidth: () => 2, holes: [] };
    const tube: SolidPiece = {
      id: 'campo.gruta', island: 'campo', kind: 'grotto', ...at, y: -4, heading: 0, obstacles: [], holes: [],
      nav: { floors: [floor], ramps: [], walls: [], blocks: [] },
      soil: lavaSoil([{ points: [[1.4, -10], [1.4, 10]], width: 1 }], at, { kind: 'basalt', heat: 0 }),
      soilArea: { x0: -2, x1: 2, z0: -10, z1: 10 },
    };
    const on = spaceOf([() => [tube]]);
    const [x, z] = [at.x + 1.4, at.z];
    expect(on.supportAt(x, z, 50, 0)).toMatchObject({ kind: 'terrain', soil: { heat: 0 } });
    expect(on.supportAt(x, z, -4, 0.3)!.soil!.heat).toBeCloseTo(1);
    const beside = on.supportAt(at.x - 1.5, z, -4, 0.3)!.soil!;
    expect(beside.heat).toBeGreaterThan(0);
    expect(beside.heat).toBeLessThan(HEAT.warm);
    expect(lavaSoil([POOL], at, { kind: 'basalt', heat: 0 })(at.x, at.z)).toEqual({ kind: 'basalt', heat: 0 });
  });
});
