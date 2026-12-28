import { Euler, Mesh, Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SURFACE_UV_ATTRIBUTE } from '../core/mesh-builder';
import { measure } from '../core/measure';
import { OPEN_ANGLE } from '../player/doors';
import { HullShape } from './hull-shape';
import { SHIPS, buildShip } from './index';
import type { PartPoses } from './part-poses';
import { ShipLayout } from './layout';
import { LEAF, doorLeaf, openingAxes } from './openings';
import type { ShipUserData } from './build-ship';

const Y = new Vector3(0, 1, 0);

describe.each(SHIPS.map((c) => [c.name, c] as const))('Portas e vidros: %s', (_name, config) => {
  const shape = new HullShape(config);
  const layout = new ShipLayout(config, shape);
  const ship = buildShip(config);
  const { doors } = (ship.userData as ShipUserData).parts;
  const openings = layout.wallOpenings.filter((o) => o.kind === 'door');
  const position = (ship.getObjectByName('hull') as Mesh).geometry.getAttribute('position');
  const point = (i: number) => new Vector3().fromBufferAttribute(position, i);
  const triangles = Array.from({ length: position.count / 3 }, (_, t) => [point(3 * t), point(3 * t + 1), point(3 * t + 2)] as const);

  it('há uma folha por porta e um draw call para as peças móveis e outro para vidros', () => {
    expect(doors.sills).toHaveLength(openings.length);
    expect(measure(ship.getObjectByName('moving')!).drawCalls).toBe(1);
    expect(measure(ship.getObjectByName('glass')!)).toEqual({ triangles: 2 * layout.wallOpenings.filter((o) => o.kind === 'window').length, drawCalls: 1 });
    expect(measure(ship).drawCalls).toBeLessThanOrEqual(5);
  });

  it('fechada, a folha cobre o vão; aberta, fica fora dele e dentro do cômodo', () => {
    for (const o of openings) {
      const { at, pivot, sign, height } = doorLeaf(o);
      const { right } = openingAxes(o);
      const across = (p: Vector3) => p.clone().sub(o.center).dot(right);
      const closed = [at(0, 0, 0), at(LEAF.width, 0, 0)].map(across);
      expect(Math.max(...closed.map(Math.abs))).toBeLessThanOrEqual(o.width / 2);
      expect(Math.abs(closed[0] - closed[1])).toBeGreaterThan(o.width - 0.05);
      expect(height, o.name).toBeGreaterThan(o.height - 0.15);
      for (const [x, z] of [[0, 0], [LEAF.width, 0], [0, LEAF.thickness], [LEAF.width, LEAF.thickness]]) {
        const p = at(x, 0, z).sub(pivot).applyAxisAngle(Y, sign * OPEN_ANGLE).add(pivot);
        expect(p.clone().sub(o.center).dot(o.normal), o.name).toBeLessThanOrEqual(o.depth[0] + 1e-6);
        expect(Math.abs(across(p)), o.name).toBeGreaterThan(o.width / 2 - 0.01);
      }
    }
  });

  it('do começo ao fim do giro, a folha não cruza parede, piso, teto nem móvel', () => {
    const hit = new Vector3();
    for (const o of openings) {
      const { at, pivot, sign, height } = doorLeaf(o);
      const near = triangles.filter((t) => {
        const lo = (k: 'x' | 'y' | 'z') => Math.min(t[0][k], t[1][k], t[2][k]);
        const hi = (k: 'x' | 'y' | 'z') => Math.max(t[0][k], t[1][k], t[2][k]);
        return (['x', 'y', 'z'] as const).every((k) => lo(k) <= o.center[k] + 1.2 && hi(k) >= o.center[k] - 1.2);
      });
      for (let i = 1; i <= 10; i++) {
        const turn = (x: number, y: number) => at(x, y, LEAF.thickness / 2).sub(pivot).applyAxisAngle(Y, (sign * OPEN_ANGLE * i) / 10).add(pivot);
        const lines: [Vector3, Vector3][] = [
          ...[0, 0.5, 1].map((t): [Vector3, Vector3] => [turn(0, t * height), turn(LEAF.width, t * height)]),
          ...[0, 0.5, 1].map((t): [Vector3, Vector3] => [turn(t * LEAF.width, 0), turn(t * LEAF.width, height)]),
        ];
        for (const [a, b] of lines) {
          const ray = new Ray(a, b.clone().sub(a).normalize());
          const crossed = near.filter(([p, q, r]) => ray.intersectTriangle(p, q, r, false, hit) && hit.distanceTo(a) < a.distanceTo(b));
          expect(crossed, `${o.name} a ${i * 9.5}°`).toEqual([]);
        }
      }
    }
  });

  it('update abre só a porta próxima do jogador e a fecha quando ele sai', () => {
    const { poses } = doors as unknown as { poses: PartPoses };
    const angles = () => openings.map((_, i) => new Euler().setFromRotationMatrix(poses.matrix(`door_${i}`), 'YXZ').y);
    doors.update([doors.sills[0]], 1);
    angles().forEach((angle, i) => {
      const near = Math.hypot(doors.sills[i].x - doors.sills[0].x, doors.sills[i].z - doors.sills[0].z) < 1.2;
      expect(Math.abs(angle)).toBeCloseTo(near ? OPEN_ANGLE : 0, 5);
    });
    doors.update([], 1);
    for (const angle of angles()) expect(angle).toBeCloseTo(0);
  });

  it('a textura dos vidros tem a densidade do resto do navio', () => {
    for (const name of ['glass']) {
      const { geometry } = ship.getObjectByName(name) as Mesh;
      const p = geometry.getAttribute('position');
      const uv = geometry.getAttribute(SURFACE_UV_ATTRIBUTE);
      for (let t = 0; t < p.count; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, t + k));
        const area = b.clone().sub(a).cross(c.clone().sub(a)).length();
        const [ua, ub, uc] = [0, 1, 2].map((k) => [uv.getX(t + k), uv.getY(t + k)]);
        const flat = Math.abs((ub[0] - ua[0]) * (uc[1] - ua[1]) - (uc[0] - ua[0]) * (ub[1] - ua[1]));
        expect(Math.sqrt(flat / area), name).toBeGreaterThan(0.95);
        expect(Math.sqrt(flat / area), name).toBeLessThan(1.05);
      }
    }
  });
});
