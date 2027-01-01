import type { ShipId } from '../net/names';
import type { Vec3 } from '../player/nav';
import type { HoleSlot } from '../ships/hole-slots';
import type { HullShape } from '../ships/hull-shape';
import type { ShipLayout } from '../ships/layout';
import type { ShipConfig } from '../ships/types';
import { BALANCE, LOW_SHARE, SOLID_REACH, type ShipBalance } from './balance';
import type { ShipDamage } from './damage';

/** O que o dano precisa saber de um tipo de navio. */
export interface DamagedHull extends ShipBalance {
  readonly slots: readonly HoleSlot[];
  readonly masts: number;
  /** O topo do mastro mais alto, acima da linha d'água. */
  readonly top: number;
  /** Altura do convés principal acima da linha d'água, em `z`. */
  deckAt(z: number): number;
}

export const damagedHull = (config: Pick<ShipConfig, 'id' | 'masts'>, shape: Pick<HullShape, 'mainDeckY' | 'sAtZ'>, { holeSlots }: Pick<ShipLayout, 'holeSlots'>): DamagedHull => ({
  ...BALANCE[config.id as ShipId],
  slots: holeSlots,
  masts: config.masts.length,
  top: Math.max(...config.masts.map(({ s, height }) => shape.mainDeckY(s) + height)),
  deckAt: (z) => shape.mainDeckY(shape.sAtZ(z)),
});

type Holed = Pick<ShipDamage, 'holes'>;

/** As vagas sem furo aberto, com o índice. Um remendo conta como vaga livre. */
export function freeSlots({ slots }: DamagedHull, { holes }: Holed): { readonly index: number; readonly slot: HoleSlot }[] {
  return slots.map((slot, index) => ({ index, slot })).filter(({ index }) => !holes.some((hole) => hole.slot === index));
}

/** As vagas livres de um bordo, da melhor à pior: primeiro as da altura pedida, e em cada altura as mais próximas de `z`. */
export const slotsAlong = (hull: DamagedHull, damage: Holed, side: 1 | -1, low: boolean, z: number): number[] =>
  freeSlots(hull, damage)
    .filter(({ slot }) => slot.side === side)
    .sort(({ slot: a }, { slot: b }) => Number(b.low === low) - Number(a.low === low) || Math.abs(a.position.z - z) - Math.abs(b.position.z - z))
    .map(({ index }) => index);

/** As vagas livres a até `reach` metros de um ponto do navio, da mais próxima à mais distante, num bordo ou nos dois. */
export function slotsAround(hull: DamagedHull, damage: Holed, { x, y, z }: Readonly<Vec3>, reach: number, side: 1 | -1 | 0 = 0): number[] {
  return freeSlots(hull, damage)
    .filter(({ slot }) => side === 0 || slot.side === side)
    .map(({ index, slot: { position: p } }) => ({ index, away: Math.hypot(p.x - x, p.y - y, p.z - z) }))
    .filter(({ away }) => away <= reach)
    .sort((a, b) => a.away - b.away)
    .map(({ index }) => index);
}

/** O bordo de um ponto do navio. No eixo, estibordo. */
export const sideOf = (x: number): 1 | -1 => (x < 0 ? -1 : 1);

/** Se o casco é maciço ali: longe demais de qualquer vaga do bordo, aberta ou não. */
export const isSolidAt = ({ slots }: DamagedHull, { x, z }: Pick<Vec3, 'x' | 'z'>): boolean => slots.every(({ side, position }) => side !== sideOf(x) || Math.abs(position.z - z) > SOLID_REACH);

/** Se um acerto neste ponto do casco pode abrir furo: abaixo do convés principal e fora das pontas. */
export const canPierce = (hull: DamagedHull, point: Readonly<Vec3>): boolean => point.y <= hull.deckAt(point.z) && !isSolidAt(hull, point);

/** As vagas que um acerto abre, da melhor à pior; nenhuma se só tira lascas. */
export const slotsHit = (hull: DamagedHull, damage: Holed, point: Readonly<Vec3>): number[] =>
  canPierce(hull, point) ? slotsAlong(hull, damage, sideOf(point.x), point.y <= LOW_SHARE * hull.deckAt(point.z), point.z) : [];
