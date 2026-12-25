import { Color, Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { MeshBuilder, v3 } from './mesh-builder';

const red = new Color('#ff0000');

describe('MeshBuilder', () => {
  it('conta triângulos de cada primitiva', () => {
    const b = new MeshBuilder();
    b.box(v3(0, 0, 0), v3(1, 1, 1), red);
    expect(b.triangleCount).toBe(12);
    b.cylinder(v3(0, 0, 0), v3(0, 2, 0), 1, 0.5, 6, red);
    expect(b.triangleCount).toBe(24);
    b.cylinder(v3(0, 0, 0), v3(2, 0, 0), 1, 1, 6, red, true);
    expect(b.triangleCount).toBe(24 + 12 + 8);
    b.surface(v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0), v3(1, 1, 0), 3, 2, v3(0, 0, 0.1), red);
    expect(b.triangleCount).toBe(44 + 12);
  });

  it('pula triângulos degenerados em superfícies triangulares', () => {
    const b = new MeshBuilder();
    const apex = v3(0.5, 1, 0);
    b.surface(v3(0, 0, 0), v3(1, 0, 0), apex, apex, 2, 2, v3(0, 0, 0), red);
    expect(b.triangleCount).toBe(6);
  });

  it('aplica a transformação da pilha e gera atributos coerentes', () => {
    const b = new MeshBuilder();
    b.with(new Matrix4().makeTranslation(10, 0, 0), () => b.box(v3(0, 0, 0), v3(2, 2, 2), red));
    const g = b.toGeometry();
    expect(g.boundingBox!.min.x).toBeCloseTo(9);
    expect(g.boundingBox!.max.x).toBeCloseTo(11);
    expect(g.getAttribute('position').count).toBe(36);
    expect(g.getAttribute('normal').count).toBe(36);
    expect(g.getAttribute('color').count).toBe(36);
  });
});
