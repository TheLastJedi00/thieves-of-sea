import { HARBORS } from '../world/harbors';
import { ISLANDS, type FindData, type Island, type Point } from '../world/islands';
import { CHEST_ODDS, type GoodsKind } from './prices';
import { mixOf } from './roll';

/** Os tesouros enterrados: onde estão e o que diz o mapa de cada um. Tudo sai do posto e da identidade da missão. Puro. */

export type Chest = keyof typeof CHEST_ODDS & GoodsKind;
export interface Treasure {
  readonly chest: Chest;
  /** Id da ilha. */
  readonly island: string;
  /** Posição em `digSpotsOf`. */
  readonly dig: number;
}

/** O que o mapa mostra. Metros a partir do centro da ilha. */
export type Clue =
  | {
      readonly kind: 'outline';
      /** A costa da ilha e a das ilhotas dela. */
      readonly coasts: readonly (readonly Point[])[];
      readonly mark: Point;
      /** Quanto o desenho está girado, em radianos, no sentido do relógio. */
      readonly turn: number;
      /** Se o mapa traz a rosa dos ventos. */
      readonly north: boolean;
    }
  | {
      readonly kind: 'riddle';
      readonly text: string;
      /** O achado de onde se conta, e os passos até o lugar: um passo é um metro. */
      readonly from: string;
      readonly north: number;
      readonly east: number;
    };

/** Até onde a Feitoria manda cavar, em metros: mais longe onde há poucas ilhas. */
const NEAR = 2500;
const FAR = 4000;
const ENOUGH = 5;
/** O mais que um enigma manda andar, somadas as duas direções. */
export const MAX_STEPS = 150;

const CHEST_SUFFIX = ':bau';
/** A identidade do baú de uma missão, e a missão de um baú, ou `null` se o volume é outra coisa. */
export const chestId = (mission: string): string => mission + CHEST_SUFFIX;
export const chestFrom = (id: string): string | null => /^([A-Za-z0-9]{12}):bau$/.exec(id)?.[1] ?? null;

/** As ilhas aonde um mapa deste posto pode levar. */
export function treasureIslands(post: string): readonly Island[] {
  const from = HARBORS.find(({ id }) => id === post)?.place;
  if (!from) return [];
  const all = ISLANDS.filter(({ kind, digs }) => (kind === 'large' || kind === 'medium') && digs?.length);
  const within = (reach: number): Island[] => all.filter(({ x, z }) => Math.hypot(x - from.x, z - from.z) <= reach);
  const near = within(NEAR);
  return near.length >= ENOUGH ? near : within(FAR);
}

/** De onde um enigma conta, pelo começo do nome do achado. Praia nenhuma se distingue de outra. */
const LANDMARKS: Readonly<Record<string, string>> = {
  arco: 'do arco de pedra',
  borda: 'da borda da cratera',
  bosque: 'do bosque',
  canal: 'do canal',
  clareira: 'da clareira',
  colo: 'do colo entre os morros',
  cratera: 'da cratera',
  crista: 'da crista',
  desfiladeiro: 'do desfiladeiro',
  estreito: 'do estreito',
  gruta: 'da boca da gruta',
  'gruta-do-mar': 'da gruta do mar',
  lagoa: 'da lagoa',
  macico: 'do alto do maciço',
  mangue: 'do mangue',
  mirante: 'do mirante',
  muro: 'do muro caído',
  muros: 'dos muros',
  naufragio: 'do naufrágio',
  patamar: 'do patamar',
  pilar: 'do pilar',
  plato: 'do platô',
  ponta: 'da ponta',
  portais: 'dos portais',
  portal: 'do portal',
  ruina: 'da ruína',
  templo: 'do templo',
  topo: 'do topo',
  torre: 'da torre',
};
export const landmarkName = (find: string): string | null => LANDMARKS[find.slice(0, find.indexOf('.'))] ?? null;

interface Leg {
  readonly find: FindData;
  readonly north: number;
  readonly east: number;
}
/** O marco mais perto de um lugar de cavar, entre os que a ilha só tem um, e os passos dele até lá. */
function legTo({ finds = [], digs = [] }: Island, dig: number): Leg | null {
  const [x, z] = digs[dig];
  const legs = finds
    .filter(({ id, kind }) => kind !== 'beach' && landmarkName(id) && finds.filter((other) => landmarkName(other.id) === landmarkName(id)).length === 1)
    .map((find) => ({ find, north: Math.round(find.z - z) || 0, east: Math.round(x - find.x) || 0 }));
  const far = ({ north, east }: Leg): number => Math.abs(north) + Math.abs(east);
  const best = legs.reduce<Leg | null>((a, b) => (a && far(a) <= far(b) ? a : b), null);
  return best && far(best) <= MAX_STEPS ? best : null;
}

/** O tesouro de uma missão aceita em `post`, ou `null` se ali não há Feitoria. */
export function treasureAt(post: string, mission: string): Treasure | null {
  const islands = treasureIslands(post);
  if (islands.length === 0) return null;
  let left = mixOf('bau', mission);
  const chest = (Object.keys(CHEST_ODDS) as Chest[]).find((it) => (left -= CHEST_ODDS[it]) < 0) ?? 'chestPlain';
  // Um enigma precisa de um marco por perto.
  const spotsIn = (island: Island): number[] => island.digs!.flatMap((_, dig) => (chest !== 'chestCrown' || legTo(island, dig) ? [dig] : []));
  const open = islands.map((island) => ({ island, spots: spotsIn(island) })).filter(({ spots }) => spots.length > 0);
  const { island, spots } = open[Math.floor(mixOf('ilha', mission) * open.length)];
  return { chest, island: island.id, dig: spots[Math.floor(mixOf('lugar', mission) * spots.length)] };
}

const SMALL = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const TENS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
/** De 0 a 199, por extenso. */
export function numberInWords(n: number): string {
  if (n >= 100) return n === 100 ? 'cem' : `cento e ${numberInWords(n - 100)}`;
  if (n < 20) return SMALL[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? ` e ${SMALL[n % 10]}` : '');
}

/** O que o mapa de um tesouro mostra, ou `null` se ele não existe no mundo. */
export function clueOf({ chest, island: id, dig }: Treasure, mission: string): Clue | null {
  const island = ISLANDS.find((it) => it.id === id);
  const spot = island?.digs?.[dig];
  if (!island || !spot) return null;
  if (chest === 'chestCrown') {
    const leg = legTo(island, dig);
    if (!leg) return null;
    const { find, north, east } = leg;
    const steps = (n: number): string => `${numberInWords(Math.abs(n))} ${Math.abs(n) === 1 ? 'passo' : 'passos'}`;
    const ways = [...(north ? [`${steps(north)} ao ${north > 0 ? 'norte' : 'sul'}`] : []), ...(east ? [`${north ? numberInWords(Math.abs(east)) : steps(east)} a ${east > 0 ? 'leste' : 'oeste'}`] : [])];
    return { kind: 'riddle', text: `${island.name}. Conte a partir ${landmarkName(find.id)}: ${ways.join(' e ') || 'ali mesmo'}.`, from: find.id, north, east };
  }
  const turn = chest === 'chestIron' ? mixOf('giro', mission) * 2 * Math.PI : 0;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const place = ([x, z]: Point): Point => [x * c - z * s, x * s + z * c];
  return { kind: 'outline', coasts: [island.coast, ...(island.islets ?? []).map(({ coast }) => coast)].map((coast) => coast.map(place)), mark: place(spot), turn, north: turn === 0 && chest === 'chestPlain' };
}
