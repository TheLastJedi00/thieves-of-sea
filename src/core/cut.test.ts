import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import { cutBox, cutPrism } from './cut';
import { MeshBuilder, SURFACE_UV_ATTRIBUTE, v3 } from './mesh-builder';

const PAINT = { layer: 0, tint: new Color('#fff') };
const wall = (b: MeshBuilder) => b.quad(v3(-2, 0, 0), v3(2, 0, 0), v3(2, 3, 0), v3(-2, 3, 0), PAINT);

/** Área total e triângulos do builder. */
function faces(b: MeshBuilder) {
  const position = b.toGeometry().getAttribute('position');
  const uv = b.toGeometry().getAttribute(SURFACE_UV_ATTRIBUTE);
  const at = (i: number) => new Vector3().fromBufferAttribute(position, i);
  let area = 0;
  const centers: Vector3[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const [p, q, r] = [at(i), at(i + 1), at(i + 2)];
    area += q.clone().sub(p).cross(r.clone().sub(p)).length() / 2;
    centers.push(p.add(q).add(r).divideScalar(3));
  }
  return { area, centers, position, uv };
}

describe('recorte de vãos', () => {
  it('tira só a área do vão, sem deixar faces dentro dele, e mantém a UV', () => {
    const b = new MeshBuilder();
    b.cutting([cutPrism(v3(0.3, 1, 0), v3(0, 0, 1), 1, 2, [-0.2, 0.2])], () => wall(b));
    const { area, centers, position, uv } = faces(b);
    expect(area).toBeCloseTo(12 - 2, 4);
    for (const c of centers) expect(c.x > -0.2 && c.x < 0.8 && c.y > 0 && c.y < 2).toBe(false);
    for (let i = 0; i < position.count; i++) {
      expect(uv.getX(i)).toBeCloseTo(position.getX(i), 4);
      expect(uv.getY(i)).toBeCloseTo(position.getY(i), 4);
    }
  });

  it('não toca no que está fora da profundidade do vão', () => {
    const b = new MeshBuilder();
    b.cutting([cutPrism(v3(0, 1, 1), v3(0, 0, 1), 1, 2, [-0.2, 0.2])], () => wall(b));
    expect(b.triangleCount).toBe(2);
  });

  it('junta vários vãos e volta ao normal depois do bloco', () => {
    const b = new MeshBuilder();
    b.cutting([cutBox(v3(-1.5, 1, -1), v3(-0.5, 2, 1)), cutBox(v3(0.5, 1, -1), v3(1.5, 2, 1))], () => wall(b));
    expect(faces(b).area).toBeCloseTo(10, 4);
    wall(b);
    expect(faces(b).area).toBeCloseTo(22, 4);
  });
});
