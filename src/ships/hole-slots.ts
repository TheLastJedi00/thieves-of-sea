import { Vector3 } from 'three';
import { lerp } from '../core/math';
import type { Vec3 } from '../player/nav';
import type { HullShape } from './hull-shape';
import { FRAME_WIDTH } from './openings';
import { HOLD, PROP_SIZE, type Room, type ShipLayout } from './layout';

/** Lugar do costado do porão em que um furo pode abrir. O índice em `layout.holeSlots` é a identidade dele. */
export interface HoleSlot {
  readonly side: 1 | -1;
  /** Um furo baixo vaza sempre inteiro; o alto, só com o navio já fundo. */
  readonly low: boolean;
  /** Meio do furo no forro, por dentro. */
  readonly position: Readonly<Vec3>;
  /** Meio do furo no costado, por fora. */
  readonly outside: Readonly<Vec3>;
  /** Para fora do casco, em planta. */
  readonly normal: Readonly<Vec3>;
}

/** Lado do recorte de um furo, em metros. */
export const HOLE_SIZE = 0.5;
/** Do piso do porão ao meio dos furos. */
export const HOLE_HEIGHT = { low: 0.7, high: 1.45 } as const;
/** Entre os meios de dois furos. */
export const HOLE_SPACING = 0.8;
/** Do recorte às anteparas do porão. */
const BULKHEAD_GAP = 0.1;
/** Passo da procura ao longo do casco. */
const STEP = 0.1;

export interface HoleCounts {
  /** Por bordo. */
  readonly low: number;
  readonly high: number;
}

/** Quantas vagas cada porte tem por bordo. */
export const holeCounts = (length: number): HoleCounts => (length < 15 ? { low: 2, high: 2 } : length < 30 ? { low: 4, high: 3 } : { low: 5, high: 5 });

/**
 * Ponto da parede do porão em (`y`, `z`), a estibordo. O forro é reto do piso ao teto (`liningWalls`), e o costado, bojudo:
 * no meio da altura há um palmo entre os dois.
 */
export function holdWall(shape: HullShape, { floor, ceiling }: Pick<Room, 'floor' | 'ceiling'>, y: number, z: number): { x: number; z: number } {
  let s = shape.sAtZ(z);
  for (let i = 0; ; i++) {
    const [y0, y1] = [floor(s), ceiling(s)];
    const [low, high, u] = [shape.liningPoint(s, y0), shape.liningPoint(s, y1), (y - y0) / (y1 - y0)];
    const at = { x: lerp(low.x, high.x, u), z: lerp(low.z, high.z, u) };
    if (i === 4) return at;
    s += (at.z - z) / shape.length;
  }
}

type Hold = Pick<ShipLayout, 'room' | 'wallOpenings' | 'footprints' | 'holdProps' | 'ladders'>;

/**
 * As vagas do porão, espalhadas por ele e longe de móveis, canhões e da escada do costado: primeiro as de estibordo, as
 * baixas antes das altas, da popa à proa.
 */
export function placeHoles(shape: HullShape, layout: Hold, counts: HoleCounts): HoleSlot[] {
  const { wallOpenings, footprints, holdProps, ladders } = layout;
  const hold = layout.room('hold')!;
  const { from, to, floor } = hold;
  const half = HOLE_SIZE / 2;
  const [aft, fore] = [shape.z(from) - half - BULKHEAD_GAP, shape.z(to) + half + BULKHEAD_GAP];
  const slotAt = (side: 1 | -1, low: boolean, z: number): HoleSlot => {
    const y = floor(shape.sAtZ(z)) + (low ? HOLE_HEIGHT.low : HOLE_HEIGHT.high);
    const s = shape.sAtZ(z, y);
    const [inner, outer, normal] = [holdWall(shape, hold, y, z), shape.sectionPointAt(s, y), shape.sideNormal(s, y)];
    return { side, low, position: new Vector3(side * inner.x, y, inner.z), outside: new Vector3(side * outer.x, y, outer.z), normal: new Vector3(side * normal.x, 0, normal.z) };
  };
  const isClear = ({ side, low, position: { y }, outside: { z } }: HoleSlot): boolean => {
    const crosses = (z0: number, z1: number): boolean => z + half > z0 && z - half < z1;
    const near = (middle: number, width: number): boolean => Math.abs(middle - z) < half + width / 2 + FRAME_WIDTH;
    const reach = ({ height }: { readonly height: number }): number => half + height / 2 + FRAME_WIDTH;
    return !(
      // O fogão tem coifa e chaminé: nada acima dele.
      holdProps.some((p) => p.side === side && (p.kind === 'stove' || p.position.y + PROP_SIZE[p.kind].y > y - half) && crosses(p.position.z - PROP_SIZE[p.kind].z / 2, p.position.z + PROP_SIZE[p.kind].z / 2)) ||
      // A tampa erguida da portinhola cobre o costado acima dela, na altura de outro vão. A canhoneira não tem tampa.
      wallOpenings.some((o) => o.kind === 'gunport' && o.normal.x * side > 0 && near(o.center.z, o.width) && y > o.center.y - reach(o) && y < o.center.y + reach(o) + (o.openTop ? 0 : o.height)) ||
      (low && footprints.some((f) => f.kind === 'cannon' && f.level === HOLD && f.x0 * side > 0 && crosses(f.z0, f.z1))) ||
      ladders.some(({ foot, width }) => near(foot.z, width))
    );
  };

  return ([1, -1] as const).flatMap((side) => {
    const goals = [true, false].flatMap((low) => {
      const count = low ? counts.low : counts.high;
      return Array.from({ length: count }, (_, k) => ({ low, z: aft + ((fore - aft) * (k + 0.5)) / count }));
    });
    const free = [true, false].flatMap((low) => Array.from({ length: Math.floor((aft - fore) / STEP) + 1 }, (_, k) => slotAt(side, low, aft - k * STEP)).filter(isClear));
    /** O lugar livre mais perto de cada ponto ideal; se os escolhidos não deixam lugar a um, o anterior tenta o seguinte. */
    const place = (chosen: readonly HoleSlot[]): readonly HoleSlot[] | null => {
      const goal = goals[chosen.length];
      if (!goal) return chosen;
      const near = free.filter(({ low, position: p }) => low === goal.low && chosen.every(({ position: q }) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) >= HOLE_SPACING));
      near.sort((a, b) => Math.abs(a.position.z - goal.z) - Math.abs(b.position.z - goal.z));
      for (const slot of near) {
        const all = place([...chosen, slot]);
        if (all) return all;
      }
      return null;
    };
    const placed = place([]);
    if (!placed) throw new Error(`sem lugar para as vagas de furo a ${side > 0 ? 'estibordo' : 'bombordo'}`);
    return [...placed].sort((a, b) => Number(b.low) - Number(a.low) || b.position.z - a.position.z);
  });
}
