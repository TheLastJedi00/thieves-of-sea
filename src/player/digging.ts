import { clamp } from '../core/math';
import type { Island } from '../world/islands';
import type { Land } from '../world/land';
import type { Vec3 } from './nav';

/** Cavar em terra com a pá. Puro: quem tira o baú é a sessão. */

/** A que distância do lugar certo se acha o baú, em metros. */
export const DIG_REACH = 5;
/** A menos disto, em metros, dois buracos são o mesmo. */
export const HOLE_GAP = 0.75;
/** Segundos de uma pessoa para tirar um baú, e para abrir um buraco vazio. Duas levam a metade. */
export const DIG_TIME = 12;
export const EMPTY_TIME = 4;
/** Quanto um buraco fica aberto, em segundos. */
export const HOLE_TIME = 120;
/** O lugar de quem cava fora de todos, no que as mãos dizem à rede. */
export const NOWHERE = 63;
/** A que distância dos pés a pá entra, em metros: mais perto deles quando adiante não há terra. */
const AHEAD = [0.7, 0.3] as const;
/** O degrau que a pá alcança, e a altura mínima sobre o mar. */
const STEP = 0.6;
const DRY = 0.15;
/** Quem se afasta disto larga o buraco. */
const STRAY = 0.6;
/** O quadro mais longo que conta, em segundos: uma aba que volta não cavou enquanto isso. */
const LONGEST = 0.5;

/** Um ponto em que a pá entra. */
export interface DigPlace extends Vec3 {
  /** Id da ilha, e a posição em `digSpotsOf`, ou `NOWHERE`. */
  readonly island: string;
  readonly spot: number;
}

/** Onde entra a pá de quem está em `feet` olhando para `yaw`, ou `null` se ali não se cava: água, cais, ruína, gruta ou barranco. */
export function digPlace(feet: Readonly<Vec3>, yaw: number, island: Pick<Island, 'id' | 'x' | 'z' | 'digs'> | null, { terrainAt }: Pick<Land, 'terrainAt'>): DigPlace | null {
  if (!island || Math.abs(terrainAt(feet.x, feet.z) - feet.y) > DRY) return null;
  const at = AHEAD.map((ahead) => ({ x: feet.x - Math.sin(yaw) * ahead, z: feet.z - Math.cos(yaw) * ahead }))
    .map(({ x, z }) => ({ x, y: terrainAt(x, z), z }))
    .find(({ y }) => y >= DRY && Math.abs(y - feet.y) <= STEP);
  if (!at) return null;
  const { x, y, z } = at;
  const reach = ([dx, dz]: readonly [number, number]): number => Math.hypot(island.x + dx - x, island.z + dz - z);
  const near = (island.digs ?? []).reduce((best, dig, i, all) => (best < 0 || reach(dig) < reach(all[best]) ? i : best), -1);
  return { x, y, z, island: island.id, spot: near >= 0 && reach(island.digs![near]) <= DIG_REACH ? near : NOWHERE };
}

/** O que alguém já cavou, de 0 a 1. */
export interface Digging {
  readonly place: DigPlace;
  readonly done: number;
  readonly at: number;
  /** Segundos de uma pessoa. */
  readonly time: number;
}

export interface DigHold {
  /** Onde a pá entraria agora. */
  readonly place: DigPlace | null;
  readonly pressed: boolean;
  readonly held: boolean;
  /** Se há um baú sob este lugar. */
  readonly buried: boolean;
  /** Quantos cavam ali, contando com este jogador. */
  readonly people: number;
}

/** Começa com um toque, e segue enquanto se segura sem sair do lugar. */
export function stepDig(digging: Digging | null, { place, pressed, held, buried, people }: DigHold, t: number): { digging: Digging | null; done: boolean } {
  if (!place || !held) return { digging: null, done: false };
  if (pressed) return { digging: { place, done: 0, at: t, time: buried ? DIG_TIME : EMPTY_TIME }, done: false };
  if (!digging || Math.hypot(place.x - digging.place.x, place.z - digging.place.z) > STRAY) return { digging: null, done: false };
  const done = digging.done + (clamp(t - digging.at, 0, LONGEST) * people) / digging.time;
  return done >= 1 - 1e-6 ? { digging: null, done: true } : { digging: { ...digging, done, at: t }, done: false };
}

/** Um buraco aberto, até quando se vê. */
export interface Hole extends Vec3 {
  readonly until: number;
}
/** Os buracos com mais um: no mesmo lugar, o velho dura mais. */
export const withHole = (holes: readonly Hole[], { x, y, z }: Readonly<Vec3>, t: number): readonly Hole[] => [
  ...holes.filter((hole) => t < hole.until && Math.hypot(hole.x - x, hole.z - z) > HOLE_GAP),
  { x, y, z, until: t + HOLE_TIME },
];
