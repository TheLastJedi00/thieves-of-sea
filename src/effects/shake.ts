/** Tremor da câmera por tiros e explosões. Lógica pura. */

export const SHAKE_TIME = 0.4;
/** Além desta distância, em metros, nada treme. */
export const SHAKE_REACH = 40;

export interface Shock {
  readonly t: number;
  /** De 0 a 1. */
  readonly strength: number;
}

export const shockFrom = (distance: number, t: number): Shock => ({ t, strength: Math.max(1 - distance / SHAKE_REACH, 0) ** 1.5 });

/** Desvio do olhar em radianos. Só do desenho: nem a mira nem o jogador mudam. */
export function shakeAt(shocks: readonly Shock[], t: number): { yaw: number; pitch: number; roll: number } {
  let [yaw, pitch, roll] = [0, 0, 0];
  for (const shock of shocks) {
    const age = t - shock.t;
    if (age < 0 || age >= SHAKE_TIME) continue;
    const force = shock.strength * (1 - age / SHAKE_TIME) ** 2;
    pitch += 0.035 * force * Math.cos(age * 61);
    yaw += 0.02 * force * Math.sin(age * 47);
    roll += 0.022 * force * Math.sin(age * 53 + 1);
  }
  return { yaw, pitch, roll };
}
export const settleShocks = (shocks: readonly Shock[], t: number): Shock[] => shocks.filter((shock) => t < shock.t + SHAKE_TIME);
