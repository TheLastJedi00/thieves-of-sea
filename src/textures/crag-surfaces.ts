import {
  drawCliffRock,
  drawCormorantBody,
  drawCormorantHead,
  drawCormorantWing,
  drawHeath,
  drawHeathTuft,
  drawHeather,
  drawKelp,
  drawPineBark,
  drawPineBranch,
  drawPineCrown,
  drawPineFar,
  drawRockTop,
  drawSealBody,
  drawSealFlipper,
  drawSealHead,
} from './crag-art';
import { finishCutout } from './foliage-art';
import type { Rect } from './pixel-art';
import type { SurfaceDef } from './surfaces';

/**
 * Recortes do atlas `northAtlas`, somados a `ISLAND_DECALS`. Ficam em múltiplos de 16 px. Ainda estão
 * livres 64 × 32 px em (0, 96) e 32 × 32 em (96, 48).
 */
export const CRAG_DECALS = {
  /** Ramo deitado: pé em u = 0, ponta em u = 1, haste no meio. */
  pineBranch: { surface: 'northAtlas', x: 0, y: 0, w: 64, h: 32 },
  /** Almofada de agulhas da copa. */
  pineCrown: { surface: 'northAtlas', x: 0, y: 32, w: 48, h: 32 },
  /** Pinheiro inteiro, para o cartão de longe, inclinado para u alto. */
  pineFar: { surface: 'northAtlas', x: 64, y: 0, w: 48, h: 48 },
  /** Tronco: repete em u e em v. */
  pineBark: { surface: 'northAtlas', x: 112, y: 0, w: 16, h: 32 },
  /** Moitas, com o pé embaixo. */
  moorHeather: { surface: 'northAtlas', x: 0, y: 64, w: 32, h: 32 },
  heathTuft: { surface: 'northAtlas', x: 32, y: 64, w: 32, h: 32 },
  kelp: { surface: 'northAtlas', x: 64, y: 48, w: 32, h: 32 },
  /** Peles: a cabeça em u alto e o dorso em v alto. */
  cormorantBody: { surface: 'northAtlas', x: 96, y: 80, w: 32, h: 16 },
  cormorantHead: { surface: 'northAtlas', x: 48, y: 48, w: 16, h: 16 },
  /** Asa aberta: raiz em u = 0 e borda da frente em v alto. */
  cormorantWing: { surface: 'northAtlas', x: 64, y: 80, w: 32, h: 16 },
  sealBody: { surface: 'northAtlas', x: 64, y: 96, w: 64, h: 32 },
  sealHead: { surface: 'northAtlas', x: 112, y: 32, w: 16, h: 16 },
  /** Nadadeira: raiz em u = 0 e dedos em u = 1. */
  sealFlipper: { surface: 'northAtlas', x: 48, y: 32, w: 16, h: 16 },
} as const satisfies Record<string, Rect & { readonly surface: 'northAtlas' }>;

/** Superfícies só do Mar dos Rochedos: 683 KiB, na memória com ilha da região por perto. */
export const CRAG_SURFACES = [
  /** Clara e neutra: a tinta faz as camadas, o líquen, o musgo e a faixa molhada. Lâminas ao longo de u. */
  { name: 'cliffRock', seed: 307, normalStrength: 1.1, draw: drawCliffRock },
  { name: 'rockTop', seed: 311, normalStrength: 1.1, draw: drawRockTop },
  { name: 'heath', seed: 313, normalStrength: 0.8, draw: drawHeath },
  /** Plantas e animais do norte, com recorte por alfa. */
  {
    name: 'northAtlas',
    seed: 317,
    normalStrength: 0.9,
    draw: (art, rng) => {
      const d = CRAG_DECALS;
      for (let i = 3; i < art.color.length; i += 4) art.color[i] = 0;
      drawPineBranch(art, rng, d.pineBranch);
      drawPineCrown(art, rng, d.pineCrown);
      drawPineFar(art, rng, d.pineFar);
      drawPineBark(art, rng, d.pineBark);
      drawHeather(art, rng, d.moorHeather);
      drawHeathTuft(art, rng, d.heathTuft);
      drawKelp(art, rng, d.kelp);
      drawCormorantBody(art, rng, d.cormorantBody);
      drawCormorantHead(art, rng, d.cormorantHead);
      drawCormorantWing(art, rng, d.cormorantWing);
      drawSealBody(art, rng, d.sealBody);
      drawSealHead(art, rng, d.sealHead);
      drawSealFlipper(art, rng, d.sealFlipper);
      for (const cut of Object.values(d)) finishCutout(art, cut);
    },
  },
] as const satisfies readonly SurfaceDef[];
