/** De que se fere, e por isso se morre. */
export type DamageCause = 'fall' | 'drown' | 'lava' | 'ball' | 'splinters' | 'bomb';

/** Dano por segundo do que fere enquanto dura, e o do primeiro contato com a lava viva. */
export const DROWNING = 10;
export const LAVA_BURN = 25;
export const LAVA_TOUCH = 20;
