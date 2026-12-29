import { clamp } from '../core/math';

/** Faixas de calor do chão. Entre `warm` e `live` não há nada: só fere o que tem pregas acesas. */
export const HEAT = {
  /** Até aqui, só vapor: fumarolas e a Pedra Morna, sem laranja. */
  steam: 0.2,
  /** Maior calor da pedra em volta da lava viva, e o maior de um nó do solo. */
  warm: 0.4,
  /** Menor calor da lava viva. */
  live: 0.7,
} as const;

/** Até onde vai o clarão em volta da lava viva, em metros: nas peças e grutas, e no terreno. */
export const GLOW_REACH = { piece: 6, terrain: 12 } as const;

/** Calor da pedra a `away` metros da lava viva, para o clarão acabar em `reach`. */
export const warmthAt = (away: number, reach: number): number => (away < reach ? HEAT.warm - (HEAT.warm - HEAT.steam) * Math.max(0, away / reach) : 0);

/** Clarão que o calor dá à pedra, de 0 a 1. A lava viva tem o mesmo da pedra encostada nela. */
export const glowAt = (heat: number): number => clamp((heat - HEAT.steam) / (HEAT.warm - HEAT.steam), 0, 1) ** 2;

/** Quanto as pregas de `lavaFlow` acendem com o calor, de 0 a 1. */
export function litAt(heat: number): number {
  const t = clamp((heat - HEAT.warm) / (HEAT.live - HEAT.warm), 0, 1);
  return t * t * (3 - 2 * t) * Math.min(1, heat);
}
