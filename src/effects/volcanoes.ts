import { weatherAt } from '../climate/climate';
import { invLerp, lerp } from '../core/math';
import { velocityTo, windStrength } from '../sea/wind';
import type { EffectSprite } from '../textures/effects-art';
import type { LavaRun } from '../world/islands';
import { lavaEdge } from '../world/lava';
import { lot, seedOf } from '../world/random';
import { COARSE_WIDTH, COLUMN_WIND, LANDMARK_ID, volcanoAt, type Volcano } from '../world/volcano';
import type { Particle } from './recipes';

/**
 * Partículas dos vulcões. Cada fonte solta uma em instantes fixos do relógio, com sorteios que só dependem do
 * número dela: quem chega depois calcula as que já estão no ar e vê a mesma fumaça. Lógica pura.
 */

export const EMITTER_KINDS = ['column', 'vent', 'spark', 'pop', 'ash'] as const;
export type EmitterKind = (typeof EMITTER_KINDS)[number];

/** Uma fonte de partículas. */
export interface Emitter {
  readonly id: string;
  readonly kind: EmitterKind;
  /** Partículas que nascem a cada `life` segundos, o máximo que cada uma vive. */
  readonly count: number;
  readonly life: number;
  /** A partícula de número `serial`, contado desde a origem do relógio, ou `null` se ela não nasce. */
  spawn(serial: number, birth: number): Particle | null;
}

/** Instante em que nasce a partícula de número `serial`: a de lugar `k` entre `N` nasce em `(n + k/N) × vida`. */
export const birthOf = ({ count, life }: Pick<Emitter, 'count' | 'life'>, serial: number): number => (serial * life) / count;

/** Uma partícula e o lugar dela, que não muda: só a que nasce uma vida depois o toma. */
export interface Birth {
  readonly slot: number;
  readonly particle: Particle;
}

/** O que nasce depois de `from` e até `to`. */
export function birthsBetween(emitter: Emitter, from: number, to: number): Birth[] {
  const births: Birth[] = [];
  const { count, life } = emitter;
  for (let serial = Math.floor((from * count) / life) - 1; ; serial++) {
    const birth = birthOf(emitter, serial);
    if (birth > to) return births;
    const particle = birth > from ? emitter.spawn(serial, birth) : null;
    if (particle) births.push({ slot: ((serial % count) + count) % count, particle });
  }
}

const GRAVITY = 9.8;
const STEAM = [1.15, 1.15, 1.12] as const;
const SULFUR = [1.1, 0.98, 0.5] as const;
const FLAKE = [0.36, 0.34, 0.34] as const;
const WHITE = [1, 1, 1] as const;
const SMOKES: readonly EffectSprite[] = ['smoke', 'smokeWide', 'smokeTorn'];
const BASE = { frames: 1, drag: 0, gravity: 0, wind: 0, glow: 0 };

/** Velocidade do vento mais forte na fumaça, em m/s. */
const DRIFT = COLUMN_WIND[1];
const driftAt = (x: number, z: number, t: number): { x: number; z: number } => {
  const { heading, mix } = weatherAt(x, z, t);
  return velocityTo(heading, DRIFT * windStrength(mix));
};

/** Coluna de um vulcão. No nível Baixo, uma sim e outra não das mesmas partículas, mais largas. */
export function columnOf({ id, mouth, column }: Volcano, coarse = false): Emitter | null {
  if (!mouth || !column) return null;
  const seed = seedOf(`${id}.coluna`);
  const [stride, scale, y] = coarse ? [2, COARSE_WIDTH, column.coarseY] : [1, 1, column.y];
  const { life, rise, brake, width, tint, lean, reach } = column;
  const plume = { id, rim: mouth.rim, reach, landmark: id === LANDMARK_ID };
  return {
    id: `${id}.coluna`,
    kind: 'column',
    count: column.count / stride,
    life,
    spawn(serial, birth) {
      const drift = driftAt(mouth.x, mouth.z, birth);
      const wide = scale * lerp(0.75, 1, invLerp(0.6, 1, volcanoAt(id, birth).smoke));
      const shade = lerp(0.88, 1.1, lot(seed, serial * stride, 1));
      return {
        ...BASE,
        position: { x: mouth.x - (drift.x * lean) / DRIFT, y, z: mouth.z - (drift.z * lean) / DRIFT },
        // Sem arrasto: a deriva inteira vai na velocidade, e o vento em que nasceu não muda mais.
        velocity: { x: drift.x, y: rise, z: drift.z },
        gravity: brake,
        birth,
        life,
        sprite: SMOKES[Math.floor(lot(seed, serial * stride) * SMOKES.length)],
        size: [width[0] * wide, width[1] * wide],
        tint: [tint[0] * shade, tint[1] * shade, tint[2] * shade],
        plume,
      };
    },
  };
}

/** Uma fumarola, ou o vapor da boca de uma gruta quente. */
export function ventOf({ id, vents, sulfur }: Volcano, index: number): Emitter {
  const name = `${id}.fumarola.${index + 1}`;
  const [seed, position] = [seedOf(name), vents[index]];
  return {
    id: name,
    kind: 'vent',
    count: 4,
    life: 4,
    spawn: (serial, birth) => ({
      ...BASE,
      position,
      velocity: { x: lerp(-0.15, 0.15, lot(seed, serial, 0)), y: lerp(0.9, 1.3, lot(seed, serial, 1)), z: lerp(-0.15, 0.15, lot(seed, serial, 2)) },
      drag: 0.8,
      gravity: -0.15,
      wind: 0.5,
      birth,
      life: 4,
      sprite: SMOKES[Math.floor(lot(seed, serial, 3) * SMOKES.length)],
      size: [0.4, 2.2],
      tint: sulfur ? SULFUR : STEAM,
    }),
  };
}

/** Quanto as faíscas passam da borda da cratera, em metros. */
export const SPARK_RISE = 40;

/** Faíscas do sopro: saem do fundo da cratera e caem dentro dela. */
export function sparksOf({ id, mouth }: Volcano, coarse = false): Emitter | null {
  if (!mouth) return null;
  const seed = seedOf(`${id}.faiscas`);
  const flight = (above: number): number => 2 * Math.sqrt((2 * (mouth.rim + above - mouth.y)) / GRAVITY);
  const stride = coarse ? 2 : 1;
  const life = flight(SPARK_RISE);
  const at = (n: number, k: number, reach: number): [number, number] => {
    const [turn, away] = [2 * Math.PI * lot(seed, n, k), reach * mouth.radius * Math.sqrt(lot(seed, n, k + 1))];
    return [Math.sin(turn) * away, Math.cos(turn) * away];
  };
  return {
    id: `${id}.faiscas`,
    kind: 'spark',
    count: 24 / stride,
    life,
    spawn(serial, birth) {
      const n = serial * stride;
      const { sparks } = volcanoAt(id, birth);
      if (lot(seed, n) >= sparks) return null;
      const time = flight(SPARK_RISE * sparks * lerp(0.2, 1, lot(seed, n, 1)));
      const [from, to] = [at(n, 2, 0.25), at(n, 4, 0.5)];
      return {
        ...BASE,
        position: { x: mouth.x + from[0], y: mouth.y, z: mouth.z + from[1] },
        velocity: { x: (to[0] - from[0]) / time, y: (GRAVITY * time) / 2, z: (to[1] - from[1]) / time },
        gravity: GRAVITY,
        glow: 1,
        birth,
        life: time,
        sprite: 'spark',
        size: [0.9, 0.4],
        tint: WHITE,
      };
    },
  };
}

type HeightAt = (x: number, z: number) => number;

/** Estalos de um trecho de lava viva, com as linhas a partir de `from`. Serve também ao fio de uma gruta, com a altura do piso dela. */
export function popsOf(id: string, { points, width }: LavaRun, from: { readonly x: number; readonly z: number }, heightAt: HeightAt, coarse = false): Emitter {
  const seed = seedOf(id);
  const stride = coarse ? 2 : 1;
  const lengths = points.slice(1).map(([x, z], i) => Math.hypot(x - points[i][0], z - points[i][1]));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  return {
    id,
    kind: 'pop',
    count: 16 / stride,
    life: 1.2,
    spawn(serial, birth) {
      const n = serial * stride;
      let along = total * lot(seed, n);
      let i = 0;
      while (i < lengths.length - 1 && along > lengths[i]) along -= lengths[i++];
      const [a, b] = [points[i], points[i + 1] ?? points[i]];
      const share = lengths[i] ? along / lengths[i] : 0;
      const [turn, away] = [2 * Math.PI * lot(seed, n, 1), 0.45 * width * Math.sqrt(lot(seed, n, 2))];
      const x = from.x + lerp(a[0], b[0], share) + Math.sin(turn) * away;
      const z = from.z + lerp(a[1], b[1], share) + Math.cos(turn) * away;
      const up = lerp(2, 5, lot(seed, n, 3));
      return {
        ...BASE,
        position: { x, y: heightAt(x, z) + 0.05, z },
        velocity: { x: lerp(-0.6, 0.6, lot(seed, n, 4)), y: up, z: lerp(-0.6, 0.6, lot(seed, n, 5)) },
        gravity: GRAVITY,
        glow: 1,
        birth,
        life: (2 * up) / GRAVITY,
        sprite: 'spark',
        size: [0.2, 0.07],
        tint: WHITE,
      };
    },
  };
}

/** Até onde a cinza da coluna cai, a sotavento da boca, e a abertura do leque para cada lado, em radianos. */
export const ASH_REACH = 150;
const ASH_SPREAD = 0.5;
const ASH_LIFE = 8;
const ASH_FALL = 1.8;

/** Flocos que caem da coluna, a sotavento da cratera, até tocar o chão. */
export function ashOf({ id, mouth, column }: Volcano, heightAt: HeightAt, coarse = false): Emitter | null {
  if (!mouth || !column) return null;
  const seed = seedOf(`${id}.cinzas`);
  const stride = coarse ? 2 : 1;
  return {
    id: `${id}.cinzas`,
    kind: 'ash',
    count: 24 / stride,
    life: ASH_LIFE,
    spawn(serial, birth) {
      const n = serial * stride;
      const drift = driftAt(mouth.x, mouth.z, birth);
      const turn = Math.atan2(drift.x, -drift.z) + ASH_SPREAD * (2 * lot(seed, n) - 1);
      const away = lerp(mouth.radius, ASH_REACH, lot(seed, n, 1));
      const [x, z] = [mouth.x + Math.sin(turn) * away, mouth.z - Math.cos(turn) * away];
      // O floco nasce onde precisa para pousar ali.
      return {
        ...BASE,
        position: { x: x - drift.x * ASH_LIFE, y: heightAt(x, z) + ASH_FALL * ASH_LIFE, z: z - drift.z * ASH_LIFE },
        velocity: { x: drift.x, y: -ASH_FALL, z: drift.z },
        birth,
        life: ASH_LIFE,
        sprite: 'shard',
        size: [0.16, 0.12],
        tint: FLAKE,
      };
    },
  };
}

// ---------------------------------------------------------------------------
// O que está ligado em volta de quem olha
// ---------------------------------------------------------------------------

/** Até onde cada sinal aparece, em metros. O das colunas é o de cada uma. */
export const SIGN_REACH = { vent: 200, spark: 400, pop: 60, thread: 30, ash: ASH_REACH } as const;
/** Lugares reservados: quantos por fonte e, nas fumarolas, quantas fontes. */
const PLACES = { fine: { vents: 8, share: 1 }, coarse: { vents: 5, share: 2 } } as const;

interface Place {
  readonly kind: EmitterKind;
  readonly base: number;
  /** A única fonte que cabe aqui: as colunas não têm o mesmo tamanho. */
  readonly only?: string;
  emitter: Emitter | null;
}

interface Eye {
  readonly x: number;
  /** Sem ela, vale a altura do piso: só separa quem está numa gruta de quem passa por cima. */
  readonly y?: number;
  readonly z: number;
}
const ORIGIN = { x: 0, z: 0 } as const;
const away = (eye: Eye, { x, z }: Eye): number => Math.hypot(eye.x - x, eye.z - z);

/**
 * As fontes ligadas em volta do olho e o que nasce nelas a cada quadro. Cada uma tem os seus lugares, e nenhuma
 * apaga a fumaça das outras: até 168 partículas, ou 88 no nível Baixo.
 */
export class VolcanoField {
  private places: Place[] = [];
  private readonly emitters = new Map<string, Emitter>();
  /** O último instante visto por quem já estava ligado. */
  private last = -Infinity;
  private size = 0;

  constructor(
    private readonly volcanoes: readonly Volcano[],
    private readonly heightAt: HeightAt,
    private coarse = false,
  ) {
    this.arrange();
  }

  /** Quantos lugares há: o maior `slot` mais 1. */
  get capacity(): number {
    return this.size;
  }

  /** Troca o nível. Quem desenha apaga tudo, porque o próximo `advance` devolve de novo o que está no ar. */
  set low(coarse: boolean) {
    if (coarse === this.coarse) return;
    this.coarse = coarse;
    this.arrange();
  }

  /** Esquece o que já saiu: o próximo `advance` devolve tudo o que está no ar. */
  reset(): void {
    this.last = -Infinity;
    for (const place of this.places) place.emitter = null;
  }

  /** O que nasceu desde a última vez, com o que já estava no ar nas fontes que acabam de entrar no alcance. */
  advance(t: number, eye: Eye): Birth[] {
    // Com o relógio de volta, nada do que está desenhado serve.
    if (t < this.last) this.reset();
    const births: Birth[] = [];
    const wanted = this.near(eye);
    const kept = new Set<string>();
    for (const place of this.places) {
      if (!place.emitter) continue;
      if (wanted.has(place.emitter.id)) kept.add(place.emitter.id);
      else place.emitter = null;
    }
    const emit = ({ base }: Place, emitter: Emitter, from: number): void => {
      for (const { slot, particle } of birthsBetween(emitter, Math.max(from, t - emitter.life), t)) {
        if (particle.birth + particle.life > t) births.push({ slot: base + slot, particle });
      }
    };
    for (const place of this.places) if (place.emitter) emit(place, place.emitter, this.last);
    for (const [id, emitter] of wanted) {
      if (kept.has(id)) continue;
      const place = this.places.find((free) => free.kind === emitter.kind && !free.emitter && (!free.only || free.only === id));
      if (!place) continue;
      place.emitter = emitter;
      emit(place, emitter, -Infinity);
    }
    this.last = t;
    return births;
  }

  private arrange(): void {
    this.emitters.clear();
    this.places = [];
    this.size = 0;
    this.last = -Infinity;
    const add = (kind: EmitterKind, count: number, only?: string): void => {
      this.places.push({ kind, base: this.size, only, emitter: null });
      this.size += count;
    };
    for (const volcano of this.volcanoes) {
      const column = columnOf(volcano, this.coarse);
      if (column) add('column', column.count, column.id);
    }
    const { vents, share } = PLACES[this.coarse ? 'coarse' : 'fine'];
    for (let i = 0; i < vents; i++) add('vent', 4);
    add('spark', 24 / share);
    add('pop', 16 / share);
    add('ash', 24 / share);
  }

  /** As fontes ao alcance: todas as colunas, as fumarolas mais próximas e uma de cada um dos outros sinais. */
  private near(eye: Eye): Map<string, Emitter> {
    const { coarse, heightAt } = this;
    const wanted = new Map<string, Emitter>();
    const want = (id: string, make: () => Emitter | null): void => {
      let emitter = this.emitters.get(id) ?? null;
      if (!emitter && (emitter = make())) this.emitters.set(id, emitter);
      if (emitter) wanted.set(id, emitter);
    };
    const vents: { volcano: Volcano; index: number; far: number }[] = [];
    let crater: { volcano: Volcano; far: number } | null = null;
    let pops: { id: string; far: number; make: () => Emitter } | null = null;
    for (const volcano of this.volcanoes) {
      const { id, island, mouth, column } = volcano;
      if (mouth && column && away(eye, mouth) < column.reach) want(`${id}.coluna`, () => columnOf(volcano, coarse));
      if (away(eye, island) > island.radius + island.shoal + SIGN_REACH.spark) continue;
      if (mouth) {
        const far = away(eye, mouth);
        if (far < (crater?.far ?? SIGN_REACH.spark)) crater = { volcano, far };
      }
      for (const [index, vent] of volcano.vents.entries()) {
        const far = away(eye, vent);
        if (far < SIGN_REACH.vent) vents.push({ volcano, index, far });
      }
      for (const [index, run] of volcano.lava.entries()) {
        const far = lavaEdge([run], eye.x - island.x, eye.z - island.z);
        const name = `${id}.estalos.${index + 1}`;
        if (far < (pops?.far ?? SIGN_REACH.pop)) pops = { id: name, far, make: () => popsOf(name, run, island, heightAt, coarse) };
      }
      for (const [index, { run, floorAt }] of volcano.threads.entries()) {
        const floor = floorAt(eye.x, eye.z);
        const far = Math.hypot(Math.max(0, lavaEdge([run], eye.x, eye.z)), (eye.y ?? floor) - floor);
        const name = `${id}.fio.${index + 1}`;
        if (far < Math.min(pops?.far ?? Infinity, SIGN_REACH.thread)) pops = { id: name, far, make: () => popsOf(name, run, ORIGIN, floorAt, coarse) };
      }
    }
    vents.sort((a, b) => a.far - b.far);
    for (const { volcano, index } of vents.slice(0, PLACES[coarse ? 'coarse' : 'fine'].vents)) want(`${volcano.id}.fumarola.${index + 1}`, () => ventOf(volcano, index));
    if (crater) {
      const { volcano, far } = crater;
      want(`${volcano.id}.faiscas`, () => sparksOf(volcano, coarse));
      if (far < SIGN_REACH.ash) want(`${volcano.id}.cinzas`, () => ashOf(volcano, heightAt, coarse));
    }
    if (pops) want(pops.id, pops.make);
    return wanted;
  }
}
