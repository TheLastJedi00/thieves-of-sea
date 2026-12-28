import { Vector3 } from 'three';

const UP = new Vector3(0, 1, 0);

/**
 * Centro do mapa de sombras para uma esfera em `center`, vista da direção `toLight` (unitária):
 * o próprio centro, levado ao texel mais próximo no plano do mapa. Assim a grade do mapa fica
 * parada no mundo enquanto o navio anda, e a borda da sombra não treme.
 */
export function snapShadowCenter(center: Vector3, toLight: Vector3, radius: number, mapSize: number): Vector3 {
  // A mesma base que `Object3D.lookAt` dá à câmera da sombra.
  const right = new Vector3().crossVectors(UP, toLight).normalize();
  const up = new Vector3().crossVectors(toLight, right);
  const texel = (2 * radius) / mapSize;
  const snap = (axis: Vector3): number => {
    const along = center.dot(axis);
    return Math.round(along / texel) * texel - along;
  };
  const [dx, dy] = [snap(right), snap(up)];
  return center.clone().addScaledVector(right, dx).addScaledVector(up, dy);
}
