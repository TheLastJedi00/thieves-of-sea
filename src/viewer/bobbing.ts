import type { Object3D } from 'three';
import { oceanHeight } from './ocean';

/**
 * Faz o objeto flutuar: altura média e inclinações tiradas da água sob proa, popa e bordos,
 * mais uma rolagem suave que diminui com o tamanho do navio. Proa em -Z.
 */
export function applyBobbing(object: Object3D, length: number, beam: number, time: number): void {
  const bow = oceanHeight(0, -length / 2, time);
  const stern = oceanHeight(0, length / 2, time);
  const starboard = oceanHeight(beam / 2, 0, time);
  const port = oceanHeight(-beam / 2, 0, time);
  const sizeFactor = Math.sqrt(12 / Math.max(length, 1));

  object.position.y = (bow + stern + starboard + port) / 4;
  object.rotation.x = Math.atan2(bow - stern, length) + Math.sin(time * 0.6 + 1.3) * 0.012 * sizeFactor;
  object.rotation.z = Math.atan2(starboard - port, beam) * 0.5 + Math.sin(time * 0.8) * 0.045 * sizeFactor;
}
