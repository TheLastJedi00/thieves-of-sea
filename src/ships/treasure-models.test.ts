import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { MeshBuilder, SURFACE_LAYER_ATTRIBUTE, SURFACE_UV_ATTRIBUTE } from '../core/mesh-builder';
import { GOODS, type GoodsKind } from '../economy/prices';
import { SURFACES, TEXELS_PER_METER } from '../textures/surfaces';
import { TREASURE_DECALS } from '../textures/treasure-cuts';
import { cargoGeometry } from './cargo-models';
import { buildShovel, buildTreasureMap, TREASURE_MODELS } from './treasure-models';

const KINDS = Object.keys(GOODS) as GoodsKind[];
const CELL = 0.04;

/** O contorno de frente e de lado, em quadrados de 4 cm. */
function outline(geometry: BufferGeometry): Set<string> {
  const p = geometry.getAttribute('position');
  const cells = new Set<string>();
  for (const axis of ['x', 'z'] as const) {
    const u = (i: number): number => (axis === 'x' ? p.getX(i) : p.getZ(i));
    for (let i = 0; i < p.count; i += 3) {
      for (let a = 0; a <= 12; a++) {
        for (let b = 0; a + b <= 12; b++) {
          const [s, t] = [a / 12, b / 12];
          cells.add(`${axis} ${Math.round((u(i) * (1 - s - t) + u(i + 1) * s + u(i + 2) * t) / CELL)} ${Math.round((p.getY(i) * (1 - s - t) + p.getY(i + 1) * s + p.getY(i + 2) * t) / CELL)}`);
        }
      }
    }
  }
  return cells;
}

describe('tesouros e salvados', () => {
  it('todo objeto da Feitoria tem modelo', () => {
    expect(Object.keys(TREASURE_MODELS).sort()).toEqual([...KINDS].sort());
  });

  it('nenhuma silhueta se confunde com outra, nem com a do caixote', () => {
    const shapes = ['crate', ...KINDS].map((kind) => ({ kind, cells: outline(cargoGeometry(kind, 'near')) }));
    for (const [i, a] of shapes.entries()) {
      for (const b of shapes.slice(i + 1)) {
        const common = [...a.cells].filter((cell) => b.cells.has(cell)).length;
        expect(common / (a.cells.size + b.cells.size - common), `${a.kind} e ${b.kind}`).toBeLessThan(0.8);
      }
    }
  });

  it('recorte nenhum mostra o do lado', () => {
    const wares = SURFACES.findIndex(({ name }) => name === 'wares');
    const cuts = Object.values(TREASURE_DECALS);
    const own = (b: MeshBuilder): BufferGeometry => b.toGeometry();
    const hands = [buildShovel, buildTreasureMap].map((build) => {
      const b = new MeshBuilder();
      build(b);
      return own(b);
    });
    for (const geometry of [...KINDS.map((kind) => cargoGeometry(kind, 'near')), ...hands]) {
      const [uv, layer] = [geometry.getAttribute(SURFACE_UV_ATTRIBUTE), geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE)];
      for (let i = 0; i < uv.count; i += 3) {
        if (layer.getX(i) !== wares) continue;
        const corners = [0, 1, 2].map((k) => [uv.getX(i + k) * TEXELS_PER_METER, uv.getY(i + k) * TEXELS_PER_METER]);
        expect(cuts.some(({ x, y, w, h }) => corners.every(([u, v]) => u >= x - 0.01 && u <= x + w + 0.01 && v >= y - 0.01 && v <= y + h + 0.01)), JSON.stringify(corners)).toBe(true);
      }
    }
  });
});

describe.each([['pá', buildShovel], ['mapa', buildTreasureMap]] as const)('%s', (_, build) => {
  it('tem até 120 triângulos, ao longo de X e perto da origem', () => {
    const b = new MeshBuilder();
    build(b);
    const geometry = b.toGeometry();
    expect(geometry.getAttribute('position').count / 3).toBeLessThanOrEqual(120);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    expect(max.x - min.x).toBeGreaterThan(Math.max(max.y - min.y, max.z - min.z));
    expect(max.x - min.x).toBeLessThan(1.2);
    expect(Math.abs(max.x + min.x) / 2).toBeLessThan(0.05);
    expect([...geometry.getAttribute('normal').array].every(Number.isFinite)).toBe(true);
  });
});
