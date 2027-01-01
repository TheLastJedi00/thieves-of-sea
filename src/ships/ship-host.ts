import type { Flood } from '../damage/flood';
import type { Host } from '../player/body';
import type { Frame } from '../player/frames';
import type { ShipUserData } from './build-ship';

/** O navio como o corpo do jogador o vê: por onde se anda nele, o casco por fora, a borda e as escadas. `flood` dá a água que há nele. */
export const shipHost = ({ nav, solid, ladders }: Pick<ShipUserData, 'nav' | 'solid' | 'ladders'>, frame: Frame, flood: () => Flood | null | undefined = () => null): Host => ({
  frame,
  solid,
  space: nav,
  holds: nav.rail!.holds,
  brim: nav.rail!.brim,
  ladders,
  bilgeAt: (t) => flood()?.surfaceAt(t) ?? -Infinity,
});
