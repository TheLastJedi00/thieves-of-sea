import { STAGES } from '../damage/sinking';
import type { FrameId } from '../player/frames';
import { RISE_SPEED, settle, type Cargo } from './cargo';

/** A carga do navio que afunda: o que ele levava volta à tona em volta dele. Puro. */

export interface Spilling {
  readonly ship: FrameId;
  /** Quem está a bordo, da tripulação ou não. */
  readonly aboard: readonly string[];
  /** Onde o navio naufraga, e quando o porão encheu. */
  readonly x: number;
  readonly z: number;
  readonly sinksAt: number;
  /** Altura da terra, também no fundo do mar. */
  groundAt(x: number, z: number): number;
}

/** Entre dois volumes, em metros. */
export const APART = 1.5;
/** De que profundidade eles sobem, em metros. */
const FROM = 6;
/** Água de que um volume precisa para boiar, em metros. */
const SHALLOW = 0.5;
/** A espiral dos lugares em volta do navio: o passo dá folga à distância mínima. */
const STEP = 1.05;
const GOLDEN = (Math.sqrt(5) - 1) / 2;
/** Até que ponto dela se procura água. */
const LAST = 600;

/**
 * A lista em `t`, com o que se soltou do navio. O que está nas mãos de quem está a bordo se solta quando ele sai dos
 * cômodos, e o que está guardado, quando o navio já mergulhou. Tudo chega à tona entre 12 e 20 s. O mesmo objeto, se nada muda.
 */
export function spill(list: readonly Cargo[], { ship, aboard, x, z, sinksAt, groundAt }: Spilling, t: number): readonly Cargo[] {
  const elapsed = t - sinksAt;
  if (elapsed < STAGES.leave) return list;
  const falls = ({ at }: Cargo): boolean =>
    at.in === 'hands' ? aboard.includes(at.player) : elapsed >= STAGES.tilted && ((at.in === 'ship' && at.ship === ship) || (at.in === 'ground' && at.frame === ship));
  if (!list.some(falls)) return list;
  const taken = list.flatMap(({ at }) => (at.in === 'water' ? [{ x: at.x, z: at.z }] : []));
  let n = 0;
  /** O próximo lugar da espiral com água e longe de tudo o que boia. */
  const next = (): { x: number; z: number; n: number } => {
    for (; n < LAST; n++) {
      const [away, turn] = [STEP * Math.sqrt(n), 2 * Math.PI * GOLDEN * n];
      const at = { x: x + Math.sin(turn) * away, z: z - Math.cos(turn) * away };
      if (groundAt(at.x, at.z) < -SHALLOW && taken.every((other) => Math.hypot(other.x - at.x, other.z - at.z) >= APART)) {
        taken.push(at);
        return { ...at, n };
      }
    }
    return { x, z, n };
  };
  const spilled = list.map((cargo): Cargo => {
    if (!falls(cargo)) return cargo;
    const { n: order, ...at } = next();
    const up = sinksAt + STAGES.tilted + (STAGES.gone - STAGES.tilted) * ((order * GOLDEN) % 1);
    return { ...cargo, at: { in: 'water', ...at, depth: FROM, since: up - FROM / RISE_SPEED } };
  });
  return settle(spilled, t);
}
