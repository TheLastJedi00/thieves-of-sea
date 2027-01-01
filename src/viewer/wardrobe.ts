import { PLAIN, readLivery } from '../economy/livery';
import { applyLivery } from '../ships/livery';
import { paintEmblems } from '../textures/emblem-art';
import type { Vessel } from './vessel';

/** O que o Ateliê põe num navio: paletas, emblemas e a troca das cores. Baixa-se só quando há um navio a vestir. */

/** Veste um navio com a aparência escrita em `text`. O que não se entende é a de graça. */
export function dressVessel({ object }: Pick<Vessel, 'object'>, text: string | null | undefined): void {
  const livery = readLivery(text) ?? PLAIN;
  if (livery.emblem) paintEmblems();
  applyLivery(object, livery);
}
export { paintEmblems };
