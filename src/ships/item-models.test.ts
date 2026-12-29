import { describe, expect, it } from 'vitest';
import { MeshBuilder } from '../core/mesh-builder';
import { ITEM_KINDS } from '../items/items';
import { itemGeometry } from '../viewer/item-view';
import { browningSlide, buildItem, buildPan } from './item-models';

describe('modelos dos itens', () => {
  for (const kind of [...ITEM_KINDS, 'pan'] as const) {
    it(`${kind}: até 120 triângulos, cabe na mão e não tem face quebrada`, () => {
      const b = new MeshBuilder();
      if (kind === 'pan') buildPan(b);
      else buildItem(b, kind);
      const geometry = b.toGeometry();
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      expect(b.vertexCount / 3).toBeLessThanOrEqual(120);
      for (const axis of ['x', 'y', 'z'] as const) expect(max[axis] - min[axis]).toBeLessThan(0.6);
      for (const name of ['position', 'normal']) expect([...geometry.getAttribute(name).array].every(Number.isFinite)).toBe(true);
    });
  }

  it('tudo o que se carrega ou voa cabe no orçamento do quadro', () => {
    expect(itemGeometry().geometry.getAttribute('position').count / 3).toBeLessThanOrEqual(2000);
  });

  it('a pele corre de passo em passo, do cru ao queimado', () => {
    expect(browningSlide(0)).toBe(0);
    expect(browningSlide(3)).toBeCloseTo((7 * 16) / 64);
    expect(browningSlide(1.5)).toBeGreaterThan(browningSlide(0.8));
  });
});
