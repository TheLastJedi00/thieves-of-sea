import { Object3D, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { transformSingle } from '../core/single-precision';
import { placeShip } from '../viewer/ship-placement';
import { HullCutouts } from './hull-cutouts';

it('nas quinas do mapa, o recorte da água acha o casco com menos de 0,1 mm de erro', () => {
  const object = new Object3D();
  const cutouts = new HullCutouts();
  cutouts.set([{ object, length: 22, beam: 7, cutout: { yMin: -2, yMax: 4, data: new Float32Array(0) } }]);
  for (const [x, z] of [[5004.3, 4998.1], [-5301.7, 5000.2], [5000.9, -5297.4], [-4999.6, -5003.8]]) {
    placeShip(object, { x, y: 0.7, z, heading: 0.9, pitch: 0.1, roll: -0.2 });
    const center = new Vector3(Math.round(x / 16) * 16, 0, Math.round(z / 16) * 16);
    cutouts.update(center);
    for (const point of [new Vector3(3, 1, 10), new Vector3(-2.5, 0, -9), new Vector3(0, 3, 0)]) {
      const water = object.localToWorld(point.clone()).sub(center);
      expect(transformSingle(cutouts.uniforms.hullInverses.value[0], water).distanceTo(point)).toBeLessThan(1e-4);
    }
  }
});
