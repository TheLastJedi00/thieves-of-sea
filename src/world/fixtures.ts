import type { Ladder } from '../player/ladder';
import type { Vec3 } from '../player/nav';
import type { Station } from '../player/targeting';

/** O que um lugar do mapa oferece às mãos, em coordenadas do mundo. Os obstáculos dele entram por `SOLID_SOURCES`. */
export interface Fixtures {
  readonly stations?: readonly Station[];
  readonly ladders?: readonly Ladder[];
}

/** Registro dos postos e escadas do mundo, preenchido pelos dados de cada ilha ou posto avançado. */
export class WorldFixtures {
  readonly stations: readonly Station[];
  readonly ladders: readonly Ladder[];

  constructor(places: readonly Fixtures[]) {
    this.stations = places.flatMap(({ stations = [] }) => stations);
    this.ladders = places.flatMap(({ ladders = [] }) => ladders);
  }

  stationsNear(p: Readonly<Vec3>, reach: number): Station[] {
    return this.stations.filter(({ position: { x, y, z } }) => Math.hypot(x - p.x, y - p.y, z - p.z) <= reach);
  }

  /** Escadas perto no plano, de qualquer altura. */
  laddersNear(p: Readonly<Vec3>, reach: number): Ladder[] {
    return this.ladders.filter(({ foot: { x, z } }) => Math.hypot(x - p.x, z - p.z) <= reach);
  }
}
