import type { BufferAttribute, InterleavedBufferAttribute, Object3D } from 'three';

/** Distância, em metros, entre o foco e o centro das partículas a partir da qual o centro muda. */
export const ORIGIN_REACH = 256;

/**
 * Traz `mesh` para perto de `focus`, e leva junto os pontos de `origin`, que ficam no mesmo lugar do
 * mundo. A 5 km do centro do mapa, uma posição absoluta em 32 bits erra até 1 mm, e o que passa perto
 * da câmera tremeria. O shader usa `modelViewMatrix`, calculada na CPU em precisão dupla.
 */
export function recenter({ position }: Object3D, origin: BufferAttribute | InterleavedBufferAttribute, focus: { readonly x: number; readonly z: number }): void {
  if (Math.max(Math.abs(focus.x - position.x), Math.abs(focus.z - position.z)) < ORIGIN_REACH) return;
  const [x, z] = [Math.round(focus.x), Math.round(focus.z)];
  const [dx, dz] = [position.x - x, position.z - z];
  for (let i = 0; i < origin.count; i++) origin.setXYZ(i, origin.getX(i) + dx, origin.getY(i), origin.getZ(i) + dz);
  origin.needsUpdate = true;
  position.set(x, 0, z);
}
