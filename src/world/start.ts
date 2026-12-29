import type { ShipPlace } from '../sea/ship-motion';

/**
 * Onde o navio nasce: ao sul do Porto do Meio, de frente para a faixa livre entre as Palmeiras e as
 * Brasas. Com o vento por trás, a 30° da quilha, ele já anda, e girar as velas traz ganho visível.
 */
export const START: ShipPlace = { x: 0, z: 400, heading: Math.PI };
