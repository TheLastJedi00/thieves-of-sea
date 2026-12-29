import { PLAYER_RADIUS, STEP_HEIGHT, blocksBody, type NavSpace, type Resolved, type Support, type Vec3 } from '../player/nav';
import { LAND, type Land } from './land';
import type { Soil } from './soil';
import { inHole, NOTHING, SOLIDS, type PlacedPiece, type SolidPiece, type Solids } from './solids';

/** Folga das comparações de altura e de contato. */
const EPSILON = 1e-4;
/** Rodadas de empurrão entre peças e obstáculos vizinhos até desistir de achar um lugar livre. */
const MAX_PUSHES = 8;
/** Tronco ou pedra mais fino que isto não serve de apoio. */
const PERCH_RADIUS = 0.5;

/** Direções, passo e alcance com que se procura o céu, em metros. */
const SKY_RAYS = 16;
const SKY_STEP = 0.5;
const SKY_REACH = 24;

const ROCK: Soil = { kind: 'rock', heat: 0 };

type Ground = Pick<Land, 'terrainAt' | 'slopeAt' | 'soilAt'>;

/** A peça em que se está. */
export interface Inside {
  readonly piece: SolidPiece;
  /** Quanto céu se vê dali, de 0 (fundo de uma gruta) a 1 (sem teto). Calculado ao ser lido: basta algumas vezes por segundo. */
  readonly sky: number;
}

/** O mundo a pé: terreno, peças e obstáculos. */
export interface LandSpace extends NavSpace {
  /** Peça em que está quem tem os pés em (x, y, z), ou `null`. Em cima de uma gruta, não se está nela. */
  pieceAt(x: number, y: number, z: number): Inside | null;
}

/** O terreno debaixo do pé. A inclinação e o solo só são lidos por quem os pede. */
class TerrainSupport implements Support {
  readonly kind = 'terrain';
  readonly id = '';

  constructor(
    readonly y: number,
    private readonly land: Ground,
    private readonly pieces: readonly PlacedPiece[],
    private readonly x: number,
    private readonly z: number,
  ) {}

  get slope(): number {
    return this.land.slopeAt(this.x, this.z);
  }

  get soil(): Soil {
    return terrainSoil(this.land, this.pieces, this.x, this.y, this.z);
  }
}

/** Solo do terreno num ponto da superfície: o da peça que o cobre com `soilArea` ou o da folha. */
export function terrainSoil(land: Pick<Land, 'soilAt'>, pieces: readonly PlacedPiece[], x: number, y: number, z: number): Soil {
  for (const at of pieces) {
    const { soil, soilArea: area } = at.piece;
    const [px, pz] = [at.localX(x, z), at.localZ(x, z)];
    if (!soil || !area || px < area.x0 || px > area.x1 || pz < area.z0 || pz > area.z1) continue;
    // Com um piso dela ali embaixo, é uma gruta: o solo não é o de quem anda por cima.
    const own = supportOn(at, x, z, y, 0) ? null : soil(x, z);
    if (own) return own;
  }
  return land.soilAt(x, z);
}

/** O que uma peça oferece de apoio, com a altura ainda no espaço dela. */
const supportOn = ({ piece, space, localX, localZ }: PlacedPiece, x: number, z: number, feetY: number, step: number): Support | null =>
  space.supportAt(localX(x, z), localZ(x, z), feetY - piece.y, step);

const BARE: Pick<Solids, 'near'> = { near: () => NOTHING };

/** Piso, teto e colisão no mundo, com qualquer terreno. Sem `solids`, só há o terreno. */
export function landSpaceOf(land: Ground, { near } = BARE): LandSpace {
  // Um passo pergunta várias vezes pelo mesmo ponto.
  let [lastX, lastZ, lastHeight] = [NaN, NaN, 0];
  /** Altura do terreno, ou `-Infinity` num furo. */
  const surfaceAt = (x: number, z: number): number => {
    if (x === lastX && z === lastZ) return lastHeight;
    const y = land.terrainAt(x, z);
    [lastX, lastZ, lastHeight] = [x, z, near(x, z).holes.some((hole) => inHole(hole, x, y, z)) ? -Infinity : y];
    return lastHeight;
  };

  /** Se o corpo estaria dentro da rocha: com o terreno acima do pé, só há lugar no piso de uma peça. */
  const buried = (x: number, z: number, feetY: number, pieces: readonly PlacedPiece[]): boolean =>
    surfaceAt(x, z) > feetY + STEP_HEIGHT + EPSILON && !pieces.some((at) => supportOn(at, x, z, feetY, STEP_HEIGHT));

  const space: NavSpace = {
    supportAt(x, z, feetY, step) {
      const limit = feetY + step + EPSILON;
      const { pieces, obstacles } = near(x, z);
      const y = surfaceAt(x, z);
      let best: Support | null = y > -Infinity && y <= limit ? new TerrainSupport(y, land, pieces, x, z) : null;
      for (const at of pieces) {
        const found = supportOn(at, x, z, feetY, step);
        const { piece } = at;
        if (found && (!best || found.y + piece.y > best.y)) best = { ...found, y: found.y + piece.y, soil: piece.soil?.(x, z) ?? ROCK };
      }
      for (const { x: ox, z: oz, radius, y1 } of obstacles) {
        if (radius > PERCH_RADIUS && y1 <= limit && (!best || y1 > best.y) && Math.hypot(x - ox, z - oz) <= radius) best = { kind: 'block', id: '', y: y1, soil: ROCK };
      }
      return best;
    },

    ceilingAt(x, z, feetY, step) {
      const limit = feetY + step + EPSILON;
      const { pieces, obstacles } = near(x, z);
      const y = surfaceAt(x, z);
      let lowest = y > limit ? y : Infinity;
      for (const { piece, space, localX, localZ } of pieces) lowest = Math.min(lowest, space.ceilingAt(localX(x, z), localZ(x, z), feetY - piece.y, step) + piece.y);
      for (const { x: ox, z: oz, radius, y0 } of obstacles) if (y0 > limit && y0 < lowest && Math.hypot(x - ox, z - oz) <= radius) lowest = y0;
      return lowest;
    },

    resolve(x, z, feetY): Resolved {
      for (let i = 0; i < MAX_PUSHES; i++) {
        const { pieces, obstacles } = near(x, z);
        let clear = true;
        let pushed = false;
        for (const o of obstacles) {
          if (!blocksBody(o, feetY)) continue;
          const [dx, dz] = [x - o.x, z - o.z];
          const [distance, reach] = [Math.hypot(dx, dz), o.radius + PLAYER_RADIUS];
          if (distance >= reach - EPSILON) continue;
          // Bem no eixo do tronco, qualquer lado serve.
          const [ux, uz] = distance === 0 ? [1, 0] : [dx / distance, dz / distance];
          x = o.x + ux * reach;
          z = o.z + uz * reach;
          pushed = true;
        }
        for (const { piece, space, localX, localZ, worldX, worldZ } of pieces) {
          const [px, pz] = [localX(x, z), localZ(x, z)];
          const p = space.resolve(px, pz, feetY - piece.y);
          clear &&= p.clear;
          if (p.x === px && p.z === pz) continue;
          x = worldX(p.x, p.z);
          z = worldZ(p.x, p.z);
          pushed = true;
        }
        if (!pushed) return { x, z, clear: clear && !buried(x, z, feetY, pieces) };
      }
      return { x, z, clear: false };
    },

    crosses: (from, to) =>
      near(from.x, from.z).pieces.some(({ piece, space, localX, localZ }) => {
        const local = ({ x, y, z }: Vec3): Vec3 => ({ x: localX(x, z), y: y - piece.y, z: localZ(x, z) });
        return space.crosses(local(from), local(to));
      }),
  };

  return {
    ...space,
    pieceAt(x, y, z) {
      const { pieces } = near(x, z);
      const surface = pieces.length > 0 ? surfaceAt(x, z) : 0;
      for (const at of pieces) {
        const found = supportOn(at, x, z, y, STEP_HEIGHT);
        if (!found) continue;
        // Com o terreno entre o piso da peça e os pés, está-se em cima dela.
        if (surface > found.y + at.piece.y + STEP_HEIGHT && surface <= y + STEP_HEIGHT) continue;
        return {
          piece: at.piece,
          get sky() {
            return skyFrom(space, x, y, z);
          },
        };
      }
      return null;
    },
  };
}

/** Parte do céu que se vê debaixo de um teto, somada em volta: cada direção vale pela altura da boca que se vê nela. */
function skyFrom(space: NavSpace, x: number, y: number, z: number): number {
  const ceiling = space.ceilingAt(x, z, y, STEP_HEIGHT);
  if (ceiling === Infinity) return 1;
  let sky = 0;
  for (let ray = 0; ray < SKY_RAYS; ray++) {
    const angle = (2 * Math.PI * ray) / SKY_RAYS;
    let from: Vec3 = { x, y, z };
    let height = ceiling - y;
    for (let away = SKY_STEP; away <= SKY_REACH; away += SKY_STEP) {
      const to = { x: x + Math.sin(angle) * away, y, z: z - Math.cos(angle) * away };
      if (space.crosses(from, to)) break;
      // Dentro de um bloco ou da rocha, não se vê mais nada.
      const p = space.resolve(to.x, to.z, y);
      if (!p.clear || Math.hypot(p.x - to.x, p.z - to.z) >= PLAYER_RADIUS) break;
      const above = space.ceilingAt(to.x, to.z, y, STEP_HEIGHT);
      if (above === Infinity) {
        sky += height ** 2 / (height ** 2 + away ** 2);
        break;
      }
      height = Math.min(height, above - y);
      from = to;
    }
  }
  return sky / SKY_RAYS;
}

const WORLD = landSpaceOf(LAND, SOLIDS);

/** Piso, teto e colisão no mundo, em qualquer lugar do mapa. Não depende de ilha nenhuma estar carregada. */
export const landSpace = (): LandSpace => WORLD;
export const { pieceAt } = WORLD;
