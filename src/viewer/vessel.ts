import type { Object3D, Vector3 } from 'three';
import { FUSE_TIME, LOAD_TIME } from '../combat/cannon';
import { EMPTY_CHART, type Chart } from '../controls/chart-table';
import { createControls, moor, type ShipControls } from '../controls/ship-controls';
import { startVoyage, type Voyage } from '../controls/voyage';
import { createGear, type Gear } from '../items/crew';
import type { Ammo } from '../items/items';
import type { ShipSlot } from '../net/position';
import type { ShipState } from '../net/session';
import type { SplashingShip } from '../ocean/hull-spray';
import type { SeaState } from '../sea/sea-state';
import type { Flood } from '../damage/flood';
import { courseAt, type ShipPlace } from '../sea/ship-motion';
import type { RigLook } from '../ships/mast-fall';
import type { Mooring } from '../ships/parts/anchor';
import { SLAM_ANCHORS } from '../ships/parts/slam-points';
import type { ShipConfig } from '../ships/types';
import { terrainAt } from '../world/land';
import type { FightingShip } from './battle';
import { bodyAt, type FirstPersonView } from './first-person';
import { deckOf, type Deck, type Seafarer } from './seafarer';
import { placeShip } from './ship-placement';

/** O que se passa num navio, venha das mãos deste jogador ou da rede. */
export interface VesselState {
  controls: ShipControls;
  voyage: Voyage;
  /** Baús, fogão e canhões. */
  gear: Gear;
  /** Vista e marcadores do mapa na mesa do capitão. */
  chart: Chart;
  /** Quem assumiu cada posto. */
  manned: ShipState['posts'];
  /** Mastros, vergas e timão quebrados, ou nada num navio inteiro. `Flooding` põe aqui o dano. */
  damage?: RigLook | null;
  /** A aparência que a rede diz, no texto de `economy/livery.ts`. */
  livery?: string | null;
  /** A que se prova no Ateliê, só nesta tela, ou nada. */
  trying?: string | null;
}

/** Um navio com o que se passa nele. */
export interface Vessel extends Deck, VesselState {
  readonly slot: ShipSlot;
  readonly config: ShipConfig;
  /** A água a bordo e o dano de onde ela vem, ou `null` com o navio inteiro. */
  flood: Flood | null;
}

/** Espaço de um navio, pelo lugar dele no mapa: dois do mesmo tipo não se confundem. */
export const shipKey = (slot: ShipSlot): string => `ship-${slot}`;

const depthAt = ({ x, z }: Pick<ShipPlace, 'x' | 'z'>): number => -terrainAt(x, z);
export const mooringOf = ({ frame }: Vessel, t: number): Mooring => ({ pose: frame.poseAt(t), groundAt: terrainAt });
export const placeOf = ({ voyage }: Vessel, t: number): ShipPlace => courseAt(voyage.course, t);
export const depthUnder = (ship: Vessel, t: number): number => depthAt(placeOf(ship, t));

/** Quando o porão dele enche: dali em diante, o mar entra nele. */
export const sinksAt = ({ flood }: Pick<Vessel, 'flood'>): number => flood?.sinksAt ?? Infinity;

/** O começo de um navio parado em `place`, com a âncora no fundo e tudo no lugar. */
export function freshState(config: ShipConfig, { lamps, guns }: { readonly lamps: readonly unknown[]; readonly guns: readonly unknown[] }, place: ShipPlace, t: number): VesselState {
  return {
    controls: moor(createControls(config, lamps.length), depthAt(place)),
    voyage: startVoyage(place, t),
    gear: createGear(config.stores, guns.length),
    chart: EMPTY_CHART,
    manned: {},
  };
}

/** Junta o modelo e o estado. A pose sai da rota dele, com o mar que `sea` der a cada instante. */
export function createVessel(object: Object3D, config: ShipConfig, slot: ShipSlot, foreign: boolean, state: VesselState, sea: () => SeaState): Vessel {
  const vessel: Vessel = {
    ...deckOf(object, shipKey(slot), foreign, () => ({ course: vessel.voyage.course, sea: sea(), seat: vessel.voyage.seat, flood: vessel.flood })),
    ...state,
    slot,
    config,
    flood: null,
  };
  return vessel;
}

/** Metros a mais para baixo do navio que já sumiu: longe de quem mergulha. O que ele leva, como o item na mão, segue desenhado. */
const ABYSS = 300;

/** Põe o navio na rota, sobre a água do instante `t`. */
export function floatVessel({ object, frame, flood }: Vessel, t: number): void {
  const pose = frame.poseAt(t);
  placeShip(object, flood && t >= flood.goneAt ? { ...pose, y: pose.y - ABYSS } : pose);
  object.updateMatrixWorld(true);
}

/** Põe velas, timão, âncora, luminárias e canhões como estão em `t`. */
export function poseVessel(ship: Vessel, t: number): void {
  const { parts } = ship.data;
  parts.pose(ship.controls, placeOf(ship, t), t, mooringOf(ship, t), ship.damage);
  parts.poseGuns(ship.gear.cannons, t);
}

/** O navio, como o combate o vê. */
export const fighting = (ship: Vessel): FightingShip => ({ key: ship.frame.id, object: ship.object, data: ship.data, gear: ship.gear, damage: ship.damage, fireOutAt: ship.flood?.fireOutAt, poseAt: ship.frame.poseAt });

/** O navio, como a detecção de impactos o vê. */
export function splashing({ object, frame, voyage, flood, data: { length, beam, motion } }: Vessel): SplashingShip {
  const anchors = SLAM_ANCHORS.map((name) => object.getObjectByName(name)!);
  return {
    key: frame.id,
    hull: { length, beam, lag: motion.lag },
    course: voyage.course,
    draughtAt: flood?.draughtAt,
    points: anchors.map((anchor) => anchor.position),
    outward: anchors.map((anchor) => anchor.userData.direction as Vector3),
  };
}

/** Os canhões escolhidos com o pavio no fim: disparam no próximo quadro (painel de desenvolvimento). */
export const primed = (gear: Gear, chosen: (gun: number) => boolean, load: Ammo | null, t: number): Gear => ({
  ...gear,
  cannons: gear.cannons.map((cannon, i) => (chosen(i) && (cannon.load || load) ? { ...cannon, load: cannon.load ?? { ammo: load!, since: t - LOAD_TIME }, fuseAt: t - FUSE_TIME, firedAt: null } : cannon)),
});

/** Põe o jogador num ponto de partida do navio dele. */
export function toHelm(player: Seafarer, own: Vessel, t: number, view: FirstPersonView = 'captain'): void {
  player.place(bodyAt(own.object, view, own.frame.id), [own], t);
}
