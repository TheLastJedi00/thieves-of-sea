import type { FrameId } from './frames';
import type { Vec3 } from './nav';
import type { Burden } from './water';

/** Alcance da mão, a partir dos olhos, em metros. */
export const REACH = 2;
/** Maior ângulo entre o olhar e o alvo, em radianos. */
export const AIM_ANGLE = 0.38;

export type StationKind = 'lamp' | 'sail' | 'brace' | 'capstan' | 'helm' | 'foodChest' | 'ammoChest' | 'stove' | 'cannon' | 'mapTable' | 'ladder' | 'beacon' | 'cargo' | 'cargoSpot' | 'hole' | 'stump' | 'planks' | 'bucketHook' | 'shovelRack' | 'buyer' | 'grocer' | 'dyer';

const FREE: readonly Burden[] = ['free'];
const ONE_ITEM: readonly Burden[] = ['free', 'item'];

/** Com que mãos cada posto responde. */
const HANDS: Record<StationKind, readonly Burden[]> = {
  lamp: ONE_ITEM,
  sail: FREE,
  brace: FREE,
  capstan: FREE,
  helm: FREE,
  foodChest: ONE_ITEM,
  ammoChest: ONE_ITEM,
  stove: ONE_ITEM,
  cannon: ONE_ITEM,
  mapTable: FREE,
  ladder: ['free', 'item', 'cargo'],
  beacon: ONE_ITEM,
  cargo: FREE,
  cargoSpot: ['cargo'],
  hole: ONE_ITEM,
  stump: ONE_ITEM,
  planks: ONE_ITEM,
  bucketHook: ONE_ITEM,
  shovelRack: ONE_ITEM,
  buyer: ['free', 'item', 'cargo'],
  grocer: ONE_ITEM,
  dyer: ONE_ITEM,
};

export const accepts = (kind: StationKind, burden: Burden): boolean => HANDS[kind].includes(burden);

/** Lugar do navio ou do mundo que se opera com as mãos. */
export interface Station {
  readonly kind: StationKind;
  /** Qual luminária, mastro, canhão, vaga de furo ou braço (`2 * mastro`, mais 1 a bombordo). */
  readonly index: number;
  readonly position: Readonly<Vec3>;
  /** Cômodo, ou `null` a céu aberto. */
  readonly room: string | null;
  /** De quem é a posição. Sem ele, do navio que traz o posto. */
  readonly frame?: FrameId;
  /** O volume que se pega, nos alvos `cargo`. */
  readonly cargo?: string;
  /** O que há a consertar ali com uma tábua, como o aviso o diz. Muda com o dano do navio. */
  readonly broken?: string;
  /** Não responde: é de um mastro caído. */
  readonly idle?: boolean;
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
