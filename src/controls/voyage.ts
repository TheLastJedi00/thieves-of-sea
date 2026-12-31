import { windAt } from '../climate/climate';
import { changeDrift, changeSpeed, changeTurn, courseAt, haltAt, isTurning, topSpeed, velocityAt, type ShipCourse, type ShipPlace } from '../sea/ship-motion';
import { velocityTo, windHeading } from '../sea/wind';
import type { HullProfile } from '../ships/hull-profile';
import type { MastConfig, ShipConfig } from '../ships/types';
import { fenced, meet, type Ask, type Company, type Touch } from './alongside';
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
  /** O contato com os outros navios, se há algum. */
  readonly touches?: readonly Touch[];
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
export const postpone = ({ course, tick, aground, seat, touches }: Voyage, seconds: number): Voyage => {
  const { startedAt, speedAt = startedAt, turnAt = startedAt } = course;
  const ticks = Math.round(seconds * TICKS);
  return {
    course: { ...course, startedAt: startedAt + seconds, speedAt: speedAt + seconds, turnAt: turnAt + seconds },
    tick: tick + ticks,
    aground: aground && { ...aground, at: aground.at + seconds, effort: { ...aground.effort, since: aground.effort.since + seconds }, tide: aground.tide && aground.tide + ticks },
    ...(seat ? { seat: { ...seat, at: seat.at + seconds } } : {}),
    ...(touches
      ? { touches: touches.map((it) => ({ ...it, tick: it.tick + ticks, over: it.over && it.over + ticks, shock: it.shock && { ...it.shock, t: it.shock.t + seconds }, guess: null })) }
      : {}),
  };
};

/** Rumo para onde o vento vai, em degraus. */
const steppedWind = ({ x, z }: ShipPlace, t: number): number => Math.round(windHeading(windAt(x, z, t)) / DRIFT_STEP) * DRIFT_STEP;

/** O que os controles e o vento pedem à rota em `t`: âncora, velas e timão, e a deriva. */
function askOf(course: ShipCourse, controls: ShipControls, { handling, motion, masts }: SailingShip, { terrainAt }: Seabed, t: number, wounds?: Wounds): Ask {
  const place = courseAt(course, t);
  const grip = anchorGrip(controls, -terrainAt(place.x, place.z), t);
  const drive = driveAt(controls, handling, yieldsAt(controls, masts, place, t), t, grip, wounds);
  const drift = grip === 'hold' ? { x: 0, z: 0 } : velocityTo(steppedWind(place, t), DRIFT_SPEED);
  return { speed: drive.speed * motion.speed, turn: drive.turn, drift };
}

function obey(course: ShipCourse, { speed, turn, drift }: Ask, t: number): ShipCourse {
  let next = course;
  if (speed !== next.speed) next = changeSpeed(next, speed, t);
  if (turn !== (next.turn ?? 0)) next = changeTurn(next, turn, t);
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
 * que sobe no porão é ouvida a cada segundo cheio. `company` são os outros navios, com as rotas que se conhecem deles: os
 * que estão longe não mudam nada, nem custam.
 */
export function advance(voyage: Voyage, controls: ShipControls, ship: SailingShip, t: number, seabed: Seabed = SEABED, wounds?: Wounds, company?: Company): Passage {
  const last = Math.floor(t / VOYAGE_TICK);
  if (last <= voyage.tick) return { voyage, groundings: [] };
  const { profile } = ship;
  const groundings: Grounding[] = [];
  const isStirred = (n: number): boolean => n % TICKS === 0 || movedSince(controls, (n - 1) * VOYAGE_TICK) || (wounds !== undefined && wounds.since >= (n - 1) * VOYAGE_TICK);
  let { course, aground, seat } = voyage;
  let touches = company && voyage.touches;
  /** Metros que o navio ainda anda, para qualquer lado, sem tocar em nada. */
  let room = 0;
  /** O próximo passo em que outro navio pode estar ao alcance. */
  let watch = company && (company.others.length > 0 || touches) ? voyage.tick + 1 : Infinity;
  let tick = voyage.tick + 1;
  /** Um passo só com o vento, os controles e o fundo. Avança `tick` pelos passos em que nada acontece. */
  const sail = (): void => {
    const time = tick * VOYAGE_TICK;
    const before = (tick - 1) * VOYAGE_TICK;
    /** Passos até o próximo segundo cheio: até lá, os controles só trocam entre duas chamadas. */
    const quiet = Math.max(0, Math.min(TICKS - 1 - (tick % TICKS), watch - tick - 1));
    let stirred = isStirred(tick);
    if (aground) {
      ({ course, aground } = struggle({ course, aground }, controls, ship, watch <= tick ? fenced(seabed, profile, courseAt(course, time), company!, touches ?? [], time) : seabed, { n: tick, tick: VOYAGE_TICK, stirred, windAt: steppedWind, wounds }));
      if (aground) {
        if (!stirred && aground.effort.rate === 0 && isStill(course, time)) tick += quiet;
        return;
      }
      seat = settle(seat, null, courseAt(course, time).heading, time);
      stirred = true;
    }

    const due = stirred || isTurning(course, before);
    if (due && !touches?.some(({ near }) => near)) course = obey(course, askOf(course, controls, ship, seabed, time, wounds), time);
    if (isStill(course, time)) {
      if (!due) tick += quiet;
      return;
    }
    const step = topSpeed(course, time) * VOYAGE_TICK;
    if (room <= step) room = seabed.roomAround(profile, courseAt(course, time));
    if (room > step) {
      room -= step;
      if (due) return;
      const skipped = Math.min(quiet, Math.ceil(room / step) - 1);
      tick += skipped;
      room -= skipped * step;
      return;
    }
    const ahead = courseAt(course, time + VOYAGE_TICK);
    const contact = seabed.contactAt(profile, ahead);
    if (!contact) return;
    const shock = shockOf(course, ahead, contact, time);
    if (shock) groundings.push(shock);
    const { x, z } = velocityAt(course, time);
    course = haltAt(course, time);
    aground = runAground(seabed, profile, courseAt(course, time), contact, x === 0 && z === 0 ? null : Math.atan2(x, -z), time);
    seat = settle(seat, aground, courseAt(course, time).heading, time);
  };
  for (; tick <= last; tick++) {
    sail();
    if (watch > tick) continue;
    const time = tick * VOYAGE_TICK;
    const steering = {
      controls,
      profile,
      cruise: ship.motion.speed,
      stirred: isStirred(tick),
      ask: (from: ShipCourse) => askOf(from, controls, ship, seabed, time, wounds),
      obey: (from: ShipCourse, ask: Ask) => obey(from, ask, time),
    };
    const was = course;
    const met = meet({ course, tick, aground, ...(touches ? { touches } : {}) }, company!, seabed, steering, tick);
    ({ course, watch } = met);
    touches = met.touches.length > 0 ? met.touches : undefined;
    groundings.push(...met.groundings);
    if (course !== was) room = 0;
  }
  return { voyage: { course, tick: last, aground, ...(seat ? { seat } : {}), ...(touches ? { touches } : {}) }, groundings };
}
