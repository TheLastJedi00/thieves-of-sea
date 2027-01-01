import { clamp } from '../core/math';
import type { Ladder } from '../player/ladder';
import type { Vec3 } from '../player/nav';
import type { Station } from '../player/targeting';
import type { Fixtures } from '../world/fixtures';
import type { Island } from '../world/islands';
import type { Land } from '../world/land';
import type { RegionId } from '../world/map';
import { harborOf, type Harbor, type Place } from '../world/places';
import type { Obstacle, SolidPiece } from '../world/solids';
import { OUTPOSTS, type ClutterKind, type OutpostData, type Spot } from './data';
import { blocksOf, COUNTER, DECK_THICK, part, partPoint, SHOPS, type Part, type Quarter, type Shop } from './parts';

export { SHOPS, type Shop };

/**
 * Os postos avançados como peças do mapa: entram em `SOLID_SOURCES`, e dali saem piso, colisão, balas e o espaço que
 * as plantas deixam. Tudo é fixo: a pose de cada construção vem dos dados e do terreno.
 */

/** O cais: piso a 1,5 m da água, com 3 m de largura, do raso à ponta, a 40 m da linha da água se os dados não dizem outra coisa. */
export const PIER = { height: 1.5, width: 3, length: 40, bay: 4, ladderDepth: 1.2, side: 5 } as const;
/** O estrado da Feitoria, ao lado da raiz do cais, sobre o raso. */
const PLATFORM = { deep: 5.5, from: -6.2, to: -0.2 } as const;
/** As lojas: 6 × 5 m, com a frente aberta e um beiral a 3 m. */
export const SHOP = { width: 6, depth: 5, eaves: 3, sill: 0.1 } as const;
/** Quanto os alicerces entram no chão. */
const ROOT = 0.5;
/** Altura das mãos no alto da escada, acima do piso, e quanto para dentro se pisa. */
const HANDRAIL = 0.8;
const INBOARD = 0.7;
/** Altura da cumeeira acima do beiral: palha alta, chapa baixa, ardósia íngreme e telha no meio-termo. */
const RIDGE: Record<RegionId, number> = { palms: 2.6, embers: 1.1, crags: 2.9, middle: 1.7 };
/** Lojas com toldo na frente; com ele, e debaixo da palha, a placa sobe para cima do beiral. */
const AWNINGS: Partial<Record<RegionId, readonly Shop[]>> = { palms: ['grocer', 'dyer'], middle: ['grocer'] };
/** Se a placa fica em pé sobre o beiral, e não pendurada nele. */
export const signRaised = (region: RegionId, shop: Shop): boolean => region === 'palms' || (AWNINGS[region]?.includes(shop) ?? false);
/** Altura das luzes penduradas, debaixo do beiral. */
const HUNG = 2.45;

export type BuildingRole = 'pier' | 'shop' | 'landmark' | 'clutter';

/** O que o desenho lê de uma construção, no espaço dela. */
export interface BuildingPlan {
  readonly role: BuildingRole;
  readonly region: RegionId;
  readonly parts: readonly Part[];
}

export interface OutpostPiece extends SolidPiece {
  readonly building: BuildingPlan;
}

export const isOutpostPiece = (piece: SolidPiece): piece is OutpostPiece => 'building' in piece;

/** Um ponto de luz do posto, no mundo. */
export type LampSpot = readonly [x: number, y: number, z: number];

/** Um vendedor: atrás do balcão, de frente para quem chega. */
export interface VendorSpot extends Place {
  readonly shop: Shop;
  readonly y: number;
}

/** O posto inteiro, no mundo. */
export interface Outpost {
  readonly island: Island;
  /** Índice em `OUTPOSTS`, o mesmo dos postos de uso. */
  readonly index: number;
  readonly harbor: Harbor;
  readonly pieces: readonly OutpostPiece[];
  /** O cais primeiro: a ponta e a raiz. */
  readonly lamps: readonly LampSpot[];
  readonly vendors: readonly VendorSpot[];
  readonly fixtures: Required<Pick<Fixtures, 'stations' | 'ladders'>>;
}

const radians = (degrees: number): number => (degrees * Math.PI) / 180;
/** Ponto à direita (`x`) e para trás (`z`) de um lugar. */
const beside = ({ x, z, heading }: Place, right: number, back: number): { x: number; z: number } => ({
  x: x + right * Math.cos(heading) - back * Math.sin(heading),
  z: z + right * Math.sin(heading) + back * Math.cos(heading),
});

const span = (from: number, to: number, step: number): number[] => {
  const count = Math.max(1, Math.round((to - from) / step));
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
};

/** Uma loja, com o meio da frente do balcão em (x, z) e o piso em `y`. A frente é -Z antes do giro. */
function shopParts(shop: Shop, region: RegionId, x: number, y: number, z: number, turn: Quarter): Part[] {
  const { width: w, depth: d, eaves } = SHOP;
  const origin = part('base', x, y, z, { turn });
  const put = (kind: Part['kind'], px: number, py: number, pz: number, more: Partial<Part> = {}): Part => {
    const [ax, ay, az] = partPoint(origin, px, py, pz);
    return part(kind, ax, ay, az, { shop, ...more, turn: ((turn + (more.turn ?? 0)) % 4) as Quarter });
  };
  const shaded = AWNINGS[region]?.includes(shop) ?? false;
  const raised = signRaised(region, shop);
  return [
    put('wall', 0, 0, d / 2 - 0.1, { width: w, height: eaves }),
    // As paredes dos lados param no balcão: por ali também se sai.
    ...[-1, 1].map((side) => put('wall', side * (w / 2 - 0.1), 0, d / 4 - 0.1, { turn: 1, width: d / 2 - 0.2, height: eaves })),
    ...[-1, 1].map((side) => put('post', side * (w / 2 - 0.15), 0, -d / 2 + 0.15, { height: eaves, turn: side < 0 ? 0 : 2 })),
    put('counter', 0, 0, COUNTER_BACK),
    put('shelf', shop === 'dyer' ? 1.3 : -1.3, 0, d / 2 - 0.4, { width: 2.2 }),
    put('roof', 0, eaves, 0, { height: RIDGE[region] }),
    put('sign', 0, raised ? eaves + 0.3 : eaves - 0.75, raised ? -d / 2 - 0.5 : -d / 2 - 0.1),
    ...(shaded ? [put('awning', 0, 2.15, -d / 2 - 1.15)] : []),
    put('lamp', 1.2, HUNG, -0.9),
  ];
}

interface Site {
  readonly island: Island;
  readonly data: OutpostData;
  readonly ground: (x: number, z: number) => number;
}

/** Reúne as partes de uma construção numa peça do mapa. */
function building({ island }: Site, name: string, role: BuildingRole, { x, z, heading }: Place, y: number, parts: readonly Part[]): OutpostPiece {
  const place = { x, z, heading };
  const obstacles: Obstacle[] = [];
  for (const p of parts) {
    if (p.kind !== 'stake') continue;
    obstacles.push({ ...beside(place, p.x, p.z), radius: p.width / 2, y0: y + p.y, y1: y + p.y + p.height });
  }
  const soil = { kind: role === 'pier' || island.region === 'palms' ? 'sand' : 'rock', heat: 0 } as const;
  return {
    id: `${island.id}.${name}`, island: island.id, kind: 'outpost', x, y, z, heading,
    nav: { floors: [], ramps: [], walls: [], blocks: parts.flatMap(blocksOf) },
    obstacles, holes: [], soil: () => soil,
    building: { role, region: island.region, parts },
  };
}

/** Raiz do cais, na linha da água, de frente para o mar. */
const rootOf = ({ pier }: OutpostData, { quay }: Harbor): Place => ({ ...beside(quay, pier, 0), heading: quay.heading });

/** As três escadas, na ponta e nos dois lados: borda e direção para fora, no espaço do cais. */
const edgesOf = ({ length = PIER.length }: OutpostData): readonly { x: number; z: number; ox: number; oz: number; turn: Quarter }[] => [
  { x: 0, z: -length, ox: 0, oz: -1, turn: 0 },
  { x: -PIER.width / 2, z: -length + PIER.side, ox: -1, oz: 0, turn: 3 },
  { x: PIER.width / 2, z: -length + PIER.side, ox: 1, oz: 0, turn: 1 },
];

/** As escadas do cais, com o pé debaixo d'água. Não leem o terreno. */
function laddersOf({ id }: Island, data: OutpostData, harbor: Harbor): Ladder[] {
  const root = rootOf(data, harbor);
  return edgesOf(data).map(({ x, z, ox, oz }, i): Ladder => {
    const edge = beside(root, x, z);
    const beyond = beside(root, x + ox, z + oz);
    return {
      id: `${id}.cais.${i + 1}`,
      foot: { ...edge, y: -PIER.ladderDepth },
      top: { ...edge, y: PIER.height + HANDRAIL },
      out: { x: beyond.x - edge.x, y: 0, z: beyond.z - edge.z },
      landing: { ...beside(root, x - ox * INBOARD, z - oz * INBOARD), y: PIER.height },
    };
  });
}

/** A Feitoria olha para o cais, do lado de fora dele, longe do navio: o meio da frente dela, no espaço do cais. */
function buyerSpot({ pier }: OutpostData): { readonly out: number; readonly x: number; readonly z: number; readonly turn: Quarter } {
  const out = Math.sign(pier) || 1;
  return { out, x: out * (PIER.width / 2 + PLATFORM.deep - SHOP.depth / 2), z: (PLATFORM.from + PLATFORM.to) / 2, turn: out > 0 ? 3 : 1 };
}
/** O balcão, à frente do meio da loja, e a altura em que a mira o acha. */
const COUNTER_BACK = -0.5;
const COUNTER_AIM = COUNTER.height + 0.1;

/** Onde a Feitoria de uma ilha atende, e os lugares dos caixotes que ela entrega, na outra beira do cais. */
export interface Buyer {
  readonly counter: Readonly<Vec3>;
  readonly drops: readonly Readonly<Vec3>[];
}
/** Dois caixotes para cada navio do mapa, e a distância entre eles e da beira, em metros. */
const DROPS = 8;
const DROP_GAP = 0.95;
const DROP_EDGE = 0.5;

/** A Feitoria sem montar o posto nem ler o terreno: a API a procura a cada venda. `null`: a ilha não tem posto. */
export function buyerOf(island: Island): Buyer | null {
  const data = OUTPOSTS.find(({ id }) => id === island.id);
  const harbor = data && harborOf(island);
  if (!harbor) return null;
  const root = rootOf(data, harbor);
  const { out, x, z, turn } = buyerSpot(data);
  const [cx, , cz] = partPoint(part('base', x, 0, z, { turn }), 0, 0, COUNTER_BACK);
  return {
    counter: { ...beside(root, cx, cz), y: PIER.height + COUNTER_AIM },
    drops: Array.from({ length: DROPS }, (_, i) => ({ ...beside(root, -out * (PIER.width / 2 - DROP_EDGE), -1 - i * DROP_GAP), y: PIER.height })),
  };
}

/** O cais com a Feitoria e as estacas até o fundo. */
function pierOf(site: Site, harbor: Harbor): OutpostPiece {
  const { data, ground } = site;
  const { length = PIER.length } = data;
  const root = rootOf(data, harbor);
  const at = (x: number, z: number): { x: number; z: number } => beside(root, x, z);
  const under = (x: number, z: number): number => {
    const p = at(x, z);
    return ground(p.x, p.z);
  };
  const { height: top, width, bay } = PIER;
  const half = width / 2;

  // Em terra, o piso acaba onde o chão chega a ele.
  let inland = 0;
  while (inland < 16 && Math.min(under(-half, inland), under(0, inland), under(half, inland)) < top - 0.15) inland += 0.25;

  const parts: Part[] = [part('deck', 0, top, (inland - length) / 2, { width, depth: length + inland })];
  const stake = (x: number, z: number, up = top - DECK_THICK): void => {
    const foot = under(x, z) - ROOT;
    if (up - foot > ROOT + 0.1) parts.push(part('stake', x, foot, z, { height: up - foot }));
  };
  for (const z of span(-length + 0.3, Math.min(inland - 1, 0), bay)) for (const side of [-1, 1]) stake(side * (half - 0.25), z);

  const { out, ...buyer } = buyerSpot(data);
  const { deep, from, to } = PLATFORM;
  const middle = out * (half + deep / 2);
  parts.push(part('deck', middle, top, (from + to) / 2, { width: deep, depth: to - from }));
  for (const z of span(from + 0.3, to - 0.3, 3)) for (const away of [deep / 2, deep - 0.3]) stake(out * (half + away), z);
  parts.push(...shopParts('buyer', site.island.region, buyer.x, top, buyer.z, buyer.turn));

  // Luzes, guindaste e carga ao longo do piso, sem tomar a passagem.
  parts.push(
    part('lampPost', out * (half - 0.15), top, -length + 1.2),
    part('lampPost', out * (half - 0.15), top, -length / 2),
    part('hoist', out * (half - 0.2), top, -length + 9),
    part('barrels', out * (half - 0.35), top, -length + 14, { turn: 1 }),
    part('crates', out * (half - 0.4), top, -length / 2 + 4, { turn: 1, width: 1.6, height: 1.4, depth: 0.7 }),
  );

  // Em y, o espaço da peça é o do mundo.
  for (const { x, z, turn } of edgesOf(data)) parts.push(part('ladder', x, -PIER.ladderDepth, z, { turn, height: PIER.ladderDepth + top + HANDRAIL }));
  return building(site, 'cais', 'pier', root, 0, parts);
}

/** O terreno mais baixo e o mais alto debaixo de um retângulo. */
function underOf({ ground }: Site, place: Place, width: number, depth: number): { low: number; high: number } {
  const heights = span(-width / 2, width / 2, 1).flatMap((x) => span(-depth / 2, depth / 2, 1).map((z) => {
    const p = beside(place, x, z);
    return ground(p.x, p.z);
  }));
  return { low: Math.min(...heights), high: Math.max(...heights) };
}

/** Entre uma coisa e outra, ou nada ou espaço de sobra: num vão mais estreito que o corpo, quem salta fica entalado. */
const CLUTTER: Record<ClutterKind, readonly Part[]> = {
  cargo: [part('crates', -0.9, 0, 0), part('barrels', 0.64, 0, 0.1), part('crates', 0.2, 0, 0.74, { width: 1.5, height: 1.3, depth: 0.7 })],
  rest: [part('bench', 0, 0, 0.6), part('bench', 0, 0, -0.9), part('lampPost', 1.4, 0, -0.15)],
  laundry: [part('laundry', 0, 0, 0)],
  flag: [part('flag', 0, 0, 0)],
};
const extentOf = (parts: readonly Part[]): [width: number, depth: number] => {
  const blocks = parts.flatMap(blocksOf);
  return [2 * Math.max(...blocks.map(({ x0, x1 }) => Math.max(-x0, x1))), 2 * Math.max(...blocks.map(({ z0, z1 }) => Math.max(-z0, z1)))];
};

function outpostOf(island: Island, index: number, land: Pick<Land, 'terrainAt'>): Outpost {
  const data = OUTPOSTS[index];
  const harbor = harborOf(island);
  if (!harbor) throw new Error(`${island.name} não tem porto`);
  const site: Site = { island, data, ground: land.terrainAt };
  const { plaza } = harbor;
  const spot = ({ x, z, turn = 0 }: Spot): Place => ({ ...beside(plaza, x, z), heading: plaza.heading + radians(turn) });

  const pieces: OutpostPiece[] = [pierOf(site, harbor)];

  for (const shop of ['grocer', 'dyer'] as const) {
    const place = spot(data[shop]);
    const { low, high } = underOf(site, place, SHOP.width, SHOP.depth);
    const y = high + SHOP.sill;
    const base = part('base', 0, 0, 0, { width: SHOP.width, depth: SHOP.depth, height: y - low + ROOT });
    pieces.push(building(site, shop === 'grocer' ? 'armazem' : 'atelie', 'shop', place, y, [base, ...shopParts(shop, island.region, 0, 0, 0, 0)]));
  }

  const { landmark } = data;
  if (landmark) {
    const place = spot(landmark);
    const mark = part(landmark.kind, 0, 0, 0);
    if (landmark.kind === 'stiltRow') {
      // Sobre a água, com as estacas até o fundo.
      const parts = [mark];
      for (const n of [-1, 0, 1]) {
        for (const sx of [-1.6, 1.6]) {
          for (const sz of [-1.6, 1.6]) {
            const x = n * (mark.width / 3) + sx;
            const p = beside(place, x, sz);
            const foot = land.terrainAt(p.x, p.z) - ROOT;
            parts.push(part('stake', x, foot, sz, { height: 2.4 - foot }));
          }
        }
      }
      pieces.push(building(site, 'marco', 'landmark', place, 0, parts));
    } else {
      pieces.push(building(site, 'marco', 'landmark', place, underOf(site, place, mark.width, mark.depth).low, [mark]));
    }
  }
  data.clutter.forEach((clutter, n) => {
    const place = spot(clutter);
    const parts = CLUTTER[clutter.kind];
    pieces.push(building(site, `canto.${n + 1}`, 'clutter', place, underOf(site, place, ...extentOf(parts)).low, parts));
  });

  // Luzes, balcões e vendedores saem das partes, já no mundo.
  const lamps: LampSpot[] = [];
  const counters: VendorSpot[] = [];
  const stations: Station[] = [];
  let next = 0;
  for (const piece of pieces) {
    for (const p of piece.building.parts) {
      const inWorld = (px: number, py: number, pz: number): { x: number; y: number; z: number } => {
        const [x, y, z] = partPoint(p, px, py, pz);
        return { ...beside(piece, x, z), y: piece.y + y };
      };
      if (p.kind === 'lamp' || p.kind === 'lampPost') {
        const { x, y, z } = inWorld(0, p.kind === 'lamp' ? p.height / 2 : p.height - 0.1, 0);
        lamps.push([x, y, z]);
      }
      if (p.kind === 'counter') {
        const shop = SHOPS[next++];
        stations.push({ kind: shop, index, position: inWorld(0, COUNTER_AIM, 0), room: null });
        const { x, y, z } = inWorld(0, 0, 1.1);
        counters.push({ shop, x, y, z, heading: piece.heading + (p.turn * Math.PI) / 2 });
      }
    }
  }
  return { island, index, harbor, pieces, lamps, vendors: counters, fixtures: { stations, ladders: laddersOf(island, data, harbor) } };
}

const BUILT = new WeakMap<Pick<Land, 'terrainAt'>, Map<string, Outpost>>();

/** O posto de uma ilha, montado uma vez por terreno, ou `null` se ela não tem um. */
export function outpostAt(island: Island, land: Pick<Land, 'terrainAt'>): Outpost | null {
  const index = OUTPOSTS.findIndex(({ id }) => id === island.id);
  if (index < 0) return null;
  let known = BUILT.get(land);
  if (!known) BUILT.set(land, (known = new Map()));
  let outpost = known.get(island.id);
  if (!outpost) known.set(island.id, (outpost = outpostOf(island, index, land)));
  return outpost;
}

/** Escadas e balcões do posto de uma ilha. Os balcões leem o terreno, e só se montam com alguém perto. */
export function outpostFixtures(island: Island, land: Pick<Land, 'terrainAt'>): Fixtures | null {
  const data = OUTPOSTS.find(({ id }) => id === island.id);
  const harbor = data && harborOf(island);
  if (!harbor) return null;
  const { x, z } = harbor.plaza;
  return {
    area: { x, z, radius: 70 },
    ladders: laddersOf(island, data, harbor),
    get stations() {
      return outpostAt(island, land)!.fixtures.stations;
    },
  };
}

/** As construções de uma ilha, para `SOLID_SOURCES`. */
export const outpostPieces = (island: Island, land: Pick<Land, 'terrainAt'>): readonly OutpostPiece[] => outpostAt(island, land)?.pieces ?? [];

/** Quanto falta ou sobra de chão debaixo de cada construção, para os testes. */
export const footingProblems = ({ pieces, island }: Outpost, { terrainAt }: Pick<Land, 'terrainAt'>): string[] =>
  pieces.flatMap((piece) =>
    piece.building.parts.flatMap((p) => {
      if (p.y > 0.01 || p.kind === 'deck' || p.kind === 'ladder' || p.kind === 'stiltRow' || piece.building.role === 'pier' || p.kind === 'lamp' || p.kind === 'sign') return [];
      const over = blocksOf(p).filter(({ y0 }) => y0 <= 0);
      return over.flatMap(({ x0, x1, z0, z1, y0 }) =>
        [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].flatMap(([x, z]) => {
          const at = beside(piece, x, z);
          const gap = piece.y + y0 - terrainAt(at.x, at.z);
          // O que fica sobre o alicerce da loja não toca o chão.
          if (piece.building.role === 'shop' && p.kind !== 'base') return [];
          const deepest = p.kind === 'base' ? -1.2 : -0.35;
          return gap > 0.05 || gap < deepest ? [`${island.id}: ${p.kind} de ${piece.id} a ${clamp(gap, -9, 9).toFixed(2)} m do chão`] : [];
        }),
      );
    }),
  );
