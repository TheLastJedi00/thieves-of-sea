import { DoubleSide, Matrix4, Mesh, Raycaster, Vector3, type Material } from 'three';
import { describe, expect, it } from 'vitest';
import { SURFACE_UV_ATTRIBUTE } from '../core/mesh-builder';
import { PixelArt } from '../textures/pixel-art';
import { DECALS, drawSurface, SURFACES } from '../textures/surfaces';
import { HullShape } from './hull-shape';
import { buildShip, SHIPS } from './index';
import { PART_ATTRIBUTE } from './part-poses';
import { holeCorners, holePart, PATCH_SLIDE } from './parts/holes';
import { shipModel } from './ship-model';
import type { ShipUserData } from './build-ship';

describe.each(SHIPS.map((c) => [c.name, c] as const))('Furos: %s', (_name, config) => {
  const { layout, partNames } = shipModel(config);
  const ship = buildShip(config);
  const { parts } = ship.userData as ShipUserData;
  const { geometry } = ship.getObjectByName('moving') as Mesh;
  const [position, row, uv] = ['position', PART_ATTRIBUTE, SURFACE_UV_ATTRIBUTE].map((name) => geometry.getAttribute(name));
  const vertices = (slot: number) => Array.from({ length: position.count }, (_, i) => i).filter((i) => row.getX(i) === partNames.indexOf(holePart(slot)));

  it('cada vaga gasta 4 triângulos, virados para dentro e para fora', () => {
    layout.holeSlots.forEach((slot, i) => {
      const own = vertices(i);
      expect(own).toHaveLength(12);
      const inward = own.filter((v) => geometry.getAttribute('normal').getX(v) * slot.side < 0);
      expect(inward).toHaveLength(6);
      for (const v of inward) expect(new Vector3().fromBufferAttribute(position, v).distanceTo(new Vector3().copy(slot.position))).toBeLessThan(0.4);
    });
  });

  it('entre o recorte e quem o olha não há parede nem costado, e atrás dele há', () => {
    const shape = new HullShape(config);
    const hull = ship.getObjectByName('hull') as Mesh;
    (hull.material as Material).side = DoubleSide;
    const nearest = (from: Vector3, way: Vector3) => new Raycaster(from, way, 0, 2).intersectObject(hull)[0]?.distance ?? Infinity;
    for (const slot of layout.holeSlots) {
      for (const face of ['inside', 'outside'] as const) {
        const [a, b, c, d] = holeCorners(shape, layout.room('hold')!, slot, face);
        for (const u of [0, 0.25, 0.5, 0.75, 1]) for (const v of [0, 0.25, 0.5, 0.75, 1]) {
          const p = a.clone().lerp(b, u).lerp(d.clone().lerp(c, u), v);
          const away = new Vector3(slot.side * (face === 'inside' ? -1 : 1), 0, 0);
          const proud = nearest(p.clone().addScaledVector(away, 0.12), away.clone().negate()) - 0.12;
          expect(proud, `${face} ${u} ${v}`).toBeGreaterThan(0.003);
          expect(proud).toBeLessThan(0.08);
        }
      }
    }
  });

  it('só aparece o que foi furado, e o remendo é a textura que corre', () => {
    const { poses } = parts;
    const shown = (i: number) => poses.matrix(holePart(i)).equals(new Matrix4());
    expect(layout.holeSlots.some((_, i) => shown(i))).toBe(false);
    parts.poseHoles({ holes: [{ slot: 1, source: 'ball', mend: { value: 0, rate: 0, since: 0 } }], patched: [2] });
    expect(layout.holeSlots.map((_, i) => i).filter(shown)).toEqual([1, 2]);
    expect([1, 2].map((i) => poses.get(holePart(i), 'slide'))).toEqual([0, PATCH_SLIDE]);
    parts.poseHoles({ holes: [], patched: [] });
    expect(shown(1)).toBe(false);
    for (const v of vertices(1)) {
      expect(uv.getX(v) * 64).toBeGreaterThanOrEqual(DECALS.hole.x);
      expect(uv.getY(v) * 64).toBeLessThanOrEqual(DECALS.hole.h);
    }
  });
});

it('furo e remendo se distinguem, e o do meio do furo é escuro', () => {
  const art: PixelArt = drawSurface(SURFACES.find(({ name }) => name === 'tackle')!);
  const light = (x: number, y: number) => art.getColor(x, y).reduce((sum, c) => sum + c, 0) / 3;
  const { hole, patch } = DECALS;
  expect(light(hole.x + 16, hole.y + 16)).toBeLessThan(25);
  expect(light(patch.x + 16, patch.y + 16)).toBeGreaterThan(90);
});
