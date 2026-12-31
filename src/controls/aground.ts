import { changeTurn, courseAt, haltAt, isTurning, pushAt, topSpeed, type ShipCourse, type ShipPlace } from '../sea/ship-motion';
import { velocityTo, wrapAngle } from '../sea/wind';
import type { HullProfile } from '../ships/hull-profile';
import type { HandlingConfig } from '../ships/types';
import { freePlaceNear, freeRun, type Contact, type Seabed } from './grounding';
import { anchorAt, driveAt, isManned, spreadAt, type ShipControls, type Wounds } from './ship-controls';
import { atRest, setRate, workAt, type Work, type WorkSpec } from './work';

/**
 * O navio encalhado: parado no último lugar livre, só se mexe pelo vento nas velas, pelo timão ou puxado pela
 * âncora, e cada passo só acontece se o casco couber no lugar seguinte. Puro e serializável, como a rota.
 */
export interface Aground {
  /** Instante do encalhe, no relógio do mar. */
  readonly at: number;
  /** Rumo do lado do mar: para lá a âncora é lançada. */
  readonly seaward: number;
  /** Segundos de esforço da tripulação. */
  readonly effort: Work;
  /** Passo do relógio em que a maré acaba de levar o navio à água livre. */
  readonly tide: number | null;
}

/** Segundos de esforço até a maré, e a velocidade dela, em m/s. */
const PATIENCE = 60;
const EFFORT: WorkSpec = { min: 0, max: PATIENCE, stops: [], pause: 0 };
export const TIDE_SPEED = 0.5;
/** Água livre em volta do casco para voltar a navegar, e a que a maré procura, para o vento não o devolver logo. */
export const FREE_ROOM = 1;
const TIDE_ROOM = 3;
/** Recuo com as velas todas abertas, em m/s; parte do giro normal que o timão consegue; e quanto a âncora puxa ao subir inteira, em metros. */
const SAIL_SPEED = 0.5;
const HELM_SHARE = 1 / 3;
export const KEDGE = 15;
/** Água que o lado do mar precisa ter, em metros, e rumos em que se procura outro. */
const SEAWARD_RUN = 12;
const BEARINGS = 16;

/** O navio encalha no lugar em que está, vindo no rumo `came`, ou só girando, com `null`. */
export function runAground(seabed: Seabed, hull: HullProfile, place: ShipPlace, { outX, outZ }: Contact, came: number | null, t: number): Aground {
  let seaward = came === null ? Math.atan2(outX, -outZ) : came + Math.PI;
  let best = freeRun(seabed, hull, place, seaward, SEAWARD_RUN);
  if (best < SEAWARD_RUN) {
    for (let k = 0; k < BEARINGS; k++) {
      const toward = (2 * Math.PI * k) / BEARINGS;
      const run = freeRun(seabed, hull, place, toward, KEDGE);
      if (run > best) [seaward, best] = [toward, run];
    }
  }
  return { at: t, seaward: wrapAngle(seaward), effort: atRest(0), tide: null };
}

/** Segundos de esforço somados até `t`. */
export const effortAt = ({ effort }: Aground, t: number): number => workAt(effort, EFFORT, t);

/** Se a âncora está puxando o navio para o mar. */
const isKedging = (controls: ShipControls, t: number): boolean => controls.anchor.rate < 0 && anchorAt(controls, t) > 0;

interface Push {
  readonly x: number;
  readonly z: number;
  readonly turn: number;
}

/** O que a tripulação pede ao navio encalhado. A âncora vale mais que o vento. `wind` é o rumo para onde ele vai. */
function pushOf(controls: ShipControls, handling: HandlingConfig, { heading }: ShipPlace, { seaward }: Aground, wind: number, t: number, tick: number, wounds?: Wounds): Push {
  const { x, z } = isKedging(controls, t) ? velocityTo(seaward, -controls.anchor.rate * KEDGE) : velocityTo(wind, spreadAt(controls, t, wounds) * SAIL_SPEED);
  const turn = driveAt(controls, handling, controls.sails.map(() => 0), t, 'home', wounds).turn * HELM_SHARE;
  // Com a proa para a água livre, girar mais só a tiraria de lá.
  return { x, z, turn: Math.abs(wrapAngle(heading - seaward)) <= Math.abs(turn) * tick ? 0 : turn };
}

/** As saídas de um navio encalhado. */
export interface WaysOut {
  /** O vento nas velas o leva para água livre. */
  readonly sail: boolean;
  /** Bordos para onde o timão o gira. */
  readonly helm: readonly (1 | -1)[];
  /** Há água para a âncora o puxar. */
  readonly anchor: boolean;
}

/** Quanto se experimenta de cada saída: metros e radianos. */
const TRIAL = { run: 1, turn: Math.PI / 90 } as const;

/** As saídas que valem no lugar em que o navio está. `wind` é o rumo para onde ele vai. */
export function waysOut(seabed: Seabed, hull: HullProfile, place: ShipPlace, { seaward }: Pick<Aground, 'seaward'>, wind: number): WaysOut {
  const runs = (toward: number): boolean => freeRun(seabed, hull, place, toward, TRIAL.run) >= TRIAL.run;
  const facing = Math.abs(wrapAngle(place.heading - seaward)) <= TRIAL.turn;
  return {
    sail: runs(wind),
    helm: facing ? [] : ([-1, 1] as const).filter((side) => seabed.isFree(hull, { ...place, heading: place.heading + side * TRIAL.turn })),
    anchor: runs(seaward),
  };
}

/** Aviso do timão de um navio encalhado. */
export function waysOutLabel({ sail, helm, anchor }: WaysOut): string {
  const turns = helm.length === 2 ? 'girar o timão' : helm.map((side) => `timão a ${side > 0 ? 'estibordo' : 'bombordo'}`);
  const ways = [...(anchor ? ['soltar e subir a âncora'] : []), ...(sail ? ['abrir as velas'] : []), ...[turns].flat()];
  if (ways.length === 0) return 'Encalhado · insista até a maré';
  return `Encalhado · ${ways.length === 1 ? ways[0] : `${ways.slice(0, -1).join(', ')} ou ${ways[ways.length - 1]}`}`;
}

export interface Struggle {
  readonly course: ShipCourse;
  /** `null` quando o navio volta a navegar. */
  readonly aground: Aground | null;
}

/**
 * Um passo do relógio de um navio encalhado, de `tick` segundos, o de número `n`. `stirred`: algo se mexeu a bordo
 * desde o anterior ou o segundo é cheio, e o que a tripulação pede pode ter mudado.
 */
export function struggle(
  { course, aground }: { readonly course: ShipCourse; readonly aground: Aground },
  controls: ShipControls,
  { handling, profile }: { readonly handling: HandlingConfig; readonly profile: HullProfile },
  seabed: Seabed,
  { n, tick, stirred, windAt, wounds }: { readonly n: number; readonly tick: number; readonly stirred: boolean; readonly windAt: (place: ShipPlace, t: number) => number; readonly wounds?: Wounds },
): Struggle {
  const t = n * tick;
  if (aground.tide !== null) return n < aground.tide ? { course, aground } : { course: haltAt(course, t), aground: null };

  const moving = !isStill(course, t);
  const effort = setRate(aground.effort, EFFORT, isManned(controls) ? 1 : 0, t);
  const next = effort === aground.effort ? aground : { ...aground, effort };
  if (!moving && !stirred && effort.rate === 0) return { course, aground: next };

  const place = courseAt(course, t);
  if (moving && !isKedging(controls, t) && seabed.isFree(profile, place, FREE_ROOM)) return { course: changeTurn(course, 0, t), aground: null };
  if (effortAt(next, t) >= PATIENCE - tick / 2) {
    const free = freePlaceNear(seabed, profile, place, TIDE_ROOM);
    const ticks = Math.max(1, Math.ceil(Math.hypot(free.x - place.x, free.z - place.z) / (TIDE_SPEED * tick)));
    return { course: pushAt(course, { x: (free.x - place.x) / (ticks * tick), z: (free.z - place.z) / (ticks * tick), turn: 0 }, t), aground: { ...next, tide: n + ticks } };
  }
  if (!moving && !stirred) return { course, aground: next };

  const asked = pushOf(controls, handling, place, aground, windAt(place, t), t, tick, wounds);
  const { x, z, turn } = asked;
  // Se o casco não cabe onde os dois juntos o levariam, vale um só.
  const push = [asked, { x, z, turn: 0 }, { x: 0, z: 0, turn }].find((p) => isPush(p) && seabed.isFree(profile, { x: place.x + p.x * tick, z: place.z + p.z * tick, heading: place.heading + p.turn * tick })) ?? STILL;
  if (push.x === (course.driftX ?? 0) && push.z === (course.driftZ ?? 0) && push.turn === (course.turn ?? 0)) return { course, aground: next };
  return { course: pushAt(course, push, t), aground: next };
}

const STILL: Push = { x: 0, z: 0, turn: 0 };
const isPush = ({ x, z, turn }: Push): boolean => x !== 0 || z !== 0 || turn !== 0;
export const isStill = (course: ShipCourse, t: number): boolean => !isTurning(course, t) && topSpeed(course, t) === 0;
