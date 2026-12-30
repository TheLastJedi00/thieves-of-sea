import { lerp } from '../core/math';
import { PLAYER_RADIUS } from '../player/nav';
import type { Area, Island } from './islands';
import { landWith, type Land } from './land';
import { lavaEdge } from './lava';
import { pathDistance } from './path';
import { lot, seedOf } from './random';
import { shaded, SOIL_LAYERS, type SoilPainter } from './soil';
import { cornersOf, placed, SOLID_SOURCES, type Obstacle, type PlacedPiece, type SolidSources } from './solids';
import { finish, type Work } from './work-queue';

/**
 * O que nasce nas ilhas. As palmeiras vêm em três curvaturas, e as pedras, em seis formas: três
 * arredondadas e três lascadas das falésias. `cairn` é o marco de pedras empilhadas dos caminhos. */
export const PLANT_KINDS = ['palm', 'uprightPalm', 'bentPalm', 'tree', 'mangrove', 'fern', 'bush', 'grass', 'flowers', 'boulder', 'flatRock', 'crag', 'coral',
  // Mar das Brasas.
  'burntGrass', 'redFern', 'heather', 'succulent', 'snag', 'log', 'windTree', 'shards', 'sulfur', 'pumice',
  // Mar dos Rochedos.
  'block', 'slate', 'shard', 'cairn', 'pine', 'moorHeather', 'heathGrass', 'kelp'] as const;
export type PlantKind = (typeof PLANT_KINDS)[number];

/** Parte sólida, no tamanho 1: um cilindro no pé. */
interface Trunk {
  readonly radius: number;
  readonly height: number;
}

export interface Habit {
  /** Alturas do chão em que nasce, em metros acima do mar. */
  readonly lowest: number;
  readonly highest: number;
  /** Tamanhos, em vezes o do modelo. */
  readonly size: readonly [least: number, most: number];
  /** Sem ele, não barra ninguém. */
  readonly trunk?: Trunk;
  /** Raio da copa e quanto ela escurece o chão, de 0 a 1. */
  readonly crown?: { readonly radius: number; readonly shade: number };
}

const PALM: Habit = { lowest: 0.7, highest: Infinity, size: [0.8, 1.2], trunk: { radius: 0.24, height: 6 }, crown: { radius: 2.6, shade: 0.55 } };
const plain = (lowest: number, size: Habit['size']): Habit => ({ lowest, highest: Infinity, size });
const rock = (radius: number, height: number, size: Habit['size']): Habit => ({ lowest: -1.5, highest: Infinity, size, trunk: { radius, height } });

export const HABITS: Readonly<Record<PlantKind, Habit>> = {
  palm: PALM,
  uprightPalm: { ...PALM, size: [0.9, 1.35] },
  // O tronco sai quase deitado: só o pé barra.
  bentPalm: { ...PALM, size: [0.85, 1.1], trunk: { radius: 0.24, height: 1.6 } },
  tree: { lowest: 2, highest: Infinity, size: [0.8, 1.3], trunk: { radius: 0.32, height: 5 }, crown: { radius: 3.4, shade: 0.9 } },
  mangrove: { lowest: -0.5, highest: 0.9, size: [0.8, 1.2], trunk: { radius: 0.5, height: 4 }, crown: { radius: 2.9, shade: 0.8 } },
  fern: plain(1.8, [0.7, 1.2]),
  bush: plain(1.2, [0.7, 1.25]),
  grass: plain(1.5, [0.7, 1.2]),
  flowers: plain(1.8, [0.8, 1.2]),
  boulder: rock(0.85, 0.95, [0.7, 1.7]),
  flatRock: rock(1.05, 0.5, [0.7, 1.6]),
  crag: rock(0.75, 1.7, [0.8, 1.8]),
  coral: { lowest: -6, highest: -0.9, size: [0.7, 1.6] },
  burntGrass: plain(1.5, [0.7, 1.25]),
  redFern: plain(1.8, [0.7, 1.25]),
  heather: plain(1.8, [0.7, 1.25]),
  // Só perto do mar.
  succulent: { lowest: 1.2, highest: 18, size: [0.7, 1.3] },
  snag: { lowest: 1.5, highest: Infinity, size: [0.75, 1.3], trunk: { radius: 0.2, height: 2.2 } },
  // O meio do tronco caído: nas pontas, passa-se por cima.
  log: { lowest: 1.5, highest: Infinity, size: [0.85, 1.2], trunk: { radius: 0.62, height: 0.34 } },
  windTree: { lowest: 2.5, highest: Infinity, size: [0.8, 1.35], trunk: { radius: 0.27, height: 2.4 }, crown: { radius: 2.4, shade: 0.7 } },
  shards: { lowest: 0.6, highest: Infinity, size: [0.95, 1.7], trunk: { radius: 0.38, height: 1.4 } },
  sulfur: plain(0.8, [0.6, 1.3]),
  pumice: rock(0.85, 0.8, [0.7, 1.9]),
  // De 2 a 4 m.
  pine: { lowest: 1.5, highest: Infinity, size: [0.68, 1.25], trunk: { radius: 0.17, height: 2 }, crown: { radius: 1.6, shade: 0.7 } },
  moorHeather: plain(2, [0.7, 1.25]),
  heathGrass: plain(1.8, [0.7, 1.25]),
  // Da linha d'água à faixa molhada.
  kelp: { lowest: -0.2, highest: 1, size: [0.7, 1.3] },
  block: rock(0.85, 1.15, [0.6, 1.8]),
  slate: rock(1.05, 0.36, [0.6, 1.8]),
  shard: rock(0.6, 1.7, [0.6, 1.8]),
  // Fino demais para servir de apoio.
  cairn: { lowest: 0.3, highest: Infinity, size: [1, 1], trunk: { radius: 0.42, height: 1.05 } },
};

/**
 * Mancha de plantas ou de pedras. Pode passar da costa, da trilha e da esplanada: cada espécie só pega
 * onde vive, e nada nasce onde se passa.
 */
export interface PlantPatch extends Area {
  /** Uma espécie, ou várias com o peso de cada uma. */
  readonly kinds: PlantKind | Readonly<Partial<Record<PlantKind, number>>>;
  /** Uma planta a cada tantos metros quadrados. */
  readonly every: number;
  /** Tamanhos, em vezes o do modelo, no lugar dos da espécie. */
  readonly size?: readonly [least: number, most: number];
  /** Rumo para onde o vento de sempre as entortou, em graus, com pouca variação. Sem ele, cada uma tem o seu. */
  readonly lean?: number;
}

/** Uma planta posta à mão. */
export interface PlantSpot {
  readonly kind: PlantKind;
  /** A partir do centro da ilha. */
  readonly x: number;
  readonly z: number;
  readonly size?: number;
  /** Rumo para onde se inclina, em graus de bússola. */
  readonly turn?: number;
}

/** As plantas de uma ilha, em listas de números: uma ilha grande tem milhares. */
export interface Plants {
  readonly count: number;
  /** Índice em `PLANT_KINDS`. */
  readonly kind: Uint8Array;
  /** A partir do centro da ilha; a altura é a do terreno no mundo. */
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly size: Float32Array;
  /** Rumo, em radianos. */
  readonly turn: Float32Array;
}

/** Acima disto nada nasce. */
const STEEPEST = (35 * Math.PI) / 180;
/** Pedra ou tronco mais largo que isto, em metros de raio, pede chão andável em toda a volta: contra um barranco, prenderia quem caísse entre os dois. */
const BROAD = 0.5;
const AROUND = Array.from({ length: 12 }, (_, i) => [Math.sin((Math.PI * i) / 6), Math.cos((Math.PI * i) / 6)] as const);
/** Passagem que sobra entre dois troncos ou pedras, em metros: o corpo tem 0,5 m, e assim nada vira cercado. */
export const PASSAGE = 1;
/** Espaço livre em volta da beira da trilha, da linha do caminho ao alto, da esplanada, das peças, dos lugares de cavar, dos achados e da lava viva, em metros. */
export const CLEAR = { trail: 0.4, climb: 1.2, plaza: 1.5, piece: 1, hole: 3, dig: 1.6, find: 2.1, lava: 4 } as const;
/** Quanto cada planta sai do meio do quadrado dela, em partes dele. */
const JITTER = 0.8;
/** Variação do rumo das que o vento entortou, em radianos. */
const LEAN_SPREAD = 0.7;
/** Candidatos por fatia da fila de carga. */
const SLICE = 24;
/** Lado das células em que se procuram os troncos vizinhos, em metros. */
const BIN = 4;
const keyOf = (i: number, j: number): number => (i + 0x8000) * 0x10000 + (j + 0x8000);

/** Diz se um círculo, a partir do centro da ilha, está fora de tudo o que precisa ficar livre. */
function clearanceIn(island: Island, land: Land, sources: SolidSources): (x: number, z: number, radius: number) => boolean {
  const { trails = [], climbs = [], plaza, digs = [], finds = [], lava = [], needles = [], radius: reach, shoal } = island;
  // O solo traz a sombra das copas, que sai daqui: uma peça que o lesse voltaria a esta conta sem fim.
  const bare: Land = { ...land, soilAt: () => ({ kind: 'sand', heat: 0 }) };
  const pieces = sources.pieces.flatMap((source) => [...source(island, bare)]).map(placed);
  const facing = ((plaza?.turn ?? 0) * Math.PI) / 180;
  const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
  // Uma gruta está debaixo da terra: só a boca precisa de espaço.
  const buildings = pieces.filter(({ piece }) => piece.kind !== 'grotto').map((piece) => ({ piece, ...circleOf(piece) }));
  const holes = pieces.flatMap(({ piece }) => piece.holes);
  const near = (x: number, z: number, px: number, pz: number, distance: number): boolean => (x - px) ** 2 + (z - pz) ** 2 < distance ** 2;

  return (x, z, radius) => {
    if (Math.hypot(x, z) + radius > reach + shoal) return false;
    if (trails.some(({ path, width }) => pathDistance(path, x, z) < width / 2 + CLEAR.trail + radius)) return false;
    // Quem sobe pelo vale não dá com um bloco no meio do caminho.
    if (radius > 0 && climbs.some(({ path }) => pathDistance(path, x, z) < CLEAR.climb + radius)) return false;
    if (plaza) {
      const [dx, dz] = [x - plaza.x, z - plaza.z];
      const margin = CLEAR.plaza + radius;
      if (Math.abs(dx * sin - dz * cos) < plaza.depth / 2 + margin && Math.abs(dx * cos + dz * sin) < plaza.width / 2 + margin) return false;
    }
    if (lava.length > 0 && lavaEdge(lava, x, z) < CLEAR.lava + radius) return false;
    if (digs.some(([dx, dz]) => near(x, z, dx, dz, CLEAR.dig + radius))) return false;
    if (finds.some((find) => near(x, z, find.x, find.z, CLEAR.find + radius))) return false;
    if (needles.some((needle) => near(x, z, needle.x, needle.z, needle.radius + CLEAR.piece + radius))) return false;
    const [wx, wz] = [island.x + x, island.z + z];
    for (const { piece: { area, localX, localZ }, x: cx, z: cz, radius: around } of buildings) {
      const margin = CLEAR.piece + radius;
      if (!near(wx, wz, cx, cz, around + margin)) continue;
      const [px, pz] = [localX(wx, wz), localZ(wx, wz)];
      if (px > area.x0 - margin && px < area.x1 + margin && pz > area.z0 - margin && pz < area.z1 + margin) return false;
    }
    return !holes.some((hole) => near(wx, wz, hole.x, hole.z, Math.hypot(hole.width, hole.depth) / 2 + CLEAR.hole + radius));
  };
}

function circleOf(piece: PlacedPiece): { x: number; z: number; radius: number } {
  const corners = cornersOf(piece);
  const [x, z] = [0, 1].map((k) => corners.reduce((sum, corner) => sum + corner[k], 0) / corners.length);
  return { x, z, radius: Math.max(...corners.map((corner) => Math.hypot(corner[0] - x, corner[1] - z))) };
}

/** Marcos dos caminhos: um a cada tantos metros, ao lado deles, e quanto se procura adiante por um lugar livre. */
export const CAIRNS = { every: 40, beside: 2.2, search: 14 } as const;

/** Põe os marcos de pedra dos caminhos de uma ilha. `put` diz se o lugar serviu. */
function markClimbs({ climbs = [] }: Island, put: (x: number, z: number) => boolean): void {
  for (const { path } of climbs) {
    // O primeiro fica logo acima da praia.
    let next = CAIRNS.every / 4;
    let walked = 0;
    for (let i = 1; i < path.length; i++) {
      const [[ax, az], [bx, bz]] = [path[i - 1], path[i]];
      const length = Math.hypot(bx - ax, bz - az);
      const [ux, uz] = [(bx - ax) / length, (bz - az) / length];
      for (let along = 0; along < length; along += 1) {
        const at = walked + along;
        if (at < next) continue;
        const [x, z] = [ax + ux * along, az + uz * along];
        if ([1, -1].some((side) => put(x - uz * side * CAIRNS.beside, z + ux * side * CAIRNS.beside)) || at > next + CAIRNS.search) next = at + CAIRNS.every;
      }
      walked += length;
    }
  }
}

/** Preenche as manchas de uma ilha, em fatias. */
function* grow(island: Island, sources: SolidSources): Work<Plants> {
  const { patches = [], spots = [] } = island.plants ?? {};
  const found: { kind: PlantKind; x: number; y: number; z: number; size: number; turn: number }[] = [];
  if (patches.length + spots.length + (island.climbs?.length ?? 0) > 0) {
    // Só esta ilha: a conta não depende de vizinha nem de folha carregada.
    const land = landWith([island]);
    const isClear = clearanceIn(island, land, sources);
    // Pôr as peças no lugar já é uma fatia.
    yield;
    const seed = seedOf(island.id);
    const trunks = new Map<number, { x: number; z: number; radius: number }[]>();

    const isApart = (x: number, z: number, radius: number, gap: number): boolean => {
      const [i, j] = [Math.floor(x / BIN), Math.floor(z / BIN)];
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          for (const other of trunks.get(keyOf(i + di, j + dj)) ?? []) if ((x - other.x) ** 2 + (z - other.z) ** 2 < (radius + other.radius + gap) ** 2) return false;
        }
      }
      return true;
    };
    const plant = (kind: PlantKind, x: number, z: number, size: number, turn: number): boolean => {
      const { lowest, highest, trunk } = HABITS[kind];
      const radius = (trunk?.radius ?? 0) * size;
      if (!isClear(x, z, radius) || !isApart(x, z, radius, trunk ? PASSAGE : 0)) return false;
      const [wx, wz] = [island.x + x, island.z + z];
      const y = land.terrainAt(wx, wz);
      if (y < lowest || y > highest || land.slopeAt(wx, wz) > STEEPEST) return false;
      if (radius > BROAD && AROUND.some(([sin, cos]) => land.slopeAt(wx + (radius + PLAYER_RADIUS) * sin, wz + (radius + PLAYER_RADIUS) * cos) > STEEPEST)) return false;
      found.push({ kind, x, y, z, size, turn });
      if (!trunk) return true;
      const key = keyOf(Math.floor(x / BIN), Math.floor(z / BIN));
      const bin = trunks.get(key);
      if (bin) bin.push({ x, z, radius });
      else trunks.set(key, [{ x, z, radius }]);
      return true;
    };

    markClimbs(island, (x, z) => (island.climbs ?? []).every(({ path }) => pathDistance(path, x, z) > CAIRNS.beside - 0.1) && plant('cairn', x, z, 1, 2 * Math.PI * lot(seed, Math.round(x), Math.round(z), 91)));
    for (const { kind, x, z, size = 1, turn } of spots) plant(kind, x, z, size, turn === undefined ? 2 * Math.PI * lot(seed, Math.round(x), Math.round(z), 90) : (turn * Math.PI) / 180);
    // Primeiro o que barra a passagem; depois, o que nasce em volta.
    for (const solid of [true, false]) {
      for (const [n, patch] of patches.entries()) {
        const { x, z, radius, across = radius, turn = 0, every, lean } = patch;
        const kinds = Object.entries(typeof patch.kinds === 'string' ? { [patch.kinds]: 1 } : patch.kinds) as [PlantKind, number][];
        if (kinds.every(([kind]) => Boolean(HABITS[kind].trunk) !== solid)) continue;
        const total = kinds.reduce((sum, [, weight]) => sum + weight, 0);
        const pick = (share: number): PlantKind => {
          let left = share * total;
          return (kinds.find(([, weight]) => (left -= weight) < 0) ?? kinds[kinds.length - 1])[0];
        };
        const own = seed + 7919 * (n + 1);
        const side = Math.sqrt(every);
        const count = Math.ceil(Math.max(radius, across) / side);
        const [sin, cos] = [Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180)];
        let tried = 0;
        for (let i = -count; i <= count; i++) {
          for (let j = -count; j <= count; j++) {
            // Uma fila sim, outra não, meio passo adiante: nenhum alinhamento atravessa a mancha.
            const dx = (i + (lot(own, i, j, 0) - 0.5) * JITTER) * side;
            const dz = (j + (i & 1) / 2 + (lot(own, i, j, 1) - 0.5) * JITTER) * side;
            // A beira é irregular.
            if (((dx * sin - dz * cos) / radius) ** 2 + ((dx * cos + dz * sin) / across) ** 2 > 1 - 0.3 * lot(own, i, j, 2)) continue;
            const kind = pick(lot(own, i, j, 3));
            if (Boolean(HABITS[kind].trunk) !== solid) continue;
            plant(kind, x + dx, z + dz, lerp(...(patch.size ?? HABITS[kind].size), lot(own, i, j, 4)), lean === undefined ? 2 * Math.PI * lot(own, i, j, 5) : (lean * Math.PI) / 180 + LEAN_SPREAD * (lot(own, i, j, 5) - 0.5));
            if (++tried % SLICE === 0) yield;
          }
        }
      }
    }
  }
  const list = (pick: (plant: (typeof found)[number]) => number): Float32Array => Float32Array.from(found, pick);
  return {
    count: found.length,
    kind: Uint8Array.from(found, ({ kind }) => PLANT_KINDS.indexOf(kind)),
    x: list(({ x }) => x), y: list(({ y }) => y), z: list(({ z }) => z),
    size: list(({ size }) => size), turn: list(({ turn }) => turn),
  };
}

const KNOWN = new WeakMap<Island, Plants>();

/** As plantas de uma ilha, em fatias, para a fila de carga: depois disto, `plantsOf` responde na hora. */
export function* growing(island: Island): Work<Plants> {
  let plants = KNOWN.get(island);
  if (!plants) KNOWN.set(island, (plants = yield* grow(island, SOLID_SOURCES)));
  return plants;
}

/** As plantas e pedras de uma ilha: sempre as mesmas, em qualquer cliente. */
export const plantsOf = (island: Island): Plants => finish(growing(island));
/** O mesmo, com outras peças no caminho, para os testes. */
export const plantsAmong = (island: Island, sources: SolidSources): Plants => finish(grow(island, sources));

/** Troncos e pedras, que barram o corpo e o casco. */
export function trunksOf(island: Island, plants: Plants = plantsOf(island)): Obstacle[] {
  const trunks: Obstacle[] = [];
  for (let i = 0; i < plants.count; i++) {
    const { trunk } = HABITS[PLANT_KINDS[plants.kind[i]]];
    if (!trunk) continue;
    const [y, size] = [plants.y[i], plants.size[i]];
    trunks.push({ x: island.x + plants.x[i], z: island.z + plants.z[i], radius: trunk.radius * size, y0: y - 0.5, y1: y + trunk.height * size });
  }
  return trunks;
}

/** Lado das células em que se procuram as copas de um nó do solo, em metros. */
const SHADE_BIN = 16;
/** Os nós do solo ficam a até 8 m um do outro: a sombra passa um pouco da copa, para nenhuma se perder entre eles. */
const SHADE_SPREAD = 1.5;

/** Escurece o solo embaixo das copas. */
export function canopyShade(island: Island, plants: Plants = plantsOf(island)): SoilPainter | null {
  const bins = new Map<number, number[]>();
  for (let i = 0; i < plants.count; i++) {
    const { crown } = HABITS[PLANT_KINDS[plants.kind[i]]];
    if (!crown) continue;
    const reach = crown.radius * plants.size[i] + SHADE_SPREAD;
    const [x, z] = [plants.x[i], plants.z[i]];
    // Cada copa entra em toda célula que toca.
    for (let a = Math.floor((x - reach) / SHADE_BIN); a <= Math.floor((x + reach) / SHADE_BIN); a++) {
      for (let b = Math.floor((z - reach) / SHADE_BIN); b <= Math.floor((z + reach) / SHADE_BIN); b++) {
        const bin = bins.get(keyOf(a, b));
        if (bin) bin.push(i);
        else bins.set(keyOf(a, b), [i]);
      }
    }
  }
  if (bins.size === 0) return null;
  return (site, node) => {
    const [x, z] = [site.x - island.x, site.z - island.z];
    let light = 1;
    for (const i of bins.get(keyOf(Math.floor(x / SHADE_BIN), Math.floor(z / SHADE_BIN))) ?? []) {
      const { radius, shade } = HABITS[PLANT_KINDS[plants.kind[i]]].crown!;
      const away = Math.hypot(x - plants.x[i], z - plants.z[i]) / (radius * plants.size[i] + SHADE_SPREAD);
      if (away < 1) light *= 1 - shade * (1 - away * away);
    }
    return light < 1 ? shaded(island.region, node, 1 - light) : node;
  };
}

SOIL_LAYERS.push((island) => canopyShade(island));
