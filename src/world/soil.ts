import type { Area, Island } from './islands';
import { GLOW_REACH, HEAT } from './heat';
import { warmthOf } from './lava';
import type { RegionId } from './map';
import { pathDistance } from './path';
import { stepOf } from './sheet';

const COMMON = ['sand', 'grass', 'forest', 'rock', 'mud'] as const;
const EMBERS = ['basalt', 'lava', 'cinder'] as const;
const CRAGS = ['cliff', 'slab', 'heath'] as const;

/**
 * Classe do solo. `forest` é a terra com folhas da mata e das trilhas, e `mud`, o lodo. As três da região,
 * nas Brasas: basalto, lava e cinza; nos Rochedos: rocha íngreme, laje e urze.
 */
export type SoilKind = (typeof COMMON | typeof EMBERS | typeof CRAGS)[number];

/** Classes que uma ilha de cada região pode ter. A posição na lista é o número guardado no nó. */
export const SOIL_KINDS: Readonly<Record<RegionId, readonly SoilKind[]>> = {
  middle: COMMON,
  palms: COMMON,
  embers: [...COMMON, ...EMBERS],
  crags: [...COMMON, ...CRAGS],
};

export interface Soil {
  readonly kind: SoilKind;
  /** Calor, de 0 a 1. Zero fora da classe `lava`. */
  readonly heat: number;
  /** Só na classe `cinder`: a cor e o tom, de -4 a 3. */
  readonly cinder?: CinderColor;
  readonly tone?: number;
}

/** Cor do solo solto das Brasas: cinza vulcânica, escória, enxofre e pedra-pomes. A posição é o número guardado no nó. */
export const CINDER_COLORS = ['ash', 'scoria', 'sulfur', 'pumice'] as const;
export type CinderColor = (typeof CINDER_COLORS)[number];

/** Maior valor dos cinco bits baixos: calor na `lava`, cor e tom na `cinder` e sombra das copas nas outras. */
const LEVELS = 31;
/** Tom da `cinder`, em três bits com sinal: do mais escuro ao mais claro, com 0 na cor média. */
export const CINDER_TONES = { darkest: -4, lightest: 3 } as const;

/** Nó do solo: a classe nos três bits altos e `level`, de 0 a 1, nos outros cinco. */
export function soilNode(region: RegionId, kind: SoilKind, level = 0): number {
  const index = SOIL_KINDS[region].indexOf(kind);
  if (index < 0) throw new Error(`O solo ${kind} não existe em ${region}`);
  return (index << 5) | Math.round(level * LEVELS);
}

/** Nó de `cinder`: dois bits de cor e três de tom. */
export function cinderNode(color: CinderColor, tone = 0): number {
  const step = Math.min(CINDER_TONES.lightest, Math.max(CINDER_TONES.darkest, Math.round(tone)));
  return soilNode('embers', 'cinder') | (CINDER_COLORS.indexOf(color) << 3) | (step & 7);
}

export function soilFrom(region: RegionId, node: number): Soil {
  const kind = SOIL_KINDS[region][node >> 5];
  if (kind === 'cinder') return { kind, heat: 0, cinder: CINDER_COLORS[(node & LEVELS) >> 3], tone: ((node & 7) ^ 4) - 4 };
  return { kind, heat: kind === 'lava' ? (node & LEVELS) / LEVELS : 0 };
}

/** O mesmo nó à sombra de uma copa, de 0 a 1. A lava e a cinza não mudam: ali os bits são o calor, ou a cor. */
export function shaded(region: RegionId, node: number, shade: number): number {
  const kind = SOIL_KINDS[region][node >> 5];
  return kind === 'lava' || kind === 'cinder' ? node : (node & ~LEVELS) | Math.max(node & LEVELS, Math.round(shade * LEVELS));
}

/** Lugar de um nó, no mundo. */
export interface SoilSite {
  readonly x: number;
  readonly z: number;
  readonly height: number;
  /** Inclinação do chão, em metros por metro. */
  readonly slope: number;
}

/** Diz o nó de cada lugar, dado o que já havia nele. */
export type SoilPainter = (site: SoilSite, node: number) => number;

/**
 * O que cada spec põe por cima do solo básico, em ordem: calor em volta da lava viva, sombra das copas. A camada é
 * preparada uma vez por ilha e devolve `null` onde não muda nada.
 */
export const SOIL_LAYERS: ((island: Island) => SoilPainter | null)[] = [lavaWarmth];

/** Pedra morna em volta da lava viva. A própria viva fica nas peças: a folha nunca passa do morno. */
function lavaWarmth({ x, z, region, lava }: Island): SoilPainter | null {
  if (!lava?.length) return null;
  return (site, node) => {
    const heat = Math.max(warmthOf(lava, site.x - x, site.z - z, GLOW_REACH.terrain), Math.min(soilFrom(region, node).heat, HEAT.warm));
    // O que não chega a um passo de calor continua como estava.
    return heat * LEVELS < 0.5 ? node : soilNode(region, 'lava', heat);
  };
}

/** Acima disto, o chão é rocha: 35°. */
const ROCK_SLOPE = Math.tan((35 * Math.PI) / 180);
/** A praia vai até esta altura, ou até esta parte da altura do chão, se for menos. */
const BEACH_HEIGHT = 3;
const BEACH_SHARE = 0.75;
/** Até que altura vai a areia que ninguém pôs à mão, em metros. */
export const beachOf = ({ ground }: Pick<Island, 'ground'>): number => Math.min(BEACH_HEIGHT, BEACH_SHARE * ground);

/** O chão que ninguém pintou à mão: acima da praia, na rocha e nas trilhas. */
interface NaturalSoil {
  /** Pela parte da altura da ilha, de 0 a 1. */
  readonly ground: (region: RegionId, share: number) => number;
  readonly steep: SoilKind;
  readonly trail: (region: RegionId) => number;
  /** A trilha passa também por cima da rocha e das manchas. */
  readonly bareTrails?: boolean;
}
const GREEN: NaturalSoil = { ground: (region) => soilNode(region, 'grass'), steep: 'rock', trail: (region) => soilNode(region, 'forest') };
const NATURAL: Readonly<Record<RegionId, NaturalSoil>> = {
  middle: GREEN,
  palms: GREEN,
  // Cinza, mais clara no alto; as trilhas são a mais clara de todas, para se verem do mar.
  embers: { ground: (_, share) => cinderNode('ash', 2.5 * share), steep: 'basalt', trail: () => cinderNode('ash', 3), bareTrails: true },
  crags: GREEN,
};

const PAINTERS = new WeakMap<Island, (site: SoilSite) => number>();

/** O solo de uma ilha, nó a nó. */
export function soilOf(island: Island): (site: SoilSite) => number {
  let painter = PAINTERS.get(island);
  if (!painter) PAINTERS.set(island, (painter = painterOf(island)));
  return painter;
}

function painterOf(island: Island): (site: SoilSite) => number {
  const { region, soils = [], trails = [] } = island;
  const natural = NATURAL[region];
  const [sand, grass, steep, track] = [soilNode(region, 'sand'), soilNode(region, 'grass'), soilNode(region, natural.steep), natural.trail(region)];
  const beach = beachOf(island);
  const patches = soils.map((patch) => ({
    inside: insideOf(patch),
    node: patch.kind === 'cinder' ? cinderNode(patch.cinder ?? 'ash', patch.tone) : soilNode(region, patch.kind, patch.kind === 'lava' ? patch.heat : 0),
    // O que cresce fica fora da praia, do fundo e da rocha.
    grows: patch.kind === 'forest' || patch.kind === 'grass',
    above: patch.above ?? -Infinity,
  }));
  // Meio nó a mais, para a trilha estreita não se partir entre dois nós.
  const reach = stepOf(island);
  const layers = SOIL_LAYERS.flatMap((layer) => layer(island) ?? []);

  return (site) => {
    const { height, slope } = site;
    const [x, z] = [site.x - island.x, site.z - island.z];
    const rocky = height > 0 && slope > ROCK_SLOPE;
    let node = rocky ? steep : height < beach ? sand : natural.ground(region, height / island.height);
    let soft = !rocky && height >= beach;
    for (const patch of patches) {
      if ((patch.grows && !soft) || height < patch.above || !patch.inside(x, z)) continue;
      node = patch.node;
      soft = patch.grows;
    }
    if ((node === grass || (natural.bareTrails && node !== sand)) && trails.some(({ path, width }) => pathDistance(path, x, z) <= width / 2 + reach)) node = track;
    for (const layer of layers) node = layer(site, node);
    return node;
  };
}

function insideOf({ x, z, radius, across = radius, turn = 0 }: Area): (px: number, pz: number) => boolean {
  const [sin, cos] = [Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180)];
  return (px, pz) => {
    const [dx, dz] = [px - x, pz - z];
    return ((dx * sin - dz * cos) / radius) ** 2 + ((dx * cos + dz * sin) / across) ** 2 < 1;
  };
}
