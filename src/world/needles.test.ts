import { describe, expect, it } from 'vitest';
import type { Island } from './islands';
import { landWith } from './land';
import { needleAt, needleFoot, needleObstacles, type Needle } from './needles';
import { CRAG_ISLE } from './sample-crags';
import { solidsOf } from './solids';
import { reliefOf } from './terrain';
import { finish } from './work-queue';

const { x, z } = CRAG_ISLE;
const needles = CRAG_ISLE.needles!;
const bare: Island = { ...CRAG_ISLE, needles: undefined };
const [land, plain] = [landWith([CRAG_ISLE]), landWith([bare])];

describe('agulhas', () => {
  it('têm a altura do catálogo em heightAt, sem degrau, e nada muda fora delas', () => {
    const relief = reliefOf([CRAG_ISLE]);
    for (const needle of needles) {
      expect(relief.heightAt(x + needle.x, z + needle.z)).toBeCloseTo(needle.height, 9);
      const at = (d: number) => relief.heightAt(x + needle.x + d, z + needle.z);
      for (let d = -needle.radius - 1; d < needle.radius + 1; d += 0.01) expect(Math.abs(at(d + 0.01) - at(d))).toBeLessThan(0.5);
    }
    for (let dx = -200; dx <= 200; dx += 7) {
      for (let dz = -200; dz <= 200; dz += 7) {
        if (needles.some((needle) => Math.hypot(dx - needle.x, dz - needle.z) < needle.radius)) continue;
        expect(relief.heightAt(x + dx, z + dz)).toBe(plain.heightAt(x + dx, z + dz));
      }
    }
  });

  it('nenhum nó do terreno, em nenhuma das formas, sobe com elas', () => {
    for (const nodes of [257, 33, 17] as const) expect(finish(land.build(CRAG_ISLE, nodes)).heights).toEqual(finish(plain.build(bare, nodes)).heights);
    for (const needle of needles) expect(land.terrainAt(x + needle.x, z + needle.z)).toBeLessThan(5);
  });

  it('os cilindros cobrem a coluna inteira, do chão ao topo, também na inclinada', () => {
    const obstacles = needleObstacles(CRAG_ISLE, land);
    for (const needle of needles) {
      for (let y = needleFoot(needle, CRAG_ISLE, land); y < needle.height; y += 0.5) {
        const { x: cx, z: cz, radius } = needleAt(needle, y);
        const covered = obstacles.some((o) => y >= o.y0 && y <= o.y1 && Math.hypot(x + cx - o.x, z + cz - o.z) + radius <= o.radius + 1e-6);
        expect(covered, `a ${y} m`).toBe(true);
      }
    }
    const solids = solidsOf(reliefOf([CRAG_ISLE]), land);
    expect(solids.obstaclesNear(x + needles[0].x, z + needles[0].z, 0.1).length).toBeGreaterThan(0);
  });

  it('a inclinada pende para o rumo pedido', () => {
    const needle: Needle = { x: 0, z: 0, radius: 6, height: 49, lean: 8, toward: 90 };
    const top = needleAt(needle, 49);
    expect(top.x).toBeCloseTo(6.89, 1);
    expect(top.z).toBeCloseTo(0, 9);
    expect(top.radius).toBeCloseTo(2, 9);
  });
});
