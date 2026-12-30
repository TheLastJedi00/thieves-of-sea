import type { BodyInput } from './body';

/** `held`: um posto que prende o corpo (timão, canhão, mesa). `work`: um trabalho que se segura (corda, cabrestante, comer). */
export type Post = 'held' | 'work' | null;

/** O que chega ao corpo com as mãos ocupadas, e se ele larga o trabalho para correr ou saltar. */
export function withHands(input: BodyInput, post: Post): { input: BodyInput; letsGo: boolean } {
  if (post === 'held') return { input: { moveX: 0, moveY: 0, burden: input.burden }, letsGo: false };
  const runs = input.run === true && (input.moveX !== 0 || input.moveY !== 0);
  return { input, letsGo: post === 'work' && (runs || input.jump === true) };
}
