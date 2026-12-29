import { trimOf, yieldOf, type SailTrim } from '../sea/sail-trim';
import type { ShipPlace } from '../sea/ship-motion';
import { relativeWind } from '../sea/wind';
import type { MastConfig } from '../ships/types';
import { yardAt, type ShipControls } from './ship-controls';

/** Ângulo das velas de um mastro, em radianos, positivo para estibordo. */
export const sailAngle = (controls: ShipControls, masts: readonly MastConfig[], mast: number, t: number): number => yardAt(controls, mast, t) * masts[mast].swing;

/** Como o vento pega as velas de cada mastro, com o navio neste lugar e rumo. */
export function trimsAt(controls: ShipControls, masts: readonly MastConfig[], place: ShipPlace, t: number): SailTrim[] {
  const wind = relativeWind(place, t);
  return masts.map(({ sails, swing }, i) => trimOf(sails[0].type, swing, sailAngle(controls, masts, i, t), wind));
}

export const yieldsAt = (controls: ShipControls, masts: readonly MastConfig[], place: ShipPlace, t: number): number[] =>
  trimsAt(controls, masts, place, t).map(({ deviation }) => yieldOf(deviation));
