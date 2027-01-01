import type { Prompt } from '../controls/operator';
import type { ActionStates } from '../input/actions';
import { WORLD, type Body } from '../player/frames';
import type { Vec3 } from '../player/nav';
import type { Station } from '../player/targeting';
import { carriedBy, depthOf, isTaken, type Cargo, type CargoOrder, type Resting } from './cargo';
import { DRAUGHT, dropPlace, facesSea, lie, type Surroundings } from './drop';
import { CARGO_SIZE, cargoName } from './kinds';

/** O que as mãos fazem com a carga. Puro: diz o que se pede, e quem o atende é outro. */

export const NO_ROOM = 'Sem lugar para a carga';

/** Quem mexe na carga, como está no quadro. */
export interface Porter {
  readonly me: string;
  readonly body: Body;
  /** Cômodo do navio em que está. */
  readonly room: string | null;
}

/** Até onde se listam volumes, em metros: um pouco além do alcance das mãos. */
const NEAR = 4;
/** Água sobre a base a partir da qual um volume no chão está submerso, em metros. */
const SUBMERGED = 1;
const middle = ({ x, y, z }: Readonly<Vec3>): Vec3 => ({ x, y: y + CARGO_SIZE.y / 2, z });

/** O que há para as mãos por perto: volumes a pegar, com elas livres, ou lugares vagos, com um volume nelas. */
export function cargoStations(list: readonly Cargo[], { me, body }: Pick<Porter, 'me' | 'body'>, around: Surroundings, t: number): readonly Station[] {
  const near = (p: Vec3): boolean => Math.hypot(p.x - body.x, p.y - body.y, p.z - body.z) < NEAR;
  const ship = around.ships.find(({ frame }) => frame.id === body.frame);
  if (carriedBy(list, me)) {
    if (!ship) return [];
    return ship.spots.flatMap(({ position, room }, index) => (near(position) && !isTaken(list, ship.frame.id, index) ? [{ kind: 'cargoSpot' as const, index, position: middle(position), room, frame: ship.frame.id }] : []));
  }
  return list.flatMap(({ id, at }, index): Station[] => {
    if (at.in === 'ship' && at.ship === ship?.frame.id) {
      const spot = ship.spots[at.spot];
      return spot && near(spot.position) ? [{ kind: 'cargo', index, position: middle(spot.position), room: spot.room, frame: at.ship, cargo: id }] : [];
    }
    // O que ainda sobe do fundo se pega em cima.
    if (at.in === 'hands' || at.in === 'ship' || depthOf(at, t) > 0) return [];
    if (body.frame === WORLD.id && Math.hypot(at.x - body.x, at.z - body.z) > NEAR * 2) return [];
    const place = lie(at, around, t);
    return place ? [{ kind: 'cargo', index, position: middle(place), room: null, frame: WORLD.id, cargo: id }] : [];
  });
}

/** O volume na mira está no fundo, e quem o alcança nada: `E` só o solta. */
function sunk(cargo: Cargo, { body }: Porter, around: Surroundings, t: number): { x: number; z: number; depth: number } | null {
  if (cargo.at.in !== 'ground' || (body.mode !== 'swim' && body.mode !== 'dive')) return null;
  const place = lie(cargo.at, around, t);
  const over = place ? around.waterAt(place.x, place.z, t) - place.y : 0;
  return place && over > SUBMERGED ? { x: place.x, z: place.z, depth: over - DRAUGHT } : null;
}

export interface CargoAsk {
  readonly order: CargoOrder | null;
  /** O que dizer a quem não achou onde largar. */
  readonly refusal: string | null;
}
const NOTHING: CargoAsk = { order: null, refusal: null };

/** O que os botões pedem à carga. `free`: as mãos não têm item nem posto. */
export function askCargo(list: readonly Cargo[], porter: Porter, target: Station | null, { interact, interactAlt }: ActionStates, free: boolean, around: Surroundings, t: number): CargoAsk {
  const { me, body, room } = porter;
  if (carriedBy(list, me)) {
    if (interact.pressed && target?.kind === 'cargoSpot') return { order: { kind: 'put', player: me, at: { in: 'ship', ship: target.frame!, spot: target.index } }, refusal: null };
    return interactAlt.pressed ? letGo(dropPlace(body, room, list, around, t, false), me) : NOTHING;
  }
  if (!free || !interact.pressed || target?.kind !== 'cargo') return NOTHING;
  const cargo = list.find(({ id }) => id === target.cargo);
  if (!cargo) return NOTHING;
  const bottom = sunk(cargo, porter, around, t);
  return { order: bottom ? { kind: 'raise', id: cargo.id, ...bottom } : { kind: 'take', id: cargo.id, player: me }, refusal: null };
}
const letGo = (at: Resting | null, player: string): CargoAsk => (at ? { order: { kind: 'put', player, at }, refusal: null } : { order: null, refusal: NO_ROOM });

/** Quem morre, some ou é levado de volta deixa a carga onde estava. */
export const abandon = (list: readonly Cargo[], { me, body, room }: Porter, around: Surroundings, t: number): CargoOrder | null =>
  carriedBy(list, me) && { kind: 'put', player: me, at: dropPlace(body, room, list, around, t, true)! };

/** O aviso do que as mãos podem fazer com a carga, ou `null`. */
export function cargoPrompt(list: readonly Cargo[], porter: Porter, target: Station | null, around: Surroundings, t: number): Prompt | null {
  const { me, body, room } = porter;
  const held = carriedBy(list, me);
  if (held) {
    const ship = around.ships.find(({ frame }) => frame.id === body.frame);
    const label = ship && room === null && body.mode !== 'ladder' && facesSea(body, ship) ? 'Lançar ao mar' : 'Largar';
    return { title: cargoName(held.kind), ...(target?.kind === 'cargoSpot' ? { interact: { label: 'Pousar', hold: false } } : {}), interactAlt: { label, hold: false } };
  }
  const cargo = target?.kind === 'cargo' && list.find(({ id }) => id === target.cargo);
  return cargo ? { title: cargoName(cargo.kind), interact: { label: sunk(cargo, porter, around, t) ? 'Soltar do fundo' : 'Pegar', hold: false } } : null;
}
