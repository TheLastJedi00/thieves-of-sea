import { describe, expect, it } from 'vitest';
import { ISLANDS } from './islands';
import { depthAt } from './shore';
import { DEEP, DEPTH_STEPS, SHORE_STEP, nodeAt, shoreNodesOf, waterDepthAt } from './shore-nodes';

describe('nós da costa', () => {
  it('guardam a profundidade do terreno, negativa em terra, em passos de 1/64 m até 32 m', () => {
    for (const { x, z, radius } of ISLANDS) {
      const [ci, cj] = [Math.round(x / SHORE_STEP), Math.round(z / SHORE_STEP)];
      for (let d = -radius / SHORE_STEP - 20; d < radius / SHORE_STEP + 20; d += 5.3) {
        const [i, j] = [ci + Math.round(d), cj + Math.round(d / 3)];
        const depth = Math.min(DEEP, Math.max(-DEEP, depthAt(i * SHORE_STEP, j * SHORE_STEP)));
        expect(Math.abs(nodeAt(i, j) / DEPTH_STEPS - depth)).toBeLessThanOrEqual(0.5 / DEPTH_STEPS);
      }
    }
    expect(nodeAt(0, 4900 / SHORE_STEP)).toBe(DEEP * DEPTH_STEPS);
    for (const far of [-60_000, 60_000]) expect(nodeAt(far, 0)).toBe(DEEP * DEPTH_STEPS);
  });

  it('entre os nós segue a malha do terreno: nas folhas de 4 m, a mesma altura', () => {
    const { x, z, radius } = ISLANDS.find(({ id }) => id === 'coroa-verde')!;
    for (let k = 0; k < 2000; k++) {
      const [px, pz] = [x + ((k * 17.31) % (2.4 * radius)) - 1.2 * radius, z + ((k * 7.77) % (2.4 * radius)) - 1.2 * radius];
      expect(waterDepthAt(px, pz)).toBeCloseTo(Math.min(DEEP, Math.max(0, depthAt(px, pz))), 1);
    }
  });

  it('não dependem de quem perguntou antes: dois clientes, em lugares diferentes, leem o mesmo', () => {
    const [here, there] = [shoreNodesOf(depthAt), shoreNodesOf(depthAt)];
    const { x, z } = ISLANDS[0];
    const points = Array.from({ length: 300 }, (_, k): [number, number] => [x + ((k * 13.7) % 400) - 200, z + ((k * 31.1) % 400) - 200]);
    // Um deles acaba de vir de 1.024 m a leste, cujos nós ocupam os mesmos lugares.
    for (const [px, pz] of points) there.waterDepthAt(px + 1024, pz);
    expect(points.map(([px, pz]) => there.waterDepthAt(px, pz))).toEqual(points.map(([px, pz]) => here.waterDepthAt(px, pz)));
  });
});
