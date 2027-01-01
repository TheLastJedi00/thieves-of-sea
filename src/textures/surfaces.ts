import { MEATS } from '../items/items';
import {
  drawAmmoSide,
  drawAmmoTop,
  drawBarrelSide,
  drawBarrelTop,
  drawBricks,
  drawChest,
  drawCrate,
  drawBucket,
  drawBunkTop,
  drawDeskTop,
  drawDoorLeaf,
  drawGlass,
  drawCrack,
  drawHole,
  drawLampPane,
  drawPatch,
  drawMapTop,
  drawTornWood,
  drawRope,
  drawRopeCoil,
  drawShelf,
  drawStoveFront,
  drawWindow,
} from './atlas-art';
import { drawBone, drawFire, drawFoodTop, drawMeat, drawPan, drawShot } from './items-art';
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

/** Recorte de uma camada usado como peça única (porta, tampo, entalhe), em pixels. */
export interface DecalDef {
  readonly surface: SurfaceName;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

// ---------------------------------------------------------------------------
// Decalques: posições dentro das camadas de atlas (`window`, `door`, `quarters`, `cargo`...).
// ---------------------------------------------------------------------------

export const DECALS = {
  /** Vidraça acesa da lanterna de popa: 0,5 m × 0,5 m, em losangos. */
  smallWindow: { surface: 'window', x: 64, y: 0, w: 32, h: 32 },
  /** Folha de porta: ~0,78 m × ~1,88 m, com a dobradiça à esquerda. */
  doorLeaf: { surface: 'door', x: 0, y: 0, w: 50, h: 120 },
  /** Cama vista de cima, com o travesseiro no alto: 0,75 m × 1,875 m. */
  bunkTop: { surface: 'quarters', x: 0, y: 0, w: 48, h: 120 },
  /** Tampo da escrivaninha, com diário e tinteiro: 0,625 m × 1 m. */
  deskTop: { surface: 'quarters', x: 56, y: 0, w: 40, h: 64 },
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
  /** Corda torcida: repete em v; u dá a volta nela. */
  rope: { surface: 'tackle', x: 0, y: 0, w: 16, h: 128 },
  /** Sobra de corda colhida na malagueta: 0,25 m × 0,5 m. */
  ropeCoil: { surface: 'tackle', x: 16, y: 0, w: 16, h: 32 },
  /** Vidraça de lampião, com a chama: ~0,19 m × 0,25 m. */
  lampPane: { surface: 'tackle', x: 40, y: 0, w: 12, h: 16 },
  /** Vidraça dos lampiões de fora: 0,25 m × ~0,31 m. */
  lampPaneLarge: { surface: 'tackle', x: 56, y: 0, w: 16, h: 20 },
  /**
   * Madeira partida do mastreamento e do timão, na área de 56 × 42 pixels que a spec 018 reservou a eles nesta camada:
   * lascas com as fibras em pé (~0,63 m × ~0,66 m) e o fundo de uma rachadura (0,25 m × ~0,66 m).
   */
  tornWood: { surface: 'tackle', x: 72, y: 86, w: 40, h: 42 },
  crack: { surface: 'tackle', x: 112, y: 86, w: 16, h: 42 },
  /** Furo no costado, com tábuas partidas em volta do escuro, e o remendo que o fecha: 0,5 m. Um em cima do outro: a peça corre a textura. */
  hole: { surface: 'tackle', x: 72, y: 0, w: 32, h: 32 },
  patch: { surface: 'tackle', x: 72, y: 32, w: 32, h: 32 },
  /** Balde de mão: aduelas e aros, à volta (~0,31 m × 0,28 m), a boca com o fundo escuro e a água que ele leva. */
  bucketSide: { surface: 'tackle', x: 72, y: 64, w: 20, h: 18 },
  bucketTop: { surface: 'tackle', x: 92, y: 64, w: 18, h: 18 },
  bucketWater: { surface: 'tackle', x: 110, y: 64, w: 18, h: 18 },
  /** Mantimentos vistos de cima, sob a tampa do baú: 0,5 m × 0,75 m. */
  foodTop: { surface: 'quarters', x: 56, y: 72, w: 32, h: 48 },
  /** Peles das carnes, em oito passos de cozimento empilhados de baixo para cima. */
  pork: { surface: 'items', x: 0, y: 0, w: 24, h: 128 },
  chicken: { surface: 'items', x: 24, y: 0, w: 24, h: 128 },
  fish: { surface: 'items', x: 48, y: 0, w: 24, h: 128 },
  snake: { surface: 'items', x: 72, y: 0, w: 24, h: 128 },
  /** Fogo do fogão: três quadros de 0,5 m × 0,375 m. */
  fire: { surface: 'items', x: 96, y: 0, w: 32, h: 72 },
  ball: { surface: 'items', x: 96, y: 72, w: 32, h: 16 },
  bomb: { surface: 'items', x: 96, y: 88, w: 32, h: 16 },
  pan: { surface: 'items', x: 96, y: 104, w: 32, h: 16 },
  bone: { surface: 'items', x: 96, y: 120, w: 32, h: 8 },
  /** Gente (`folk`): rostos, o que vai na cabeça e as roupas, claros para receber tinta. O resto da camada é da spec 019. */
  face0: { surface: 'folk', x: 0, y: 0, w: 16, h: 16 },
  face1: { surface: 'folk', x: 16, y: 0, w: 16, h: 16 },
  face2: { surface: 'folk', x: 32, y: 0, w: 16, h: 16 },
  face3: { surface: 'folk', x: 48, y: 0, w: 16, h: 16 },
  hair: { surface: 'folk', x: 64, y: 0, w: 16, h: 16 },
  beard: { surface: 'folk', x: 80, y: 0, w: 16, h: 16 },
  kerchief: { surface: 'folk', x: 96, y: 0, w: 16, h: 16 },
  hat: { surface: 'folk', x: 112, y: 0, w: 16, h: 16 },
  shirt: { surface: 'folk', x: 0, y: 32, w: 32, h: 32 },
  trousers: { surface: 'folk', x: 32, y: 32, w: 32, h: 32 },
  /** Bota de cano alto nos 26 pixels de baixo e, em cima dela, o cinto. */
  boots: { surface: 'folk', x: 64, y: 32, w: 32, h: 26 },
  belt: { surface: 'folk', x: 64, y: 58, w: 32, h: 6 },
  skin: { surface: 'folk', x: 96, y: 32, w: 32, h: 32 },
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

/** Camada que se baixa à parte e se pinta depois (`repaint`). */
const blank = (art: PixelArt): void => art.fill({ color: [0, 0, 0], height: 0.5 });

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
    drawWindow(art, rng, DECALS.smallWindow, { lights: 1, diamonds: [3, 2], arch: 0, frame: 3 });
  }),
  /** Vidraças das janelas: a única camada com transparência. */
  surface('glass', 149, 0.8, drawGlass),
  surface('door', 97, 1.2, (art, rng) => {
    art.fill({ color: PALETTE.darkWood.base, height: 0.5 });
    drawDoorLeaf(art, rng, DECALS.doorLeaf);
  }),
  /** Atlas dos aposentos: cama e escrivaninha. */
  surface('quarters', 101, 1.2, (art, rng) => {
    art.fill({ color: PALETTE.darkWood.base, height: 0.5 });
    drawBunkTop(art, rng, DECALS.bunkTop);
    drawDeskTop(art, rng, DECALS.deskTop);
    drawFoodTop(art, rng, DECALS.foodTop);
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
  /** Atlas do aparelho do navio: cordas e lampiões. */
  surface('tackle', 151, 1.2, (art, rng) => {
    art.fill({ color: PALETTE.rope.shadow, height: 0.3 });
    drawRope(art, DECALS.rope);
    drawRopeCoil(art, DECALS.ropeCoil);
    drawLampPane(art, DECALS.lampPane);
    drawLampPane(art, DECALS.lampPaneLarge);
    drawTornWood(art, rng, DECALS.tornWood);
    drawCrack(art, rng, DECALS.crack);
    drawHole(art, rng, DECALS.hole);
    drawPatch(art, rng, DECALS.patch);
    drawBucket(art, rng, DECALS.bucketSide, DECALS.bucketTop, DECALS.bucketWater);
  }),
  /** Atlas dos itens que se carregam e do fogão aceso. */
  surface('items', 157, 1.0, (art, rng) => {
    for (const kind of MEATS) drawMeat(art, rng, DECALS[kind], kind);
    drawFire(art, rng, DECALS.fire);
    drawShot(art, rng, DECALS.ball, null);
    drawShot(art, rng, DECALS.bomb, PALETTE.brick);
    drawPan(art, rng, DECALS.pan);
    drawBone(art, rng, DECALS.bone);
  }),
  /** Placas e mercadorias dos postos. Como a das pessoas, fica lisa até alguém pintar `WARES` por cima. */
  surface('wares', 167, 1.1, blank),
  /** Gente: rostos e roupas dos jogadores, dos vendedores e da loja. Fica lisa até alguém pintar `FOLK` por cima. */
  surface('folk', 163, 0.8, blank),
  /** Emblemas das velas. Fica lisa até alguém pintar `EMBLEM_LAYER` por cima. A 24ª e última: o catálogo fecha nos 4 MiB. */
  surface('emblems', 173, 0.8, blank),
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
