import {
  drawAmmoSide,
  drawAmmoTop,
  drawBarrelSide,
  drawBarrelTop,
  drawBricks,
  drawChest,
  drawCrate,
  drawDoor,
  drawGunport,
  drawMapTop,
  drawShelf,
  drawStoveFront,
  drawWindow,
} from './atlas-art';
import { PALETTE } from './palette';
import { PixelArt, Rng } from './pixel-art';
import {
  drawCanvas,
  drawCarving,
  drawCloth,
  drawDarkWood,
  drawDeck,
  drawGrating,
  drawHullLining,
  drawHullPaint,
  drawHullPlanks,
  drawIron,
  drawMast,
  drawTar,
  drawTrim,
} from './structure-art';

/** Densidade de textura em todas as superfícies: um pixel ≈ 1,6 cm. */
export const TEXELS_PER_METER = 64;
/** Lado de cada camada da texture array, em pixels (2 m × 2 m por repetição). */
export const LAYER_SIZE = 128;

export interface SurfaceDef {
  readonly name: string;
  readonly seed: number;
  /** Inclinação do normal map por unidade de altura entre vizinhos. */
  readonly normalStrength: number;
  draw(art: PixelArt, rng: Rng): void;
}

/** Recorte de uma camada usado como peça única (janela, porta, portinhola), em pixels. */
export interface DecalDef {
  readonly surface: SurfaceName;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

// ---------------------------------------------------------------------------
// Decalques: posições dentro das camadas de atlas (`window`, `door`, `gunport`, `cargo`...).
// ---------------------------------------------------------------------------

export const DECALS = {
  /** Janela da galeria de popa: 0,75 m × 1 m, duas folhas em arco com vidraças em losango. */
  galleryWindow: { surface: 'window', x: 0, y: 0, w: 48, h: 64 },
  /** Janela pequena: 0,5 m × 0,5 m, vidraças em losango. */
  smallWindow: { surface: 'window', x: 64, y: 0, w: 32, h: 32 },
  /** Porta de castelo: ~0,9 m × 1,8 m. */
  tallDoor: { surface: 'door', x: 0, y: 0, w: 56, h: 116 },
  /** Porta baixa (tolda): ~0,9 m × 1,25 m. */
  shortDoor: { surface: 'door', x: 64, y: 0, w: 56, h: 80 },
  /** Portinhola da bateria (costado): ~0,7 m × 0,6 m. */
  largeGunport: { surface: 'gunport', x: 0, y: 0, w: 44, h: 40 },
  /** Portinhola da amurada: 0,5 m × ~0,45 m. */
  smallGunport: { surface: 'gunport', x: 64, y: 0, w: 32, h: 28 },
  /** Friso entalhado do espelho de popa (volutas): 1 m × ~0,3 m, tingido com a cor de friso. */
  sternCarving: { surface: 'ornament', x: 0, y: 0, w: 64, h: 20 },
  /** Friso entalhado curto, para facetas estreitas: 0,5 m × ~0,3 m. */
  shortCarving: { surface: 'ornament', x: 64, y: 0, w: 32, h: 20 },
  /**
   * Lateral do barril (aduelas e aros): faixa no canto da camada `cargo`, envolvida por um
   * cilindro de 0,25 m de raio e 0,75 m de altura (a UV do cilindro começa em 0).
   */
  barrelSide: { surface: 'cargo', x: 0, y: 0, w: 104, h: 48 },
  /** Tampa do barril, com aro: 0,5 m. */
  barrelTop: { surface: 'cargo', x: 96, y: 52, w: 32, h: 32 },
  /** Face de caixote (tábuas com reforço diagonal): 0,75 m. */
  crate: { surface: 'cargo', x: 0, y: 52, w: 48, h: 48 },
  /** Topo da caixa de munição, com a pilha de balas pintada: 0,75 m. */
  ammoTop: { surface: 'cargo', x: 48, y: 52, w: 48, h: 48 },
  /** Lateral da caixa de munição: 0,75 m × ~0,4 m. */
  ammoSide: { surface: 'cargo', x: 0, y: 100, w: 48, h: 26 },
  /** Frente do fogão de ferro, com a porta da fornalha acesa: 0,75 m × ~0,6 m. */
  stoveFront: { surface: 'furniture', x: 0, y: 0, w: 48, h: 40 },
  /** Frente da base de tijolos do fogão: ~0,9 m × ~0,3 m. */
  stoveBase: { surface: 'furniture', x: 0, y: 40, w: 60, h: 20 },
  /** Frente de baú com ferragens e fechadura: 0,75 m × 0,5 m. */
  chestFront: { surface: 'furniture', x: 64, y: 0, w: 48, h: 32 },
  /** Tampo da mesa de mapas, com a carta náutica aberta: 1 m × 0,75 m. */
  mapTop: { surface: 'furniture', x: 0, y: 64, w: 64, h: 48 },
  /** Estante com livros, rolos de carta e globo: 0,75 m × 1,25 m. */
  shelf: { surface: 'furniture', x: 64, y: 32, w: 48, h: 80 },
} as const satisfies Record<string, DecalDef>;

export type DecalName = keyof typeof DECALS;

/** Tamanho do decalque no mundo, em metros (largura, altura). */
export const decalSize = (decal: DecalDef): { width: number; height: number } => ({
  width: decal.w / TEXELS_PER_METER,
  height: decal.h / TEXELS_PER_METER,
});

// ---------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------

const surface = <N extends string>(name: N, seed: number, normalStrength: number, draw: SurfaceDef['draw']) =>
  ({ name, seed, normalStrength, draw }) as const;

/** Superfícies dos navios; cada uma vira uma camada da texture array, nesta ordem. */
export const SURFACES = [
  surface('deck', 11, 1.2, drawDeck),
  surface('hullPlanks', 23, 1.1, (art, rng) => drawHullPlanks(art, rng, { material: PALETTE.oak, grain: 0.36, tone: 0.14, warmth: 0.05, rust: 6 })),
  surface('hullTar', 37, 0.8, drawTar),
  /** Tábua pintada em tom claro: o vértice aplica a cor da faixa de cada navio. */
  surface('hullPaint', 41, 1.1, drawHullPaint),
  surface('mastWood', 53, 1.2, drawMast),
  surface('canvas', 67, 0.8, drawCanvas),
  /** Tecido da bandeira em tom claro: o vértice aplica a cor. */
  surface('cloth', 71, 0.6, drawCloth),
  surface('window', 83, 1.4, (art, rng) => {
    art.fill({ color: PALETTE.darkWood.base, height: 0.5 });
    drawWindow(art, rng, DECALS.galleryWindow, { lights: 2, diamonds: [2, 4], arch: 9, frame: 4 });
    drawWindow(art, rng, DECALS.smallWindow, { lights: 1, diamonds: [3, 2], arch: 0, frame: 3 });
  }),
  surface('door', 97, 1.2, (art, rng) => {
    art.fill({ color: PALETTE.darkWood.base, height: 0.5 });
    drawDoor(art, rng, DECALS.tallDoor, 14);
    drawDoor(art, rng, DECALS.shortDoor, 7);
  }),
  surface('gunport', 101, 1.4, (art, rng) => {
    art.fill({ color: PALETTE.darkWood.base, height: 0.5 });
    drawGunport(art, rng, DECALS.largeGunport, 6);
    drawGunport(art, rng, DECALS.smallGunport, 5);
  }),
  surface('grating', 103, 1.4, drawGrating),
  /** Madeira clara de friso e alcatrate: o vértice aplica a cor do friso de cada navio. */
  surface('trim', 107, 1.0, drawTrim),
  surface('darkWood', 109, 1.0, drawDarkWood),
  surface('iron', 113, 1.1, drawIron),
  surface('hullLining', 131, 1.2, drawHullLining),
  /** Atlas de carga: barril, caixote e caixa de munição. */
  surface('cargo', 137, 1.2, (art, rng) => {
    art.fill({ color: PALETTE.darkWood.base, height: 0.5 });
    drawBarrelSide(art, rng, DECALS.barrelSide);
    drawBarrelTop(art, rng, DECALS.barrelTop);
    drawCrate(art, rng, DECALS.crate);
    drawAmmoTop(art, rng, DECALS.ammoTop);
    drawAmmoSide(art, rng, DECALS.ammoSide);
  }),
  /** Atlas de móveis e cozinha: fogão, tijolos, baú, mesa de mapas e estante. */
  surface('furniture', 139, 1.2, (art, rng) => {
    art.fill({ color: PALETTE.darkWood.base, height: 0.5 });
    drawStoveFront(art, rng, DECALS.stoveFront);
    drawBricks(art, rng, DECALS.stoveBase);
    drawChest(art, rng, DECALS.chestFront);
    drawMapTop(art, rng, DECALS.mapTop);
    drawShelf(art, rng, DECALS.shelf);
  }),
  /** Entalhes e ornamentos (decalques), em madeira clara para receber a cor de friso. */
  surface('ornament', 127, 1.4, (art) => {
    art.fill({ color: PALETTE.trim.base, height: 0.5 });
    drawCarving(art, DECALS.sternCarving);
    drawCarving(art, DECALS.shortCarving);
  }),
] as const satisfies readonly SurfaceDef[];

export type SurfaceName = (typeof SURFACES)[number]['name'];

const LAYERS = new Map<string, number>(SURFACES.map((s, i) => [s.name, i]));

/** Índice da camada de uma superfície na texture array. */
export const surfaceLayer = (name: SurfaceName): number => LAYERS.get(name)!;

/** Desenha uma superfície (determinística pela semente). */
export function drawSurface(def: SurfaceDef): PixelArt {
  const art = new PixelArt(LAYER_SIZE);
  def.draw(art, new Rng(def.seed));
  return art;
}
