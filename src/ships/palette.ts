import { Color } from 'three';

/** Paleta comum a todos os navios; cores específicas de cada um ficam em `ShipConfig.colors`. */
export const PALETTE = {
  hullBottom: new Color('#5c2b22'),
  hullDark: new Color('#3b2a20'),
  hullWood: new Color('#7a4b2a'),
  hullLight: new Color('#a0673a'),
  deck: new Color('#b98a55'),
  deckDark: new Color('#8a6236'),
  mast: new Color('#5a3a22'),
  sail: new Color('#e8dcc0'),
  flag: new Color('#7a1c1c'),
  iron: new Color('#2a2a2e'),
  opening: new Color('#1b130e'),
  rope: new Color('#2a1d14'),
} as const;
