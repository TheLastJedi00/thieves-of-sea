import { MAX_MOVE, PLAYER_HEIGHT, STEP_HEIGHT, overlaps, spaceOf, type NavSpace, type ShipNav, type Vec3 } from './nav';
import { MOVE_SPEED, RUN_SPEED, createPlayer, stepPlayer, type PlayerState } from './player';
import { drop, walk } from './reach';

/**
 * Aonde se chega num navio andando, correndo e saltando, e de onde não se volta. Só para testes: o andar é uma
 * grade, e os saltos são simulados de pontos espalhados por ela e de todo lugar a que só se chega saltando.
 */

/** Alturas mais próximas que isto, na mesma célula, são o mesmo lugar. */
const SAME_LEVEL = 0.15;
/** Rumos e velocidades de cada salto. */
const HEADINGS = 8;
const SPEEDS = [0, MOVE_SPEED, RUN_SPEED];
/** Passos em que todo salto acaba: 5 s. */
const MAX_LEAP = 300;

export interface LeapReach {
  readonly count: number;
  /** Quantos lugares só se alcançam saltando. */
  readonly leapt: number;
  /** Lugares de onde não se volta ao ponto de partida. */
  readonly traps: readonly Vec3[];
  /** O que houve de errado no fim de um salto. */
  readonly problems: readonly string[];
}

export function leapReach(nav: ShipNav, start: Vec3, { cell = 0.25, every = 0.5 } = {}): LeapReach {
  const space = spaceOf(nav);
  const nodes: Vec3[] = [];
  const cells = new Map<string, number[]>();
  const from: number[][] = [];
  const problems: string[] = [];
  const sampled = new Set<string>();

  const nodeAt = (p: Vec3): number => {
    const key = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`;
    const here = cells.get(key) ?? [];
    const found = here.find((id) => Math.abs(nodes[id].y - p.y) < SAME_LEVEL);
    if (found !== undefined) return found;
    cells.set(key, [...here, nodes.length]);
    from.push([]);
    return nodes.push({ x: p.x, y: p.y, z: p.z }) - 1;
  };
  const link = (a: number, p: Vec3): void => void from[nodeAt(p)].push(a);

  let walked = 0;
  const spread = (): void => {
    for (; walked < nodes.length; walked++) {
      const at = nodes[walked];
      const [ix, iz] = [Math.floor(at.x / cell), Math.floor(at.z / cell)];
      for (let k = 0; k < 9; k++) {
        if (k === 4) continue;
        const to = walk(space, at, (ix + Math.floor(k / 3) - 0.5) * cell, (iz + (k % 3) - 0.5) * cell);
        const end = to.ground ? to : drop(space, to);
        if (end) link(walked, end);
        else problems.push(`andando, sai do navio em ${text(to)}`);
      }
    }
  };

  nodeAt(start);
  spread();
  const afoot = nodes.length;
  for (let id = 0; id < nodes.length; id++) {
    const at = nodes[id];
    const key = `${Math.floor(at.x / every)},${Math.floor(at.z / every)},${Math.round(at.y / SAME_LEVEL)}`;
    if (id < afoot && sampled.has(key)) continue;
    sampled.add(key);
    for (let k = 0; k < HEADINGS; k++) {
      for (const speed of SPEEDS) {
        if (speed === 0 && k > 0) continue;
        const end = leap(nav, at, (k * 2 * Math.PI) / HEADINGS, speed);
        if (!end) continue;
        const problem = wrongPlace(space, end);
        if (problem) problems.push(`${problem} em ${text(end)}, saltando de ${text(at)}`);
        link(id, end);
      }
    }
    spread();
  }

  const back = new Set([0]);
  for (const id of back) for (const a of from[id]) back.add(a);
  return { count: nodes.length, leapt: nodes.length - afoot, traps: nodes.filter((_, id) => !back.has(id)), problems };
}

/** Salta já na velocidade dada e segue até pousar, ou `null` se passar da borda. */
function leap(nav: ShipNav, { x, y, z }: Vec3, yaw: number, speed: number): PlayerState | null {
  let state: PlayerState = { ...createPlayer(x, y, z, yaw), vx: -Math.sin(yaw) * speed, vz: -Math.cos(yaw) * speed };
  const input = { moveX: 0, moveY: speed > 0 ? 1 : 0, run: speed > MOVE_SPEED, jump: true };
  for (let i = 0; i < MAX_LEAP; i++) {
    state = stepPlayer(state, input, nav);
    if (nav.rail && !nav.rail.holds(state.x, state.y, state.z)) return null;
    if (state.grounded) return state;
  }
  return state;
}

/** Por que o corpo não pode estar em pé ali, ou `null`. */
export function wrongPlace(space: NavSpace, { x, y, z }: Vec3): string | null {
  const support = space.supportAt(x, z, y, MAX_MOVE);
  if (!support || y - support.y > MAX_MOVE) return 'sem chão';
  if (overlaps(space, x, z, y)) return 'dentro de algo';
  return space.ceilingAt(x, z, y, STEP_HEIGHT) < y + PLAYER_HEIGHT - 1e-3 ? 'em vão mais baixo que o corpo' : null;
}

const text = ({ x, y, z }: Vec3): string => `(${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`;
