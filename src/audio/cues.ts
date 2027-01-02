import { draw } from '../climate/lightning';
import { BREAK_PERIOD } from './loops';

/** Contas que dizem QUANDO um som toca. Puras: só números entram, só números saem. */

/** Quantas marcas, uma a cada `step`, foram cruzadas entre `before` e `now`: dentes da catraca, punhos do timão, passos. */
export const marksCrossed = (before: number, now: number, step: number): number => Math.abs(Math.floor(now / step) - Math.floor(before / step));

/**
 * Sons que acontecem de vez em quando (rangido, gaivota, gota): um a cada `period` segundos, num ponto sorteado dele.
 * Sai do relógio do mar, então todos ouvem na mesma hora. `who`: um número por fonte, para não soarem juntas.
 */
export function isDue(before: number, now: number, period: number, who: number): boolean {
  for (let slot = Math.floor(before / period); slot <= Math.floor(now / period); slot++) {
    const at = (slot + 0.1 + 0.8 * draw(who, slot, 9)) * period;
    if (at > before && at <= now) return true;
  }
  return false;
}

/** Um número por texto, para o `who` de `isDue`. */
export function whoOf(name: string): number {
  let h = 7;
  for (let i = 0; i < name.length; i++) h = (Math.imul(h, 31) + name.charCodeAt(i)) | 0;
  return h;
}

/** Atraso máximo de um trecho da costa para outro, em segundos. As mesmas contas de `surfPhaseAt`, em `ocean/surf.ts`. */
const SURF_LAG = 0.16 * 7;
/** O `y` do som `praia`: quanto a vaga deste ponto da costa vai adiante das outras, de 0 a 1. */
export function surfLeadAt(x: number, z: number): number {
  const lead = (SURF_LAG * Math.sin(x * 0.043 + z * 0.031 + 1.7 * Math.sin(x * -0.017 + z * 0.026))) / BREAK_PERIOD;
  return lead - Math.floor(lead);
}
