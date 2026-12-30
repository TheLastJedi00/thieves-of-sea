import { STEP_HEIGHT, type Vec3 } from './nav';

/**
 * Portas que abrem sozinhas. Puro: o estado deriva só da posição dos jogadores (no espaço do
 * navio) e do tempo, então cada cliente o calcula sem transmiti-lo.
 */

/** Distâncias do centro da porta, em metros: a diferença evita que ela fique batendo. */
export const OPEN_DISTANCE = 1.2;
export const CLOSE_DISTANCE = 1.6;
/** Quanto antes a porta se abre para quem corre: a folha sai antes de o corpo chegar. */
export const RUN_MARGIN = 0.8;
/** Segundos de um lado ao outro. */
export const SWING_TIME = 0.35;
/** Giro da folha aberta (95°). */
export const OPEN_ANGLE = (95 * Math.PI) / 180;
/** Desnível em que o jogador ainda conta como diante da porta: escadas, sim; outro convés, não. */
const LEVEL = 3 * STEP_HEIGHT;

/** Centro da soleira. */
export type DoorSill = Readonly<Vec3>;

/** Pés de um jogador, e se ele corre. */
export type Passer = Readonly<Vec3> & { readonly running?: boolean };

export interface DoorState {
  /** Para onde a porta vai. */
  readonly opening: boolean;
  /** De 0 (fechada) a 1 (aberta). */
  readonly swing: number;
}

export const CLOSED_DOOR: DoorState = { opening: false, swing: 0 };

/** Avança `dt` segundos: abre com alguém perto e só fecha quando todos se afastam. */
export function stepDoor(state: DoorState, sill: DoorSill, players: readonly Passer[], dt: number): DoorState {
  const limit = state.opening ? CLOSE_DISTANCE : OPEN_DISTANCE;
  const opening = players.some((p) => Math.abs(p.y - sill.y) <= LEVEL && Math.hypot(p.x - sill.x, p.z - sill.z) < limit + (p.running ? RUN_MARGIN : 0));
  const swing = Math.min(1, Math.max(0, state.swing + ((opening ? 1 : -1) * Math.max(dt, 0)) / SWING_TIME));
  return { opening, swing };
}

/** Ângulo da folha, em radianos, com partida e chegada suaves. */
export const doorAngle = ({ swing }: DoorState): number => OPEN_ANGLE * swing * swing * (3 - 2 * swing);
