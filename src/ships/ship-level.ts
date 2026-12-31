/** Detalhe com que se desenha um navio de outra tripulação: inteiro, por fora, ou só o vulto. */
export const SHIP_LEVELS = ['full', 'mid', 'far'] as const;
export type ShipLevel = (typeof SHIP_LEVELS)[number];

/** Até onde vai cada nível, em metros. Dali em diante, até sumir na névoa, é `far`. */
export const LEVEL_REACH = { full: 120, mid: 400 } as const;
