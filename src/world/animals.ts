import { hourAt } from '../atmosphere/day';
import { clamp, invLerp, lerp, smoothstep } from '../core/math';
import { wrapAngle } from '../sea/wind';
import type { Island } from './islands';
import { LAND, type Land } from './land';
import { lot, seedOf } from './random';
import { SOLIDS, type Solids } from './solids';
import { finish, type Work } from './work-queue';

/**
 * Animais das ilhas. Só ambiente: a posição sai do relógio do mar e de sorteios fixos, e todo cliente vê o
 * mesmo sem transmitir nada. Não há estado: qualquer instante se calcula sozinho.
 */
export const ANIMAL_KINDS = ['gull', 'crab', 'pig', 'hen', 'fish'] as const;
export type AnimalKind = (typeof ANIMAL_KINDS)[number];

/** Quantos cabem numa ilha: a soma dos grupos. `fish` conta os peixes, com até 8 por cardume. */
export const ANIMAL_LIMITS: Readonly<Record<AnimalKind, number>> = { gull: 12, crab: 12, pig: 6, hen: 8, fish: 24 };
export const SCHOOL = 8;

/** Um bando, ou um cardume, e o círculo em que vive. */
export interface AnimalGroup {
  readonly kind: AnimalKind;
  /** A partir do centro da ilha. */
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly count: number;
}

/** Um animal num instante. */
export interface AnimalPose {
  readonly kind: AnimalKind;
  /** Número do animal na ilha, e um sorteio só dele, de 0 a 1. */
  readonly id: number;
  readonly own: number;
  /** Pés no mundo, ou o meio do corpo, se voa ou nada. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Para onde está virado, em radianos de bússola. */
  readonly heading: number;
  /** Passada, batida de asa ou de cauda: fase, em radianos, e força, de 0 a 1. */
  readonly beat: number;
  readonly effort: number;
  /** Cabeça no chão, comendo, de 0 a 1. */
  readonly graze: number;
  /** Deitado ou pousado, de 0 a 1. */
  readonly rest: number;
  /** Focinho acima do horizonte e tombo para estibordo, em radianos. */
  readonly pitch: number;
  readonly roll: number;
}

/** Quem dorme: `clock` segue a hora do relógio; o painel de desenvolvimento impõe o resto. */
export type Asleep = 'clock' | boolean;

// ---------------------------------------------------------------------------
// Quem anda
// ---------------------------------------------------------------------------

type Walker = 'crab' | 'pig' | 'hen';
interface Gait {
  /** Raio do corpo e o alcance dos passeios, em metros. */
  readonly body: number;
  readonly range: number;
  /** Alturas do chão em que anda. */
  readonly lowest: number;
  readonly highest: number;
  /** Em m/s. */
  readonly speed: number;
  /** Mínimo de cada parada, em segundos. */
  readonly pause: number;
  /** Radianos de passada por metro. */
  readonly stride: number;
  readonly sideways?: boolean;
}
export const GAITS: Readonly<Record<Walker, Gait>> = {
  crab: { body: 0.2, range: 4, lowest: 0.15, highest: 2.4, speed: 1.4, pause: 2.5, stride: 26, sideways: true },
  pig: { body: 0.5, range: 9, lowest: 0.8, highest: Infinity, speed: 1.1, pause: 9, stride: 8 },
  hen: { body: 0.25, range: 6, lowest: 0.8, highest: Infinity, speed: 0.9, pause: 5, stride: 22 },
};
/** Tempo de se virar e de deitar ou levantar, em segundos. */
const TURN = 0.7;
const LIE = 1.8;
/** Encosta mais íngreme em que andam: 28°. */
const STEEPEST = (28 * Math.PI) / 180;
/** Lugares de parada de cada um. */
const STOPS = 8;
const TRIES = 40;
/** Entre uma amostra e outra do caminho, em metros; a folga do corpo cobre o que há no meio. */
const STEP = 0.5;
const ELBOW = 0.2;

interface Spot {
  readonly x: number;
  readonly z: number;
}
interface Wanderer {
  readonly kind: Walker;
  readonly seed: number;
  /** Paradas pares e ímpares se alternam. A primeira é onde ele dorme. */
  readonly stops: readonly [readonly Spot[], readonly Spot[]];
  readonly bedTurn: number;
  /** Duração de cada passeio com a parada, em segundos. */
  readonly cycle: number;
}

// ---------------------------------------------------------------------------
// Quem voa e quem nada
// ---------------------------------------------------------------------------

interface Flier {
  readonly kind: 'gull';
  readonly seed: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly height: number;
  /** 1 no sentido do relógio, -1 no outro. */
  readonly side: number;
  readonly perch: Spot & { readonly y: number };
}
interface Swimmer {
  readonly kind: 'fish';
  readonly seed: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  /** Lugar no cardume. */
  readonly place: number;
}
type Animal = Wanderer | Flier | Swimmer;

const GLIDE = 7;
const SWIM = 0.8;
/** Pouso e decolagem, em segundos, e as horas em que começam. */
const LANDING = 24;
const DUSK = 18.9;
const DAWN = 5;
/** Noite de quem anda, em horas do jogo. */
const NIGHT = [19.4, 5.2] as const;
const HOUR = 60;
/** Do começo da decolagem ao fim do pouso, em segundos. */
const AIRBORNE = (DUSK - DAWN) * HOUR + LANDING;

const isNight = (t: number): boolean => {
  const hour = hourAt(t);
  return hour >= NIGHT[0] || hour < NIGHT[1];
};

/** Acha lugar para cada animal da ilha, em fatias. Quem não tem onde ficar não existe. */
function* settle(island: Island, land: Pick<Land, 'terrainAt' | 'slopeAt'>, solids: Pick<Solids, 'near' | 'obstaclesNear'>): Work<readonly Animal[]> {
  const animals: Animal[] = [];
  const { terrainAt, slopeAt } = land;
  let number = 0;

  const isFree = (x: number, z: number, { body, lowest, highest }: Gait): boolean => {
    const y = terrainAt(x, z);
    return y >= lowest && y <= highest && slopeAt(x, z) <= STEEPEST && solids.obstaclesNear(x, z, body + ELBOW).length === 0 && solids.near(x, z).pieces.length === 0;
  };
  const isOpen = (a: Spot, b: Spot, gait: Gait): boolean => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / STEP);
    for (let i = 1; i < steps; i++) if (!isFree(lerp(a.x, b.x, i / steps), lerp(a.z, b.z, i / steps), gait)) return false;
    return true;
  };
  /** Ponto sorteado num círculo. */
  const within = (seed: number, n: number, x: number, z: number, radius: number): Spot => {
    const [away, angle] = [radius * Math.sqrt(lot(seed, n, 1)), 2 * Math.PI * lot(seed, n, 2)];
    return { x: x + away * Math.sin(angle), z: z + away * Math.cos(angle) };
  };

  for (const [n, { kind, x: gx, z: gz, radius, count }] of (island.animals ?? []).entries()) {
    const [x, z] = [island.x + gx, island.z + gz];
    if (kind === 'fish') {
      const seed = seedOf(`${island.id}.${n}`);
      for (let i = 0; i < TRIES; i++) {
        const ring = Math.min(5, 0.8 * radius);
        const middle = within(seed, i, x, z, radius - ring);
        // O fundo mais alto em volta: o cardume passa por cima dele e por baixo da onda, onde se vê do barco.
        let floor = -Infinity;
        for (let k = 0; k < 24; k++) floor = Math.max(floor, terrainAt(middle.x + (ring + 1) * Math.sin(k), middle.z + (ring + 1) * Math.cos(k)));
        yield;
        if (floor > -1) continue;
        for (let place = 0; place < Math.min(count, SCHOOL); place++) animals.push({ kind, seed, ...middle, y: clamp(-1.1, floor + 0.45, -0.55), radius: ring, place });
        break;
      }
      continue;
    }
    for (let c = 0; c < count; c++) {
      const seed = seedOf(`${island.id}.${kind}.${number++}`);
      if (kind === 'gull') {
        const orbit = lerp(9, 24, lot(seed, 0, 5));
        const middle = within(seed, 0, x, z, radius);
        let ground = 0;
        for (let k = 0; k < 12; k++) ground = Math.max(ground, terrainAt(middle.x + orbit * Math.sin(k), middle.z + orbit * Math.cos(k)));
        // Pousa na praia ou no capim; sem lugar, dorme boiando.
        let perch = { x: middle.x, y: 0.05, z: middle.z };
        for (let i = 0; i < TRIES; i++) {
          const spot = within(seed, i + 1, x, z, radius);
          if (!isFree(spot.x, spot.z, GAITS.hen)) continue;
          perch = { ...spot, y: terrainAt(spot.x, spot.z) };
          break;
        }
        animals.push({ kind, seed, ...middle, radius: orbit, height: Math.max(lerp(15, 40, lot(seed, 0, 6)), ground + 10), side: lot(seed, 0, 7) < 0.5 ? -1 : 1, perch });
        yield;
        continue;
      }
      const gait = GAITS[kind];
      const stops: [Spot[], Spot[]] = [[], []];
      for (let i = 0; i < TRIES && stops[1].length === 0; i++) {
        const bed = within(seed, i, x, z, radius);
        yield;
        if (!isFree(bed.x, bed.z, gait)) continue;
        stops[0] = [bed];
        // Do leito se vai a todas as paradas, e entre pares e ímpares, também.
        for (let k = 0; k < TRIES && stops[0].length + stops[1].length < STOPS; k++) {
          const spot = within(seed, 1000 * (i + 1) + k, bed.x, bed.z, gait.range / 2);
          const half = stops[1].length < stops[0].length ? 1 : 0;
          const others = half === 1 ? stops[0] : [bed, ...stops[1]];
          if (Math.hypot(spot.x - x, spot.z - z) <= radius && isFree(spot.x, spot.z, gait) && others.every((other) => Math.hypot(other.x - spot.x, other.z - spot.z) > 0.8 && isOpen(other, spot, gait))) stops[half].push(spot);
          if (k % 4 === 3) yield;
        }
      }
      if (stops[1].length === 0) continue;
      const cycle = 2 * TURN + 2 * LIE + walkTime(gait.range, gait) + gait.pause * lerp(1, 1.8, lot(seed, 0, 8));
      animals.push({ kind, seed, stops, bedTurn: 2 * Math.PI * lot(seed, 0, 9), cycle });
    }
  }
  return animals;
}

/** Sai e chega devagar: a velocidade no meio é a do animal. */
const walkTime = (distance: number, { speed }: Gait): number => (1.5 * distance) / speed;

const KNOWN = new WeakMap<Island, readonly Animal[]>();

/** Os animais de uma ilha, em fatias, para a fila de carga. */
export function* settling(island: Island): Work<readonly Animal[]> {
  let animals = KNOWN.get(island);
  if (!animals) KNOWN.set(island, (animals = yield* settle(island, LAND, SOLIDS)));
  return animals;
}
export const residentsOf = (island: Island): readonly Animal[] => finish(settling(island));
/** O mesmo, noutro terreno, para os testes. */
export const residentsIn = (island: Island, land: Land, solids: Solids): readonly Animal[] => finish(settle(island, land, solids));

const bearing = (from: Spot, to: Spot): number => Math.atan2(to.x - from.x, from.z - to.z);
/** De um rumo a outro, pelo lado mais curto. */
const turned = (from: number, to: number, f: number): number => from + wrapAngle(to - from) * f;

function wander(animal: Wanderer, id: number, t: number, asleep: Asleep, terrainAt: Land['terrainAt']): AnimalPose {
  const { kind, seed, stops, bedTurn, cycle } = animal;
  const gait = GAITS[kind];
  const own = lot(seed, 0, 3);
  const clock = t + own * cycle;
  const k = Math.floor(clock / cycle);
  const at = clock - k * cycle;
  const [bed] = stops[0];
  const isBed = (n: number): boolean => (asleep === 'clock' ? isNight(n * cycle - own * cycle) : asleep);
  const stopAt = (n: number): Spot => {
    if (isBed(n)) return bed;
    const half = stops[((n % 2) + 2) % 2];
    return half[Math.floor(lot(seed, n, 4) * half.length)];
  };
  const [from, to] = [stopAt(k), stopAt(k + 1)];
  const [sleeps, slept] = [isBed(k + 1), isBed(k)];
  const side = gait.sideways ? (own < 0.5 ? 1 : -1) * (Math.PI / 2) : 0;
  /** Rumo de quem está parado: no leito, sempre o mesmo; nos outros, o de quem chegou. */
  const settledIn = (spot: Spot, came: Spot): number => (spot === bed ? bedTurn : bearing(came, spot) + side);
  const before = from === bed ? bedTurn : settledIn(from, stopAt(k - 1));

  let [x, z, heading, beat, effort, graze, rest] = [from.x, from.z, before, 0, 0, 0, 0];
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  if (distance === 0) {
    rest = sleeps && slept ? 1 : sleeps ? smoothstep(0, LIE, at) : slept ? 1 - smoothstep(0, LIE, at) : 0;
    graze = sleeps || slept ? 0 : 1;
  } else {
    const start = (slept ? LIE : 0) + TURN;
    const walk = walkTime(distance, gait);
    const going = bearing(from, to) + side;
    const f = smoothstep(start, start + walk, at);
    [x, z] = [lerp(from.x, to.x, f), lerp(from.z, to.z, f)];
    beat = f * distance * gait.stride;
    const u = invLerp(start, start + walk, at);
    // A força da passada acompanha a velocidade.
    effort = Math.min(1, 5 * u * (1 - u));
    const arrived = at - start - walk;
    heading = turned(before, going, smoothstep(start - TURN, start, at));
    if (arrived > 0) heading = turned(heading, settledIn(to, from), smoothstep(0, TURN, arrived));
    if (slept) rest = 1 - smoothstep(0, LIE, at);
    if (sleeps) rest = Math.max(rest, smoothstep(TURN, TURN + LIE, arrived));
    else graze = smoothstep(0.4, 1.2, arrived) * smoothstep(0, 0.8, cycle - at);
  }
  // Fuça e cisca em pulsos, cada um no seu ritmo.
  graze *= kind === 'hen' ? Math.max(0, Math.sin(t * (4 + own))) * smoothstep(-0.2, 0.3, Math.sin(t * 0.9 + 9 * own)) : smoothstep(-0.5, 0.1, Math.sin(t * 0.5 + 9 * own)) * (0.85 + 0.15 * Math.sin(3 * t));
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const reach = gait.body;
  const [ahead, behind] = [terrainAt(x + sin * reach, z - cos * reach), terrainAt(x - sin * reach, z + cos * reach)];
  return { kind, id, own, x, y: terrainAt(x, z), z, heading, beat, effort, graze, rest, pitch: Math.atan2(ahead - behind, 2 * reach), roll: 0 };
}

function soar(gull: Flier, id: number, t: number, asleep: Asleep): AnimalPose {
  const { kind, seed, radius, height, side, perch } = gull;
  const own = lot(seed, 0, 3);
  // Uma volta inteira a mais ou a menos por dia não se nota, e deixa o rumo do pouso igual ao da decolagem.
  const lap = (2 * Math.PI * Math.round((GLIDE * AIRBORNE) / (2 * Math.PI * radius))) / AIRBORNE;
  let landed = asleep === true ? 1 : 0;
  let airborne = asleep === true ? 0 : t;
  if (asleep === 'clock') {
    // Segundos desde o começo da decolagem.
    const since = ((hourAt(t) - DAWN - 0.4 * own + 48) % 24) * HOUR;
    airborne = Math.min(since, AIRBORNE);
    landed = 1 - smoothstep(0, LANDING, since) * (1 - smoothstep(AIRBORNE - LANDING, AIRBORNE, since));
  }
  // Pousa em espiral: a volta se fecha e desce até o lugar dela.
  const angle = 2 * Math.PI * own + side * lap * airborne;
  const reach = radius * (1 - landed);
  // De cada seis segundos, uns dois são de batida; o resto, planeio.
  const flap = Math.max(smoothstep(0.35, 0.7, Math.sin(t * 1.05 + 20 * own)), 4 * landed * (1 - landed));
  return {
    kind, id, own,
    x: lerp(gull.x, perch.x, landed) + reach * Math.sin(angle), y: lerp(height + 2.5 * Math.sin(t / 7 + 6 * own), perch.y, landed), z: lerp(gull.z, perch.z, landed) - reach * Math.cos(angle),
    heading: angle + side * (Math.PI / 2), beat: t * 11, effort: flap * (1 - smoothstep(0.97, 1, landed)), graze: 0, rest: smoothstep(0.96, 1, landed),
    pitch: 0, roll: side * 0.4 * (1 - smoothstep(0, 0.6, landed)),
  };
}

function swim({ kind, seed, x, y, z, radius, place }: Swimmer, id: number, t: number): AnimalPose {
  const own = lot(seed, place, 3);
  const side = lot(seed, 0, 4) < 0.5 ? -1 : 1;
  // O cardume dá voltas largas e vagas; cada peixe vai um pouco atrás, para dentro ou para fora.
  const lag = place * 0.11 + 0.05 * own;
  const swing = (s: number): number => side * ((SWIM * s) / radius) + 0.5 * Math.sin(s / 5 + 6 * lot(seed, 0, 5));
  const angle = swing(t) - side * lag;
  const reach = radius * (0.82 + 0.18 * Math.sin(1.7 * angle + 2 * own)) - 0.5 * own;
  return {
    kind, id, own, x: x + reach * Math.sin(angle), y: y + 0.12 * Math.sin(t / 3 + 6 * own), z: z - reach * Math.cos(angle),
    heading: angle + side * (Math.PI / 2), beat: t * (7 + own), effort: 1, graze: 0, rest: 0, pitch: 0, roll: 0,
  };
}

/** Todos os animais de uma ilha no instante `t` do relógio do mar, os mesmos em qualquer cliente. */
export function animalsAt(island: Island, t: number, asleep: Asleep = 'clock', { residents = residentsOf(island), terrainAt = LAND.terrainAt }: { residents?: readonly Animal[]; terrainAt?: Land['terrainAt'] } = {}): AnimalPose[] {
  return residents.map((animal, id) => (animal.kind === 'gull' ? soar(animal, id, t, asleep) : animal.kind === 'fish' ? swim(animal, id, t) : wander(animal, id, t, asleep, terrainAt)));
}
