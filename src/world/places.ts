import { mod } from '../core/math';
import type { ShipPlace } from '../sea/ship-motion';
import { coastDistance } from './coast';
import { berthOf, type Berth, type FindKind, type Island } from './islands';
import { LAND, type Land } from './land';

/** Ponto e rumo no mundo, com o rumo em radianos de bússola. */
export type Place = ShipPlace;

/** O porto de um posto avançado. */
export interface Harbor {
  /** Id da ilha. */
  readonly island: string;
  /** Onde o navio para, de proa para a terra. */
  readonly berth: Place;
  /** Entrada do canal, em mar aberto, de proa para o porto. */
  readonly approach: Place;
  /** Raiz do cais, na linha da água, de frente para o mar. */
  readonly quay: Place;
  /** Centro da esplanada: `depth` vai no eixo do rumo e `width`, no outro. */
  readonly plaza: Place & { readonly y: number; readonly width: number; readonly depth: number };
}

export interface FindSpot {
  /** `papagaio-rei.gruta.1` */
  readonly id: string;
  /** Id da ilha. */
  readonly island: string;
  readonly kind: FindKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
}

export interface DigSpot {
  /** `papagaio-rei.cavar.1` */
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const radians = (degrees: number): number => mod((degrees * Math.PI) / 180, 2 * Math.PI);
const inWorld = ({ x, z }: Island, at: Berth): Place => ({ x: x + at.x, z: z + at.z, heading: radians(at.heading) });
const ahead = ({ x, z, heading }: Place, meters: number): Place => ({ x: x + Math.sin(heading) * meters, z: z - Math.cos(heading) * meters, heading });

/** Passo em que se procura a costa, em metros. */
const STEP = 0.25;

/** Porto da ilha, ou `null` se ela não tem um ou se a esplanada dele ainda não foi escrita. */
export function harborOf(island: Island): Harbor | null {
  const berth = berthOf(island);
  const { plaza } = island;
  if (!berth || !plaza) return null;
  const place = { ...berth, heading: mod(berth.heading, 2 * Math.PI) };
  return {
    island: island.id,
    berth: place,
    approach: island.approach ? inWorld(island, island.approach) : openSea(island, place),
    quay: island.quay ? inWorld(island, island.quay) : landing(island, place),
    plaza: { x: island.x + plaza.x, y: plaza.height, z: island.z + plaza.z, heading: radians(plaza.turn), width: plaza.width, depth: plaza.depth },
  };
}

/** A costa à proa do navio, de frente para ele. */
function landing(island: Island, berth: Place): Place {
  let reach = 0;
  const at = (meters: number): number => {
    const { x, z } = ahead(berth, meters);
    return coastDistance(island.coast, x - island.x, z - island.z);
  };
  while (at(reach) < 0) {
    reach += STEP;
    if (reach > 2 * island.radius) throw new Error(`O navio atracado em ${island.name} não olha para a terra`);
  }
  // Entre o último ponto na água e o primeiro em terra, a costa é quase reta.
  const [wet, dry] = [-at(reach - STEP), at(reach)];
  return { ...ahead(berth, reach - (STEP * dry) / (wet + dry)), heading: mod(berth.heading + Math.PI, 2 * Math.PI) };
}

/** O primeiro ponto à popa do navio além do baixio da ilha. */
function openSea(island: Island, berth: Place): Place {
  let place = berth;
  while (Math.hypot(place.x - island.x, place.z - island.z) < island.radius + island.shoal) place = ahead(place, -5);
  return place;
}

/** Pontos nomeados da ilha onde pode haver algo. O que há neles é da spec dos postos. */
export const findSpotsOf = (island: Island, { terrainAt }: Pick<Land, 'terrainAt'> = LAND): FindSpot[] =>
  (island.finds ?? []).map(({ id, kind, x, z, y, heading }) => {
    const at = { x: island.x + x, z: island.z + z };
    return { id: `${island.id}.${id}`, island: island.id, kind, ...at, y: y ?? terrainAt(at.x, at.z), heading: radians(heading) };
  });

/** Lugares da ilha onde se pode cavar. */
export const digSpotsOf = (island: Island, { terrainAt }: Pick<Land, 'terrainAt'> = LAND): DigSpot[] =>
  (island.digs ?? []).map(([dx, dz], i) => {
    const [x, z] = [island.x + dx, island.z + dz];
    return { id: `${island.id}.cavar.${i + 1}`, x, y: terrainAt(x, z), z };
  });
