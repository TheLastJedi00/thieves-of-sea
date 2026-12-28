import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { shipPoint, type ShipPose } from '../sea/ship-motion';
import { placeShip } from './ship-placement';

describe('placeShip', () => {
  it('põe o objeto onde a lógica do mar calcula cada ponto do navio', () => {
    const poses: ShipPose[] = [
      { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 },
      { x: 120, y: 1.5, z: -340, heading: 0.8, pitch: 0.3, roll: -0.25 },
      { x: -9, y: -2, z: 14, heading: -2.4, pitch: -0.2, roll: 0.31 },
    ];
    const ship = new Object3D();
    for (const pose of poses) {
      placeShip(ship, pose);
      ship.updateMatrixWorld();
      for (const [x, y, z] of [[0, 0, -17], [4, 2, 3], [-3, 8, 12]]) {
        const world = ship.localToWorld(new Vector3(x, y, z));
        const point = shipPoint(pose, x, y, z);
        expect(world.x).toBeCloseTo(point.x, 9);
        expect(world.y).toBeCloseTo(point.y, 9);
        expect(world.z).toBeCloseTo(point.z, 9);
      }
    }
  });
});
