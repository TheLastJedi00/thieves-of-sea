import { MAP_HALF } from './map';

/** Da linha da borda até onde a água já é preta, em metros. */
export const BORDER_WIDTH = 300;

/** Quanto se está fora do mapa: 0 até a linha da borda e 1 a `BORDER_WIDTH` dela. O GLSL da água repete esta conta. */
export function borderAt(x: number, z: number): number {
  const beyond = (v: number): number => Math.max(Math.abs(v) - MAP_HALF, 0);
  return Math.min(Math.hypot(beyond(x), beyond(z)) / BORDER_WIDTH, 1);
}

/** Quanto é preciso entrar no mapa para valer como volta, em metros: em cima da linha, o aviso não oscila. */
const RETURN_MARGIN = 20;

/** Se o navio está fora do mapa. `was` é a resposta anterior. */
export function isBeyond(was: boolean, x: number, z: number): boolean {
  return Math.max(Math.abs(x), Math.abs(z)) > MAP_HALF - (was ? RETURN_MARGIN : 0);
}

/** Avisos ao sair do mapa e ao voltar. */
export const BORDER_NOTICES = { out: 'Águas Negras! O casco não vai aguentar', back: 'De volta às águas do mapa' } as const;
