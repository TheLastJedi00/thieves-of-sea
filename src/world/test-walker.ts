import { AIR_CONTROL, ACCELERATION_TIME, GRAVITY, MOVE_SPEED, STEP_TIME } from '../player/player';
import { MAX_MOVE, fall, isFooting, move, rise, type Moved, type NavSpace, type Vec3 } from '../player/nav';

/** Corpo que anda, corre e salta nos testes de circulação, com as medidas da spec 016. */

export const RUN_SPEED = 5;
/** Para cima, em m/s: um salto de 0,90 m. */
export const JUMP_SPEED = 4.2;

export interface Walker extends Moved {
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
}

/** O que o corpo faz num passo. `heading` é um rumo de bússola. */
export interface Stride {
  readonly heading: number;
  readonly speed: number;
  /** Salta, se houver chão. */
  readonly jump?: boolean;
}

/** Passos em que se segue um salto: 10 s. */
const MAX_LEAP = 600;

/** Corpo parado sobre o que houver a até um degrau de `at`. */
export const walkerAt = (space: NavSpace, { x, y, z }: Vec3, step = 0.3): Walker => {
  const ground = space.supportAt(x, z, y, step);
  return { x, y: ground?.y ?? y, z, vx: 0, vy: 0, vz: 0, ground };
};

/** Avança 1/60 s. No chão, a velocidade muda na hora: é o caso mais difícil para a colisão. */
export function stride(space: NavSpace, walker: Walker, { heading, speed, jump = false }: Stride): Walker {
  if (walker.ground && !isFooting(walker.ground)) return slide(space, walker);
  let [vx, vz] = [Math.sin(heading) * speed, -Math.cos(heading) * speed];
  if (!walker.ground) {
    const [dx, dz] = [vx - walker.vx, vz - walker.vz];
    const share = Math.min(1, ((MOVE_SPEED / ACCELERATION_TIME) * AIR_CONTROL * STEP_TIME) / (Math.hypot(dx, dz) || 1));
    [vx, vz] = [walker.vx + dx * share, walker.vz + dz * share];
  }

  let at: Moved = walker;
  let vy = walker.ground && jump ? JUMP_SPEED : walker.vy;
  if (vy > 0) {
    const higher = rise(space, at, vy * STEP_TIME);
    if (!higher || higher.y < at.y + vy * STEP_TIME - 1e-6) vy = 0;
    at = higher ?? { ...at, ground: null };
  }
  const parts = Math.max(1, Math.ceil((Math.hypot(vx, vz) * STEP_TIME) / MAX_MOVE - 1e-9));
  const dt = STEP_TIME / parts;
  for (let i = 0; i < parts; i++) {
    const next = move(space, at, at.x + vx * dt, at.z + vz * dt, at.ground !== null);
    if (!next) break;
    at = next;
  }
  const flat = { vx: (at.x - walker.x) / STEP_TIME, vz: (at.z - walker.z) / STEP_TIME };
  if (at.ground) return { ...at, ...flat, vy: 0 };
  vy -= GRAVITY * STEP_TIME;
  if (vy > 0) return { ...at, ...flat, vy };
  const next = fall(space, at, -vy * STEP_TIME);
  // Apoiado em quinas, o corpo para e continua livre para andar.
  if (!next) return { ...at, ...flat, vy: 0 };
  return { ...next, ...flat, vy: next.ground ? 0 : vy };
}

/**
 * Salta de `from`, já na velocidade dada, e devolve onde o corpo para, depois de escorregar se cair numa
 * encosta. Com `run`, antes corre até tantos metros e salta na beira, se houver uma.
 */
export function leap(space: NavSpace, from: Vec3, heading: number, speed: number, run = 0): Walker {
  const start = walkerAt(space, from, 0.05);
  let edge = start;
  for (let away = 0; away < run; away += speed * STEP_TIME) {
    const next = stride(space, edge, { heading, speed });
    if (!next.ground || next.y < edge.y - 0.1) break;
    edge = next;
  }
  let walker = stride(space, edge, { heading, speed, jump: true });
  for (let i = 0; i < MAX_LEAP && !(walker.ground && isFooting(walker.ground)); i++) {
    const next = stride(space, walker, { heading, speed });
    if (walker.ground && next.x === walker.x && next.z === walker.z) return next;
    walker = next;
  }
  return walker;
}

/** Escorrega encosta abaixo, pelo lado que mais desce. */
function slide(space: NavSpace, walker: Walker): Walker {
  let at: Moved = walker;
  for (let i = 0; i < 2 && at.ground && !isFooting(at.ground); i++) {
    let lowest: Moved = at;
    for (let k = 0; k < 8; k++) {
      const next = move(space, at, at.x + Math.sin((k * Math.PI) / 4) * MAX_MOVE, at.z - Math.cos((k * Math.PI) / 4) * MAX_MOVE, true);
      if (next && next.y < lowest.y - 1e-4) lowest = next;
    }
    if (lowest === at) break;
    at = lowest;
  }
  return { ...at, vx: 0, vy: 0, vz: 0 };
}
