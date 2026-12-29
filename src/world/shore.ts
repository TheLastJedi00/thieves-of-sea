import { clamp } from '../core/math';
import { coastDistance, landDistance } from './coast';
import { ISLANDS, type Island, type Point } from './islands';
import { LAND, type Land } from './land';
import { RELIEF, type Relief } from './terrain';

/** O que a água e os cascos perguntam sobre a costa. */
export interface Shore {
  /** Profundidade da malha desenhada, em metros. Em terra é negativa: quem quer só a água corta em zero. */
  depthAt(x: number, z: number): number;
  /** Distância à beira da água, em metros: positiva na água, lagoas incluídas, e negativa em terra. Vai de -32 a 32. */
  shoreDistance(x: number, z: number): number;
  /**
   * Metros que se pode andar em qualquer direção sem encontrar terra, obstáculo ou baixio: um limite
   * inferior, barato, que é zero no raio de uma ilha mais o baixio dela. Fora dali, há 3 m de água ou mais.
   */
  clearanceAt(x: number, z: number): number;
}

/** Até onde a distância à costa interessa, em metros. */
export const SHORE_REACH = 32;

export function shoreOf(islands: readonly Island[], { around, heightOf }: Relief, { terrainAt }: Pick<Land, 'terrainAt'>): Shore {
  const pools = new Map<Island, readonly (readonly Point[])[]>();
  const poolsOf = (island: Island): readonly (readonly Point[])[] => {
    let found = pools.get(island);
    if (!found) pools.set(island, (found = tracePools(island, heightOf)));
    return found;
  };

  return {
    depthAt: (x, z) => -terrainAt(x, z),
    shoreDistance(x, z) {
      let distance = Infinity;
      for (const island of around(x, z)) {
        const dx = x - island.x;
        const dz = z - island.z;
        if (dx * dx + dz * dz > (island.radius + SHORE_REACH) ** 2) continue;
        let own = -landDistance(island, dx, dz);
        if (own < 0) for (const pool of poolsOf(island)) own = Math.max(own, coastDistance(pool, dx, dz));
        distance = Math.min(distance, own);
      }
      return clamp(distance, -SHORE_REACH, SHORE_REACH);
    },
    clearanceAt(x, z) {
      let nearest = Infinity;
      for (const island of islands) nearest = Math.min(nearest, Math.sqrt((x - island.x) ** 2 + (z - island.z) ** 2) - island.radius - island.shoal);
      return Math.max(0, nearest);
    },
  };
}

/** Raios por lagoa e passo em que cada um procura a margem, em metros. */
const POOL_RAYS = 32;
const POOL_STEP = 2;

/** Margens da água dentro da costa. Cada uma sai do meio da lagoa ou de um ponto de uma escavação abaixo do mar. */
function tracePools(island: Island, heightOf: Relief['heightOf']): Point[][] {
  const { x, z, coast, forms, channels = [] } = island;
  const at = (px: number, pz: number): number => heightOf(island, x + px, z + pz);
  const centers = [...forms.filter(({ kind }) => kind === 'lagoon' || kind === 'crater').map((form): Point => [form.x, form.z]), ...channels.flatMap(({ path }) => path.map(([px, pz]): Point => [px, pz]))];
  return centers
    .filter(([cx, cz]) => coastDistance(coast, cx, cz) > 0 && at(cx, cz) < 0)
    .map(([cx, cz]) =>
      Array.from({ length: POOL_RAYS }, (_, i): Point => {
        const bearing = (2 * Math.PI * i) / POOL_RAYS;
        const point = (away: number): [number, number] => [cx + away * Math.sin(bearing), cz - away * Math.cos(bearing)];
        let dry = POOL_STEP;
        // Uma escavação que chega à costa para nela.
        while (coastDistance(coast, ...point(dry)) > 0 && at(...point(dry)) < 0) dry += POOL_STEP;
        let wet = dry - POOL_STEP;
        for (let halving = 0; halving < 6; halving++) {
          const middle = (wet + dry) / 2;
          if (at(...point(middle)) < 0) wet = middle;
          else dry = middle;
        }
        return point(dry);
      }),
    );
}

/** A costa do mapa. */
export const { depthAt, shoreDistance, clearanceAt } = shoreOf(ISLANDS, RELIEF, LAND);
