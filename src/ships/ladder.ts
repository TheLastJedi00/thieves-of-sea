import { Vector3 } from 'three';
import { lerp } from '../core/math';
import { PLAYER_RADIUS, type Vec3 } from '../player/nav';
import type { HullShape } from './hull-shape';
import type { ShipConfig } from './types';

/** Escada de mão presa ao navio, no espaço dele. Quem sobe por ela não sabe de que peça se trata. */
export interface ShipLadder {
  /** `ladder_starboard` ou `ladder_port`. */
  readonly id: string;
  /** Pontas da linha das mãos, sempre por fora do costado: da altura da travessa mais funda à da borda. */
  readonly foot: Readonly<Vec3>;
  readonly top: Readonly<Vec3>;
  /** Direção horizontal para fora do costado. */
  readonly out: Readonly<Vec3>;
  /** Onde se pisa ao chegar, no convés. */
  readonly landing: Readonly<Vec3>;
  /** Meio da quina de fora de cada travessa, de baixo para cima: segue a curva do costado. */
  readonly rungs: readonly Readonly<Vec3>[];
  readonly width: number;
}

/** Entre uma travessa e a seguinte, e a altura da mais funda, em relação à linha d'água. */
export const RUNG_STEP = 0.3;
export const LADDER_DEPTH = 1.2;
/** Quanto a travessa avança do costado. */
export const RUNG_REACH = 0.12;
/** Abaixo desta altura, onde o bojo recua, a escada desce a prumo. */
export const PLUMB_BELOW = -0.3;
/** Da última travessa à borda, no mínimo. */
const RAIL_GAP = 0.15;
/** Da borda ao corpo de quem chega: a barreira da amurada e uma folga. */
const LANDING_GAP = 0.15;
/** Entre a linha das mãos, que é reta, e o costado, que é curvo. */
const HAND_GAP = 0.03;

/** Meia-largura do costado onde a travessa da altura `y` se prende. */
export const ladderHull = (shape: HullShape, s: number, y: number): number => shape.halfWidthAt(s, Math.max(y, PLUMB_BELOW));

/** Distâncias do pé e do alto da linha das mãos ao eixo: as das travessas, afastadas até a reta não cortar o bojo. */
function handLine(shape: HullShape, s: number, rail: number): { foot: number; top: number } {
  const foot = ladderHull(shape, s, -LADDER_DEPTH) + RUNG_REACH;
  const top = shape.halfWidthAt(s, rail) + RUNG_REACH;
  let shift = 0;
  for (let y = -LADDER_DEPTH; y < rail; y += 0.05) {
    shift = Math.max(shift, shape.halfWidthAt(s, y) + HAND_GAP - lerp(foot, top, (y + LADDER_DEPTH) / (rail + LADDER_DEPTH)));
  }
  return { foot: foot + shift, top: top + shift };
}

/** Uma escada em cada bordo, na posição da configuração. */
export function placeLadders({ ladder: { s, width } }: ShipConfig, shape: HullShape): ShipLadder[] {
  const z = shape.z(s);
  const rail = shape.gunwaleY(s);
  const deck = shape.mainDeckY(s);
  const count = Math.floor((rail - RAIL_GAP + LADDER_DEPTH) / RUNG_STEP + 1e-6) + 1;
  const normal = shape.sideNormal(s, 0);
  const { foot, top } = handLine(shape, s, rail);
  return ([1, -1] as const).map((side) => {
    const at = (y: number) => new Vector3(side * (ladderHull(shape, s, y) + RUNG_REACH), y, z);
    const inner = Math.min(shape.halfWidthAt(s, deck), shape.halfWidthAt(s, rail)) - LANDING_GAP - PLAYER_RADIUS;
    return {
      id: `ladder_${side > 0 ? 'starboard' : 'port'}`,
      foot: new Vector3(side * foot, -LADDER_DEPTH, z),
      top: new Vector3(side * top, rail, z),
      out: new Vector3(side * normal.x, 0, normal.z).normalize(),
      landing: new Vector3(side * inner, deck, z),
      rungs: Array.from({ length: count }, (_, k) => at(-LADDER_DEPTH + k * RUNG_STEP)),
      width,
    };
  });
}
