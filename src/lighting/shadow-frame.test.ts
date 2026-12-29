import { Object3D, OrthographicCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { transformSingle } from '../core/single-precision';
import { HOURS, astroAt, shownDay, steadyHour } from '../atmosphere/day';
import { SHIPS, buildShip } from '../ships';
import { placeShip } from '../viewer/ship-placement';
import { boundsOf } from './lighting';
import { snapShadowCenter } from './shadow-frame';

const lights = HOURS.map(({ id }) => {
  const { x, y, z } = astroAt(shownDay(steadyHour(id), 0)).direction;
  return new Vector3(x, y, z);
});

describe('enquadramento das sombras', () => {
  it('anda em texels inteiros, com a grade parada no mundo', () => {
    const [radius, size] = [30, 1024];
    const texel = (2 * radius) / size;
    for (const light of lights) {
      const camera = new OrthographicCamera(-radius, radius, radius, -radius, 0.1, 200);
      for (let i = 0; i < 40; i++) {
        const center = new Vector3(100 + i * 0.013, 2 + Math.sin(i), -40 - i * 0.021);
        const snapped = snapShadowCenter(center, light, radius, size);
        expect(snapped.distanceTo(center)).toBeLessThan(texel);
        camera.position.copy(snapped).addScaledVector(light, 100);
        camera.lookAt(snapped);
        camera.updateMatrixWorld();
        const origin = new Vector3().applyMatrix4(camera.matrixWorldInverse);
        for (const v of [origin.x, origin.y]) expect(Math.abs(v / texel - Math.round(v / texel))).toBeLessThan(1e-3);
      }
    }
  });

  it('nas quinas do mapa, a precisão da GPU erra menos de um décimo de texel', () => {
    const [radius, size] = [30, 2048];
    const texel = (2 * radius) / size;
    for (const light of lights) {
      const center = new Vector3(5300, 2, -5300);
      const camera = new OrthographicCamera(-radius, radius, radius, -radius, 0.1, 2 * radius + 160);
      const snapped = snapShadowCenter(center, light, radius, size);
      camera.position.copy(snapped).addScaledVector(light, radius);
      camera.lookAt(snapped);
      camera.updateMatrixWorld();
      const matrix = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
      for (let i = 0; i < 200; i++) {
        const point = center.clone().add(new Vector3(20 * Math.sin(i), 10 * Math.sin(i * 1.7), 20 * Math.cos(i * 0.6)));
        const error = transformSingle(matrix, point).sub(point.clone().applyMatrix4(matrix));
        expect(Math.hypot(error.x, error.y) * radius).toBeLessThan(texel / 10);
      }
    }
  });

  it.each(SHIPS.map((c) => [c.name, c] as const))('contém %s em qualquer balanço', (_, config) => {
    const ship = buildShip(config);
    const bounds = boundsOf(ship);
    const parts = ['hull', 'sails'].map((name) => ship.getObjectByName(name) as Object3D & { geometry: { getAttribute(n: string): { count: number; array: ArrayLike<number> } } });
    for (const [pitch, roll] of [[0, 0], [0.4, 0.5], [-0.3, -0.6]]) {
      placeShip(ship, { x: 50, y: 3, z: -20, heading: 1, pitch, roll });
      ship.updateMatrixWorld(true);
      const center = ship.localToWorld(bounds.center.clone());
      let farthest = 0;
      for (const part of parts) {
        const { array } = part.geometry.getAttribute('position');
        for (let i = 0; i < array.length; i += 9) farthest = Math.max(farthest, ship.localToWorld(new Vector3(array[i], array[i + 1], array[i + 2])).distanceTo(center));
      }
      expect(farthest).toBeLessThanOrEqual(bounds.radius);
    }
  });
});
