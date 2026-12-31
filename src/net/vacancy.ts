import type { Seabed } from '../controls/grounding';
import { anchorAt, helmAt, yardAt, type ShipControls } from '../controls/ship-controls';
import { advance, postpone, startVoyage, VOYAGE_TICK, type SailingShip, type Voyage } from '../controls/voyage';
import { courseAt } from '../sea/ship-motion';
import { resume } from './route';
import { seaTime, type Presences } from './schema';

/**
 * O navio sem ninguém: segue a rota por 30 s depois da última queda, some, e volta parado no mesmo lugar com quem
 * voltar. Sai só do que está no banco, então é o mesmo instante em todos, e ninguém precisa escrever nada.
 */

/** Quanto ele ainda navega sozinho, em segundos. */
export const ADRIFT_TIME = 30;

/**
 * Quando o navio some ou sumiu, no relógio do mar, ou `null` se há alguém nele sem falta desde então. `exits`: a última
 * saída de cada tripulante, na hora do servidor. Quem volta antes dos 30 s o encontra navegando.
 */
export function vanishTime(seats: readonly number[], presences: Presences, exits: (seat: number) => number | null): number | null {
  const left = Math.max(...seats.map((seat) => exits(seat) ?? -Infinity));
  // Ninguém saiu ainda: ele acaba de chegar ao mapa.
  if (left === -Infinity) return null;
  const vanish = left + ADRIFT_TIME * 1000;
  const back = Math.min(...seats.flatMap((seat) => Object.values(presences.get(seat) ?? {})));
  return back <= vanish ? null : seaTime(vanish);
}

/** Se a viagem publicada é de antes de o navio sumir: quem o assumir ainda precisa acordá-lo. */
export const isLaidUp = (voyage: Voyage, vanishedAt: number): boolean => voyage.tick * VOYAGE_TICK <= vanishedAt;

/** O navio como se encontra ao voltar em `t`: onde sumiu, parado, com as velas recolhidas e nenhum trabalho em curso. */
export function layUp(voyage: Voyage, controls: ShipControls, ship: SailingShip, vanishedAt: number, t: number, seabed?: Seabed): { readonly voyage: Voyage; readonly controls: ShipControls } {
  const last = advance(resume(voyage, controls, vanishedAt), controls, ship, vanishedAt, seabed).voyage;
  const still = (value: number) => ({ value, rate: 0, since: t });
  return {
    voyage: last.aground ? postpone(last, t - vanishedAt) : startVoyage(courseAt(last.course, vanishedAt), t),
    controls: {
      ...controls,
      sails: controls.sails.map(() => still(0)),
      yards: controls.yards.map(({ ideal }, mast) => ({ ...still(yardAt(controls, mast, vanishedAt)), ideal })),
      helm: still(helmAt(controls, vanishedAt)),
      // A que descia chegou ao fundo.
      anchor: still(controls.anchor.rate > 0 ? 1 : anchorAt(controls, vanishedAt)),
    },
  };
}
