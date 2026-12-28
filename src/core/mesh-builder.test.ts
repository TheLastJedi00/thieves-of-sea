import { Color, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MeshBuilder, SURFACE_LAYER_ATTRIBUTE, SURFACE_UV_ATTRIBUTE, v3, type Paint } from './mesh-builder';

const red: Paint = { layer: 3, tint: new Color('#ff0000') };

const attr = (b: MeshBuilder, name: string) => b.toGeometry().getAttribute(name);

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
    for (const name of ['position', 'normal', 'color', SURFACE_UV_ATTRIBUTE, SURFACE_LAYER_ATTRIBUTE]) {
      expect(g.getAttribute(name).count, name).toBe(36);
    }
    expect(Array.from(g.getAttribute(SURFACE_LAYER_ATTRIBUTE).array).every((l) => l === 3)).toBe(true);
    expect(g.getAttribute('color').getX(0)).toBeCloseTo(1);
  });

  it('projeta a UV automática em metros no plano da face', () => {
    const b = new MeshBuilder();
    // Parede de 3 m × 2 m voltada para +Z.
    b.quad(v3(0, 0, 0), v3(3, 0, 0), v3(3, 2, 0), v3(0, 2, 0), red);
    const uv = attr(b, SURFACE_UV_ATTRIBUTE);
    const us = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
    const vs = Array.from({ length: uv.count }, (_, i) => uv.getY(i));
    expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(3);
    expect(Math.max(...vs) - Math.min(...vs)).toBeCloseTo(2);
    // v cresce para cima.
    expect(uv.getY(2)).toBeGreaterThan(uv.getY(0));
  });

  it('envolve o cilindro com UV na circunferência e normais suaves radiais', () => {
    const b = new MeshBuilder();
    b.cylinder(v3(0, 0, 0), v3(0, 4, 0), 0.5, 0.5, 8, red);
    const uv = attr(b, SURFACE_UV_ATTRIBUTE);
    const normal = attr(b, 'normal');
    const position = attr(b, 'position');
    const us = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
    const vs = Array.from({ length: uv.count }, (_, i) => uv.getY(i));
    expect(Math.max(...us)).toBeCloseTo(Math.PI);
    expect(Math.max(...vs)).toBeCloseTo(4);
    for (let i = 0; i < position.count; i++) {
      const radial = new Vector3(position.getX(i), 0, position.getZ(i)).normalize();
      const n = new Vector3(normal.getX(i), normal.getY(i), normal.getZ(i));
      expect(n.dot(radial)).toBeCloseTo(1);
    }
  });
});
