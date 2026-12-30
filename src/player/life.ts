import { toWorld } from '../combat/flight';
import type { Step, Surroundings } from './body';
import { damageFrom } from './damage';
import { WORLD, type Body } from './frames';
import { onLava } from './lava';
import { EYE_HEIGHT } from './player';
import { breathe, burn, hurt, type Vitals } from './vitals';

/** O que o lugar do corpo faz à vida dele, a cada passo. Os tiros entram à parte, por `hurtByShot`. */

/** Se a cabeça está debaixo d'água. Na superfície os olhos nunca afundam, e o navio é seco por dentro. */
function isUnder({ mode, frame, x, y, z }: Body, { hosts = [], waterAt }: Surroundings, t: number): boolean {
  if (mode !== 'ladder') return mode === 'dive';
  const eye = { x, y: y + EYE_HEIGHT, z };
  const host = frame === WORLD.id ? null : hosts.find((h) => h.frame.id === frame);
  const at = host ? toWorld(host.frame.poseAt(t), eye) : eye;
  return at.y < waterAt(at.x, at.z, t);
}

/** Leva a vida pelo passo que `stepBody` acabou de dar, até o instante `t`: é o quarto argumento de `BodySim.update`. */
export function stepVitals(vitals: Vitals, { body, contact }: Step, around: Surroundings, t: number): Vitals {
  vitals = breathe(vitals, isUnder(body, around, t), t);
  vitals = burn(vitals, onLava(body, around.land), t);
  return contact ? hurt(vitals, damageFrom({ ...contact, kind: 'fall', surface: contact.kind }), 'fall', contact.t) : vitals;
}
