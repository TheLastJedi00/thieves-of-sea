import { Vector3 } from 'three';
import type { Vec3 } from '../player/nav';
import type { LampUniforms } from '../textures/surface-material';
import { zoneOf } from './lamp-zones';

/** Luz das luminárias de um cômodo num ponto do navio, com a conta do shader: para onde ela está, com a força por comprimento. */
export function lampAt({ surfaceLamps, surfaceLampZones }: LampUniforms, room: Parameters<typeof zoneOf>[0], point: Readonly<Vec3>): Vector3 {
  const { x: first, y: count } = surfaceLampZones.value[zoneOf(room)];
  const sum = new Vector3();
  let strength = 0;
  for (const lamp of surfaceLamps.value.slice(first, first + count)) {
    const to = new Vector3(lamp.x - point.x, lamp.y - point.y, lamp.z - point.z);
    const d2 = to.lengthSq();
    const fade = Math.max(1 - d2 / lamp.w ** 2, 0);
    const force = (fade * fade) / (1 + 0.3 * d2);
    strength += force;
    sum.addScaledVector(to.normalize(), force);
  }
  return strength > 0 ? sum.normalize().multiplyScalar(strength) : sum.set(0, 0, 0);
}
