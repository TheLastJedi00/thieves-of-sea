import { Vector3 } from 'three';

const UP = new Vector3(0, 1, 0);
/** Quanto o astro anda, em radianos, até as sombras o acompanharem: 0,1 grau. */
export const SHADOW_STEP = Math.PI / 1800;

/**
 * Direção da luz das sombras: a de antes, `held`, até o astro se afastar um passo dela. A grade
 * do mapa gira com a luz, e girá-la a cada quadro faria a borda da sombra tremer.
 */
export const stepShadowLight = (held: Vector3, toAstro: Vector3): Vector3 => (held.angleTo(toAstro) < SHADOW_STEP ? held : toAstro);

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
