/** O que se vê de outro navio, conforme a distância, a hora e o clima. Lógica pura. */
import { lerp, smoothstep } from '../core/math';
import type { Atmosphere } from './atmosphere';

/** A luneta aberta: quantas vezes ela aproxima, e para onde aponta. */
export interface Lens {
  readonly zoom: number;
  readonly look: Readonly<Record<'x' | 'y' | 'z', number>>;
}
/** O que passa da borda da luneta e ainda conta como dentro dela, em metros: um navio é comprido. */
const LENS_SLACK = 20;
/** A que distância uma coisa parece estar: na luneta, mais perto. `away`: dos olhos até ela. */
export const apparent = (away: Lens['look'], distance: number, lens: Lens | null | undefined): number =>
  lens && away.x * lens.look.x + away.y * lens.look.y + away.z * lens.look.z > 0.96 * distance - LENS_SLACK ? distance / lens.zoom : distance;

/** Entre estas distâncias, em metros, o casco se desfaz de dia e à noite. */
const HULL_FADE = { day: [1200, 1600], night: [80, 160] } as const;
/** Até onde se vê uma luz, em metros. */
const LIGHT_REACH = { clear: 800, storm: 350 };
/** Folga além do fim da névoa antes de deixar de desenhar o navio: ele tem comprimento e altura. */
const FOG_MARGIN = 40;

/** Até onde se vê a luz de um farol, em metros: quatro vezes a de um navio, e mais que a de um posto. */
export const LIGHTHOUSE_REACH = { clear: 3200, storm: 1050 } as const;

/** Até onde se veem os lampiões de um posto avançado, em metros: um porto se distingue de um navio. */
export const OUTPOST_REACH = { clear: 2400, storm: 700 } as const;

/** Força da luz de um posto vista de longe, de 0 a 1. */
export const outpostSight = (atmosphere: Pick<Atmosphere, 'night' | 'rain'>, distance: number): number =>
  lightSight(atmosphere, distance, lerp(OUTPOST_REACH.clear, OUTPOST_REACH.storm, atmosphere.rain));

/** Força da luz de um farol vista de longe, de 0 a 1, com a mesma curva de `lightSight`. */
export function lighthouseSight({ night, rain }: Pick<Atmosphere, 'night' | 'rain'>, distance: number): number {
  const reach = lerp(LIGHTHOUSE_REACH.clear, LIGHTHOUSE_REACH.storm, rain);
  return Math.max(night, rain) * (1 - smoothstep(0.55 * reach, reach, distance));
}

/** Quanto do casco, das velas e dos cabos aparece, de 0 a 1. Com 0, nada do navio é desenhado. */
export function hullSight({ night, fogEnd }: Pick<Atmosphere, 'night' | 'fogEnd'>, distance: number): number {
  if (distance > fogEnd + FOG_MARGIN) return 0;
  return (1 - night * smoothstep(...HULL_FADE.night, distance)) * (1 - smoothstep(...HULL_FADE.day, distance));
}

/** Até onde se vê uma luz com esta chuva, em metros. */
export const lightReach = ({ rain }: Pick<Atmosphere, 'rain'>): number => lerp(LIGHT_REACH.clear, LIGHT_REACH.storm, rain);

/** Força de uma luz acesa vista de longe, de 0 a 1. De dia, com céu limpo, o sol a apaga. */
export const lightSight = ({ night, rain }: Pick<Atmosphere, 'night' | 'rain'>, distance: number, reach = lightReach({ rain })): number =>
  Math.max(night, rain) * (1 - smoothstep(0.55 * reach, reach, distance));

/** Quanto um brilho passa do alcance dele até sumir de vez: a 6 km, o do Monte Trovão ainda se vê. */
const GLOW_TAIL = 1.1;
/** Onde some o brilho de uma cratera, em metros. Na Tempestade, ou com uma no caminho (`cover`, de 0 a 1), é o das outras luzes. */
export const glowReach = (reach: number, { rain }: Pick<Atmosphere, 'rain'>, cover = 0): number => lerp(GLOW_TAIL * reach, LIGHT_REACH.storm, Math.max(rain, cover));

/** Força do brilho de uma cratera vista de longe, de 0 a 1. */
export const glowSight = (atmosphere: Pick<Atmosphere, 'night' | 'rain'>, distance: number, reach: number, cover = 0): number =>
  lightSight(atmosphere, distance, glowReach(reach, atmosphere, cover));
