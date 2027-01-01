import { Object3D, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { transformSingle } from '../core/single-precision';
import { placeShip } from '../viewer/ship-placement';
import { SHIPS, buildShip } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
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

it('sabe o que está dentro do casco, com o navio em qualquer pose', () => {
  const object = buildShip(SHIPS[0]);
  const { length, beam, cutout } = object.userData as ShipUserData;
  const cutouts = new HullCutouts();
  cutouts.set([{ object, length, beam, cutout }]);
  placeShip(object, { x: 3000, y: -0.8, z: -2000, heading: 2, pitch: 0.1, roll: -0.2 });
  object.updateMatrixWorld(true);
  const at = (x: number, y: number, z: number): boolean => cutouts.contains(object.localToWorld(new Vector3(x, y, z)));
  expect(at(0, 0.2, 0)).toBe(true);
  expect(at(beam, 0.2, 0)).toBe(false);
  expect(at(0, 0.2, length)).toBe(false);
  expect(at(0, cutout.yMin - 0.5, 0)).toBe(false);
  // Afundando, o mar entra: nada mais é seco ali, nem na conta nem no desenho.
  let sinking = false;
  cutouts.set([{ object, length, beam, cutout, awash: () => sinking }]);
  const { value: [bounds] } = cutouts.uniforms.hullBounds;
  for (const open of [false, true, false]) {
    sinking = open;
    cutouts.update(new Vector3());
    expect(at(0, 0.2, 0)).toBe(!open);
    expect(bounds.w > bounds.z).toBe(!open);
  }
});
