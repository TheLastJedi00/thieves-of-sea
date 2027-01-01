import { Matrix4, type Vector3 } from 'three';
import { clamp, lerp } from '../core/math';
import { FALL_TIME } from '../damage/balance';
import { turnAbout } from './part-poses';
import type { HullShape } from './hull-shape';
import type { MastConfig } from './types';

/** Altura em que o mastro se parte, acima do convés em que se pisa: mais que o lampião e o cepo da adriça. */
export const STUMP_HEIGHT = 2.4;

export { FALL_TIME };
/** Segundos do mastro novo até ficar de pé. */
export const RAISE_TIME = 3;
/** Até quando o mastro só estala, e quando termina de tombar. */
export const SNAP_END = 0.6;
export const TOPPLE_END = 2.6;

/** O que se vê de um mastro. O `MastDamage` de `src/damage/` serve como está. */
export interface MastLook {
  /** Golpes que ele já levou: com um, racha. */
  readonly hits: number;
  /** Quando caiu, e para que bordo: 1 estibordo, -1 bombordo. */
  readonly fell: { readonly at: number; readonly side: 1 | -1 } | null;
  /** Quando a última tábua do conserto entrou. */
  readonly raisedAt: number | null;
  /** Verga ou retranca quebrada. */
  readonly yard: boolean;
}

/** O que o dano muda no desenho do mastreamento e do timão. O `ShipDamage` serve como está. */
export interface RigLook {
  readonly masts: readonly MastLook[];
  readonly helm: { readonly broken: boolean };
  /** Até quando leva a flâmula de trégua no lugar da bandeira. */
  readonly truceUntil?: number | null;
}

export const SOUND_MAST: MastLook = { hits: 0, fell: null, raisedAt: null, yard: false };
export const intactRig = (masts: number): RigLook => ({ masts: Array.from({ length: masts }, () => SOUND_MAST), helm: { broken: false } });

/** Onde o mastro está na queda, em segundos dela: 0 de pé, `FALL_TIME` sumido. O conserto refaz o caminho ao contrário. */
export function fallAt({ fell, raisedAt }: Pick<MastLook, 'fell' | 'raisedAt'>, t: number): number {
  if (raisedAt !== null && raisedAt >= (fell?.at ?? raisedAt)) return (1 - clamp((t - raisedAt) / RAISE_TIME, 0, 1)) * FALL_TIME;
  return fell ? clamp(t - fell.at, 0, FALL_TIME) : 0;
}

/** Se os cabos dele já arrebentaram: é quando o tope bate na água. */
export const isAdrift = (fall: number): boolean => fall > TOPPLE_END;
export const isGone = (fall: number): boolean => fall >= FALL_TIME;

/** Um mastro, para derrubá-lo: o topo do toco e o que há em volta dele. */
export interface MastStand {
  readonly z: number;
  /** Altura do topo do toco e a do alcatrate, acima da linha d'água. */
  readonly y: number;
  readonly rail: number;
  /** Do meio do navio ao costado. */
  readonly beam: number;
  /** Comprimento e raio da parte que cai. */
  readonly length: number;
  readonly radius: number;
  /** Com velas redondas, ele rola na água até as vergas deitarem. */
  readonly square: boolean;
}

/** Altura do topo do toco: dali para cima, o mastro cai. */
export const stumpTop = (shape: HullShape, { s }: Pick<MastConfig, 's'>): number => shape.deckY(s) + STUMP_HEIGHT;

export function mastStand(shape: HullShape, mast: MastConfig): MastStand {
  const y = stumpTop(shape, mast);
  const rail = shape.gunwaleY(mast.s);
  return { z: shape.z(mast.s), y, rail, beam: shape.halfWidthAt(mast.s, rail), length: shape.mainDeckY(mast.s) + mast.height - y, radius: mast.radius, square: mast.sails[0].type === 'square' };
}

const smooth = (u: number): number => {
  const v = clamp(u, 0, 1);
  return v * v * (3 - 2 * v);
};

/** Inclinação no fim do estalo, em radianos. */
const CREAK = 0.04;
/** Folga sobre o alcatrate, e entre o pé do mastro e o costado antes de ele afundar, em metros. */
const RAIL_GAP = 0.1;
const HULL_GAP = 0.6;
/** Quanto o que restou desce abaixo da linha d'água. */
const SINK = 2.5;

/** Inclinação em que o tope toca a água ou, antes disso, o mastro chega ao alcatrate. */
export const restAngle = ({ y, rail, beam, length, radius }: MastStand): number =>
  Math.PI / 2 + Math.min(Math.asin(Math.min(y / length, 1)), Math.atan2(y - rail - radius - RAIL_GAP, beam));

/** Quanto do tombo já foi, de 0 a 1: começa devagar e acelera, como o que cai. */
const toppled = (fall: number): number => clamp((fall - SNAP_END) / (TOPPLE_END - SNAP_END), 0, 1) ** 2.2;

/** Quanto do giro sobra na vela que não é redonda, com o mastro na amurada. A ponta de vante da latina sobe, e passa por cima do timoneiro. */
const RESTING = { gaff: 0, lateen: 0.2 } as const;

/**
 * Giro das velas de um mastro que cai para `side`, a partir de `angle`. No estalo, a redonda volta ao meio, e a retranca
 * das outras vai ao limite do bordo da queda, para longe do timoneiro. Depois, a retranca bate na amurada, que a empurra
 * de volta ao eixo do navio: sem isso, ela furaria o convés.
 */
export function fallingAngle({ sails: [{ type }], swing }: Pick<MastConfig, 'sails' | 'swing'>, angle: number, side: 1 | -1, fall: number): number {
  const square = type === 'square';
  const braced = lerp(angle, square ? 0 : side * swing, smooth(fall / SNAP_END));
  return square ? braced : braced * lerp(1, RESTING[type], Math.min(toppled(fall) * 1.3, 1));
}

/** Quanto das velas resta aberto: o pano despenca com as adriças, antes de encostar no convés. */
export const canvasLeft = (fall: number): number => 1 - smooth((fall - SNAP_END) / 1.2);

/**
 * Pose da parte que cai, `fall` segundos depois do golpe: tomba para `side` em torno do topo do toco, escorrega pela amurada
 * na direção do próprio tope e afunda ao lado do casco.
 */
export function mastPose(stand: MastStand, side: 1 | -1, fall: number): Matrix4 {
  if (fall <= 0) return new Matrix4();
  const { y, z, beam } = stand;
  const down = restAngle(stand);
  const angle = lerp(CREAK * smooth(fall / SNAP_END), down, toppled(fall));
  const pose = turnAbout({ x: 0, y, z }, 'z', -side * angle);
  if (fall <= TOPPLE_END) return pose;
  const u = (fall - TOPPLE_END) / (FALL_TIME - TOPPLE_END);
  const slide = ((beam + HULL_GAP) / Math.sin(down)) * smooth(u / 0.5);
  const sink = (y + SINK) * clamp((u - 0.4) / 0.6, 0, 1) ** 2;
  pose.premultiply(new Matrix4().makeTranslation(side * slide * Math.sin(down), slide * Math.cos(down) - sink, 0));
  // Rola com a proa para baixo: a bujarrona desce junto com o traquete.
  return stand.square ? pose.multiply(turnAbout({ x: 0, y, z }, 'y', (-side * smooth((u - 0.35) / 0.65) * Math.PI) / 2)) : pose;
}

/** Leva o que está preso a um cabo entre o navio e o mastro: anda a parte `along` do caminho do alto dele. */
export function ridePose(mast: Matrix4, top: Vector3, along: number): Matrix4 {
  const { x, y, z } = top.clone().applyMatrix4(mast).sub(top).multiplyScalar(along);
  return new Matrix4().makeTranslation(x, y, z);
}
