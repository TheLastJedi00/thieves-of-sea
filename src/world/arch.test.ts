import { Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildShip, SHIPS } from '../ships';
import { JUT } from './cliffs';
import type { Island } from './islands';
import { landWith } from './land';
import { landSpaceOf } from './land-space';
import { withSheet } from './land-suite';
import { archPieces, archProblems, SHIP_ARCH, soffitOf, type Arch } from './pieces/arch';
import { CRAG_ISLE as ISLE } from './sample-crags';
import { solidsOf } from './solids';
import { reliefOf } from './terrain';

const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const land = landWith([ISLE]);
const [arch] = ISLE.arches!;

/** Contorno do Galeão visto de proa, com as velas abertas: um ponto por casa de 0,25 m de altura e lado. */
function silhouette(): [x: number, y: number][] {
  const ship = buildShip(SHIPS[2]);
  ship.updateMatrixWorld(true);
  const edge = new Map<number, number>();
  const at = new Vector3();
  ship.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const position = node.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      at.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
      const row = Math.round(at.y * 4);
      edge.set(row, Math.max(edge.get(row) ?? 0, Math.abs(at.x)));
    }
  });
  return [...edge].flatMap(([row, x]): [number, number][] => [[x, row / 4], [-x, row / 4]]);
}

describe('arco de navio', () => {
  const galleon = silhouette();
  /** Menor folga entre o navio e a pedra do vão mínimo, com o casco a `offset` do meio. */
  const room = (offset: number, wave: number, roll: number): number => {
    const [sin, cos] = [Math.sin(radians(roll)), Math.cos(radians(roll))];
    return Math.min(...galleon.map(([x, y]) => {
      const [u, up] = [offset + x * cos + y * sin, y * cos - x * sin + wave];
      const half = SHIP_ARCH.width / 2;
      if (Math.abs(u) >= half) return half - Math.abs(u);
      return up < SHIP_ARCH.spring ? half - Math.abs(u) : soffitOf(SHIP_ARCH, half, u) - up;
    }));
  };

  it('o Galeão tem as medidas da spec', () => {
    expect(Math.max(...galleon.map(([, y]) => y))).toBeCloseTo(30.3, 0);
    expect(-Math.min(...galleon.map(([, y]) => y))).toBeCloseTo(3.4, 0);
    expect(2 * Math.max(...galleon.map(([x]) => x))).toBeCloseTo(15.4, 0);
  });

  it('ele passa a até 6 m do meio, na onda de 6 m e a 20°, e com o casco na beira do canal a 10°', () => {
    for (const offset of [-6, -3, 0, 3, 6]) for (const wave of [-6, 0, 6]) for (let roll = -20; roll <= 20; roll += 5) expect(room(offset, wave, roll), `${offset} m, ${wave} m, ${roll}°`).toBeGreaterThan(0);
    const beside = (SHIP_ARCH.channel - SHIPS[2].hull.beam) / 2;
    for (let roll = -10; roll <= 10; roll += 2) expect(room(beside, 0, roll), `na beira, a ${roll}°`).toBeGreaterThan(0);
  });

  it('o do exemplo tem o vão mínimo, no terreno amostrado', () => {
    withSheet(ISLE, land, () => {
      const [piece] = archPieces(ISLE);
      expect(archProblems(piece, land)).toEqual([]);
      expect(2 * piece.rock.half).toBeCloseTo(59 - 2 * JUT, 9);
      const wrong = (change: Partial<Arch>): string[] => archProblems(archPieces({ ...ISLE, arches: [{ ...arch, ...change }] })[0], land);
      expect(wrong({ spring: 20 })).toEqual([expect.stringContaining('largura a prumo')]);
      expect(wrong({ clear: 40 })).toEqual([expect.stringContaining('altura no meio')]);
      expect(wrong({ depth: 24 })).toEqual([expect.stringContaining('24 m sob a pedra')]);
      expect(wrong({ to: [110, -20] }).some((problem) => problem.startsWith('largura:'))).toBe(true);
    });
  });

  it('por cima se anda, e por baixo há teto', () => {
    const space = landSpaceOf(land, solidsOf(reliefOf([ISLE]), land));
    const [x, z] = [ISLE.x + 89.5, ISLE.z - 20];
    expect(space.supportAt(x, z, 56.2, 0.3)?.y).toBeCloseTo(56.05, 6);
    expect(space.supportAt(x, z, 10, 0.3)?.y).toBeLessThan(-11);
    const ceiling = space.ceilingAt(x, z, 0, 0.3);
    expect(ceiling).toBeGreaterThan(45.8);
    expect(ceiling).toBeLessThanOrEqual(46);
  });
});

describe('arco a pé', () => {
  it('tem 3 m de largura e de altura acima do chão, e nenhum piso falso para os testes', () => {
    const flat = { terrainAt: () => 3 };
    const foot = (change: Partial<Arch>): Island => ({ ...ISLE, arches: [{ from: [0, 0], to: [9, 0], depth: 5, spring: 5, clear: 8, top: 10, ...change }] });
    const [good] = archPieces(foot({}));
    expect(archProblems(good, flat)).toEqual([]);
    expect(good.deck).toBeUndefined();
    expect(archProblems(archPieces(foot({ spring: 4, clear: 5.5 }))[0], flat)).toEqual([expect.stringContaining('altura')]);
    expect(archProblems(archPieces(foot({ to: [5.5, 0] }))[0], flat)[0]).toContain('largura');
  });
});
