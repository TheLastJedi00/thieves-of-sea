import { describe, expect, it } from 'vitest';
import { PLAYER_HEIGHT, PLAYER_RADIUS, fall, move, overlaps, type NavFloor, type ShipNav } from '../player/nav';
import { MOVE_SPEED, STEP_TIME } from '../player/player';
import { Rng } from '../textures/pixel-art';
import { landWith } from './land';
import { landSpaceOf } from './land-space';
import { SAMPLE } from './sample-island';
import { GROTTO, inGrotto, SAMPLE_GROTTO, SAMPLE_SOLIDS } from './sample-solids';
import { inHole, placed, solidsOf, type Obstacle, type SolidPiece } from './solids';
import { reliefOf } from './terrain';
import { RUN_SPEED, stride, walkerAt, type Walker } from './test-walker';

const land = landWith([SAMPLE]);
const relief = reliefOf([SAMPLE]);
const solids = solidsOf(relief, land, SAMPLE_SOLIDS);
const space = landSpaceOf(land, solids);
const INWARD = SAMPLE_GROTTO.heading;

/** Terreno plano a 2 m, com as peças e obstáculos dados, perto do centro da ilha. */
const FLAT = { terrainAt: () => 2, slopeAt: () => 0, soilAt: () => ({ kind: 'grass', heat: 0 }) as const };
const flatWith = (pieces: SolidPiece[], obstacles: Obstacle[] = []) => landSpaceOf(FLAT, solidsOf(relief, land, { pieces: [() => pieces], obstacles: [() => obstacles] }));
const piece = ({ nav, ...rest }: Partial<Omit<SolidPiece, 'nav'>> & { nav: Partial<ShipNav> }): SolidPiece => ({
  id: 'ilha-de-exemplo.peca', island: SAMPLE.id, kind: 'ruin', x: SAMPLE.x, y: 2, z: SAMPLE.z, heading: 0, obstacles: [], holes: [],
  ...rest,
  nav: { floors: [], ramps: [], walls: [], blocks: [], ...nav },
});
const slab: NavFloor = { id: 'laje', z0: -3, z1: 3, height: () => 0.25, halfWidth: () => 1, holes: [] };

function go(walker: Walker, heading: number, speed: number, seconds: number, visit?: (now: Walker) => void, on = space): Walker {
  for (let i = 0; i < seconds / STEP_TIME; i++) {
    walker = stride(on, walker, { heading, speed });
    visit?.(walker);
  }
  return walker;
}

describe('peças no mundo', () => {
  it('levam um ponto ao espaço da peça e de volta, com o rumo apontando para o -Z dela', () => {
    const { localX, localZ, worldX, worldZ } = placed(SAMPLE_GROTTO);
    const p = inGrotto(10, 3);
    expect(localX(p.x, p.z)).toBeCloseTo(3);
    expect(localZ(p.x, p.z)).toBeCloseTo(-10);
    expect(worldX(3, -10)).toBeCloseTo(p.x);
    expect(worldZ(3, -10)).toBeCloseTo(p.z);
  });

  it('o piso de uma peça girada sustenta só onde ela está, com o solo dela', () => {
    const on = flatWith([piece({ heading: Math.PI / 2, nav: { floors: [slab] }, soil: () => ({ kind: 'mud', heat: 0 }) })]);
    // De frente para leste, o comprimento fica no eixo leste-oeste.
    expect(on.supportAt(SAMPLE.x + 2.9, SAMPLE.z, 2, 0.3)).toMatchObject({ kind: 'floor', id: 'laje', y: 2.25, soil: { kind: 'mud' } });
    const beside = on.supportAt(SAMPLE.x, SAMPLE.z + 2.9, 2, 0.3)!;
    expect(beside).toMatchObject({ kind: 'terrain', y: 2 });
    expect(beside.soil!.kind).toBe('grass');
  });

  it('o solo de uma peça sem piso vale para o terreno, e o de uma gruta não sobe até ele', () => {
    const lava = { soil: () => ({ kind: 'lava', heat: 1 }) as const, soilArea: { x0: -1, x1: 1, z0: -1, z1: 1 } };
    expect(flatWith([piece({ nav: {}, ...lava })]).supportAt(SAMPLE.x, SAMPLE.z, 2, 0)!.soil).toEqual({ kind: 'lava', heat: 1 });
    expect(flatWith([piece({ y: -3, nav: { floors: [slab] }, ...lava })]).supportAt(SAMPLE.x, SAMPLE.z, 2, 0)!.soil!.kind).toBe('grass');
  });

  it('muro barra e bloco serve de degrau', () => {
    const on = flatWith([piece({ heading: 0.7, nav: { walls: [{ ax: -2, az: 0, bx: 2, bz: 0, y0: 0, y1: 3 }], blocks: [{ x0: 4, x1: 6, z0: -1, z1: 1, y0: 0, y1: 0.3 }] } })]);
    const start = walkerAt(on, { x: SAMPLE.x - Math.sin(0.7) * 2, y: 2, z: SAMPLE.z + Math.cos(0.7) * 2 });
    const stopped = go(start, 0.7, RUN_SPEED, 2, undefined, on);
    expect(Math.hypot(stopped.x - SAMPLE.x, stopped.z - SAMPLE.z)).toBeCloseTo(PLAYER_RADIUS, 2);
    expect(on.supportAt(SAMPLE.x + 5 * Math.cos(0.7), SAMPLE.z + 5 * Math.sin(0.7), 2, 0.3)).toMatchObject({ kind: 'block', y: 2.3 });
  });
});

describe('troncos e pedras', () => {
  const trunk: Obstacle = { x: SAMPLE.x, z: SAMPLE.z, radius: 0.2, y0: 1, y1: 7 };

  it('barram o corpo em qualquer direção, e se contornam', () => {
    const on = flatWith([], [trunk]);
    for (const heading of [0, 1, 2.5, 4]) {
      const start = walkerAt(on, { x: SAMPLE.x - Math.sin(heading) * 2, y: 2, z: SAMPLE.z + Math.cos(heading) * 2 });
      go(start, heading, RUN_SPEED, 1, (now) => expect(Math.hypot(now.x - trunk.x, now.z - trunk.z)).toBeGreaterThan(0.449), on);
      // De raspão, desliza e segue.
      const grazing = go({ ...start, x: start.x + Math.cos(heading) * 0.3, z: start.z + Math.sin(heading) * 0.3 }, heading, MOVE_SPEED, 2, undefined, on);
      expect(Math.hypot(grazing.x - start.x, grazing.z - start.z)).toBeGreaterThan(3);
    }
  });

  it('só sustentam com mais de 0,5 m de raio', () => {
    const at = (radius: number) => flatWith([], [{ ...trunk, radius, y1: 3 }]).supportAt(SAMPLE.x, SAMPLE.z, 3, 0)!;
    expect(at(0.8)).toMatchObject({ kind: 'block', y: 3 });
    expect(at(0.5)).toMatchObject({ kind: 'terrain', y: 2 });
  });

  it('uma peça só de troncos ocupa o lugar deles, e não o mundo', () => {
    const log = piece({ nav: {}, heading: 1, obstacles: [{ x: SAMPLE.x + 4, z: SAMPLE.z, radius: 0.3, y0: 2, y1: 3 }] });
    const { near } = solidsOf(relief, land, { pieces: [() => [log]], obstacles: [] });
    expect(near(SAMPLE.x + 4, SAMPLE.z).pieces).toHaveLength(1);
    expect(near(SAMPLE.x - 40, SAMPLE.z).pieces).toHaveLength(0);
  });

  it('quem cai na beira de uma pedra é empurrado para o lado, e não pousa dentro dela', () => {
    const on = flatWith([], [{ x: SAMPLE.x, z: SAMPLE.z, radius: 0.4, y0: 1, y1: 2.31 }]);
    // Aqui, a pedra ainda cabe num degrau; 2 cm abaixo, já não.
    const from = { x: SAMPLE.x + 0.5, y: 2.02, z: SAMPLE.z };
    expect(overlaps(on, from.x, from.z, from.y)).toBe(false);
    const landed = fall(on, from, 0.1)!;
    expect(landed.y).toBe(2);
    expect(overlaps(on, landed.x, landed.z, landed.y)).toBe(false);
  });

  it('obstaclesNear acha os da ilha e os das peças, pela distância à beira', () => {
    const [column] = SAMPLE_GROTTO.obstacles;
    expect(solids.obstaclesNear(column.x + 2, column.z, 1.5)).toHaveLength(0);
    expect(solids.obstaclesNear(column.x + 2, column.z, 1.61)).toEqual([column]);
    const [x, z] = [SAMPLE.x + 75, SAMPLE.z - 80];
    const all = solids.obstaclesOf(SAMPLE).filter((o) => Math.hypot(o.x - x, o.z - z) <= 30 + o.radius);
    expect(all.length).toBeGreaterThan(20);
    expect(new Set(solids.obstaclesNear(x, z, 30))).toEqual(new Set(all));
    expect(solids.obstaclesNear(SAMPLE.x + 3000, SAMPLE.z, 50)).toEqual([]);
  });
});

describe('gruta sob o terreno', () => {
  const [hole] = SAMPLE_GROTTO.holes;
  const outside = walkerAt(space, { ...inGrotto(-6), y: 3 }, 1);
  const deep = inGrotto(39);
  const { localX, localZ } = placed(SAMPLE_GROTTO);

  it('o terreno some só na boca', () => {
    const mouth = inGrotto(3);
    expect(inHole(hole, mouth.x, land.terrainAt(mouth.x, mouth.z), mouth.z)).toBe(true);
    expect(space.supportAt(mouth.x, mouth.z, 10, 0)).toMatchObject({ kind: 'block' });
    expect(space.supportAt(mouth.x, mouth.z, 3, 0)).toMatchObject({ kind: 'floor', id: 'corridor', y: 3 });
    const inside = inGrotto(20);
    expect(space.supportAt(inside.x, inside.z, 50, 0)).toMatchObject({ kind: 'terrain' });
    expect(space.ceilingAt(inside.x, inside.z, 3, 0.3)).toBeCloseTo(3 + GROTTO.ceiling);
  });

  for (const speed of [MOVE_SPEED, RUN_SPEED]) {
    it(`a ${speed} m/s, se entra pela boca até o fundo e se sai por ela`, () => {
      const level = (now: Walker) => {
        expect(now.ground).not.toBeNull();
        expect(Math.abs(now.y - 3)).toBeLessThan(0.6);
      };
      const end = go(outside, INWARD, speed, 60 / speed, level);
      expect(Math.hypot(end.x - deep.x, end.z - deep.z)).toBeLessThan(6);
      expect(end.ground).toMatchObject({ kind: 'floor', id: 'hall' });
      const back = go({ ...end, ...inGrotto(33) }, INWARD + Math.PI, speed, 45 / speed, level);
      expect(back.ground!.kind).toBe('terrain');
      expect(Math.hypot(back.x - outside.x, back.z - outside.z)).toBeLessThan(8);
    });
  }

  it('não se passa da rocha para dentro dela nem de dentro para a rocha', () => {
    const inside = inGrotto(20);
    // Mesmo sem as paredes, a rocha em volta barraria.
    const { walls: _, ...rest } = SAMPLE_GROTTO.nav;
    const open = landSpaceOf(land, solidsOf(relief, land, { pieces: [() => [{ ...SAMPLE_GROTTO, nav: { ...rest, walls: [] } }]], obstacles: [] }));
    const side = go(walkerAt(open, inside), INWARD + Math.PI / 2, RUN_SPEED, 2, undefined, open);
    expect(localX(side.x, side.z)).toBeGreaterThan(1);
    expect(localX(side.x, side.z)).toBeLessThan(GROTTO.half + 0.01);
    // Quem anda na colina passa por cima do corredor.
    const above = { ...inGrotto(20, -8), y: 60 };
    let lowest = Infinity;
    go(walkerAt(space, above, 0), INWARD + Math.PI / 2, MOVE_SPEED, 5, (now) => (lowest = Math.min(lowest, now.y)));
    expect(lowest).toBeGreaterThan(8);
  });

  it('pieceAt diz a peça e quanto céu se vê, e não vale para quem está em cima dela', () => {
    const sky = [0.5, 3, 5, 25].map((forward) => {
      const { x, y, z } = inGrotto(forward);
      const inside = space.pieceAt(x, y, z)!;
      expect(inside.piece).toBe(SAMPLE_GROTTO);
      return inside.sky;
    });
    for (let i = 1; i < sky.length; i++) expect(sky[i]).toBeLessThan(sky[i - 1]);
    expect(sky[0]).toBeGreaterThan(0.25);
    expect(sky[3]).toBeLessThan(0.01);
    const above = inGrotto(20);
    expect(space.pieceAt(above.x, land.terrainAt(above.x, above.z), above.z)).toBeNull();
    expect(space.pieceAt(outside.x, outside.y, outside.z)).toBeNull();
    // Ruína sem teto: dentro da peça, com o céu inteiro.
    expect(flatWith([piece({ nav: { floors: [slab] } })]).pieceAt(SAMPLE.x, 2.25, SAMPLE.z)!.sky).toBe(1);
  });

  it('em caminhada aleatória, não se atravessa parede, teto nem coluna', () => {
    const rng = new Rng(13);
    const stops = [inGrotto(-6), inGrotto(32), inGrotto(40, 2), inGrotto(32)];
    let stop = 1;
    let walker = walkerAt(space, deep);
    let swerve = 0;
    let [inside, out] = [0, 0];
    for (let i = 0; i < 20_000; i++) {
      const { x: tx, z: tz } = stops[stop];
      if (Math.hypot(tx - walker.x, tz - walker.z) < 1.5) stop = (stop + 1) % stops.length;
      if (i % 30 === 0) swerve = rng.range(-1.4, 1.4);
      walker = stride(space, walker, { heading: Math.atan2(tx - walker.x, walker.z - tz) + swerve, speed: i % 400 < 200 ? MOVE_SPEED : RUN_SPEED });
      const [x, z] = [localX(walker.x, walker.z), localZ(walker.x, walker.z)];
      const covered = land.terrainAt(walker.x, walker.z) > walker.y + 0.31;
      if (covered) inside++;
      else out++;
      const half = z < -GROTTO.corridor ? GROTTO.hall.half : GROTTO.half;
      if (covered && (Math.abs(x) > half || z > 0.3 || z < -GROTTO.hall.end || walker.y < 2.99)) throw new Error(`dentro da rocha, no passo ${i}: ${x}, ${walker.y}, ${z}`);
      if (walker.ground && overlaps(space, walker.x, walker.z, walker.y)) throw new Error(`numa parede, no passo ${i}: ${x}, ${walker.y}, ${z}`);
      if (space.ceilingAt(walker.x, walker.z, walker.y, 0.3) < walker.y + PLAYER_HEIGHT - 0.001) throw new Error(`sem lugar para a cabeça, no passo ${i}`);
    }
    expect(inside).toBeGreaterThan(2000);
    expect(out).toBeGreaterThan(500);
  });

  it('move não muda quem já está parado', () => {
    const p = inGrotto(12, 0.4);
    expect(move(space, p, p.x, p.z, true)).toMatchObject(p);
  });
});
