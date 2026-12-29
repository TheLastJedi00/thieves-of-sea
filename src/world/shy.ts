import { clamp } from '../core/math';
import { wrapAngle } from '../sea/wind';
import type { AnimalKind, AnimalPose } from './animals';
import type { Land } from './land';

/**
 * Bichos que fogem de quem chega perto. É a única reação dos animais, e só local: cada cliente a vê conforme quem
 * está perto na tela dele, e nada é transmitido. Longe de todos, o bicho volta ao lugar que o relógio lhe dá.
 */
export interface Shyness {
  /** Foge de quem está a menos disto, e só volta com todos além de `calm`, em metros. */
  readonly near: number;
  readonly calm: number;
  /** Na fuga, em m/s, e até onde ela o leva, a partir do lugar dele. */
  readonly speed: number;
  readonly range: number;
  /** Radianos de passada por metro. */
  readonly stride: number;
}
/** Quem foge. Bicho novo só precisa de uma linha aqui e do chão dele em `GAITS`. */
export const SHYNESS: Readonly<Partial<Record<AnimalKind, Shyness>>> = {
  lizard: { near: 4, calm: 9, speed: 3.4, range: 14, stride: 9 },
};

/** Um bicho fora do lugar dele. */
export interface Scare {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  /** Correndo de alguém, e não parado nem de volta. */
  readonly fleeing: boolean;
  /** Metros já corridos e a velocidade de agora, de 0 a 1. */
  readonly run: number;
  readonly effort: number;
}
interface Somebody {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Corre até sair do alcance de quem o assustou, com esta folga, em metros. */
const RELIEF = 2.5;
/** Volta andando, a esta parte da velocidade da fuga. */
const STROLL = 0.3;
/** Giro mais rápido, em rad/s, e o que ainda conta como de frente para o rumo. */
const SPIN = 9;
/** Desvios tentados, em radianos, e a distância à frente em que se olha o chão, em metros. */
const DETOURS = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8];
const LOOK = 0.6;
/** Sem ninguém a esta distância, quem ficou preso volta de uma vez. */
const UNSEEN = 30;
/** Ninguém acima ou abaixo disto assusta, em metros. */
const TALL = 5;

/** Avança a fuga em `dt` segundos. Com `null`, o bicho está onde o relógio diz. */
export function stepScare(scare: Scare | null, pose: AnimalPose, people: readonly Somebody[], dt: number, shyness: Shyness, canStand: (x: number, z: number) => boolean): Scare | null {
  const { near, calm, speed, range } = shyness;
  const at = scare ?? { x: pose.x, z: pose.z, heading: pose.heading, fleeing: false, run: 0, effort: 0 };
  let [closest, from] = [Infinity, null as Somebody | null];
  for (const one of people) {
    const away = Math.hypot(one.x - at.x, one.z - at.z);
    if (Math.abs(one.y - pose.y) < TALL && away < closest) [closest, from] = [away, one];
  }
  const fleeing = from !== null && closest < near + (at.fleeing ? RELIEF : 0);
  if (!scare && !fleeing) return null;

  const home = Math.hypot(pose.x - at.x, pose.z - at.z);
  const returning = !fleeing && closest > calm;
  const pace = Math.min(dt, 0.1) * speed * (fleeing ? 1 : STROLL);
  const turnTo = (heading: number): number => at.heading + clamp(wrapAngle(heading - at.heading), -SPIN * dt, SPIN * dt);
  if (returning && home < 0.02) {
    // De volta: vira para onde o relógio o põe, e a fuga acabou.
    const heading = turnTo(pose.heading);
    return Math.abs(wrapAngle(heading - pose.heading)) < 0.05 ? null : { ...at, x: pose.x, z: pose.z, heading, fleeing: false, effort: 0 };
  }
  if (fleeing || returning) {
    const wanted = fleeing ? Math.atan2(at.x - from!.x, from!.z - at.z) : Math.atan2(pose.x - at.x, at.z - pose.z);
    for (const detour of DETOURS) {
      const course = wanted + detour;
      const [sin, cos] = [Math.sin(course), Math.cos(course)];
      const reach = returning ? Math.min(LOOK, home) : LOOK;
      const [x, z] = [at.x + reach * sin, at.z - reach * cos];
      if (Math.hypot(pose.x - x, pose.z - z) > Math.max(range, home) || !canStand(x, z)) continue;
      const step = returning ? Math.min(pace, home) : pace;
      return { x: at.x + step * sin, z: at.z - step * cos, heading: turnTo(course), fleeing, run: at.run + step, effort: fleeing ? 1 : 0.5 };
    }
    // Sem saída, encolhe-se onde está.
    if (closest > UNSEEN) return null;
  }
  return { ...at, fleeing, effort: 0 };
}

/** A pose de um bicho assustado, no lugar da que o relógio dá. */
export function scaredPose(pose: AnimalPose, { x, z, heading, run, effort }: Scare, body: number, stride: number, terrainAt: Land['terrainAt']): AnimalPose {
  const [sin, cos] = [body * Math.sin(heading), body * Math.cos(heading)];
  return { ...pose, x, y: terrainAt(x, z), z, heading, beat: run * stride, effort, graze: 0, rest: 0, pitch: Math.atan2(terrainAt(x + sin, z - cos) - terrainAt(x - sin, z + cos), 2 * body) };
}
