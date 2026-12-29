import { EMBER_DECALS } from './ember-surfaces';
import {
  drawBark,
  drawBush,
  drawCoral,
  drawCrab,
  drawFern,
  drawFlowers,
  drawGrassTuft,
  drawGullBody,
  drawGullWing,
  drawHenBody,
  drawHenHead,
  drawMangroveFar,
  drawPalmFar,
  drawPalmFrond,
  drawPalmTrunk,
  drawPigBody,
  drawPigHead,
  drawReefFish,
  drawSwatch,
  drawTreeCrown,
  drawTreeFar,
  finishCutout,
} from './foliage-art';
import { CRAG_DECALS } from './crag-surfaces';
import { drawForestFloor, drawGrass, drawIslandRock, drawSand } from './ground-art';
import { drawBlocks, drawColumn, drawSlab, drawTideSymbol } from './masonry-art';
import { PALETTE } from './palette';
import type { Rect } from './pixel-art';
import type { SurfaceDef } from './surfaces';

// ---------------------------------------------------------------------------
// Recortes dos atlas, em pixels, com a origem no canto inferior esquerdo
// ---------------------------------------------------------------------------

export interface IslandDecalDef extends Rect {
  readonly surface: 'foliage' | 'masonry' | 'scorched' | 'northAtlas';
}

/**
 * Recortes com nome, como `DECALS` nos navios. Os de planta ficam em múltiplos de 16 px, para um não
 * vazar no outro nos mipmaps. O tamanho natural é o de 64 px/m; as plantas de longe (`...Far`) e a
 * folha de palmeira são esticadas pela malha.
 */
export const ISLAND_DECALS = {
  /** Folha de palmeira deitada: pé em u = 0, ponta em u = 1, nervura no meio. */
  palmFrond: { surface: 'foliage', x: 0, y: 0, w: 96, h: 32 },
  /** Palmeira inteira, para o cartão de longe. */
  palmFar: { surface: 'foliage', x: 96, y: 0, w: 32, h: 48 },
  /** Tufo da copa de árvore e de mangue. */
  treeCrown: { surface: 'foliage', x: 0, y: 32, w: 48, h: 48 },
  /** Arbusto florido, com o pé embaixo. */
  bush: { surface: 'foliage', x: 48, y: 32, w: 32, h: 32 },
  /** Tronco de palmeira: repete em u e em v. */
  palmTrunk: { surface: 'foliage', x: 80, y: 32, w: 16, h: 32 },
  /** Fronde de samambaia deitada: pé em u = 0. */
  fern: { surface: 'foliage', x: 48, y: 64, w: 32, h: 16 },
  /** Carapaça vista de cima. */
  crab: { surface: 'foliage', x: 80, y: 64, w: 16, h: 16 },
  treeFar: { surface: 'foliage', x: 96, y: 48, w: 32, h: 32 },
  coral: { surface: 'foliage', x: 0, y: 80, w: 32, h: 32 },
  mangroveFar: { surface: 'foliage', x: 32, y: 80, w: 32, h: 32 },
  /** Casca de árvore e raiz de mangue: repete em u e em v. */
  bark: { surface: 'foliage', x: 64, y: 80, w: 16, h: 32 },
  grassTuft: { surface: 'foliage', x: 80, y: 80, w: 32, h: 32 },
  flowers: { surface: 'foliage', x: 112, y: 80, w: 16, h: 32 },
  /** Peles: a cabeça em u alto e o dorso em v alto. */
  gullBody: { surface: 'foliage', x: 0, y: 112, w: 16, h: 16 },
  /** Asa aberta: raiz em u = 0 e borda da frente em v alto. */
  gullWing: { surface: 'foliage', x: 16, y: 112, w: 16, h: 16 },
  pigBody: { surface: 'foliage', x: 32, y: 112, w: 16, h: 16 },
  pigHead: { surface: 'foliage', x: 48, y: 112, w: 16, h: 16 },
  henBody: { surface: 'foliage', x: 64, y: 112, w: 16, h: 16 },
  henHead: { surface: 'foliage', x: 80, y: 112, w: 16, h: 12 },
  /** Vermelho da crista e da barbela. */
  comb: { surface: 'foliage', x: 80, y: 124, w: 8, h: 4 },
  /** Amarelo do bico e dos pés, da galinha e da gaivota. */
  beak: { surface: 'foliage', x: 88, y: 124, w: 8, h: 4 },
  /** Peixes de lado, recortados, com a cabeça em u = 1. */
  reefFish: { surface: 'foliage', x: 96, y: 112, w: 16, h: 16 },
  slimFish: { surface: 'foliage', x: 112, y: 112, w: 16, h: 16 },

  /** Muro de blocos: repete em u e em v. */
  blocks: { surface: 'masonry', x: 0, y: 0, w: 64, h: 64 },
  /** Uma pedra só: piso, degrau e altar. */
  slab: { surface: 'masonry', x: 64, y: 0, w: 64, h: 64 },
  /** Fuste em forma de tronco: repete em u (volta) e em v. */
  column: { surface: 'masonry', x: 0, y: 64, w: 64, h: 64 },
  /** Onda trançada em três voltas, dos Trançadores de Maré. */
  tideSymbol: { surface: 'masonry', x: 64, y: 64, w: 64, h: 64 },

  ...CRAG_DECALS,
  ...EMBER_DECALS,
} as const satisfies Record<string, IslandDecalDef>;

export type IslandDecalName = keyof typeof ISLAND_DECALS;

// ---------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------

const surface = <N extends string>(name: N, seed: number, normalStrength: number, draw: SurfaceDef['draw']) =>
  ({ name, seed, normalStrength, draw }) as const;

/** Superfícies de toda ilha, à parte do catálogo dos navios; cada uma vira uma camada, nesta ordem. */
export const ISLAND_SURFACES = [
  /** Clara e neutra: a tinta faz areia dourada, molhada, cinza e seixo. */
  surface('sand', 211, 0.7, drawSand),
  surface('grass', 223, 0.8, drawGrass),
  surface('forestFloor', 227, 0.9, drawForestFloor),
  /** Clara e neutra, como a areia. */
  surface('islandRock', 229, 1.4, drawIslandRock),
  /** Plantas e animais: a única camada com recorte por alfa. */
  surface('foliage', 233, 0.9, (art, rng) => {
    const d = ISLAND_DECALS;
    for (let i = 3; i < art.color.length; i += 4) art.color[i] = 0;
    drawPalmFrond(art, rng, d.palmFrond);
    drawPalmFar(art, rng, d.palmFar);
    drawTreeCrown(art, rng, d.treeCrown);
    drawBush(art, rng, d.bush);
    drawPalmTrunk(art, rng, d.palmTrunk);
    drawFern(art, rng, d.fern);
    drawCrab(art, rng, d.crab);
    drawTreeFar(art, rng, d.treeFar);
    drawCoral(art, rng, d.coral);
    drawMangroveFar(art, rng, d.mangroveFar);
    drawBark(art, rng, d.bark);
    drawGrassTuft(art, rng, d.grassTuft);
    drawFlowers(art, rng, d.flowers);
    drawGullBody(art, rng, d.gullBody);
    drawGullWing(art, rng, d.gullWing);
    drawPigBody(art, rng, d.pigBody);
    drawPigHead(art, rng, d.pigHead);
    drawHenBody(art, rng, d.henBody);
    drawHenHead(art, rng, d.henHead);
    drawSwatch(art, rng, d.comb, PALETTE.crab);
    drawSwatch(art, rng, d.beak, PALETTE.beak);
    drawReefFish(art, rng, d.reefFish, PALETTE.reefFish, 6.5, 3);
    drawReefFish(art, rng, d.slimFish, PALETTE.slimFish, 4, 0);
    for (const cut of Object.values(d)) if (cut.surface === 'foliage') finishCutout(art, cut);
  }),
  /** Alvenaria das ruínas, clara e neutra. */
  surface('masonry', 239, 1.2, (art, rng) => {
    drawBlocks(art, rng, ISLAND_DECALS.blocks);
    drawSlab(art, rng, ISLAND_DECALS.slab);
    drawColumn(art, rng, ISLAND_DECALS.column);
    drawTideSymbol(art, rng, ISLAND_DECALS.tideSymbol);
  }),
] as const satisfies readonly SurfaceDef[];
