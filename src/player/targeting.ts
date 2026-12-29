import type { Vec3 } from './nav';

/** Alcance da mão, a partir dos olhos, em metros. */
export const REACH = 2;
/** Maior ângulo entre o olhar e o alvo, em radianos. */
export const AIM_ANGLE = 0.38;

export type StationKind = 'lamp' | 'sail' | 'brace' | 'capstan' | 'helm' | 'foodChest' | 'ammoChest' | 'stove' | 'cannon' | 'mapTable';

/** Lugar do navio que se opera com as mãos. */
export interface Station {
  readonly kind: StationKind;
  /** Qual luminária, mastro, canhão ou braço (`2 * mastro`, mais 1 a bombordo). */
  readonly index: number;
  readonly position: Readonly<Vec3>;
  /** Cômodo, ou `null` a céu aberto. */
  readonly room: string | null;
}

/** Direção do olhar no espaço do navio, na convenção do Three.js. */
export const lookDirection = (yaw: number, pitch: number): Vec3 => ({
  x: -Math.sin(yaw) * Math.cos(pitch),
  y: Math.sin(pitch),
  z: -Math.cos(yaw) * Math.cos(pitch),
});

/**
 * O que está na mira: entre os lugares ao alcance e no mesmo cômodo dos olhos, o mais perto do
 * centro do olhar. O cômodo impede acionar algo através de parede ou convés.
 */
export function aimAt<S extends Station>(stations: readonly S[], eye: Readonly<Vec3>, look: Readonly<Vec3>, room: string | null): S | null {
  let best: S | null = null;
  let closest = Math.cos(AIM_ANGLE);
  for (const station of stations) {
    if (station.room !== room) continue;
    const [dx, dy, dz] = [station.position.x - eye.x, station.position.y - eye.y, station.position.z - eye.z];
    const distance = Math.hypot(dx, dy, dz);
    if (distance > REACH || distance < 1e-6) continue;
    const cos = (dx * look.x + dy * look.y + dz * look.z) / distance;
    if (cos > closest) {
      closest = cos;
      best = station;
    }
  }
  return best;
}
