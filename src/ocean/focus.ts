import { lerp, smoothstep } from '../core/math';

/**
 * Em volta de que o mar fica: o navio até a primeira distância, em metros dele, e dali à segunda, aos poucos, quem
 * saiu dele. Começando mais longe, quem nada a 20 m do navio perderia a onda mais curta, que só a malha fina desenha.
 */
export const FOCUS_SHIFT = [10, 40] as const;

interface Place {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Centro da parte fina do mar, da janela da costa e, se for o caso, do mapa de sombras, com alguém em `player` e o navio dele em `ship`. */
export function focusOf(ship: Place, player: Place): Place {
  const share = smoothstep(...FOCUS_SHIFT, Math.hypot(player.x - ship.x, player.z - ship.z));
  return { x: lerp(ship.x, player.x, share), y: lerp(ship.y, player.y, share), z: lerp(ship.z, player.z, share) };
}
