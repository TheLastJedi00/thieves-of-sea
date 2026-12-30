import { describe, expect, it } from 'vitest';
import { landWith } from '../land';
import { landSpaceOf } from '../land-space';
import { describeLandNav } from '../land-suite';
import { LANDMARK_ISLE } from '../sample-landmarks';
import { placed, solidsOf } from '../solids';
import { reliefOf } from '../terrain';
import { finish } from '../work-queue';
import { CHAMBER, towerPiece, towerProblems, type TowerPiece } from './tower';

const isle = LANDMARK_ISLE;
const land = landWith([isle]);
land.keep(finish(land.build(isle, 257)));
const solids = solidsOf(reliefOf([isle]), land);
const space = landSpaceOf(land, solids);
const towers = solids.piecesOf(isle).filter((piece) => (piece as TowerPiece).plan?.kind === 'tower') as TowerPiece[];
const [ruined, lighthouse] = towers;

describe('torres dos vigias', () => {
  it('as medidas são as da spec', () => {
    expect(CHAMBER).toBeCloseTo(14.7, 6);
    const size = ({ plan: { inner } }: TowerPiece): number => 2 * inner + 1;
    expect([size(ruined), size(lighthouse)]).toEqual([6, 7]);
    expect(ruined.plan.fire).toBeNull();
    expect(lighthouse.plan.fire![1]).toBeGreaterThan(CHAMBER + 0.7);
    for (const { plan } of towers) {
      for (const { from, to, y0, y1, steps } of plan.flights) {
        expect((y1 - y0) / steps).toBeLessThanOrEqual(0.25);
        expect((Math.atan2(y1 - y0, Math.abs(to - from)) * 180) / Math.PI).toBeLessThanOrEqual(35);
      }
    }
  });

  it('há 2,5 m livres acima de cada degrau, e 3 m na câmara do fogo', () => {
    for (const piece of towers) {
      const { worldX, worldZ } = placed(piece);
      const room = (x: number, y: number, z: number): number => space.ceilingAt(worldX(x, z), worldZ(x, z), piece.y + y, 0.3) - piece.y - y;
      for (const { axis, from, to, wall, well, y0, y1 } of piece.plan.flights) {
        for (let t = 0; t <= 1; t += 1 / 48) {
          const [along, across] = [from + (to - from) * t, (wall + well) / 2];
          expect(room(axis === 'x' ? along : across, y0 + (y1 - y0) * t, axis === 'x' ? across : along)).toBeGreaterThanOrEqual(2.5);
        }
      }
      expect(room(...piece.plan.top)).toBeGreaterThanOrEqual(2.99);
    }
  });

  it('nenhuma pedra ao alcance de um salto fica entre 1,2 e 1,3 m do piso da câmara, e as janelas não deixam sair', () => {
    for (const { y0, y1, x0, x1, z0, z1 } of lighthouse.plan.boxes) {
      if (y0 > CHAMBER + 1 || y1 < CHAMBER + 0.1 || Math.max(-x0, x1, -z0, z1) > 3.6) continue;
      const up = y1 - CHAMBER;
      expect(up <= 1.2 || up > 1.3, `pedra de ${up.toFixed(2)} m`).toBe(true);
    }
  });

  it('acusa encosta demais e soleira alta', () => {
    const at = (terrainAt: (x: number, z: number) => number): string => {
      const ground = { terrainAt };
      return towerProblems(towerPiece({ kind: 'tower', id: 't', x: 0, z: 0, heading: 0 }, { ...isle, x: 0, z: 0 }, ground), ground).join('; ');
    };
    expect(at(() => 5)).toBe('');
    expect(at((_, z) => 5 + 0.05 * z)).toBe('');
    expect(at((_, z) => 5 + 0.3 * z)).toContain('debaixo da torre');
    expect(at((_, z) => 5 + 0.12 * z)).toContain('soleira');
  });
});

/** Sobe-se a pé, do mar ao alto de cada torre, e se volta; passa-se pelo portal e chega-se ao sino. */
describeLandNav('marcos dos Rochedos', [isle], {
  land,
  solids,
  goals: () => towers.map((piece) => {
    const { worldX, worldZ } = placed(piece);
    const [x, y, z] = piece.plan.top;
    return { name: piece.id, x: worldX(x, z), y: piece.y + y, z: worldZ(x, z) };
  }),
});
