import type { Company } from '../controls/alongside';
import { freePlaceNear, SEABED, type Grounding, type Seabed } from '../controls/grounding';
import { anchorAt, helmAt, yardAt, type ShipControls, type Wounds } from '../controls/ship-controls';
import { advance, postpone, startVoyage, VOYAGE_TICK, type SailingShip, type Voyage } from '../controls/voyage';
import { isSunk, settle, type ShipDamage } from '../damage/damage';
import type { DamagedHull } from '../damage/hull';
import { mendTogether } from '../damage/repair';
import { courseAt } from '../sea/ship-motion';
import { resume } from './route';
import { seaTime, type Presences } from './schema';

/**
 * O navio sem ninguém: segue a rota por 30 s depois da última queda, some, e volta parado no mesmo lugar com quem
 * voltar. Sai só do que está no banco, então é o mesmo instante em todos, e ninguém precisa escrever nada.
 */

/** Quanto ele ainda navega sozinho, em segundos. */
export const ADRIFT_TIME = 30;
/** Água livre em volta de quem reaparece ao lado de outro navio, em metros. */
const ROOM = 0.5;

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

/**
 * O navio como se encontra ao voltar em `t`: onde sumiu, parado, com as velas recolhidas e nenhum trabalho em curso. Se há
 * outro casco ali (`company`), no lugar livre mais próximo. `wounds`: o dano dele. `groundings`: em que ele bateu antes de sumir.
 */
export function layUp(voyage: Voyage, controls: ShipControls, ship: SailingShip, vanishedAt: number, t: number, seabed: Seabed = SEABED, company?: Company, wounds?: Wounds): { readonly voyage: Voyage; readonly controls: ShipControls; readonly groundings: readonly Grounding[] } {
  const { voyage: last, groundings } = advance(resume(voyage, controls, vanishedAt), controls, ship, vanishedAt, seabed, wounds, company);
  // Sem ninguém para refazer a rota, os outros o viram seguir a última publicada até ali: vale o que viram, se cabe um navio.
  const seen = courseAt(voyage.course, vanishedAt);
  const place = seabed.contactAt(ship.profile, seen) ? courseAt(last.course, vanishedAt) : seen;
  const now = company && company.amid(seabed, company, t);
  const taken = now && seabed.isFree(ship.profile, place) && !now.isFree(ship.profile, place);
  const still = (value: number) => ({ value, rate: 0, since: t });
  return {
    groundings,
    voyage: taken ? startVoyage(freePlaceNear(now, ship.profile, place, ROOM), t) : last.aground ? postpone({ ...last, touches: undefined }, t - vanishedAt) : startVoyage(place, t),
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

/**
 * O dano que se encontra ao voltar em `t`: enquanto não havia ninguém, nem a água subiu nem a trégua correu, e os consertos
 * pararam. O que encheu antes de sumir continua no fundo.
 */
export function holdDamage(damage: ShipDamage, hull: DamagedHull, vanishedAt: number, t: number): ShipDamage {
  const from = Math.max(vanishedAt, damage.water.since);
  if (t <= from || isSunk(damage, hull, from)) return damage;
  const { damage: idle } = mendTogether(damage, hull, [], [], damage.water.since);
  const { truceUntil } = idle;
  return { ...idle, water: { ...settle(idle, hull, from).water, since: t }, truceUntil: truceUntil !== null && truceUntil > from ? truceUntil + t - from : truceUntil };
}
