import type { ShipSlot } from './position';

/** Limites e nomes que também a entrada e o desenho usam. Ficam fora de `schema.ts` para o modo sozinho não o baixar. */

export const MAX_SHIPS = 4;
export const MAX_PLAYERS = 12;
export const MAX_MAPS = 10;
export const SHIP_SLOTS: readonly ShipSlot[] = [0, 1, 2, 3];
/** Tipos de navio e quantos cabem em cada um. */
export const CREW_SIZE = { sloop: 2, brigantine: 3, galleon: 4 } as const;
export type ShipId = keyof typeof CREW_SIZE;

/** Sem os que se confundem: 0, O, 1 e I. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{6}$`);
export const NICKNAME_PATTERN = /^[\p{L}\p{M}\p{N} _-]{3,16}$/u;
