import type { RegionId } from './map';
import { CRAGS } from './islands/crags';
import { EMBERS } from './islands/embers';
import { MIDDLE } from './islands/middle';
import { PALMS } from './islands/palms';

/** Posto avançado, grande, média e pequena. */
export type IslandKind = 'outpost' | 'large' | 'medium' | 'small';

/** Uma ilha, como está escrita no arquivo da sua região. */
export interface IslandData {
  /** Nunca muda depois de publicado: outros dados se referem a ele. */
  readonly id: string;
  readonly name: string;
  readonly kind: IslandKind;
  /** Centro no mapa, em metros. */
  readonly x: number;
  readonly z: number;
  /** Maior distância do centro à costa. */
  readonly radius: number;
  /** Ponto mais alto, acima do mar. */
  readonly height: number;
}

export interface Island extends IslandData {
  readonly region: RegionId;
}

const inRegion = (region: RegionId, islands: readonly IslandData[]): Island[] => islands.map((island) => ({ ...island, region }));

/** As 82 ilhas do mapa, na ordem do catálogo da spec 011. */
export const ISLANDS: readonly Island[] = [...inRegion('middle', MIDDLE), ...inRegion('palms', PALMS), ...inRegion('embers', EMBERS), ...inRegion('crags', CRAGS)];
