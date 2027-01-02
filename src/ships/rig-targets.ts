import { lerp } from '../core/math';
import type { StrikePart } from '../combat/flight';
import type { Vec3 } from '../player/nav';
import type { HullShape } from './hull-shape';
import { detailScale } from './layout';
import { WHEEL } from './parts/fittings';
import type { MastConfig, ShipConfig } from './types';

/**
 * O que uma bala quebra acima do casco: mastros, a verga mais baixa ou a retranca de cada um e o timão. São cápsulas,
 * medidas contra o trecho reto de cada passo do voo: a 70 m/s, um teste de ponto pularia um mastro.
 */

/** Folga em volta da madeira. */
const MARGIN = 0.1;
const WHEEL_REACH = 0.6;
/** Altura do toco de um mastro caído, acima do convés em que se pisa. */
export const STUMP_HEIGHT = 2.4;

interface MastTarget {
  readonly z: number;
  readonly radius: number;
  /** Do convés em que se pisa ao tope. */
  readonly y0: number;
  readonly y1: number;
  /** Pontas da verga ou da retranca com a vela no meio, e o sentido em que ela gira (`yardTurn`). */
  readonly yard: { readonly a: Vec3; readonly b: Vec3; readonly radius: number; readonly turn: 1 | -1 };
}

export interface RigTargets {
  readonly masts: readonly MastTarget[];
  readonly helm: Vec3;
}

/** Como o mastreamento está num instante. */
export interface RigState {
  /** Ângulo das velas de um mastro, em radianos, positivo para estibordo. */
  angle(mast: number): number;
  /** Se o mastro caiu: dele só resta o toco. */
  isDown?(mast: number): boolean;
}

/** Uma peça do mastreamento. `index`: o mastro dela, ou 0 no timão. */
export interface RigPart {
  readonly part: Exclude<StrikePart, 'hull'>;
  readonly index: number;
}

/** As pontas da verga da vela mais baixa, como em `parts/rig.ts`. */
function lowestYard({ sails: [sail], radius }: MastConfig, base: number, z: number): { a: Vec3; b: Vec3 } {
  if (sail.type === 'square') {
    const [half, y, zYard] = [sail.width / 2 + 0.3, base + sail.top, z - radius - 0.15];
    return { a: { x: -half, y, z: zYard }, b: { x: half, y, z: zYard } };
  }
  if (sail.type === 'gaff') return { a: { x: 0, y: base + sail.bottom, z }, b: { x: 0, y: base + sail.bottom, z: z + sail.length + 0.3 } };
  // A verga latina passa um pouco das pontas da vela.
  const at = (k: number): Vec3 => ({ x: 0, y: base + lerp(sail.bottom, sail.top, k), z: z + sail.length * (k - 0.3) });
  return { a: at(-0.04), b: at(1.04) };
}

export function rigTargets(config: ShipConfig, shape: HullShape): RigTargets {
  const spar = 0.07 + 0.04 * detailScale(config) + MARGIN;
  return {
    masts: config.masts.map((mast) => {
      const [z, base] = [shape.z(mast.s), shape.mainDeckY(mast.s)];
      return { z, radius: mast.radius + MARGIN, y0: shape.deckY(mast.s), y1: base + mast.height, yard: { ...lowestYard(mast, base, z), radius: spar, turn: mast.sails[0].type === 'square' ? -1 : 1 } };
    }),
    helm: { x: 0, y: shape.deckY(config.helm.s) + WHEEL.hub, z: shape.z(config.helm.s) },
  };
}

interface Capsule extends RigPart {
  readonly a: Vec3;
  readonly b: Vec3;
  readonly radius: number;
}

/** A verga mais baixa ou a retranca de cada mastro de pé, no ângulo do momento. */
export function yardsAt({ masts }: RigTargets, { angle, isDown }: RigState): (RigPart & Pick<Capsule, 'a' | 'b' | 'radius'>)[] {
  return masts.flatMap(({ z, yard }, index) => {
    if (isDown?.(index)) return [];
    const turn = angle(index) * yard.turn;
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const turned = ({ x, y, z: at }: Vec3): Vec3 => ({ x: x * cos + (at - z) * sin, y, z: z + (at - z) * cos - x * sin });
    return [{ part: 'yard', index, a: turned(yard.a), b: turned(yard.b), radius: yard.radius }];
  });
}

function capsulesOf(targets: RigTargets, state: RigState): Capsule[] {
  const { masts, helm } = targets;
  const yards = yardsAt(targets, state);
  const list = masts.flatMap(({ z, radius, y0, y1 }, index): Capsule[] => [
    { part: 'mast', index, a: { x: 0, y: y0, z }, b: { x: 0, y: state.isDown?.(index) ? y0 + STUMP_HEIGHT : y1, z }, radius },
    ...yards.filter((yard) => yard.index === index),
  ]);
  return [...list, { part: 'helm', index: 0, a: helm, b: helm, radius: WHEEL_REACH }];
}

const less = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const along = (a: Vec3, d: Vec3, k: number): Vec3 => ({ x: a.x + d.x * k, y: a.y + d.y * k, z: a.z + d.z * k });

/** Distância de um ponto ao eixo da cápsula. */
function awayFrom({ a, b }: Pick<Capsule, 'a' | 'b'>, p: Vec3): number {
  const [axis, out] = [less(b, a), less(p, a)];
  const k = Math.min(Math.max(dot(out, axis) / (dot(axis, axis) || 1), 0), 1);
  return Math.hypot(...Object.values(less(out, along({ x: 0, y: 0, z: 0 }, axis, k))));
}

/** Menor raiz de `a k² + 2 b k + c` em que se entra, ou `Infinity`. */
function entry(a: number, b: number, c: number): number {
  const inner = b * b - a * c;
  return a < 1e-12 || inner < 0 ? Infinity : (-b - Math.sqrt(inner)) / a;
}

/** Fração do trecho em que ele entra na cápsula: 0 se já começa dentro, `Infinity` se não a toca. */
function enters(capsule: Capsule, from: Vec3, to: Vec3): number {
  const { a, b, radius } = capsule;
  if (awayFrom(capsule, from) <= radius) return 0;
  const [step, axis, out] = [less(to, from), less(b, a), less(from, a)];
  const [long, pace] = [dot(axis, axis), dot(step, step)];
  const hits: number[] = [];
  if (long > 0) {
    const [ds, dout] = [dot(axis, step), dot(axis, out)];
    const k = entry(long * pace - ds * ds, long * dot(out, step) - dout * ds, long * (dot(out, out) - radius * radius) - dout * dout);
    const reach = dout + k * ds;
    if (reach >= 0 && reach <= long) hits.push(k);
  }
  for (const end of [a, b]) {
    const off = less(from, end);
    hits.push(entry(pace, dot(off, step), dot(off, off) - radius * radius));
  }
  return Math.min(...hits.filter((k) => k >= 0 && k <= 1), Infinity);
}

/** A primeira peça que o trecho toca, no espaço do navio, e em que fração dele, ou `null`. */
export function strikeRig(targets: RigTargets, state: RigState, from: Vec3, to: Vec3): (RigPart & { readonly along: number }) | null {
  let first: (RigPart & { readonly along: number }) | null = null;
  for (const capsule of capsulesOf(targets, state)) {
    const k = enters(capsule, from, to);
    if (k < (first?.along ?? Infinity)) first = { part: capsule.part, index: capsule.index, along: k };
  }
  return first;
}

/** Em que fração do trecho ele entra num mastro, ou `Infinity`. */
export const strikeMast = (targets: RigTargets, state: RigState, from: Vec3, to: Vec3): number =>
  Math.min(Infinity, ...capsulesOf(targets, state).filter(({ part }) => part === 'mast').map((capsule) => enters(capsule, from, to)));

/** As peças a até `reach` metros de um ponto do navio. */
export const rigAround = (targets: RigTargets, state: RigState, point: Vec3, reach: number): RigPart[] =>
  capsulesOf(targets, state).filter((capsule) => awayFrom(capsule, point) - capsule.radius <= reach).map(({ part, index }) => ({ part, index }));
