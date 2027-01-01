import type { DecalDef } from './surfaces';

/** Recortes dos tesouros na camada `wares`, à parte do desenho deles: o que está nas mãos os usa desde o começo do jogo. */
export const TREASURE_DECALS = {
  /** Mapa do tesouro aberto: ~0,63 × 0,5 m. */
  treasureMap: { surface: 'wares', x: 0, y: 72, w: 40, h: 32 },
  /** Face do astrolábio: 0,5 m. */
  astrolabe: { surface: 'wares', x: 40, y: 72, w: 32, h: 32 },
  /** Prato de louça pintada, visto de cima: 0,44 m. */
  plate: { surface: 'wares', x: 72, y: 72, w: 28, h: 28 },
  /** Chapa do baú de coroa: ~0,31 × 0,38 m. */
  crownPlate: { surface: 'wares', x: 100, y: 72, w: 20, h: 24 },
  /** Lâmina da pá: 0,25 × ~0,34 m. */
  blade: { surface: 'wares', x: 0, y: 104, w: 16, h: 22 },
  /** Brocado: 0,5 × ~0,34 m, tingido pela peça. */
  brocade: { surface: 'wares', x: 16, y: 104, w: 32, h: 22 },
  /** Painel do relicário: 0,25 × ~0,34 m. */
  relicPane: { surface: 'wares', x: 48, y: 104, w: 16, h: 22 },
  /** Cadeado e chapa de ferro: 0,25 × ~0,31 m. */
  padlock: { surface: 'wares', x: 64, y: 104, w: 16, h: 20 },
  /** Especiaria em pó, vista de cima: ~0,38 × 0,34 m. */
  spiceHeap: { surface: 'wares', x: 80, y: 104, w: 24, h: 22 },
} as const satisfies Record<string, DecalDef>;
export type TreasureDecal = keyof typeof TREASURE_DECALS;
