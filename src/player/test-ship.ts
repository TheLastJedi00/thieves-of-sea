import type { NavFloor, NavWall, ShipNav } from './nav';

/** Mapas de navegação pequenos, feitos à mão, para os testes de `src/player/`. */

export const floor = (id: string, z0: number, z1: number, y: number, half: number, holes: NavFloor['holes'] = []): NavFloor => ({
  id,
  z0,
  z1,
  height: () => y,
  halfWidth: () => half,
  holes,
});

export const wall = (ax: number, az: number, bx: number, bz: number, y0 = 0, y1 = 3): NavWall => ({ ax, az, bx, bz, y0, y1 });

/** Sala vazia de 10 x 10 m, com paredes em volta. */
export const room = (extra: Partial<ShipNav> = {}): ShipNav => ({
  floors: extra.floors ?? [floor('main', -5, 5, 0, 5)],
  ramps: extra.ramps ?? [],
  walls: [wall(-5, -5, 5, -5), wall(5, -5, 5, 5), wall(5, 5, -5, 5), wall(-5, 5, -5, -5), ...(extra.walls ?? [])],
  blocks: extra.blocks ?? [],
});

/** Parede em z = 0 com um vão de `width` metros no centro e verga a 1,9 m. */
export const doorway = (width: number): ShipNav =>
  room({ walls: [wall(-5, 0, -width / 2, 0), wall(width / 2, 0, 5, 0), wall(-width / 2, 0, width / 2, 0, 1.9, 3)] });

const DECK = (z: number) => 0.004 * z * z;
const HALF = (z: number) => (z < -6 ? 3 + (z + 6) * 0.625 : 3);
const HOLD = -2.4;
const CASTLE = 2.6;
/** Costado e popa, sem limite de altura. */
const HULL: readonly (readonly [number, number])[] = [
  [0.5, -10],
  [3, -6],
  [3, 10],
  [-3, 10],
  [-3, -6],
  [-0.5, -10],
];

/**
 * Navio de 20 x 6 m: convés com tosado, porão (escada pela abertura), sala com porta de 0,8 m
 * e castelo em cima dela (escada a estibordo e um trecho sem parapeito).
 */
export const TEST_SHIP: ShipNav = {
  floors: [
    { id: 'main', z0: -10, z1: 10, height: DECK, halfWidth: HALF, holes: [{ x0: -0.5, x1: 0.5, z0: -2, z1: 1 }] },
    { id: 'hold', z0: -6, z1: 6, height: () => HOLD, halfWidth: () => 3, holes: [] },
    { id: 'castle_0', z0: 6, z1: 10, height: () => CASTLE, halfWidth: () => 3, holes: [] },
  ],
  ramps: [
    { id: 'hold_stairs', axis: 'z', x0: -0.5, x1: 0.5, z0: -2, z1: 1, from: HOLD, to: DECK(1) },
    { id: 'castle_stairs', axis: 'z', x0: 1.8, x1: 2.6, z0: 3, z1: 6, from: DECK(3), to: CASTLE },
  ],
  walls: [
    ...HULL.map(([ax, az], i) => {
      const [bx, bz] = HULL[(i + 1) % HULL.length];
      return wall(ax, az, bx, bz, HOLD, 1000);
    }),
    // Antepara da sala, com a porta em x = -1,8.
    wall(-3, 6, -2.2, 6, DECK(6), CASTLE),
    wall(-1.4, 6, 3, 6, DECK(6), CASTLE),
    wall(-2.2, 6, -1.4, 6, DECK(6) + 1.9, CASTLE),
    // Parapeito do castelo, com um trecho aberto no centro e a chegada da escada.
    wall(-3, 6, -0.5, 6, CASTLE, CASTLE + 1),
    wall(0.5, 6, 1.7, 6, CASTLE, CASTLE + 1),
    wall(2.7, 6, 3, 6, CASTLE, CASTLE + 1),
    // Antepara de ré e de vante do porão.
    wall(-3, 6, 3, 6, HOLD, 0),
    wall(-3, -6, 3, -6, HOLD, 0),
  ],
  blocks: [
    { x0: -0.2, x1: 0.2, z0: -4.2, z1: -3.8, y0: HOLD, y1: 12 }, // mastro
    { x0: 1, x1: 1.8, z0: 3, z1: 3.8, y0: HOLD, y1: HOLD + 0.8 }, // caixote
    { x0: -2.9, x1: -2, z0: -3, z1: -2, y0: DECK(2.5), y1: DECK(2.5) + 0.9 }, // canhão
    { x0: 0.5, x1: 1.7, z0: 7.5, z1: 8.3, y0: DECK(8), y1: DECK(8) + 0.8 }, // mesa da sala
  ],
};
