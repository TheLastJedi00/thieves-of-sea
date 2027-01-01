import { describe, expect, it } from 'vitest';
import { CARGO_KINDS, CARGO_SIZE } from '../cargo/kinds';
import { SURFACE_LAYER_ATTRIBUTE, SURFACE_UV_ATTRIBUTE } from '../core/mesh-builder';
import { SURFACES } from '../textures/surfaces';
import { cargoGeometry, FAR_TRIANGLES, NEAR_TRIANGLES } from './cargo-models';

describe.each(Object.keys(CARGO_KINDS))('modelo da carga: %s', (kind) => {
  it.each([['near', NEAR_TRIANGLES], ['far', FAR_TRIANGLES]] as const)('%s: cabe no orçamento e no lugar, sem face quebrada', (detail, most) => {
    const geometry = cargoGeometry(kind, detail);
    const position = geometry.getAttribute('position');
    expect(position.count / 3).toBeLessThanOrEqual(most);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    // Apoiado no chão, com o centro da base na origem.
    expect(min.y).toBeCloseTo(0, 2);
    for (const axis of ['x', 'y', 'z'] as const) expect(max[axis] - min[axis]).toBeLessThanOrEqual(CARGO_SIZE[axis]);
    for (const axis of ['x', 'z'] as const) expect(max[axis] + min[axis]).toBeCloseTo(0, 5);
    for (const name of ['position', 'normal', SURFACE_UV_ATTRIBUTE]) expect([...geometry.getAttribute(name).array].every(Number.isFinite), name).toBe(true);
    for (const layer of geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE).array) expect(SURFACES[layer]).toBeDefined();
    const normal = geometry.getAttribute('normal');
    for (let i = 0; i < normal.count; i++) expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 4);
  });

  it('de perto, a textura tem 64 px/m', () => {
    const geometry = cargoGeometry(kind, 'near');
    const [p, uv] = [geometry.getAttribute('position'), geometry.getAttribute(SURFACE_UV_ATTRIBUTE)];
    const ratios: number[] = [];
    for (let i = 0; i < p.count; i += 3) {
      const [a, b] = [i, i + 1];
      const world = Math.hypot(p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a));
      ratios.push(Math.hypot(uv.getX(b) - uv.getX(a), uv.getY(b) - uv.getY(a)) / world);
    }
    ratios.sort((a, b) => a - b);
    expect(ratios[Math.floor(ratios.length / 2)]).toBeCloseTo(1, 1);
    expect(ratios[Math.floor(ratios.length * 0.05)]).toBeGreaterThan(0.85);
    expect(ratios[Math.floor(ratios.length * 0.95)]).toBeLessThan(1.15);
  });
});

it('um tipo que este cliente não conhece se vê como um caixote', () => {
  expect(cargoGeometry('coisa nova', 'near')).toBe(cargoGeometry('crate', 'near'));
});
