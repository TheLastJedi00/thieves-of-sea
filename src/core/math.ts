export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** Resto da divisão, sempre de 0 a `period`. */
export const mod = (v: number, period: number): number => ((v % period) + period) % period;

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Mapeia `v` de [a, b] para [0, 1], limitado ao intervalo. */
export const invLerp = (a: number, b: number, v: number): number => (a === b ? 0 : clamp((v - a) / (b - a), 0, 1));

export const smoothstep = (a: number, b: number, v: number): number => {
  const t = invLerp(a, b, v);
  return t * t * (3 - 2 * t);
};
