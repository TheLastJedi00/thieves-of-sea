import { Box3, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { MeshBuilder } from '../core/mesh-builder';
import { ARM_KINDS, type ArmKind } from '../items/items';
import { buildArm, type ArmDetail } from './arm-models';

const modelOf = (kind: ArmKind, detail: ArmDetail): BufferGeometry => {
  const b = new MeshBuilder();
  buildArm(b, kind, detail);
  return b.toGeometry();
};
const boxOf = (geometry: BufferGeometry): Box3 => new Box3().setFromBufferAttribute(geometry.getAttribute('position') as never);
const MOST: Record<ArmKind, number> = { sword: 160, revolver: 260, rifle: 300 };
/** Comprimento de cada uma, em metros. */
const LONG: Record<ArmKind, [number, number]> = { sword: [0.8, 1], revolver: [0.33, 0.45], rifle: [1.15, 1.4] };

describe('modelos das armas', () => {
  it.each(ARM_KINDS)('%s cabe no orçamento, na própria mão e na dos outros', (kind) => {
    const [near, far] = (['near', 'far'] as const).map((detail) => modelOf(kind, detail).getAttribute('position').count / 3);
    console.log(`${kind}: ${near} e ${far} triângulos`);
    expect(near).toBeLessThanOrEqual(MOST[kind]);
    expect(far).toBeLessThanOrEqual(120);
  });

  it.each(ARM_KINDS)('%s tem escala de gente, a empunhadura na origem e a ponta em +X', (kind) => {
    for (const detail of ['near', 'far'] as const) {
      const geometry = modelOf(kind, detail);
      const [box, size] = [boxOf(geometry), boxOf(geometry).getSize(new Vector3())];
      expect(size.x).toBeGreaterThan(LONG[kind][0]);
      expect(size.x).toBeLessThan(LONG[kind][1]);
      expect(box.max.x).toBeGreaterThan(-box.min.x);
      expect(box.containsPoint(new Vector3(0, 0, 0))).toBe(true);
      expect(Math.abs(box.max.z + box.min.z)).toBeLessThan(0.02);
    }
  });

  it.each(ARM_KINDS)('%s não tem normal nem UV inválida', (kind) => {
    for (const { array } of Object.values(modelOf(kind, 'near').attributes)) expect([...array].every(Number.isFinite)).toBe(true);
  });

  it('o cano do revólver se abre na ponta, mais largo que o tambor', () => {
    const p = modelOf('revolver', 'near').getAttribute('position');
    const widest = (from: number, to: number) => Math.max(...Array.from({ length: p.count }, (_, i) => (p.getX(i) >= from && p.getX(i) <= to ? Math.abs(p.getZ(i)) : 0)));
    expect(widest(0.275, 0.3)).toBeGreaterThan(1.5 * widest(0, 0.1));
    expect(widest(0.275, 0.3)).toBeGreaterThan(3.5 * widest(0.12, 0.19));
  });

  it('de longe, a forma é a mesma', () => {
    for (const kind of ARM_KINDS) {
      const [near, far] = (['near', 'far'] as const).map((detail) => boxOf(modelOf(kind, detail)));
      expect(near.min.distanceTo(far.min), kind).toBeLessThan(0.03);
      expect(near.max.distanceTo(far.max), kind).toBeLessThan(0.03);
    }
  });
});
