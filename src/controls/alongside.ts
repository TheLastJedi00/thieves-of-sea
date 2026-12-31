import { apart, touchPoint, type Meeting } from '../damage/ramming';
import { courseAt, velocityAt, type ShipCourse, type ShipPlace } from '../sea/ship-motion';
import type { HullProfile } from '../ships/hull-profile';
import { LEAST_SHOCK, shockAt, type Grounding, type Seabed } from './grounding';
import { anchorGrip, type ShipControls } from './ship-controls';
import type { Voyage } from './voyage';

/**
 * O navio que toca noutro: a parada, o empurrão e o caminho encostado. Cada responsável só muda a rota do próprio
 * navio, e a mesma conta (`encounter`) lhe diz o que o outro faz, até a rota publicada dele chegar.
 */

/** Outro navio do mapa, com a última rota e os últimos controles que se conhecem dele. */
export interface Neighbour {
  readonly id: string;
  readonly voyage: Voyage;
  readonly controls: ShipControls;
  readonly profile: HullProfile;
}

/** Os outros navios, e como este se chama entre eles. Quem está afundando fica de fora. */
export interface Company {
  readonly id: string;
  readonly others: readonly Neighbour[];
  /** A conta da colisão vem junto, para o começo do jogo, sem mais ninguém no mapa, não a baixar. */
  readonly meet: typeof meet;
  readonly fenced: typeof fenced;
  readonly amid: typeof amid;
}
type Around = Pick<Company, 'id' | 'others'>;

export const companyOf = (id: string, others: readonly Neighbour[]): Company => ({ id, others, meet, fenced, amid });

interface Flat {
  readonly x: number;
  readonly z: number;
}

/** O contato com um navio, serializável como a rota. */
export interface Touch {
  readonly other: string;
  /** Passo do último toque. */
  readonly tick: number;
  /** Encostados: a rota desvia do outro casco, até haver água entre eles. */
  readonly near: boolean;
  /** O contato do par está desligado: um atravessa o outro até se afastarem. */
  readonly off: boolean;
  /** O empurrão que este navio leva, em m/s, ou `null` se já sobra espaço. */
  readonly push: Flat | null;
  /** Desde que passo os cascos se sobrepõem. */
  readonly over: number | null;
  /** O último choque: é o que se publica com a rota. */
  readonly shock: Pick<Grounding, 't' | 'point' | 'normal' | 'speed'> | null;
  /** A rota que o outro deve ter tomado, enquanto a dele não chega. */
  readonly guess: ShipCourse | null;
}

/** O que os controles e o vento pedem à rota. */
export interface Ask {
  readonly speed: number;
  readonly turn: number;
  readonly drift: Flat;
}

/** Passo da rota, o mesmo de `voyage.ts`. */
const STEP = 1 / 20;
const SECOND = 20;
/** Velocidade com que o par se afasta, em m/s; a água que sobra entre os dois, e aquela em que deixam de estar encostados, em metros. */
const PUSH = 1;
const SPARE = 0.5;
const CLEAR = 1;
/** Parte da velocidade ao longo do casco que o choque deixa, e do giro com que o timão responde encostado. */
const GLIDE = 0.8;
const HELM_SHARE = 1 / 3;
/** Passos sobrepostos até se desligar o contato, em que se adivinha a rota do outro, e em que se guarda um contato desfeito. */
const PATIENCE = 5 * SECOND;
const GUESS = 1.5 * SECOND;
const MEMORY = 4 * SECOND;
/** Segundos em que dois choques vistos dos dois lados são o mesmo, em que se aceita o do outro, e a distância dos cascos nele, em metros. */
const SAME = 1;
const HEARD = 3;
const HEARD_GAP = 2;
/** Mais depressa que isto dois navios nunca se aproximam, em m/s, já com o giro. */
const SPRINT = 24;

const STILL: Flat = { x: 0, z: 0 };
const dot = (a: Flat, b: Flat): number => a.x * b.x + a.z * b.z;
const plus = (a: Flat, b: Flat, k = 1): Flat => ({ x: a.x + b.x * k, z: a.z + b.z * k });

/** O par, sempre na mesma ordem: os dois lados chegam aos mesmos números. A normal vem do outro para este. */
function meeting(id: string, hull: HullProfile, place: ShipPlace, { id: other, profile }: Pick<Neighbour, 'id' | 'profile'>, there: ShipPlace): Meeting {
  const [mine, theirs] = [{ plan: hull.plan, place }, { plan: profile.plan, place: there }];
  if (id < other) return apart(mine, theirs);
  const { gap, x, z } = apart(theirs, mine);
  return { gap, x: -x, z: -z };
}

/** Um navio no instante do choque, com o lugar do passo seguinte, em que os cascos se tocam. */
export interface Ramming {
  readonly profile: HullProfile;
  readonly course: ShipCourse;
  readonly place: ShipPlace;
}

/** O que o choque faz a um dos dois. */
export interface Half {
  /** A velocidade que lhe sobra. */
  readonly keeps: Flat;
  /** O choque visto dele, ou `null` se foi só um encosto. */
  readonly shock: Grounding | null;
}

/** Tira a velocidade contra o outro; da que corre ao longo do casco fica `glide`. `normal`: do outro para este. */
function strip(v: Flat, normal: Flat, glide = 1): Flat {
  const against = dot(v, normal);
  const along = plus(v, normal, -against);
  return plus({ x: along.x * glide, z: along.z * glide }, normal, Math.max(against, 0));
}

/** O choque entre dois navios em `t`: as duas metades de uma conta só. `normal`: de `b` para `a`, com os cascos nos lugares do passo seguinte. */
export function encounter(a: Ramming & { readonly id: string }, b: Ramming & { readonly id: string }, normal: Flat, t: number): readonly [Half, Half] {
  const [first, second] = a.id < b.id ? [a, b] : [b, a];
  const point = touchPoint({ plan: first.profile.plan, place: first.place }, { plan: second.profile.plan, place: second.place });
  const at = ({ course, place }: Ramming): Flat => velocityAt(course, t, point.x - place.x, point.z - place.z);
  const speed = -dot(plus(at(a), at(b), -1), normal);
  const masses = a.profile.bulk + b.profile.bulk;
  const glide = speed < LEAST_SHOCK ? 1 : GLIDE;
  const half = (me: Ramming, other: Ramming & { readonly id: string }, out: Flat): Half => ({
    keeps: strip(velocityAt(me.course, t), out, glide),
    shock: speed < LEAST_SHOCK ? null : shockAt(me.place, other, point, out, speed, (speed * other.profile.bulk) / masses, t),
  });
  return [half(a, b, normal), half(b, a, { x: -normal.x, z: -normal.z })];
}

/** O choque que o outro publicou, visto deste navio. */
function mirrored(shock: NonNullable<Touch['shock']>, from: ShipPlace, me: { readonly place: ShipPlace; readonly bulk: number }, other: Neighbour): Grounding {
  const [sin, cos] = [Math.sin(from.heading), Math.cos(from.heading)];
  const turned = ({ x, z }: Flat): Flat => ({ x: x * cos - z * sin, z: x * sin + z * cos });
  const normal = turned(shock.normal);
  const { bulk } = other.profile;
  return shockAt(me.place, { id: other.id, place: from }, plus(from, turned(shock.point)), { x: -normal.x, z: -normal.z }, shock.speed, (shock.speed * bulk) / (bulk + me.bulk), shock.t);
}

/** A rota com velocidade constante `v`, marcha no rumo da proa e o resto em deriva. */
function gliding(course: ShipCourse, v: Flat, push: Flat, turn: number, t: number): ShipCourse {
  const place = courseAt(course, t);
  const bow = { x: Math.sin(place.heading), z: -Math.cos(place.heading) };
  const speed = Math.max(dot(v, bow), 0);
  const { x: driftX, z: driftZ } = plus(plus(v, bow, -speed), push);
  return { ...place, fromSpeed: speed, speed, startedAt: t, speedAt: t, fromTurn: turn, turn, turnAt: t, driftX, driftZ };
}

const sameMotion = (a: ShipCourse, b: ShipCourse): boolean =>
  (['fromSpeed', 'speed', 'fromTurn', 'turn', 'driftX', 'driftZ'] as const).every((key) => Math.abs((a[key] ?? 0) - (b[key] ?? 0)) < 1e-6);

/** Se o navio não sai do lugar por mais que o empurrem: encalhado, ou com a âncora a segurá-lo. */
const isHeld = ({ aground }: Pick<Voyage, 'aground'>, controls: ShipControls, { x, z }: ShipPlace, { terrainAt }: Seabed, t: number): boolean =>
  aground !== null || anchorGrip(controls, -terrainAt(x, z), t) === 'hold';

/** O mar com os cascos dos outros em volta: um navio encalhado não se arrasta para dentro deles. Os que já se sobrepõem não contam. */
export function fenced(seabed: Seabed, hull: HullProfile, place: ShipPlace, { id, others }: Around, touches: readonly Touch[], t: number): Seabed {
  const hulls = others
    .map((other) => ({ other, there: courseAt(other.voyage.course, t) }))
    .filter(({ other, there }) => Math.hypot(there.x - place.x, there.z - place.z) < hull.radius + other.profile.radius + CLEAR && !touches.some((touch) => touch.other === other.id && touch.off) && meeting(id, hull, place, other, there).gap > 0);
  if (hulls.length === 0) return seabed;
  return { ...seabed, isFree: (mine, at, room = 0) => seabed.isFree(mine, at, room) && hulls.every(({ other, there }) => meeting(id, mine, at, other, there).gap > 0) };
}

/** O mar com os cascos dos outros onde estão em `t`: um navio que volta não aparece dentro deles. */
export function amid(seabed: Seabed, { id, others }: Around, t: number): Seabed {
  const hulls = others.map((other) => ({ other, there: courseAt(other.voyage.course, t) }));
  return { ...seabed, isFree: (hull, at, room = 0) => seabed.isFree(hull, at, room) && hulls.every(({ other, there }) => meeting(id, hull, at, other, there).gap > room) };
}

export interface Meet {
  readonly course: ShipCourse;
  readonly touches: readonly Touch[];
  readonly groundings: readonly Grounding[];
  /** O próximo passo em que vale a pena olhar. */
  readonly watch: number;
}

export interface Steering {
  readonly controls: ShipControls;
  readonly profile: HullProfile;
  /** Velocidade de cruzeiro, em m/s. */
  readonly cruise: number;
  /** Algo se mexeu a bordo desde o passo anterior. */
  readonly stirred: boolean;
  ask(course: ShipCourse): Ask;
  obey(course: ShipCourse, ask: Ask): ShipCourse;
}

/** Um passo do relógio, o de número `n`, com os outros navios por perto, depois do contato com o fundo. */
export function meet({ course, aground, touches = [] }: Voyage, { id, others }: Around, seabed: Seabed, ship: Steering, n: number): Meet {
  const t = n * STEP;
  const next = t + STEP;
  const { profile, controls } = ship;
  const [here, ahead] = [courseAt(course, t), courseAt(course, next)];
  const held = isHeld({ aground }, controls, here, seabed, t);
  const groundings: Grounding[] = [];
  const kept: Touch[] = [];
  /** Os cascos que contam agora: a normal de cada um e onde estará no passo seguinte. */
  const hulls: { readonly other: Neighbour; readonly normal: Flat; readonly there: ShipPlace; readonly gap: number }[] = [];
  let watch = Infinity;
  let glide = 1;
  let replan = ship.stirred || n % SECOND === 0;
  let pinned = false;

  for (const other of others) {
    let touch = touches.find((it) => it.other === other.id);
    const said = other.voyage.touches?.find((it) => it.other === id);
    const knows = touch !== undefined && said !== undefined && said.tick >= touch.tick - SAME * SECOND;
    const guess = touch?.guess && !knows && n - touch.tick < GUESS ? touch.guess : null;
    const theirs = guess ?? other.voyage.course;
    const there = courseAt(theirs, next);
    const away = Math.hypot(there.x - ahead.x, there.z - ahead.z) - profile.radius - other.profile.radius - CLEAR;
    if (away > 0 && !touch) {
      watch = Math.min(watch, n + 1 + Math.floor(away / (SPRINT * STEP)));
      continue;
    }
    const meets = meeting(id, profile, ahead, other, there);
    const { gap } = meets;

    const report = said?.shock;
    if (report && !touch?.off && report.t <= t && t - report.t < HEARD && !(touch?.shock && Math.abs(touch.shock.t - report.t) <= SAME)) {
      const [mine, from] = [courseAt(course, report.t), courseAt(other.voyage.course, report.t)];
      if (meeting(id, profile, mine, other, from).gap <= HEARD_GAP) {
        const shock = mirrored(report, from, { place: mine, bulk: profile.bulk }, other);
        groundings.push(shock);
        touch = { other: other.id, tick: n, near: true, off: false, push: STILL, over: null, shock: shockNote(shock), guess: null };
        [glide, replan] = [GLIDE, true];
      }
    }
    if (!touch && gap > 0) {
      watch = Math.min(watch, n + 1 + Math.floor(gap / (SPRINT * STEP)));
      continue;
    }
    watch = n + 1;
    if (touch?.off) {
      if (gap < CLEAR) kept.push(touch);
      continue;
    }
    const lapped = gap <= 0 && meeting(id, profile, here, other, courseAt(theirs, t)).gap <= 0;
    if (!touch && lapped) {
      kept.push({ other: other.id, tick: n, near: false, off: true, push: null, over: null, shock: null, guess: null });
      continue;
    }

    const normal: Flat = { x: meets.x, z: meets.z };
    const inwards = { x: -normal.x, z: -normal.z };
    let { near, push, over, shock, tick } = touch ?? { near: true, push: null, over: null, shock: null, tick: n };
    let mirror = guess;
    if (gap <= 0) {
      replan = near = true;
      if (!lapped) {
        const [mine, half] = encounter({ id, profile, course, place: ahead }, { id: other.id, profile: other.profile, course: theirs, place: there }, normal, t);
        if (mine.shock && !(shock && t - shock.t < SAME)) {
          groundings.push(mine.shock);
          shock = shockNote(mine.shock);
          glide = GLIDE;
        }
        // Enquanto a rota dele não chega, vale a que esta mesma conta lhe dá.
        if (!knows) mirror = gliding(theirs, half.keeps, STILL, 0, t);
        tick = n;
      }
      push ??= STILL;
    }
    over = lapped ? (over ?? n) : null;
    if (near && gap >= CLEAR) [near, replan] = [false, true];
    if (push && gap >= SPARE) [push, replan] = [null, true];
    let off = over !== null && n - over >= PATIENCE;
    if (push && !off) {
      const [mine, his] = [held, isHeld(other.voyage, other.controls, there, seabed, t)];
      const stuckHere = mine || !seabed.isFree(profile, { ...here, ...plus(here, normal, SPARE) });
      const stuckThere = his || !seabed.isFree(other.profile, { ...there, ...plus(there, inwards, SPARE) });
      if (stuckHere && stuckThere) off = pinned = true;
      else {
        const share = stuckHere ? 0 : stuckThere ? 1 : other.profile.bulk / (profile.bulk + other.profile.bulk);
        const now = { x: normal.x * PUSH * share, z: normal.z * PUSH * share };
        if (Math.hypot(now.x - push.x, now.z - push.z) > 0.05 * PUSH) [push, replan] = [now, true];
        if (mirror && !stuckThere) mirror = gliding(mirror, STILL, { x: inwards.x * PUSH * (1 - share), z: inwards.z * PUSH * (1 - share) }, 0, t);
      }
    } else if (mirror && !push && mirror.driftX !== undefined && dot({ x: mirror.driftX, z: mirror.driftZ ?? 0 }, inwards) > 0) mirror = gliding(mirror, STILL, STILL, 0, t);
    if (off) {
      kept.push({ other: other.id, tick, near: false, off: true, push: null, over: null, shock, guess: null });
      replan = true;
      continue;
    }
    if (!near && n - tick > MEMORY) continue;
    kept.push({ other: other.id, tick, near, off, push, over, shock, guess: mirror });
    if (near) hulls.push({ other, normal, there, gap });
  }

  const done = (to: ShipCourse): Meet => ({ course: to, touches: kept, groundings, watch });
  const wasNear = touches.some(({ near }) => near);
  if (aground) return done(course);
  if (hulls.length === 0) return done(pinned ? gliding(course, STILL, STILL, 0, t) : wasNear ? ship.obey(course, ship.ask(course)) : course);
  if (!replan) return done(course);

  const ask = ship.ask(course);
  const bow = { x: Math.sin(here.heading), z: -Math.cos(here.heading) };
  const clear = (v: Flat, share = 1): Flat => {
    let left = v;
    for (const { normal } of hulls) left = strip(left, normal, share);
    return hulls.every(({ normal }) => dot(left, normal) > -1e-6) ? left : STILL;
  };
  const pushed = touches.reduce((sum, { push }) => plus(sum, push ?? STILL), STILL);
  const own = plus(velocityAt(course, t), pushed, -1);
  const wanted = plus({ x: bow.x * ask.speed, z: bow.z * ask.speed }, ask.drift);
  const push = kept.reduce((sum, it) => plus(sum, it.push ?? STILL), STILL);
  const turn = ask.turn * HELM_SHARE;
  const isPushed = kept.some((it) => it.push);
  let along = clear(own, glide);
  if (n % SECOND === 0) {
    const gain = plus(clear(wanted), along, -1);
    along = plus(along, gain, Math.min(1, ship.cruise / 4 / (Math.hypot(gain.x, gain.z) || 1)));
  }
  const inward = (v: Flat): boolean => hulls.some(({ normal }) => dot(v, normal) < -1e-6);
  const choices: (() => ShipCourse)[] = [
    ...(isPushed || inward(wanted) || inward(own) ? [] : [() => ship.obey(course, { ...ask, turn })]),
    () => gliding(course, along, push, turn, t),
    () => gliding(course, along, push, 0, t),
    () => gliding(course, STILL, push, 0, t),
  ];
  for (const choose of choices) {
    const to = choose();
    const place = courseAt(to, next);
    const fits = hulls.every(({ other, there, gap }) => {
      const then = meeting(id, profile, place, other, there).gap;
      return then > 0 || (gap <= 0 && then >= gap - 1e-6);
    });
    if (fits && seabed.contactAt(profile, place) === null) return done(sameMotion(to, course) ? course : to);
  }
  return done(gliding(course, STILL, STILL, 0, t));
}

const shockNote = ({ t, point, normal, speed }: Grounding): NonNullable<Touch['shock']> => ({ t, point, normal, speed });
