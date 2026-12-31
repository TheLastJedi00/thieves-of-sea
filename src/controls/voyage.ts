import { windAt } from '../climate/climate';
import { changeDrift, changeSpeed, changeTurn, courseAt, haltAt, isTurning, topSpeed, velocityAt, type ShipCourse, type ShipPlace } from '../sea/ship-motion';
import { velocityTo, windHeading } from '../sea/wind';
import type { HullProfile } from '../ships/hull-profile';
import type { MastConfig, ShipConfig } from '../ships/types';
import { isStill, runAground, struggle, type Aground } from './aground';
import { settle, type Seat } from './seat';
import { SEABED, shockOf, type Grounding, type Seabed } from './grounding';
import { yieldsAt } from './sailing';
import { anchorGrip, driveAt, movedSince, type ShipControls, type Wounds } from './ship-controls';

/** Passos da rota por segundo, e a duração de um: a taxa de quadros não muda a rota. */
const TICKS = 20;
export const VOYAGE_TICK = 1 / TICKS;

/** Deriva do navio solto, em m/s, e os degraus do rumo dela. */
export const DRIFT_SPEED = 0.25;
const DRIFT_STEP = (5 * Math.PI) / 180;

export interface Voyage {
  readonly course: ShipCourse;
  /** Último passo do relógio já aplicado. */
  readonly tick: number;
  /** Encalhado desde quando e como sai, ou `null`. */
  readonly aground: Aground | null;
  /** O casco se assentando no fundo ou se soltando dele. Só do balanço: a rota não o lê. */
  readonly seat?: Seat;
}

/** A rota levada adiante e os choques do caminho, em ordem. */
export interface Passage {
  readonly voyage: Voyage;
  readonly groundings: readonly Grounding[];
}

/** O que a rota precisa saber do navio. */
export interface SailingShip extends Pick<ShipConfig, 'handling' | 'motion'> {
  readonly masts: readonly MastConfig[];
  readonly profile: HullProfile;
}

export const startVoyage = ({ x, z, heading }: ShipPlace, t: number): Voyage => ({
  course: { x, z, heading, fromSpeed: 0, speed: 0, startedAt: t },
  tick: Math.floor(t / VOYAGE_TICK),
  aground: null,
});

/** A mesma viagem, contada `seconds` mais tarde: adianta o relógio sem mover o navio (painel de desenvolvimento). */
export const postpone = ({ course, tick, aground, seat }: Voyage, seconds: number): Voyage => {
  const { startedAt, speedAt = startedAt, turnAt = startedAt } = course;
  const ticks = Math.round(seconds * TICKS);
  return {
    course: { ...course, startedAt: startedAt + seconds, speedAt: speedAt + seconds, turnAt: turnAt + seconds },
    tick: tick + ticks,
    aground: aground && { ...aground, at: aground.at + seconds, effort: { ...aground.effort, since: aground.effort.since + seconds }, tide: aground.tide && aground.tide + ticks },
    ...(seat ? { seat: { ...seat, at: seat.at + seconds } } : {}),
  };
};

/** Rumo para onde o vento vai, em degraus. */
const steppedWind = ({ x, z }: ShipPlace, t: number): number => Math.round(windHeading(windAt(x, z, t)) / DRIFT_STEP) * DRIFT_STEP;

/** A rota com o que os controles e o vento pedem em `t`: âncora, velas e timão, e a deriva. */
function obey(course: ShipCourse, controls: ShipControls, { handling, motion, masts }: SailingShip, { terrainAt }: Seabed, t: number, wounds?: Wounds): ShipCourse {
  const place = courseAt(course, t);
  const grip = anchorGrip(controls, -terrainAt(place.x, place.z), t);
  const drive = driveAt(controls, handling, yieldsAt(controls, masts, place, t), t, grip, wounds);
  const drift = grip === 'hold' ? { x: 0, z: 0 } : velocityTo(steppedWind(place, t), DRIFT_SPEED);
  let next = course;
  if (drive.speed * motion.speed !== next.speed) next = changeSpeed(next, drive.speed * motion.speed, t);
  if (drive.turn !== (next.turn ?? 0)) next = changeTurn(next, drive.turn, t);
  if (drift.x !== (next.driftX ?? 0) || drift.z !== (next.driftZ ?? 0)) next = changeDrift(next, drift.x, drift.z, t);
  return next;
}

/**
 * Leva a rota até `t` com os controles de agora. Chame também logo antes de cada ordem nova, para
 * os passos anteriores a ela valerem com os controles antigos. O vento nas velas muda com o rumo, com o
 * lugar e com a hora. Os controles só são relidos se o navio vira, se algo se mexeu a bordo desde o passo anterior
 * ou a cada segundo cheio: a regra não olha os quadros, então os degraus de velocidade caem no mesmo
 * instante em todo cliente. O contato é visto um passo adiante: o casco para no último lugar livre, e ninguém chega
 * a vê-lo dentro da terra. O dano (`wounds`) vale como os controles: leve a rota até a mudança dele com o de antes. A água
 * que sobe no porão é ouvida a cada segundo cheio.
 */
export function advance(voyage: Voyage, controls: ShipControls, ship: SailingShip, t: number, seabed: Seabed = SEABED, wounds?: Wounds): Passage {
  const last = Math.floor(t / VOYAGE_TICK);
  if (last <= voyage.tick) return { voyage, groundings: [] };
  const { profile } = ship;
  const groundings: Grounding[] = [];
  let { course, aground, seat } = voyage;
  /** Metros que o navio ainda anda, para qualquer lado, sem tocar em nada. */
  let room = 0;
  for (let tick = voyage.tick + 1; tick <= last; tick++) {
    const time = tick * VOYAGE_TICK;
    const before = (tick - 1) * VOYAGE_TICK;
    /** Passos até o próximo segundo cheio: até lá, os controles só trocam entre duas chamadas. */
    const quiet = TICKS - 1 - (tick % TICKS);
    let stirred = tick % TICKS === 0 || movedSince(controls, before) || (wounds !== undefined && wounds.since >= before);
    if (aground) {
      ({ course, aground } = struggle({ course, aground }, controls, ship, seabed, { n: tick, tick: VOYAGE_TICK, stirred, windAt: steppedWind, wounds }));
      if (aground) {
        if (!stirred && aground.effort.rate === 0 && isStill(course, time)) tick += quiet;
        continue;
      }
      seat = settle(seat, null, courseAt(course, time).heading, time);
      stirred = true;
    }

    const due = stirred || isTurning(course, before);
    if (due) course = obey(course, controls, ship, seabed, time, wounds);
    if (isStill(course, time)) {
      if (!due) tick += quiet;
      continue;
    }
    const step = topSpeed(course, time) * VOYAGE_TICK;
    if (room <= step) room = seabed.roomAround(profile, courseAt(course, time));
    if (room > step) {
      room -= step;
      if (due) continue;
      const skipped = Math.min(quiet, Math.ceil(room / step) - 1);
      tick += skipped;
      room -= skipped * step;
      continue;
    }
    const ahead = courseAt(course, time + VOYAGE_TICK);
    const contact = seabed.contactAt(profile, ahead);
    if (!contact) continue;
    const shock = shockOf(course, ahead, contact, time);
    if (shock) groundings.push(shock);
    const { x, z } = velocityAt(course, time);
    course = haltAt(course, time);
    aground = runAground(seabed, profile, courseAt(course, time), contact, x === 0 && z === 0 ? null : Math.atan2(x, -z), time);
    seat = settle(seat, aground, courseAt(course, time).heading, time);
  }
  return { voyage: { course, tick: last, aground, ...(seat ? { seat } : {}) }, groundings };
}
