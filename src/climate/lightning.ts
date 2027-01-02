import { lerp, smoothstep } from '../core/math';

/** Clarões mudos dentro das tempestades, tirados do relógio do mar: todo cliente vê os mesmos. Puro. */

export interface Flash {
  /** Brilho, de 0 a 1. */
  readonly strength: number;
  /** Onde ele nasce na nuvem: do meio (0) às beiras (±1) e da água (0) ao alto (1). */
  readonly across: number;
  readonly height: number;
}

/** Cada trecho de `SLOT` segundos tem até um clarão, sorteado no começo dele: entre dois, nunca menos de `GAP`. */
const SLOT = 7;
const GAP = 4;
const CHANCE = 0.85;
/** Subida e duração, em segundos. A subida não é instantânea, para não ferir os olhos à noite. */
const RISE = 0.1;
export const FLASH_TIME = 0.9;

const DARK: Flash = { strength: 0, across: 0, height: 0.5 };

/** Número de 0 a 1 que só depende dos três inteiros. */
export function draw(id: number, slot: number, what: number): number {
  let h = Math.imul(id, 0x9e3779b1) ^ Math.imul(slot, 0x85ebca77) ^ Math.imul(what, 0xc2b2ae3d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

/** Clarão da tempestade `id` em `t`. */
export function flashAt(id: number, t: number): Flash {
  const slot = Math.floor(t / SLOT);
  const age = t - slot * SLOT - draw(id, slot, 0) * (SLOT - GAP);
  // Duas falhas seguidas passariam de 17 s sem clarão.
  const skipped = (k: number): boolean => draw(id, k, 1) > CHANCE;
  if (age <= 0 || age >= FLASH_TIME || (skipped(slot) && !skipped(slot - 1))) return DARK;
  const fall = 1 - smoothstep(RISE, FLASH_TIME, age);
  const strength = lerp(0.65, 1, draw(id, slot, 2)) * smoothstep(0, RISE, age) * fall * fall;
  return { strength, across: lerp(-0.6, 0.6, draw(id, slot, 3)), height: lerp(0.25, 0.75, draw(id, slot, 4)) };
}

/** Relâmpagos da tempestade `id` que começam depois de `from` e até `to`. A mesma conta de `flashAt`. */
export function flashesBetween(id: number, from: number, to: number): { readonly t: number; readonly across: number; readonly height: number }[] {
  const skipped = (k: number): boolean => draw(id, k, 1) > CHANCE;
  const found = [];
  for (let slot = Math.floor(from / SLOT); slot <= Math.floor(to / SLOT); slot++) {
    const t = slot * SLOT + draw(id, slot, 0) * (SLOT - GAP);
    if (t <= from || t > to || (skipped(slot) && !skipped(slot - 1))) continue;
    found.push({ t, across: lerp(-0.6, 0.6, draw(id, slot, 3)), height: lerp(0.25, 0.75, draw(id, slot, 4)) });
  }
  return found;
}
