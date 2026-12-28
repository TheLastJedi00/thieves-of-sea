import type { Object3D } from 'three';
import type { ShipPose } from '../sea/ship-motion';

/** Aplica a pose ao modelo do navio. O rumo cresce para estibordo; a rotação em Y do Three.js, para bombordo. */
export function placeShip(ship: Object3D, { x, y, z, heading, pitch, roll }: ShipPose): void {
  ship.position.set(x, y, z);
  ship.rotation.set(pitch, -heading, roll, 'YXZ');
}
