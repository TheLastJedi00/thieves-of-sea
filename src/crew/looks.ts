import type { ShipSlot } from '../net/position';

/** Aparência dos jogadores, tirada só do navio e do lugar de cada um: todos veem a mesma pessoa do mesmo jeito. */

export const HEADWEAR = ['tricorn', 'kerchief', 'hair', 'straw'] as const;
export type Headwear = (typeof HEADWEAR)[number];

/** Uma por navio do mapa: vermelho, azul, ocre e linho cru se distinguem pelo matiz e pelo valor, também para daltônicos. */
export const CREW_COLORS: readonly string[] = ['#c23b2c', '#3f74b5', '#dba02c', '#f2ead8'];

const SKINS = ['#f0c4a0', '#8a5638', '#d79a6c', '#5c3a28', '#b87850'];
const HAIRS = ['#4a2f20', '#241c1c', '#b5793a', '#8d8880', '#7c3420'];
const TROUSERS = ['#6e5c48', '#4c5a6a', '#8a7a5c', '#57493f'];
const HATS: Record<Exclude<Headwear, 'hair'>, readonly string[]> = { tricorn: ['#4d3b30', '#33384a'], kerchief: ['#b8482e', '#4c7a6c'], straw: ['#e0c078', '#c9a865'] };

export interface Look {
  readonly headwear: Headwear;
  readonly face: 0 | 1 | 2 | 3;
  readonly bearded: boolean;
  readonly shirt: string;
  readonly skin: string;
  readonly hair: string;
  readonly trousers: string;
  readonly hat: string;
}

/** Lugares seguidos, que são os de uma tripulação, nunca têm a mesma coisa na cabeça nem a mesma pele. */
export function lookOf(ship: ShipSlot, seat: number): Look {
  const round = Math.floor(seat / HEADWEAR.length);
  const headwear = HEADWEAR[seat % HEADWEAR.length];
  return {
    headwear,
    face: ((seat + round) % 4) as Look['face'],
    bearded: (seat * 3 + round) % 5 < 2,
    shirt: CREW_COLORS[ship],
    skin: SKINS[(seat + round) % SKINS.length],
    hair: HAIRS[(seat * 2 + round) % HAIRS.length],
    trousers: TROUSERS[(seat + ship) % TROUSERS.length],
    hat: headwear === 'hair' ? '#ffffff' : HATS[headwear][round % 2],
  };
}
