import { OUTFIT_CELLS } from '../textures/outfit-art';
import type { DecalDef } from '../textures/surfaces';

/** As roupas do Ateliê, na ordem dos índices, a partir do 1. O 0 é a camisa na cor da tripulação. */
export interface Outfit {
  readonly name: string;
  readonly torso: DecalDef;
  /** Cor das mangas da camisa, quando a roupa não as tem. */
  readonly sleeves?: string;
  readonly legs: DecalDef;
  readonly trousers: string;
  readonly boots: string;
}

const { jersey, vest, coat, oilskin, doublet, tunic, breeches, slops } = OUTFIT_CELLS;
export const OUTFITS: readonly Outfit[] = [
  { name: 'Malha listrada', torso: jersey, legs: breeches, trousers: '#8d8a86', boots: '#5a4436' },
  { name: 'Colete de couro', torso: vest, sleeves: '#efe4cc', legs: slops, trousers: '#b89a72', boots: '#80563c' },
  { name: 'Casaco de gala', torso: coat, legs: breeches, trousers: '#f0e6d2', boots: '#3a302e' },
  { name: 'Capa encerada', torso: oilskin, legs: breeches, trousers: '#5c5348', boots: '#4a4a44' },
  { name: 'Gibão de losangos', torso: doublet, legs: slops, trousers: '#b0718c', boots: '#3c3438' },
  { name: 'Túnica bordada', torso: tunic, legs: slops, trousers: '#e6d6ac', boots: '#9a6a44' },
];

export const outfitOf = (outfit: number | undefined): Outfit | null => OUTFITS[(outfit ?? 0) - 1] ?? null;
export const outfitName = (outfit: number): string => outfitOf(outfit)?.name ?? 'Camisa da tripulação';
