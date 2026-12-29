import type { SeaMix } from './waves';

/**
 * Vento: de onde o leem a chuva, a bandeira, a fumaça, os riscos e as velas. Puro, como as ondas.
 * O rumo e os ângulos são de bússola: 0 aponta para -Z (ou para a proa) e cresce para estibordo.
 */
export interface Wind {
  /** Para onde o vento vai, unitário. */
  readonly dirX: number;
  readonly dirZ: number;
}

const STEADY: Wind = { dirX: -Math.sin(Math.PI / 6), dirZ: Math.cos(Math.PI / 6) };

/** Vento único, para 210°. O jogo troca este pelo `windAt` de `src/climate/` quando as ondas seguirem o vento. */
export const fixedWindAt = (_x: number, _z: number): Wind => STEADY;

/** Rumo para onde o vento vai. */
export const windHeading = ({ dirX, dirZ }: Wind): number => Math.atan2(dirX, -dirZ);

/** Força de cada mar, de 0 a 1. Só muda a aparência: a velocidade do navio não depende dela. */
const STRENGTH: SeaMix = { coast: 0.35, open: 0.65, storm: 1 };

export const windStrength = (mix: SeaMix): number => mix.coast * STRENGTH.coast + mix.open * STRENGTH.open + mix.storm * STRENGTH.storm;

/** Leva um ângulo a (-π, π]. */
export function wrapAngle(angle: number): number {
  const turn = 2 * Math.PI;
  const wrapped = angle - turn * Math.floor((angle + Math.PI) / turn);
  return wrapped === -Math.PI ? Math.PI : wrapped;
}

/** Para onde o vento vai em relação à proa: 0 é vento de popa, ±π é vento de frente, positivo vai para estibordo. */
export const relativeWind = ({ x, z, heading }: { x: number; z: number; heading: number }): number => wrapAngle(windHeading(fixedWindAt(x, z)) - heading);
