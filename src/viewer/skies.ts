import { steadyHour, type DayState } from '../atmosphere/day';
import { LIVE_SEA, type SeaState } from '../sea/sea-state';

/** O mar da região e a hora do relógio; só o painel de desenvolvimento impõe outros. */
export interface Skies {
  sea: SeaState;
  day: DayState;
}

export const liveSkies = (): Skies => ({ sea: LIVE_SEA, day: steadyHour('clock') });
