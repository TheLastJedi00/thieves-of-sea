import { Vector3 } from 'three';
import type { Station } from '../player/targeting';
import type { HullShape } from './hull-shape';
import { lampPart } from './lamps';
import { PROP_SIZE, type ShipLayout } from './layout';
import { CAPSTAN_PART } from './parts/anchor';
import { barrelPart } from './parts/cannons';
import { HELM_PART, WHEEL } from './parts/fittings';
import { holePart } from './parts/holes';
import { chestsOf, lidPart, PAN_PART, panSpot } from './parts/galley';
import { rackSpot, shovelPart } from './parts/rack';
import { bracePart, halyardPart } from './parts/tackle';
import { bucketPart, hookSpot, pileSpot, PLANKS_PART } from './parts/tools';
import type { ShipConfig } from './types';

/** Tudo o que se opera com as mãos num navio, com o ponto em que se mira. */
export const shipStations = (config: ShipConfig, shape: HullShape, layout: ShipLayout): Station[] => [
  // O alto da roda: é o que o timoneiro tem diante dos olhos.
  { kind: 'helm', index: 0, position: new Vector3(0, shape.deckY(config.helm.s) + WHEEL.hub + WHEEL.rim, shape.z(config.helm.s)), room: null },
  { kind: 'capstan', index: 0, position: layout.capstan.position.clone().add(new Vector3(0, 0.9, 0)), room: null },
  // O meio do tubo, e não a culatra: quem olha para o mar por cima do canhão quase já o tem na mira.
  ...layout.guns.map(
    ({ side, hullX, y, z, scale }, index): Station => ({
      kind: 'cannon',
      index,
      position: new Vector3(side * (hullX - 0.55 * scale), y + 0.35, z),
      room: config.cannons.style === 'port' ? 'hold' : null,
    }),
  ),
  ...layout.cabinProps
    .filter(({ kind }) => kind === 'mapTable')
    .map(({ position }, index): Station => ({ kind: 'mapTable', index, position: position.clone().add(new Vector3(0, PROP_SIZE.mapTable.y, 0)), room: 'cabin' })),
  ...(['food', 'ammo'] as const).flatMap((chest) =>
    chestsOf(layout, chest).map(
      ({ kind, position }, index): Station => ({ kind: chest === 'food' ? 'foodChest' : 'ammoChest', index, position: position.clone().add(new Vector3(0, PROP_SIZE[kind].y, 0)), room: 'hold' }),
    ),
  ),
  ...layout.holdProps.filter(({ kind }) => kind === 'stove').map((spot, index): Station => ({ kind: 'stove', index, position: panSpot(spot), room: 'hold' })),
  { kind: 'planks', index: 0, position: pileSpot(layout), room: 'hold' },
  { kind: 'bucketHook', index: 0, position: hookSpot(layout), room: 'hold' },
  { kind: 'shovelRack', index: 0, position: rackSpot(layout), room: null },
  ...layout.halyards.map(({ mast, position }): Station => ({ kind: 'sail', index: mast, position, room: null })),
  ...layout.braces.map(({ position }, index): Station => ({ kind: 'brace', index, position, room: null })),
  ...layout.lamps.map(({ position, room }, index): Station => ({ kind: 'lamp', index, position, room })),
];

/** Peça móvel que se destaca quando o posto está na mira. A mesa de mapas e a escada não têm nenhuma, e o farol e os balcões não são de navio. */
export function stationPart({ kind, index }: Station): string | null {
  switch (kind) {
    case 'helm':
      return HELM_PART;
    case 'capstan':
      return CAPSTAN_PART;
    case 'sail':
      return halyardPart(index);
    case 'brace':
      return bracePart(index);
    case 'lamp':
      return lampPart(index);
    case 'cannon':
      return barrelPart(index);
    case 'foodChest':
      return lidPart('food', index);
    case 'ammoChest':
      return lidPart('ammo', index);
    case 'stove':
      return PAN_PART;
    case 'planks':
      return PLANKS_PART;
    case 'bucketHook':
      return bucketPart(index);
    case 'shovelRack':
      return shovelPart(index);
    case 'hole':
      return holePart(index);
    case 'stump':
    case 'mapTable':
    case 'ladder':
    case 'beacon':
    case 'cargo':
    case 'cargoSpot':
    case 'buyer':
    case 'grocer':
    case 'dyer':
      return null;
  }
}
