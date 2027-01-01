import { companyOf, type Neighbour } from '../controls/alongside';
import { SEABED, type Grounding, type Seabed } from '../controls/grounding';
import type { Wounds } from '../controls/ship-controls';
import { advance } from '../controls/voyage';
import { atRest } from '../controls/work';
import type { ShipId } from '../net/names';
import type { ShipState } from '../net/session';
import type { ShipPlace } from '../sea/ship-motion';
import type { HullProfile } from '../ships/hull-profile';
import { SHIPS } from '../ships';
import { shipModel } from '../ships/ship-model';
import { strangerAt } from './rehearsal';

/** Um segundo navio, conduzido pelo painel de desenvolvimento, para bater no do jogador sem outra pessoa. */

export const APPROACHES = ['side', 'head', 'graze'] as const;
/** Contra o costado, de proa contra proa ou raspando ao longo do casco. */
export type Approach = (typeof APPROACHES)[number];
export type RivalOrder = 'sail' | 'furl' | 'port' | 'midships' | 'starboard' | 'anchor' | 'weigh';

/** O lugar do rival no mapa, e a água entre os dois cascos no começo, em metros. */
const SLOT = 2;
const RUN = 14;

const dataOf = (ship: ShipId) => {
  const config = SHIPS.find(({ id }) => id === ship)!;
  return { config, profile: shipModel(config).data.profile };
};

/** O rival em marcha, já a caminho do navio que está em `own`, de casco `hull`. */
export function rivalAt(ship: ShipId, approach: Approach, own: ShipPlace, hull: HullProfile, t: number): ShipState {
  const { config, profile } = dataOf(ship);
  const width = ({ plan }: HullProfile): number => Math.max(...plan.map(({ x }) => x));
  const reach = ({ plan }: HullProfile): number => Math.max(...plan.map(({ z }) => -z));
  /** Do navio do jogador: metros a estibordo e à frente, e o rumo a mais. */
  const [right, ahead, turn] = {
    side: [width(hull) + reach(profile) + RUN, 0, -Math.PI / 2],
    head: [0, reach(hull) + reach(profile) + RUN, Math.PI],
    graze: [width(hull) + width(profile) + 1.5, reach(hull) + reach(profile) + RUN / 2, Math.PI + 0.12],
  }[approach];
  const [sin, cos] = [Math.sin(own.heading), Math.cos(own.heading)];
  const state = strangerAt(SLOT, ship, { x: own.x + sin * ahead + cos * right, z: own.z - cos * ahead + sin * right, heading: own.heading + turn }, t);
  const { speed } = config.motion;
  return orderRival({ ...state, voyage: { ...state.voyage, course: { ...state.voyage.course, fromSpeed: speed, speed } }, controls: { ...state.controls, anchor: atRest(0) } }, 'sail', t);
}

export function orderRival(rival: ShipState, order: RivalOrder, t: number): ShipState {
  const { controls } = rival;
  const set = (value: number) => ({ value, rate: 0, since: t });
  const helm = { port: -1, midships: 0, starboard: 1 }[order as string];
  return {
    ...rival,
    controls: {
      ...controls,
      ...(order === 'sail' || order === 'furl' ? { sails: controls.sails.map(() => set(order === 'sail' ? 1 : 0)) } : {}),
      ...(order === 'anchor' || order === 'weigh' ? { anchor: set(order === 'anchor' ? 1 : 0) } : {}),
      ...(helm === undefined ? {} : { helm: set(helm) }),
    },
  };
}

/** Leva o rival até `t`, com os outros navios à volta. `shock` ouve cada batida dele, e `wounds` é o dano que ele leva. */
export function sailRival(rival: ShipState, others: readonly Neighbour[], t: number, { seabed = SEABED, wounds, shock }: { readonly seabed?: Seabed; readonly wounds?: Wounds; shock?(it: Grounding): void } = {}): ShipState {
  const { config, profile } = dataOf(rival.ship);
  const { voyage, groundings } = advance(rival.voyage, rival.controls, { ...config, profile }, t, seabed, wounds, companyOf(String(rival.slot), others));
  if (shock) groundings.forEach(shock);
  return voyage === rival.voyage ? rival : { ...rival, voyage };
}

export const neighbourOf = ({ slot, ship, voyage, controls }: ShipState): Neighbour => ({ id: String(slot), voyage, controls, profile: dataOf(ship).profile });
