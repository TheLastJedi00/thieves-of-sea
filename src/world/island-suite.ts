import { describe, expect, it } from 'vitest';
import type { Island } from './islands';
import { LAND, type Land } from './land';
import { digSpotsOf, findSpotsOf, harborOf, type Harbor, type Place } from './places';
import type { SoilKind } from './soil';

/** Medidas mínimas de um porto, em metros. */
export const HARBOR_RULES = {
  plaza: { width: 60, depth: 35, lowest: 2, highest: 3, unevenness: 0.3 },
  /** Do cais à esplanada, a pé, com a rampa em graus. */
  walk: { length: 60, slope: 25 },
  /** Água em volta do navio atracado. */
  berth: { depth: 8, radius: 40 },
  /** Do navio atracado ao cais. */
  quay: { nearest: 45, farthest: 60 },
  channel: { depth: 8, width: 40 },
  /** Água à frente do cais. */
  mooring: { depth: 5, away: 15 },
} as const;

/** Regras dos lugares de cavar: quantos por ilha, altura, inclinação em graus e espaço livre em volta. */
export const DIG_RULES = { fewest: 4, most: 8, lowest: 1, slope: 15, room: 1.5 } as const;
/** Areia, capim e terra, com os nomes que têm em cada região. */
const DIGGABLE: ReadonlySet<SoilKind> = new Set<SoilKind>(['sand', 'grass', 'forest', 'cinder', 'heath']);

/** Acima disto, em graus, o terreno não é chão. */
const WALKABLE = 40;

const degrees = (radians: number): number => (radians * 180) / Math.PI;
/** Ponto a `forward` metros no rumo do lugar e `side` metros à direita dele. */
const from = ({ x, z, heading }: Place, forward: number, side = 0): [number, number] => [
  x + Math.sin(heading) * forward + Math.cos(heading) * side,
  z - Math.cos(heading) * forward + Math.sin(heading) * side,
];
const between = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.z - b.z);
/** De `-half` a `half`, com as pontas, em passos de até `step`. */
const across = (half: number, step: number): number[] => {
  const count = Math.ceil((2 * half) / step);
  return Array.from({ length: count + 1 }, (_, i) => -half + (2 * half * i) / count);
};

/** O que falta ao porto para servir aos dez postos. Vazio se está tudo certo. */
export function harborProblems(island: Island, harbor: Harbor, { terrainAt }: Pick<Land, 'terrainAt'>): string[] {
  const { plaza: ground, walk, berth: water, quay: reach, channel, mooring } = HARBOR_RULES;
  const { berth, approach, quay, plaza } = harbor;
  const problems: string[] = [];
  const need = (fine: boolean, problem: string): void => {
    if (!fine) problems.push(problem);
  };
  const depth = (point: [number, number]): number => -terrainAt(...point);

  need(plaza.width >= ground.width && plaza.depth >= ground.depth, `esplanada de ${plaza.width} × ${plaza.depth} m`);
  const heights = across(plaza.depth / 2, 2).flatMap((forward) => across(plaza.width / 2, 2).map((side) => terrainAt(...from(plaza, forward, side))));
  const [low, high] = [Math.min(...heights), Math.max(...heights)];
  need(low >= ground.lowest && high <= ground.highest, `esplanada de ${low.toFixed(2)} a ${high.toFixed(2)} m de altura`);
  need(high - low <= ground.unevenness, `desnível de ${(high - low).toFixed(2)} m na esplanada`);

  // Em linha reta, do cais ao ponto mais próximo da esplanada.
  const [dx, dz] = [quay.x - plaza.x, quay.z - plaza.z];
  const [sin, cos] = [Math.sin(plaza.heading), Math.cos(plaza.heading)];
  const inside = (v: number, half: number): number => Math.min(half, Math.max(-half, v));
  const [ex, ez] = from(plaza, inside(dx * sin - dz * cos, plaza.depth / 2), inside(dx * cos + dz * sin, plaza.width / 2));
  const length = Math.hypot(ex - quay.x, ez - quay.z);
  need(length <= walk.length, `${length.toFixed(0)} m do cais à esplanada`);
  const steps = Math.max(1, Math.ceil(length / 2));
  let steepest = 0;
  let before = terrainAt(quay.x, quay.z);
  for (let i = 1; i <= steps; i++) {
    const height = terrainAt(quay.x + ((ex - quay.x) * i) / steps, quay.z + ((ez - quay.z) * i) / steps);
    steepest = Math.max(steepest, degrees(Math.atan(Math.abs(height - before) / (length / steps))));
    before = height;
  }
  need(steepest <= walk.slope, `rampa de ${steepest.toFixed(0)}° do cais à esplanada`);

  need(Math.abs(terrainAt(quay.x, quay.z)) <= 0.5, 'cais fora da linha da água');
  const away = between(berth, quay);
  need(away >= reach.nearest && away <= reach.farthest, `${away.toFixed(0)} m do navio ao cais`);
  const moored = depth(from(quay, mooring.away));
  need(moored >= mooring.depth, `${moored.toFixed(1)} m de água à frente do cais`);

  let shallowest = Infinity;
  for (const forward of across(water.radius, 2)) {
    for (const side of across(water.radius, 2)) if (Math.hypot(forward, side) <= water.radius) shallowest = Math.min(shallowest, depth(from(berth, forward, side)));
  }
  need(shallowest >= water.depth, `${shallowest.toFixed(1)} m de água em volta do navio`);

  const route = { x: approach.x, z: approach.z, heading: Math.atan2(berth.x - approach.x, approach.z - berth.z) };
  let shoalest = Infinity;
  for (let forward = 0; forward <= between(approach, berth); forward += 2) {
    for (const side of across(channel.width / 2, 2)) shoalest = Math.min(shoalest, depth(from(route, forward, side)));
  }
  need(shoalest >= channel.depth, `${shoalest.toFixed(1)} m de água no canal`);
  need(Math.hypot(approach.x - island.x, approach.z - island.z) >= island.radius + island.shoal, 'canal que não chega ao mar aberto');
  return problems;
}

/** O que há de errado com os pontos de achado. Se o ponto se alcança a pé, quem diz é a suíte de circulação. */
export function findProblems(island: Island, land: Pick<Land, 'terrainAt' | 'slopeAt'>): string[] {
  return findSpotsOf(island, land).flatMap(({ id, kind, x, y, z }) => {
    const problems: string[] = [];
    if (!/^[a-z]+(-[a-z]+)*\.[a-z]+(-[a-z]+)*\.[1-9]\d*$/.test(id)) problems.push(`${id}: nome fora do padrão`);
    if (Math.hypot(x - island.x, z - island.z) > island.radius + island.shoal) problems.push(`${id}: fora da ilha`);
    const ground = land.terrainAt(x, z);
    // Só na praia o piso é sempre o terreno; nos outros, pode ser o de uma peça.
    if (kind === 'beach' && Math.abs(y - ground) > 0.05) problems.push(`${id}: a ${(y - ground).toFixed(2)} m do chão`);
    if (kind === 'beach' && ground < 0) problems.push(`${id}: praia debaixo d'água`);
    if (Math.abs(y - ground) <= 0.05 && degrees(land.slopeAt(x, z)) > WALKABLE) problems.push(`${id}: numa encosta`);
    return problems;
  });
}

/** O que há de errado com os lugares de cavar. Planta, pedra e teto, quem confere é quem os põe. */
export function digProblems(island: Island, land: Pick<Land, 'terrainAt' | 'slopeAt' | 'soilAt'>): string[] {
  const { fewest, most, lowest, slope, room } = DIG_RULES;
  const spots = digSpotsOf(island, land);
  const problems = spots.length > 0 && (spots.length < fewest || spots.length > most) ? [`${spots.length} lugares de cavar`] : [];
  for (const { id, x, y, z } of spots) {
    if (y < lowest) problems.push(`${id}: a ${y.toFixed(1)} m do mar`);
    const steepest = Math.max(...across(room, room).flatMap((dx) => across(room, room).map((dz) => degrees(land.slopeAt(x + dx, z + dz)))));
    if (steepest > slope) problems.push(`${id}: inclinação de ${steepest.toFixed(0)}°`);
    const { kind } = land.soilAt(x, z);
    if (!DIGGABLE.has(kind)) problems.push(`${id}: em ${kind}`);
  }
  return problems;
}

export interface IslandSuiteOptions {
  readonly land?: Land;
  /** Cobra também o que falta: porto em todo posto, achado em toda ilha, e lugares de cavar nas médias e grandes. */
  readonly complete?: boolean;
  /** Quantos achados as ilhas somam. Zero: são postos sem nenhum, como os das Brasas. */
  readonly finds?: number;
}

/**
 * Portos, achados e lugares de cavar de um grupo de ilhas. Sem `complete`, confere só o que já está
 * escrito nos dados.
 */
export function describeIslands(title: string, islands: readonly Island[], { land = LAND, complete = false, finds }: IslandSuiteOptions = {}): void {
  describe(`Lugares: ${title}`, () => {
    it('todo porto tem as medidas de um posto', () => {
      for (const island of islands) {
        const harbor = harborOf(island);
        if (complete && island.kind === 'outpost') expect(harbor, island.name).not.toBeNull();
        if (harbor) expect(harborProblems(island, harbor, land), island.name).toEqual([]);
      }
    });

    it('os achados têm id único e lugar no chão', () => {
      const ids = islands.flatMap((island) => findSpotsOf(island, land).map(({ id }) => id));
      expect(new Set(ids).size).toBe(ids.length);
      if (finds !== undefined) expect(ids).toHaveLength(finds);
      for (const island of islands) {
        if (complete && finds !== 0) expect(island.finds?.length ?? 0, island.name).toBeGreaterThan(0);
        expect(findProblems(island, land), island.name).toEqual([]);
      }
    });

    it('os lugares de cavar são de 4 a 8 por ilha, em chão macio, seco e quase plano', () => {
      for (const island of islands) {
        const needed = island.kind === 'medium' || island.kind === 'large';
        if (complete && needed) expect(island.digs?.length ?? 0, island.name).toBeGreaterThan(0);
        expect(digProblems(island, land), island.name).toEqual([]);
      }
    });
  });
}
