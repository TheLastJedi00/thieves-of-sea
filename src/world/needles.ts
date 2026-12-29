import type { Island, IslandData } from './islands';
import type { Land } from './land';
import type { Obstacle } from './solids';

/**
 * Agulha de pedra: uma coluna que só existe em `heightAt`, para a carta e o catálogo. O terreno desenhado e as formas
 * distantes ficam no chão do pé, porque um nó no alto faria dela uma tenda; quem a mostra é a coluna, e quem barra o
 * corpo e o casco, os cilindros de `needleObstacles`. Ninguém chega ao topo.
 */
export interface Needle {
  /** Meio dela na linha do mar, a partir do centro da ilha. */
  readonly x: number;
  readonly z: number;
  /** Raio ali; no topo, é um terço disso. */
  readonly radius: number;
  /** Acima do mar. */
  readonly height: number;
  /** Inclinação, até 8°, e o rumo para onde ela pende, em graus. */
  readonly lean?: number;
  readonly toward?: number;
}

/** Inclinação máxima, em graus, e parte do raio que sobra no topo. */
export const MAX_LEAN = 8;
const TIP = 1 / 3;
/** Altura de cada cilindro da colisão, e quanto o de baixo entra no chão. */
const SLICE = 5;
const ROOT = 2;

/** Meio e raio da coluna a `y` metros do mar, a partir do centro da ilha: a medida do desenho e da colisão. */
export function needleAt({ x, z, radius, height, lean = 0, toward = 0 }: Needle, y: number): { x: number; z: number; radius: number } {
  const drift = y * Math.tan((lean * Math.PI) / 180);
  const heading = (toward * Math.PI) / 180;
  return { x: x + Math.sin(heading) * drift, z: z - Math.cos(heading) * drift, radius: radius * (1 - ((1 - TIP) * y) / height) };
}

/** Altura com as agulhas, a partir do centro da ilha: a do catálogo no meio de cada uma. */
export function withNeedles({ needles }: Pick<IslandData, 'needles'>, x: number, z: number, height: number): number {
  if (needles) {
    for (const needle of needles) {
      const share = ((x - needle.x) ** 2 + (z - needle.z) ** 2) / needle.radius ** 2;
      if (share < 1) height = Math.max(height, height + (needle.height - height) * (1 - share));
    }
  }
  return height;
}

/** Onde a base de uma agulha encontra o chão, no mundo: o ponto mais baixo em volta dela. */
export function needleFoot(needle: Needle, island: Pick<Island, 'x' | 'z'>, { terrainAt }: Pick<Land, 'terrainAt'>): number {
  let foot = terrainAt(island.x + needle.x, island.z + needle.z);
  for (let k = 0; k < 8; k++) foot = Math.min(foot, terrainAt(island.x + needle.x + needle.radius * Math.sin((k * Math.PI) / 4), island.z + needle.z + needle.radius * Math.cos((k * Math.PI) / 4)));
  return foot;
}

/** As agulhas como cilindros empilhados, que acompanham a inclinação e o corte delas. */
export function needleObstacles(island: Island, land: Pick<Land, 'terrainAt'>): Obstacle[] {
  return (island.needles ?? []).flatMap((needle) => {
    const bottom = needleFoot(needle, island, land) - ROOT;
    const count = Math.ceil((needle.height - bottom) / SLICE);
    return Array.from({ length: count }, (_, i): Obstacle => {
      const [y0, y1] = [bottom + ((needle.height - bottom) * i) / count, bottom + ((needle.height - bottom) * (i + 1)) / count];
      const [low, high] = [needleAt(needle, y0), needleAt(needle, y1)];
      const [x, z] = [(low.x + high.x) / 2, (low.z + high.z) / 2];
      return { x: island.x + x, z: island.z + z, radius: low.radius + Math.hypot(low.x - x, low.z - z), y0, y1 };
    });
  });
}
