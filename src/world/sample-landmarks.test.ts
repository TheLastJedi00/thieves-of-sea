import { describe, expect, it } from 'vitest';
import { cliffProblems } from './cliff-suite';
import { landWith } from './land';
import { describeLandNav } from './land-suite';
import { isCliff } from './pieces/cliff';
import { grottoProblems, sectionAt, type GrottoPiece } from './pieces/grotto';
import type { TowerPiece } from './pieces/tower';
import type { WreckPiece } from './pieces/wreck';
import { LANDMARK_ISLE } from './sample-landmarks';
import { placed, solidsOf } from './solids';
import { reliefOf } from './terrain';
import { finish } from './work-queue';

const land = landWith([LANDMARK_ISLE]);
land.keep(finish(land.build(LANDMARK_ISLE, 257)));
const solids = solidsOf(reliefOf([LANDMARK_ISLE]), land);
const pieces = solids.piecesOf(LANDMARK_ISLE);
const planned = <T extends GrottoPiece | TowerPiece | WreckPiece>(kind: T['plan']['kind']): T[] => pieces.filter((piece) => (piece as T).plan?.kind === kind) as T[];

describe('grutas dos Rochedos', () => {
  const [wet, dry] = planned<GrottoPiece>('grotto');

  it('a marinha tem boca de 8 m, 6 m acima da água, teto de 3 m até a praia do fim e até 30 m de fundo', () => {
    expect(grottoProblems(wet, land)).toEqual([]);
    const { sections } = wet.plan;
    expect(2 * sections[0].half).toBe(8);
    expect(sections[0].roof + wet.y).toBeCloseTo(6);
    expect(-wet.y).toBeGreaterThanOrEqual(2);
    for (const { floor, roof } of sections) expect(roof + wet.y - Math.max(0, floor + wet.y)).toBeGreaterThanOrEqual(3);
    const end = sections[sections.length - 1];
    expect(-end.z).toBeLessThanOrEqual(30);
    expect(end.floor + wet.y).toBeGreaterThan(0.5);
  });

  it('a seca tem corredor de 2,5 m, salão de 3 m e até 25 m de fundo', () => {
    expect(grottoProblems(dry, land)).toEqual([]);
    const { sections } = dry.plan;
    for (const { floor, roof, half } of sections) expect(roof - floor).toBeGreaterThanOrEqual(half >= 2 ? 3 : 2.5);
    expect(Math.max(...sections.map(({ half }) => half))).toBeGreaterThan(3);
    expect(-sections[sections.length - 1].z).toBeLessThanOrEqual(25);
  });

  it('a parede deixa o vão de cada boca, do tamanho da gola', () => {
    const openings = pieces.filter(isCliff).flatMap(({ rock }) => rock.openings);
    expect(openings).toHaveLength(2);
    for (const { plan } of [wet, dry]) {
      const { half } = sectionAt(plan.sections, 0);
      expect(openings.some(({ from, to }) => to - from > 2 * half + 1 && to - from < 2 * plan.hoods[0].outer)).toBe(true);
    }
    expect(cliffProblems(LANDMARK_ISLE, land, solids)).toEqual([]);
  });
});

describe('naufrágios dos Rochedos', () => {
  it('a proa e a popa do navio partido saem da água, entre as pedras', () => {
    for (const piece of planned<WreckPiece>('wreck')) {
      const highest = Math.max(...piece.plan.hull!.points.flat(2).map(({ p }) => p[1])) + piece.y;
      expect(highest, piece.id).toBeGreaterThan(2.5);
      expect(solids.obstaclesNear(piece.x, piece.z, 12).length).toBeGreaterThan(0);
    }
  });
});

/** Sobe-se a pé, do mar ao alto de cada torre, e se volta; passa-se pelo portal e chega-se ao sino e ao fundo das grutas. */
describeLandNav('marcos dos Rochedos', [LANDMARK_ISLE], {
  land,
  solids,
  goals: () => planned<TowerPiece>('tower').map((piece) => {
    const { worldX, worldZ } = placed(piece);
    const [x, y, z] = piece.plan.top;
    return { name: piece.id, x: worldX(x, z), y: piece.y + y, z: worldZ(x, z) };
  }),
});
