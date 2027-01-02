import { Matrix4, type PerspectiveCamera, type Vector3 } from 'three';
import { lampAt } from '../ships/lamp-at';
import type { Seafarer } from './seafarer';

/** A luz das luminárias no que está na mão, ou `null` fora de um cômodo. */
export function handLamp({ deck, room }: Pick<Seafarer, 'deck' | 'room'>, { position }: PerspectiveCamera): Vector3 | null {
  if (!deck || room === null) return null;
  const { matrixWorld } = deck.object;
  const at = position.clone().applyMatrix4(new Matrix4().copy(matrixWorld).invert());
  return lampAt(deck.data.parts.lamps.uniforms, room, at).applyMatrix4(new Matrix4().extractRotation(matrixWorld));
}
