import { ISLANDS } from '../world/islands';
import { FARTHEST } from './sight';

interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Pontos conferidos no caminho até o astro, do primeiro ao mais distante, em metros. */
const SAMPLES = 32;
const FIRST = 10;
const GROWTH = (FARTHEST / FIRST) ** (1 / (SAMPLES - 1));
/** Acima disto não há relevo. */
const HIGHEST = Math.max(...ISLANDS.map(({ height }) => height)) + 1;

/** Se o relevo fica entre o olho e o astro, na direção `to` (unitária). */
export function isCovered(terrainAt: (x: number, z: number) => number, eye: Vec3, to: Vec3): boolean {
  let distance = FIRST;
  for (let i = 0; i < SAMPLES; i++, distance *= GROWTH) {
    const y = eye.y + to.y * distance;
    if (y > HIGHEST) return false;
    if (terrainAt(eye.x + to.x * distance, eye.z + to.z * distance) > y) return true;
  }
  return false;
}

/** Se o relevo fica entre o olho e uma luz no mapa: os mesmos pontos, a passos iguais, porque a ilha pode estar junto dela. */
export function isBetween(terrainAt: (x: number, z: number) => number, eye: Vec3, light: Vec3): boolean {
  for (let i = 1; i <= SAMPLES; i++) {
    const t = i / (SAMPLES + 1);
    const y = eye.y + (light.y - eye.y) * t;
    if (y < HIGHEST && terrainAt(eye.x + (light.x - eye.x) * t, eye.z + (light.z - eye.z) * t) > y) return true;
  }
  return false;
}

/** Tempo entre duas conferências e o que os raios levam para sumir ou voltar, em segundos. */
const INTERVAL = 0.5;
const FADE = 0.8;

/** Quanto de um astro, ou de uma luz com `isBetween`, está atrás das ilhas: conferido duas vezes por segundo, e mudado aos poucos. */
export class Skyline {
  /** De 0 a 1. */
  cover = 0;
  private hidden = false;
  private left = 0;

  constructor(private readonly terrainAt: (x: number, z: number) => number, private readonly covers = isCovered) {}

  /** `to` é a direção do astro ou, com `isBetween`, o lugar da luz. */
  update(eye: Vec3, to: Vec3, dt: number): void {
    this.left -= dt;
    if (this.left <= 0) {
      this.left = INTERVAL;
      this.hidden = this.covers(this.terrainAt, eye, to);
    }
    this.cover = this.hidden ? Math.min(1, this.cover + dt / FADE) : Math.max(0, this.cover - dt / FADE);
  }
}
