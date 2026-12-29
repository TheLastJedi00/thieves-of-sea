import { MAX_MOVE, STEP_HEIGHT, fall, move, spaceOf, type Moved, type NavSpace, type Place, type Vec3 } from './nav';

/** Queda, sem nada embaixo, a partir da qual o corpo saiu do navio. */
export const LOST_DEPTH = 6;
/** Descida por vez ao simular uma queda. */
const FALL_STEP = 0.1;

/** Alturas mais próximas que isso, na mesma célula, são a mesma superfície. */
const SAME_LEVEL = STEP_HEIGHT / 2;

/** Lugares a que o corpo do jogador chega andando. */
export class Reach {
  /** Uma posição por célula e superfície alcançada. */
  readonly positions: Vec3[] = [];
  /** Últimas posições firmes antes de cair para fora do navio (só com `allowFall`). */
  readonly leaks: Vec3[] = [];
  private readonly cells = new Map<string, Vec3[]>();

  constructor(readonly cell: number) {}

  /** Se há posição alcançada a até `radius` metros de (x, z), na altura `y` (± um degrau). */
  has(x: number, y: number, z: number, radius = this.cell * 1.5): boolean {
    const span = Math.ceil(radius / this.cell);
    const [ix, iz] = this.cellAt(x, z);
    for (let i = ix - span; i <= ix + span; i++) {
      for (let j = iz - span; j <= iz + span; j++) {
        const found = this.cells.get(`${i},${j}`)?.some((p) => Math.abs(p.y - y) <= STEP_HEIGHT && Math.hypot(p.x - x, p.z - z) <= radius);
        if (found) return true;
      }
    }
    return false;
  }

  cellAt(x: number, z: number): [number, number] {
    return [Math.floor(x / this.cell), Math.floor(z / this.cell)];
  }

  /** Guarda a posição e diz se ela é nova. */
  add(p: Vec3): boolean {
    const key = this.cellAt(p.x, p.z).join();
    const level = this.cells.get(key);
    if (level?.some((q) => Math.abs(q.y - p.y) < SAME_LEVEL)) return false;
    const position = { x: p.x, y: p.y, z: p.z };
    if (level) level.push(position);
    else this.cells.set(key, [position]);
    this.positions.push(position);
    return true;
  }
}

/**
 * Preenchimento em grade a partir de `start`, com o mesmo `move` do jogador. Cada nó guarda a
 * posição real, já empurrada para fora das paredes: passagens pouco mais largas que o corpo não
 * dependem de cair no centro de uma célula. Com `allowFall`, também segue as quedas das bordas.
 */
export function reachable(place: Place, start: Vec3, cell = 0.15, { allowFall = false }: { allowFall?: boolean } = {}): Reach {
  const space = spaceOf(place);
  const reach = new Reach(cell);
  const first = space.supportAt(start.x, start.z, start.y, STEP_HEIGHT) ? move(space, start, start.x, start.z, true) : null;
  const landed = first?.ground ? first : drop(space, start);
  if (!landed) return reach;
  reach.add(landed);

  // `positions` cresce durante o laço: é a própria fila.
  for (const from of reach.positions) {
    const [ix, iz] = reach.cellAt(from.x, from.z);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        if (i === 0 && j === 0) continue;
        const to = walk(space, from, (ix + i + 0.5) * cell, (iz + j + 0.5) * cell);
        if (to.ground) {
          reach.add(to);
        } else if (allowFall) {
          const end = drop(space, to);
          if (end) reach.add(end);
          else reach.leaks.push({ ...from });
        }
      }
    }
  }
  return reach;
}

/** Anda em passos curtos rumo a (x, z), até chegar, travar ou perder o chão. */
export function walk(space: NavSpace, from: Vec3, x: number, z: number): Vec3 & { ground: unknown } {
  let at: Vec3 & { ground: unknown } = { ...from, ground: true };
  // Um passo além do necessário, para compensar os empurrões das paredes.
  for (let left = Math.ceil(Math.hypot(x - from.x, z - from.z) / MAX_MOVE) + 1; left > 0 && at.ground; left--) {
    const distance = Math.hypot(x - at.x, z - at.z);
    if (distance < 1e-6) break;
    const t = Math.min(1, MAX_MOVE / distance);
    const next: Moved | null = move(space, at, at.x + (x - at.x) * t, at.z + (z - at.z) * t, true);
    if (!next) break;
    at = next;
  }
  return at;
}

/** Cai na vertical até pousar (ou ficar apoiado em quinas); `null` se não houver nada embaixo. */
export function drop(space: NavSpace, from: Vec3): Vec3 | null {
  let at = from;
  while (at.y > from.y - LOST_DEPTH || space.supportAt(at.x, at.z, at.y, 0)) {
    const next = fall(space, at, FALL_STEP);
    if (!next || next.ground) return next ?? at;
    at = next;
  }
  return null;
}
