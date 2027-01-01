import type { Ladder } from '../player/ladder';
import type { Vec3 } from '../player/nav';
import type { Station } from '../player/targeting';

/** O que um lugar do mapa oferece às mãos, em coordenadas do mundo. Os obstáculos dele entram por `SOLID_SOURCES`. */
export interface Fixtures {
  readonly stations?: readonly Station[];
  readonly ladders?: readonly Ladder[];
  /** Círculo que contém os postos. Com ele, `stations` só é lido com alguém perto: pode ser um getter que os monta. */
  readonly area?: { readonly x: number; readonly z: number; readonly radius: number };
}

/** Registro dos postos e escadas do mundo, preenchido pelos dados de cada ilha ou posto avançado. */
export class WorldFixtures {
  readonly ladders: readonly Ladder[];

  constructor(private readonly places: readonly Fixtures[]) {
    this.ladders = places.flatMap(({ ladders = [] }) => ladders);
  }

  /** Todos, montados na hora. */
  get stations(): readonly Station[] {
    return this.places.flatMap(({ stations = [] }) => stations);
  }

  stationsNear(p: Readonly<Vec3>, reach: number): Station[] {
    return this.places.flatMap((place) => {
      const { area } = place;
      if (area && Math.hypot(area.x - p.x, area.z - p.z) > area.radius + reach) return [];
      return (place.stations ?? []).filter(({ position: { x, y, z } }) => Math.hypot(x - p.x, y - p.y, z - p.z) <= reach);
    });
  }

  /** Escadas perto no plano, de qualquer altura. */
  laddersNear(p: Readonly<Vec3>, reach: number): Ladder[] {
    return this.ladders.filter(({ foot: { x, z } }) => Math.hypot(x - p.x, z - p.z) <= reach);
  }
}
