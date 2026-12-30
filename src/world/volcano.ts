import { invLerp, lerp, mod, smoothstep } from '../core/math';
import { ISLANDS, type Island, type LavaRun } from './islands';
import { LAND, type Land } from './land';
import { grottoPiece, sectionAt } from './pieces/grotto';
import { lot, seedOf } from './random';
import { placed } from './solids';

/**
 * Vulcões ativos: atividade, bocas, colunas e brilhos. Só ambiente, tirado do relógio do mar e dos dados das
 * ilhas: igual para todos, sem nada a transmitir. As partículas ficam em `src/effects/volcanoes.ts`.
 */
export interface Activity {
  /** Força da coluna: 0,6 na calma e 1 no sopro. */
  readonly smoke: number;
  /** Pulso do brilho: de 0,7 a 1 na calma e 1,3 no sopro. */
  readonly glow: number;
  /** Faíscas, de 0 a 1: só no sopro. */
  readonly sparks: number;
}

/** Coluna de fumaça. Cada partícula sobe `rise·t − brake·t²/2` metros, e o vento em que nasceu a leva. */
export interface ColumnShape {
  /** Partículas no ar, e quanto vive cada uma, em segundos. */
  readonly count: number;
  readonly life: number;
  readonly rise: number;
  readonly brake: number;
  /** Largura no começo e no fim, em metros, no auge do sopro. */
  readonly width: readonly [from: number, to: number];
  /** Até onde se vê, em metros. Nos últimos 10%, ela se desfaz. */
  readonly reach: number;
  readonly tint: readonly [r: number, g: number, b: number];
}

interface Habit {
  /** Minutos entre dois sopros. Nenhum divide os 24 do dia. */
  readonly cycle?: number;
  readonly column?: ColumnShape;
  /** Brilho da boca à noite: até onde se vê e o maior raio do halo, em metros. */
  readonly glow?: { readonly reach: number; readonly halo: number };
  /** Fumarolas amarelas. */
  readonly sulfur?: boolean;
}

/** O marco do mapa. */
export const LANDMARK_ID = 'monte-trovao';

/** O que cada vulcão tem. A posição da boca, da lava e das fumarolas vem dos dados da ilha. */
const HABITS: Readonly<Record<string, Habit>> = {
  [LANDMARK_ID]: {
    cycle: 7,
    // O canto mais longe do mapa fica a 11,1 km: a coluna só começa a se desfazer depois dele.
    column: { count: 32, life: 70, rise: 6, brake: 0.07, width: [14, 70], reach: 12_400, tint: [0.34, 0.31, 0.31] },
    glow: { reach: 6000, halo: 60 },
  },
  'garganta-do-diabo': {
    cycle: 11,
    column: { count: 24, life: 50, rise: 5, brake: 0.07, width: [10, 45], reach: 5000, tint: [0.5, 0.47, 0.46] },
    glow: { reach: 3000, halo: 35 },
  },
  'boca-quente': {
    cycle: 5,
    column: { count: 16, life: 35, rise: 3.5, brake: 0.06, width: [5, 22], reach: 3000, tint: [0.88, 0.85, 0.8] },
    glow: { reach: 1200, halo: 16 },
  },
  brasa: { cycle: 5, glow: { reach: 1200, halo: 14 } },
  enxofre: { sulfur: true },
};

/** Subida, auge e queda do sopro, em segundos. */
const SURGE = [60, 40, 20] as const;
const SURGE_TIME = SURGE[0] + SURGE[1] + SURGE[2];
/** Ondulações do brilho em cada ciclo. */
const WAVES = 3;
const CALM_SMOKE = 0.6;
export const GLOW_PEAK = 1.3;
const STEADY: Activity = { smoke: 0, glow: 1, sparks: 0 };

/** Atividade de uma ilha no instante `t` do relógio do mar. Sem ciclo, o pulso fica em 1. */
export function volcanoAt(id: string, t: number): Activity {
  const minutes = HABITS[id]?.cycle;
  if (!minutes) return STEADY;
  const cycle = 60 * minutes;
  // Cada um começa num ponto do ciclo, para dois de mesmo período não soprarem juntos.
  const at = mod(t + cycle * lot(seedOf(id), 0), cycle);
  const [grow, hold] = SURGE;
  const surge = at < grow + hold ? smoothstep(0, grow, at) : 1 - smoothstep(grow + hold, SURGE_TIME, at);
  const calm = 0.85 + 0.15 * Math.sin((2 * Math.PI * WAVES * at) / cycle);
  return { smoke: lerp(CALM_SMOKE, 1, surge), glow: lerp(calm, GLOW_PEAK, surge), sparks: surge };
}

interface Spot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Cratera de um vulcão, no mundo. `y` é o fundo. */
export interface Mouth extends Spot {
  readonly radius: number;
  /** Ponto mais alto da borda. */
  readonly rim: number;
}

export interface Column extends ColumnShape {
  readonly y: number;
  readonly coarseY: number;
  readonly lean: number;
}

/** O fio de lava viva de uma gruta quente, em coordenadas do mundo, e a altura do piso debaixo dele. */
export interface HotThread {
  readonly run: LavaRun;
  readonly floorAt: (x: number, z: number) => number;
}

/** Um vulcão, no mundo. */
export interface Volcano {
  readonly id: string;
  readonly island: Island;
  readonly mouth: Mouth | null;
  /** Coluna, com a altura em que a fumaça nasce, e no nível Baixo, e quanto ela recua contra o vento mais forte. */
  readonly column: Column | null;
  readonly glow: (Spot & { readonly reach: number; readonly halo: number }) | null;
  readonly lava: readonly LavaRun[];
  readonly threads: readonly HotThread[];
  readonly vents: readonly Spot[];
  readonly sulfur: boolean;
}

/** Vento mais forte e mais fraco na coluna, em m/s. */
export const COLUMN_WIND = [2, 6] as const;
/** Folga entre a fumaça e quem está de pé na borda, e a altura dele. */
const CLEARANCE = 5;
const EYES = 1.8;
/** Parte do raio da cratera que a fumaça recua contra o vento mais forte. */
const LEAN = 0.5;
/** No nível Baixo, metade das partículas, mais largas. */
export const COARSE_WIDTH = 1.4;

/** Quanto uma partícula da coluna subiu em `age` segundos. */
export const riseOf = ({ rise, brake }: Pick<ColumnShape, 'rise' | 'brake'>, age: number): number => rise * age - (brake * age * age) / 2;

/** Altura mais baixa de onde a fumaça passa por cima de quem está na borda, a sotavento, com qualquer vento. */
function columnBase(column: ColumnShape, { y, rim, radius }: Mouth, lean: number, scale = 1): number {
  const [from, to] = column.width.map((width) => scale * width);
  let base = y + from / 4;
  for (let wind = COLUMN_WIND[0]; wind <= COLUMN_WIND[1]; wind += 0.5) {
    for (let age = 0; age < 20; age += 0.1) {
      const room = CLEARANCE + lerp(from, to, Math.sqrt(age / column.life)) / 2;
      const aside = Math.abs(wind * age - (lean * wind) / COLUMN_WIND[1] - radius);
      if (aside < room) base = Math.max(base, rim + EYES + Math.sqrt(room * room - aside * aside) - riseOf(column, age));
    }
  }
  return base;
}

/** A primeira cratera da ilha é a boca. */
function mouthOf({ x, z, forms }: Island, { heightAt }: Pick<Land, 'heightAt'>): Mouth | null {
  const crater = forms.find(({ kind }) => kind === 'crater');
  if (!crater) return null;
  const { radius, across = radius } = crater;
  const at = { x: x + crater.x, z: z + crater.z };
  let rim = -Infinity;
  for (let i = 0; i < 24; i++) {
    const turn = (i * Math.PI) / 12;
    for (const out of [1, 1.1, 1.2]) rim = Math.max(rim, heightAt(at.x + Math.sin(turn) * radius * out, at.z - Math.cos(turn) * radius * out));
  }
  return { ...at, y: heightAt(at.x, at.z), radius: Math.min(radius, across), rim };
}

const threadsOf = (island: Island, { heightAt }: Pick<Land, 'heightAt'>): HotThread[] =>
  (island.pieces ?? []).flatMap((data) => {
    if (data.kind !== 'grotto' || !data.thread) return [];
    const piece = grottoPiece(data, island, { terrainAt: heightAt });
    const { sections, lava } = piece.plan;
    const { worldX, worldZ, localZ } = placed(piece);
    const run = { width: lava!.width, points: lava!.points.map(([x, z]) => [worldX(x, z), worldZ(x, z)] as const) };
    return [{ run, floorAt: (x: number, z: number) => piece.y + sectionAt(sections, localZ(x, z)).floor }];
  });

/** Os vulcões e as fumarolas de um conjunto de ilhas. */
export function volcanoesOf(islands: readonly Island[], land: Pick<Land, 'heightAt'>): Volcano[] {
  const { heightAt } = land;
  return islands.flatMap((island): Volcano[] => {
    const { id, x, z, lava = [], vents = [] } = island;
    const habit = HABITS[id];
    const threads = threadsOf(island, land);
    if (!habit && vents.length === 0 && lava.length === 0 && threads.length === 0) return [];
    const { column, glow, sulfur = false } = habit ?? {};
    const mouth = column ? mouthOf(island, land) : null;
    const lean = mouth ? LEAN * mouth.radius : 0;
    // Sem cratera, o brilho fica no meio da lava, pouco acima do chão.
    const all = lava.flatMap(({ points }) => points);
    const middle = [0, 1].map((k) => all.reduce((sum, point) => sum + point[k], 0) / all.length);
    const [cx, cz] = mouth ? [mouth.x, mouth.z] : [x + middle[0], z + middle[1]];
    return [{
      id,
      island,
      mouth,
      column: column && mouth ? { ...column, y: columnBase(column, mouth, lean), coarseY: columnBase(column, mouth, lean, COARSE_WIDTH), lean } : null,
      glow: glow && (mouth || all.length > 0) ? { ...glow, x: cx, y: mouth ? mouth.rim : heightAt(cx, cz) + 2, z: cz } : null,
      lava,
      threads,
      // Na cratera alagada, o vapor sai da água.
      vents: vents.map(([vx, vz]) => ({ x: x + vx, y: Math.max(0, heightAt(x + vx, z + vz)), z: z + vz })),
      sulfur,
    }];
  });
}

let known: readonly Volcano[] | null = null;
/** Os do mapa. */
export const volcanoes = (): readonly Volcano[] => (known ??= volcanoesOf(ISLANDS, LAND));

/** Quanto se vê de uma coluna a `distance` metros, de 0 a 1. */
/** Parte do alcance em que ela começa a se desfazer. */
export const COLUMN_FADE = 0.9;
export const columnSight = ({ reach }: Pick<ColumnShape, 'reach'>, distance: number): number => 1 - invLerp(COLUMN_FADE * reach, reach, distance);

/** Até que altura acima da boca a fumaça recebe o laranja da lava, em metros. */
export const BLUSH_HEIGHT = 40;
/** Laranja na fumaça a `above` metros da borda, de 0 a 1,3. */
export const columnBlush = (above: number, night: number, { glow }: Pick<Activity, 'glow'>): number => night * glow * (1 - invLerp(0, BLUSH_HEIGHT, above));

/** Raio do halo da boca, em metros: acompanha o pulso. */
export const haloRadius = ({ halo }: { readonly halo: number }, { glow }: Pick<Activity, 'glow'>): number => (halo * glow) / GLOW_PEAK;
