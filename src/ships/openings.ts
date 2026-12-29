import { Vector3 } from 'three';
import { cutPrism, type CutVolume } from '../core/cut';
import { LINING_INSET, type HullShape } from './hull-shape';

/**
 * Tipo do vão: `door` tem folha, `passage` e `alcove` são vãos livres (o segundo, com peitoril),
 * `window` tem vidro e `gunport`, um canhão.
 */
export type WallOpeningKind = 'door' | 'passage' | 'alcove' | 'window' | 'gunport';

/** Vão livre mínimo das portas e das janelas, em metros. */
export const DOOR = { width: 0.8, height: 1.9 } as const;
export const MIN_WINDOW = 0.75;
/** Patamar livre diante de cada porta, dos dois lados. */
export const DOOR_LANDING = 0.9;
/** Meia-profundidade do batente de uma antepara. */
export const JAMB_DEPTH = 0.08;
/** Quanto a moldura avança além do costado e, por dentro, do forro (reto do piso ao teto, onde o casco faz curva). */
const FRAME_LIFT = 0.035;
const LINING_LIFT = 0.07;
/** Altura dos corrimãos em volta das aberturas do piso. */
export const RAILING_HEIGHT = 0.9;
/** Quanto o corte da canhoneira passa da borda da amurada, para cima e para dentro. */
const OVER_RAIL = 0.2;
/** Largura das peças de moldura. */
export const FRAME_WIDTH = 0.07;

/**
 * Vão em uma parede: antepara, costado (com a amurada), espelho ou varanda. É a fonte única da
 * parede recortada, da moldura, da folha ou do vidro, da colisão e dos testes.
 */
export interface WallOpening {
  kind: WallOpeningKind;
  name: string;
  wall: 'bulkhead' | 'side' | 'transom' | 'gallery';
  /** Centro do vão livre. */
  center: Vector3;
  /** Para fora do cômodo. */
  normal: Vector3;
  width: number;
  height: number;
  /** Do lado de dentro ao de fora da moldura, ao longo da normal, a partir do centro. */
  depth: readonly [number, number];
  /** Quanto o piso sobe, com o tosado, sob o giro da folha (portas). */
  floorRise?: number;
  /** Canhoneira: o vão sobe até a borda da amurada e não tem moldura em cima. */
  openTop?: boolean;
}

/** Eixos do plano do vão: `right` (horizontal) e `up`. */
export function openingAxes({ normal }: Pick<WallOpening, 'normal'>): { right: Vector3; up: Vector3 } {
  const right = new Vector3(0, 1, 0).cross(normal).normalize();
  return { right, up: new Vector3().crossVectors(normal, right) };
}

/** Folha das portas: um pouco menor que o vão, com `gap` de folga em volta. */
export const LEAF = { width: 0.78, thickness: 0.05, gap: 0.01 } as const;

export interface DoorLeaf {
  /** Eixo vertical do giro (`y` na soleira). */
  pivot: Vector3;
  height: number;
  /** Sentido do giro em Y que abre a porta para dentro do cômodo. */
  sign: 1 | -1;
  /** Ponto da folha fechada: a partir da dobradiça, do pé e da face de dentro. */
  at(x: number, y: number, z: number): Vector3;
}

/**
 * Folha de uma porta, que abre para dentro do cômodo. A dobradiça fica na face de dentro do
 * batente, à distância de uma espessura do vão: aberta, a folha não estreita a passagem.
 */
export function doorLeaf(opening: WallOpening): DoorLeaf {
  const { center, normal, width, height, depth, floorRise = 0 } = opening;
  const { right } = openingAxes(opening);
  const lift = floorRise + 2 * LEAF.gap;
  // Do lado do meio do navio nas portas fora do eixo, longe do casco, e a bombordo nas demais.
  const side = -(Math.sign(center.x) || 1) * Math.sign(right.x);
  const along = right.clone().multiplyScalar(-side);
  const edge = center.clone().addScaledVector(right, (side * width) / 2).addScaledVector(normal, depth[0]);
  edge.y -= height / 2;
  return {
    pivot: edge.clone().addScaledVector(along, -LEAF.thickness),
    // Leva `along` até `-normal`.
    sign: new Vector3().crossVectors(along, normal).y < 0 ? 1 : -1,
    height: height - lift - LEAF.gap,
    at: (x, y, z) => edge.clone().addScaledVector(along, LEAF.gap + x).addScaledVector(normal, z).add(new Vector3(0, lift + y, 0)),
  };
}

/** Volume a retirar das paredes para abrir o vão. */
export function openingVolume({ center, normal, width, height, depth, openTop }: WallOpening): CutVolume {
  // A canhoneira também corta o alcatrate, que é horizontal e mais largo que a amurada.
  const over = openTop ? OVER_RAIL : 0;
  const up = openingAxes({ normal }).up;
  return cutPrism(center.clone().addScaledVector(up, over / 2), normal, width, height + over, [depth[0] - (openTop ? OVER_RAIL : 0.05), depth[1] + 0.05]);
}

/** Pontos do contorno (com a moldura) e do meio do vão, onde se mede a parede curva. */
function samples(center: Vector3, normal: Vector3, width: number, height: number): Vector3[] {
  const { right, up } = openingAxes({ normal });
  const list: Vector3[] = [];
  for (const a of [-1, 0, 1]) {
    for (const b of [-1, 0, 1]) {
      list.push(center.clone().addScaledVector(right, a * (width / 2 + FRAME_WIDTH)).addScaledVector(up, b * (height / 2 + FRAME_WIDTH)));
    }
  }
  return list;
}

const depthFrom = (offsets: number[]): [number, number] => [Math.min(...offsets) - LINING_INSET - LINING_LIFT, Math.max(...offsets) + FRAME_LIFT];

/** Vão no costado em `z` e `y`, com o contorno medido para a moldura cobrir o casco e o forro. */
export function sideOpening(shape: HullShape, side: number, z: number, y: number, normal: { x: number; z: number }, size: { width: number; height: number }): Omit<WallOpening, 'kind' | 'name'> {
  // Mede a estibordo e espelha: a forma é simétrica.
  const n = new Vector3(normal.x, 0, normal.z).normalize();
  const center = new Vector3(shape.halfWidthAt(shape.sAtZ(z, y), y), y, z);
  const offsets = samples(center, n, size.width, size.height).map((p) => {
    let t = 0;
    for (let i = 0; i < 4; i++) {
      const q = p.clone().addScaledVector(n, t);
      t += (shape.halfWidthAt(shape.sAtZ(q.z, q.y), q.y) - q.x) * n.x;
    }
    return t;
  });
  return { wall: 'side', center: center.setX(side * center.x), normal: n.setX(side * n.x), ...size, depth: depthFrom(offsets) };
}

/** Vão no espelho curvo, com o centro a `x` metros do meio e na altura `y`. */
export function transomOpening(shape: HullShape, x: number, y: number, size: { width: number; height: number }): Omit<WallOpening, 'kind' | 'name'> {
  const zAt = (px: number, py: number) => shape.transomZ(px / shape.transomHalfWidth(py), py);
  const normal = shape.transomNormal(x / shape.transomHalfWidth(y), y);
  const center = new Vector3(x, y, zAt(x, y));
  const offsets = samples(center, normal, size.width, size.height).map((p) => (zAt(p.x, p.y) - p.z) * normal.z);
  return { wall: 'transom', center, normal, ...size, depth: depthFrom(offsets) };
}

/** Vão numa parede transversal em `z`, com a soleira no piso `floorY`. */
export function bulkheadOpening(x: number, floorY: number, z: number, facing: 1 | -1, size: { width: number; height: number }): Omit<WallOpening, 'kind' | 'name'> {
  return {
    wall: 'bulkhead',
    center: new Vector3(x, floorY + size.height / 2, z),
    normal: new Vector3(0, 0, facing),
    ...size,
    depth: [-JAMB_DEPTH, JAMB_DEPTH],
  };
}
