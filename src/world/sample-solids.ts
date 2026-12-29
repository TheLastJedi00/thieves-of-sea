import type { NavWall } from '../player/nav';
import type { Land } from './land';
import { SAMPLE } from './sample-island';
import type { Obstacle, SolidPiece, SolidSources } from './solids';

/** Peça e obstáculos da ilha de exemplo, usados só nos testes. */

const ORIGIN = { x: SAMPLE.x + 4.42, y: 3, z: SAMPLE.z - 20.97, heading: (8.136 * Math.PI) / 180 };
const [sin, cos] = [Math.sin(ORIGIN.heading), Math.cos(ORIGIN.heading)];

/** Ponto da gruta, a `forward` metros da boca, no mundo. */
export const inGrotto = (forward: number, side = 0, up = 0): { x: number; y: number; z: number } => ({
  x: ORIGIN.x + sin * forward + cos * side,
  y: ORIGIN.y + up,
  z: ORIGIN.z - cos * forward + sin * side,
});

/** Medidas da gruta: corredor de 34 m e um salão no fundo. */
export const GROTTO = { half: 1.2, ceiling: 2.6, corridor: 34, hall: { half: 4, ceiling: 3.2, end: 44 } } as const;

const wall = (ax: number, az: number, bx: number, bz: number, y1: number): NavWall => ({ ax, az, bx, bz, y0: -0.5, y1 });

/** Gruta seca na colina: um corredor girado, que entra sob o terreno por um furo, com um salão e uma coluna no fundo. */
export const SAMPLE_GROTTO: SolidPiece = {
  id: 'ilha-de-exemplo.gruta',
  island: SAMPLE.id,
  kind: 'grotto',
  ...ORIGIN,
  nav: {
    floors: [
      { id: 'corridor', z0: -GROTTO.corridor, z1: 0.3, height: () => 0, halfWidth: () => GROTTO.half, holes: [] },
      { id: 'hall', z0: -GROTTO.hall.end, z1: -GROTTO.corridor, height: () => 0, halfWidth: () => GROTTO.hall.half, holes: [] },
    ],
    ramps: [],
    walls: [
      ...[-1, 1].flatMap((side) => [
        wall(side * GROTTO.half, 0, side * GROTTO.half, -GROTTO.corridor, GROTTO.ceiling),
        wall(side * GROTTO.half, -GROTTO.corridor, side * GROTTO.hall.half, -GROTTO.corridor, GROTTO.hall.ceiling),
        wall(side * GROTTO.hall.half, -GROTTO.corridor, side * GROTTO.hall.half, -GROTTO.hall.end, GROTTO.hall.ceiling),
      ]),
      wall(-GROTTO.hall.half, -GROTTO.hall.end, GROTTO.hall.half, -GROTTO.hall.end, GROTTO.hall.ceiling),
    ],
    blocks: [
      { x0: -GROTTO.half, x1: GROTTO.half, z0: -GROTTO.corridor, z1: 0, y0: GROTTO.ceiling, y1: GROTTO.ceiling + 0.5 },
      { x0: -GROTTO.hall.half, x1: GROTTO.hall.half, z0: -GROTTO.hall.end, z1: -GROTTO.corridor, y0: GROTTO.hall.ceiling, y1: GROTTO.hall.ceiling + 0.5 },
    ],
  },
  obstacles: [{ ...inGrotto(41, -2), radius: 0.4, y0: 2.5, y1: 6.2 }],
  holes: [{ ...inGrotto(3), heading: ORIGIN.heading, width: 2 * GROTTO.half, depth: 6.6, y0: 2.5, y1: 5.65 }],
  soil: () => ({ kind: 'mud', heat: 0 }),
};

/** Troncos finos numa grade, na mata da colina e em volta dela, e três pedras em que se sobe. */
function sampleObstacles({ terrainAt }: Pick<Land, 'terrainAt'>): Obstacle[] {
  const at = (dx: number, dz: number, radius: number, height: number): Obstacle => {
    const [x, z] = [SAMPLE.x + dx, SAMPLE.z + dz];
    const ground = terrainAt(x, z);
    return { x, z, radius, y0: ground - 0.5, y1: ground + height };
  };
  const trunks: Obstacle[] = [];
  for (let dx = 40; dx <= 110; dx += 7) for (let dz = -120; dz <= -40; dz += 8) trunks.push(at(dx + (dz % 3), dz, 0.2, 5));
  return [...trunks, at(80, 100, 0.8, 1), at(84, 103, 1.2, 0.7), at(-60, -110, 1, 2.5)];
}

export const SAMPLE_SOLIDS: SolidSources = {
  pieces: [(island) => (island.id === SAMPLE.id ? [SAMPLE_GROTTO] : [])],
  obstacles: [(island, land) => (island.id === SAMPLE.id ? sampleObstacles(land) : [])],
};
