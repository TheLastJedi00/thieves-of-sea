import type { Host } from '../player/body';
import type { Frame } from '../player/frames';
import type { ShipUserData } from './build-ship';

/** O navio como o corpo do jogador o vê: por onde se anda nele, o casco por fora, a borda e as escadas. */
export const shipHost = ({ nav, solid, ladders }: Pick<ShipUserData, 'nav' | 'solid' | 'ladders'>, frame: Frame): Host => ({
  frame,
  solid,
  space: nav,
  holds: nav.rail!.holds,
  brim: nav.rail!.brim,
  ladders,
});
