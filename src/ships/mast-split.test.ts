import { Vector3, type BufferAttribute, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { SURFACE_AO_ATTRIBUTE, SURFACE_LAYER_ATTRIBUTE, SURFACE_UV_ATTRIBUTE } from '../core/mesh-builder';
import { surfaceLayer } from '../textures/surfaces';
import { SHIPS } from './index';
import { STUMP_HEIGHT, stumpTop } from './mast-fall';
import { PART_ATTRIBUTE } from './part-poses';
import { mastPart } from './parts/context';
import { shipModel } from './ship-model';

interface RingPoint {
  readonly p: Vector3;
  readonly u: number;
  readonly v: number;
  readonly normal: Vector3;
  readonly sky: number;
}

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('mastro dividido: $name', ({ config }) => {
  const { geometries, partNames, shape, layout } = shipModel(config);

  /** Pontos da madeira do mastro na altura `y`, no trecho de baixo (`down`) ou no de cima dela. */
  const ring = (geometry: BufferGeometry, y: number, z: number, radius: number, down: boolean, part?: string): RingPoint[] => {
    const at = (name: string) => geometry.getAttribute(name) as BufferAttribute;
    const [position, uv, normal, layer, sky] = ['position', SURFACE_UV_ATTRIBUTE, 'normal', SURFACE_LAYER_ATTRIBUTE, SURFACE_AO_ATTRIBUTE].map(at);
    const own = part ? partNames.indexOf(part) : 0;
    const points: RingPoint[] = [];
    for (let i = 0; i < position.count; i++) {
      const p = new Vector3().fromBufferAttribute(position, i);
      if (layer.getX(i) !== surfaceLayer('mastWood') || Math.abs(p.y - y) > 1e-4 || Math.hypot(p.x, p.z - z) > radius + 0.01) continue;
      if (part && at(PART_ATTRIBUTE).getX(i) !== own) continue;
      const n = new Vector3().fromBufferAttribute(normal, i);
      const others = [0, 1, 2].map((k) => position.getY(Math.floor(i / 3) * 3 + k));
      if (Math.abs(n.y) > 0.5 || (down ? Math.min(...others) >= y - 1e-4 : Math.max(...others) <= y + 1e-4)) continue;
      points.push({ p, u: uv.getX(i), v: uv.getY(i), normal: n, sky: sky.getX(i) });
    }
    return points;
  };

  it('se parte a 2,40 m do convés, acima do lampião e do cepo da adriça, abaixo de velas e cesto', () => {
    config.masts.forEach((mast, i) => {
      const split = stumpTop(shape, mast);
      expect(split - layout.deckAt(mast.s)).toBeCloseTo(STUMP_HEIGHT);
      const near = layout.lamps.filter(({ mount, position }) => mount === 'mast' && Math.abs(position.z - shape.z(mast.s)) < 1);
      expect(near).toHaveLength(1);
      expect(split).toBeGreaterThan(near[0].position.y);
      expect(partNames).toContain(mastPart(i));
      const position = geometries.moving.getAttribute('position');
      const part = geometries.moving.getAttribute(PART_ATTRIBUTE);
      const heights = Array.from({ length: position.count }, (_, k) => k).filter((k) => partNames[part.getX(k)] === mastPart(i)).map((k) => position.getY(k));
      expect(Math.min(...heights)).toBeCloseTo(split, 3);
      expect(Math.max(...heights)).toBeCloseTo(shape.mainDeckY(mast.s) + mast.height, 3);
    });
  });

  it('inteiro, não se vê a divisão: mesma volta, mesma textura e a mesma luz dos dois lados', () => {
    config.masts.forEach((mast, i) => {
      const [y, z] = [stumpTop(shape, mast), shape.z(mast.s)];
      const stump = ring(geometries.hull, y, z, mast.radius, true);
      const top = ring(geometries.moving, y, z, mast.radius, false, mastPart(i));
      expect(stump.length).toBeGreaterThanOrEqual(24);
      expect(top.length).toBeGreaterThanOrEqual(24);
      for (const a of top) {
        const near = stump.filter((b) => b.p.distanceTo(a.p) < 1e-3 && Math.abs(b.u - a.u) < 0.01);
        expect(near.length, `u = ${a.u}`).toBeGreaterThan(0);
        for (const b of near) {
          expect(b.normal.dot(a.normal)).toBeGreaterThan(0.999);
          expect(Math.abs(b.v - a.v)).toBeLessThan(1e-3);
          expect(Math.abs(b.sky - a.sky)).toBeLessThan(0.01);
        }
      }
    });
  });
});
