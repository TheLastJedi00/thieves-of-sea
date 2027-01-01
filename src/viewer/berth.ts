import type { Sample } from '../net/position';
import type { ShipId } from '../net/schema';
import type { ShipModel } from '../net/ship-model';
import { createBody, type Body } from '../player/frames';
import { buildShip, SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { sessionModel } from '../ships/session-model';

/** O que só se usa ao abrir uma sessão: baixa-se com ela, e não no começo. */

/** O corpo de quem volta, no lugar da última posição publicada. Quem estava numa escada a solta. */
export function bodyOf({ posture, x, y, z, yaw, pitch }: Sample, frame: string): Body {
  const mode = posture === 'swim' || posture === 'dive' || posture === 'air' ? posture : posture === 'ladder' ? 'air' : 'walk';
  return { ...createBody(frame, x, y, z, yaw), pitch, mode, grounded: mode === 'walk' };
}

const models = new Map<ShipId, ShipModel>();
/** Cada tipo de navio como a sessão o vê, medido uma vez. */
export function modelOf(ship: ShipId): ShipModel {
  let model = models.get(ship);
  if (!model) {
    const config = SHIPS.find(({ id }) => id === ship)!;
    models.set(ship, (model = sessionModel(buildShip(config).userData as ShipUserData, config)));
  }
  return model;
}
