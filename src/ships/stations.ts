import { Vector3 } from 'three';
import type { Station } from '../player/targeting';
import type { HullShape } from './hull-shape';
import { lampPart } from './lamps';
import type { ShipLayout } from './layout';
import { CAPSTAN_PART } from './parts/anchor';
import { HELM_PART, WHEEL } from './parts/fittings';
import { halyardPart } from './parts/tackle';
import type { ShipConfig } from './types';

/** Tudo o que se opera com as mãos num navio, com o ponto em que se mira. */
export const shipStations = (config: ShipConfig, shape: HullShape, layout: ShipLayout): Station[] => [
  // O alto da roda: é o que o timoneiro tem diante dos olhos.
  { kind: 'helm', index: 0, position: new Vector3(0, shape.deckY(config.helm.s) + WHEEL.hub + WHEEL.rim, shape.z(config.helm.s)), room: null },
  { kind: 'capstan', index: 0, position: layout.capstan.position.clone().add(new Vector3(0, 0.9, 0)), room: null },
  ...layout.halyards.map(({ mast, position }): Station => ({ kind: 'sail', index: mast, position, room: null })),
  ...layout.lamps.map(({ position, room }, index): Station => ({ kind: 'lamp', index, position, room })),
];

/** Peça móvel que se destaca quando o posto está na mira. */
export const stationPart = ({ kind, index }: Station): string =>
  ({ helm: HELM_PART, capstan: CAPSTAN_PART, sail: halyardPart(index), lamp: lampPart(index) })[kind];
