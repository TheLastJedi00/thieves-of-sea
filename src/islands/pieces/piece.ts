import { Color, type ColorRepresentation, type Vector3 } from 'three';
import type { MeshBuilder, Paint } from '../../core/mesh-builder';
import type { CaveWater } from '../../ocean/cave-shade';
import { islandLayer, type IslandSurfaceName } from '../../textures/island-textures';
import type { SolidPiece } from '../../world/solids';

/** Perto, médio e longe. */
export type PieceLevel = 0 | 1 | 2;
export const PIECE_LEVELS: readonly PieceLevel[] = [0, 1, 2];

/** Uma peça com o desenho. Entra pela mesma lista de `SOLID_SOURCES`, ou sai de uma peça dos kits. */
export interface IslandPiece extends SolidPiece {
  /**
   * Constrói a malha no espaço da peça, com o -Z no rumo dela. O nível 2 só é pedido com `skyline` ou `reach`. Numa peça com
   * furo, o nível 0 é o de furo aberto; nos outros o terreno está inteiro, e uma face escura fica no lugar da boca.
   */
  build(b: MeshBuilder, level: PieceLevel): void;
  /** Quanto céu se vê do ponto, de 0 a 1, para quem olha na direção `n`. Sem ela, a peça está a céu aberto. */
  sky?(p: Vector3, n: Vector3): number;
  /** Ninguém vê o verso das faces: o céu dele não se calcula. */
  readonly closed?: boolean;
  /**
   * Calor da face no ponto, de 0 a 1: até 0,4 é só o clarão, e de 0,7 em diante acendem as pregas de `lavaFlow`.
   * Sem ela, a peça é fria.
   */
  heat?(p: Vector3): number;
  /** Água que a peça cobre: gruta marinha. */
  readonly cave?: CaveWater;
  /** Muda a silhueta da ilha: continua à vista além de 400 m, no nível 2. */
  readonly skyline?: boolean;
  /** Continua à vista além de 400 m, no nível 2, até esta distância; com `skyline`, até onde a ilha aparece. */
  readonly reach?: number;
}

/** Se a peça tem o nível 2. */
export const isFar = ({ skyline, reach }: IslandPiece): boolean => Boolean(skyline) || reach !== undefined;

/**
 * O número de superfície que cada vértice guarda. Até 127, a camada do catálogo dos navios (`paints.ts`); de 128
 * em diante, o número de uma superfície das ilhas; e de 192 em diante, um recorte da alvenaria, que se repete a
 * cada metro sem a malha ser cortada ali.
 */
export const ISLAND_CODE = 128;
export const MASONRY_CODE = 192;

/** Recortes da alvenaria, na ordem do código: coluna e linha dentro da camada. */
export const MASONRY_CELLS = ['blocks', 'slab', 'column', 'tideSymbol'] as const;
export type MasonryCell = (typeof MASONRY_CELLS)[number];

/** Superfície das ilhas. A tinta é a cor média que ela passa a ter, como nos solos do terreno. */
export const islandPaint = (surface: IslandSurfaceName, color: ColorRepresentation): Paint => ({ layer: ISLAND_CODE + islandLayer(surface), tint: new Color(color) });

/** Alvenaria com a cor média pedida, repetida a cada metro. */
export const masonryPaint = (cell: MasonryCell, color: ColorRepresentation): Paint => ({ layer: MASONRY_CODE + MASONRY_CELLS.indexOf(cell), tint: new Color(color) });
