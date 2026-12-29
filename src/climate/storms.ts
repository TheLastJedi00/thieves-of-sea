import { lerp, smoothstep } from '../core/math';

/** Tempestades que viajam pelo mapa, numa agenda fixa tirada do relógio do mar: nada a transmitir. Puro. */

export interface Storm {
  /** Ordem de nascimento desde a origem do relógio. */
  readonly id: number;
  /** Centro, em metros. */
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** 0 a 1: cresce ao se formar e cai ao se desfazer. */
  readonly strength: number;
  /** Para onde vai, em radianos de bússola, e a quantos m/s. */
  readonly heading: number;
  readonly speed: number;
}

export const STORM_RADIUS = 1000;
/** Até esta distância do centro, em metros, a força é total. */
const CORE = 500;
/** Intervalo entre dois nascimentos, vida inteira e tempo de se formar ou desfazer, em segundos. */
const INTERVAL = 600;
export const STORM_LIFE = 1800;
const FADE = 180;
/** Quantas estão no mapa ao mesmo tempo. */
export const ACTIVE_STORMS = STORM_LIFE / INTERVAL;

const route = (fromX: number, fromZ: number, toX: number, toZ: number) => {
  const [dx, dz] = [toX - fromX, toZ - fromZ];
  return { fromX, fromZ, toX, toZ, heading: Math.atan2(dx, -dz), speed: Math.hypot(dx, dz) / STORM_LIFE };
};

/** Onde cada rota começa e acaba. Nenhuma passa perto do Porto do Meio. */
const ROUTES = [
  route(4300, -3700, -2700, -3900),
  route(4600, -1300, 3000, 5000),
  route(-600, 3300, -4800, -1600),
  route(2700, -1900, -4300, -2500),
  route(2300, -2100, 2500, 4700),
  route(1300, 4500, -4900, 2400),
  route(1500, -4700, -4600, -1300),
  route(4700, 900, -1300, 4300),
  route(-1900, 4700, -2300, -1900),
];

/** Tempestades ativas em `t`, da mais velha à mais nova. */
export function stormsAt(t: number): Storm[] {
  const newest = Math.floor(t / INTERVAL);
  const storms: Storm[] = [];
  for (let id = newest - ACTIVE_STORMS + 1; id <= newest; id++) {
    const { fromX, fromZ, toX, toZ, heading, speed } = ROUTES[((id % ROUTES.length) + ROUTES.length) % ROUTES.length];
    const age = t - id * INTERVAL;
    const strength = smoothstep(0, FADE, Math.min(age, STORM_LIFE - age));
    storms.push({ id, x: lerp(fromX, toX, age / STORM_LIFE), z: lerp(fromZ, toZ, age / STORM_LIFE), radius: STORM_RADIUS, strength, heading, speed });
  }
  return storms;
}

/** Quanto de tempestade há no ponto, de 0 a 1. */
export function stormStrengthAt(storms: readonly Storm[], x: number, z: number): number {
  let calm = 1;
  for (const storm of storms) {
    const distance = Math.sqrt((x - storm.x) ** 2 + (z - storm.z) ** 2);
    if (distance < storm.radius) calm *= 1 - storm.strength * (1 - smoothstep(CORE, storm.radius, distance));
  }
  return 1 - calm;
}
