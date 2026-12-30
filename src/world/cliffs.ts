import { clamp, smoothstep } from '../core/math';
import { coastDistance } from './coast';
import type { Island, Point } from './islands';
import { stepOf } from './sheet';

/**
 * Maciços de topo reto e as linhas de parede deles. Os dados dizem só o contorno e a altura: daqui saem o
 * degrau do terreno, recuado para nunca furar a parede, a beirada, a sapata no mar e os vales que os cortam.
 */

/** Ponto de um contorno: a partir do centro da ilha ou o número de um ponto da costa, para a parede cair no mar. */
export type OutlinePoint = Point | number;

/** Maciço: topo plano e paredes a prumo em toda a volta. Um degrau é um maciço dentro de outro mais baixo. */
export interface Bluff {
  /**
   * Em sentido horário no mapa, com quinas marcadas e lados de 5 m ou mais. Dois maciços que se tocam se
   * sobrepõem: os contornos se cruzam ou têm um dentro do outro, e nunca só se encostam.
   */
  readonly outline: readonly OutlinePoint[];
  /** Acima do mar. */
  readonly height: number;
  /** Topo sem acesso: a suíte cobra que ninguém chegue a ele. */
  readonly barred?: boolean;
}

/**
 * Vale em rampa: sobe pelo caminho com fundo plano, e os maciços que ele encontra abrem uma fenda com paredes dos
 * dois lados. Acaba no topo do maciço cuja altura alcança; mais baixo que isso, numa parede de fundo.
 */
export interface Valley {
  /** De baixo para cima, cada ponto com a altura do fundo ali. */
  readonly path: readonly (readonly [x: number, z: number, floor: number])[];
  /** Largura livre entre as paredes: 6 m, ou 12 m nas folhas de 4 m. */
  readonly width: number;
}

/** Quanto a rocha pode sair da linha da parede: até onde vão as camadas duras, a beirada e a colisão. */
export const JUT = 1.5;
/** Quanto a beirada fica acima do platô, para as duas superfícies não disputarem o mesmo lugar. */
export const LIFT = 0.05;

/**
 * Medidas em função do passo da folha. O degrau fica além da diagonal de uma célula, e a beirada cobre a célula
 * em que o terreno sobe.
 */
export const setbackOf = (step: number): number => 1.5 * step;
export const ledgeOf = (step: number): number => 3 * step;
/** Da linha da parede à beira da sapata: 4 m à frente da rocha, depois de amostrada. */
export const shelfOf = (step: number): number => JUT + 4 + 1.5 * step;

/** Largura do degrau do terreno: nada nele muda sem distância. */
const RISER = 0.1;
/** Sapata: fundo, quanto se anda até ele e onde a descida íngreme acaba, em metros. */
const SHELF_DEPTH = 1;
const SHELF_EDGE = 3;
const FOOT_DEPTH = 12;
const FOOT_RUN = 5;
/** Barranco de um vale fora dos maciços, em metros por metro. */
const VALLEY_BANK = 0.7;
/** Subida do fundo dele nos primeiros metros da costa; dali para dentro, quem manda são os dados. */
const VALLEY_EXIT = { slope: 0.4, run: 6, beyond: 3 };
/** Pontos mais próximos que isto são o mesmo, ou estão na mesma linha. */
const TOUCH = 0.02;

/** Lado do contorno, já com os vales. Sem `wall`, é a cabeça de um vale: o fundo dele encosta no topo. */
export interface Side {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly wall: boolean;
}

/** Um maciço pronto para a conta. */
export interface Mass {
  readonly height: number;
  readonly barred: boolean;
  readonly sides: readonly Side[];
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

/** Trecho reto de parede à vista, a partir do centro da ilha. A rocha fica à direita de quem vai de `a` a `b`. */
export interface WallLine {
  readonly a: Point;
  readonly b: Point;
  readonly mass: Mass;
  /** Se o pé dela é a costa. */
  readonly sea: boolean;
  /** Quanto a beirada e a face passam de cada ponta, para fechar as quinas com o trecho vizinho. */
  readonly ledge: readonly [atA: number, atB: number];
  readonly face: readonly [atA: number, atB: number];
}

type Segment = readonly [ax: number, az: number, bx: number, bz: number];

/** Os maciços de um contorno da ilha. */
export interface Massif {
  readonly coast: readonly Point[];
  readonly masses: readonly Mass[];
  readonly walls: readonly WallLine[];
  /** A costa, separada em paredão e praia. */
  readonly sea: readonly Segment[];
  readonly beach: readonly Segment[];
}

const KNOWN = new WeakMap<Island, readonly Massif[]>();
const NONE: readonly never[] = [];

/** Os maciços de uma ilha: primeiro os do contorno principal, depois os de cada contorno extra. */
export function massifsOf(island: Island): readonly Massif[] {
  let found = KNOWN.get(island);
  if (!found) KNOWN.set(island, (found = [island, ...(island.islets ?? NONE)].map(({ coast, bluffs = NONE }) => massifOf(island, coast, bluffs))));
  return found;
}

/** Todas as paredes de uma ilha. */
export const wallsOf = (island: Island): readonly WallLine[] => massifsOf(island).flatMap(({ walls }) => walls);

function massifOf(island: Island, coast: readonly Point[], bluffs: readonly Bluff[]): Massif {
  if (bluffs.length === 0) return { coast, masses: NONE, walls: NONE, sea: NONE, beach: NONE };
  const masses = bluffs.map(({ outline, height, barred = false }): Mass => {
    let corners = outline.map((point): Corner => {
      const [x, z] = typeof point === 'number' ? coast[point] : point;
      return { x, z, wall: true };
    });
    for (const valley of island.valleys ?? NONE) corners = notched(corners, height, valley);
    const sides = corners.map(({ x, z, wall }, i): Side => {
      const to = corners[(i + 1) % corners.length];
      return { ax: x, az: z, bx: to.x, bz: to.z, wall };
    });
    const [xs, zs] = [corners.map(({ x }) => x), corners.map(({ z }) => z)];
    return { height, barred, sides, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  });
  const walls = masses.flatMap((mass, m) => wallLines(mass, masses.filter((other, k) => other.height > mass.height || (other.height === mass.height && k < m)), coast, ledgeOf(stepOf(island))));
  const sea = walls.filter((wall) => wall.sea).map(({ a, b }): Segment => [...a, ...b]);
  return { coast, masses, walls, sea, beach: coast.flatMap((from, i) => without(from, coast[(i + 1) % coast.length], sea)) };
}

interface Corner {
  readonly x: number;
  readonly z: number;
  /** Se há parede dele ao próximo. */
  readonly wall: boolean;
}

/** Abre no contorno a fenda por onde o vale entra. Quem não o cruza, ou só o encontra já no alto, fica como está. */
function notched(corners: readonly Corner[], height: number, { path, width }: Valley): Corner[] {
  const half = width / 2 + JUT;
  const inside = (x: number, z: number): boolean => coastDistance(corners.map((c): Point => [c.x, c.z]), x, z) > 0;
  for (let i = 1; i < path.length; i++) {
    const [from, to] = [path[i - 1], path[i]];
    if (inside(from[0], from[1])) return [...corners];
    let [entry, k] = [Infinity, -1];
    corners.forEach((a, side) => {
      const b = corners[(side + 1) % corners.length];
      const hit = crossing(from[0], from[1], to[0], to[1], a.x, a.z, b.x, b.z);
      if (hit && hit.t < entry) [entry, k] = [hit.t, side];
    });
    if (k < 0) continue;
    const floor = from[2] + (to[2] - from[2]) * entry;
    if (floor > height - LIFT) return [...corners];

    // O meio do vale, da entrada até o fundo alcançar o topo.
    const middle: [number, number][] = [[from[0] + (to[0] - from[0]) * entry, from[1] + (to[1] - from[1]) * entry]];
    let y = floor;
    let head = false;
    for (let j = i; j < path.length && !head; j++) {
      const [x, z, next] = path[j];
      const [px, pz] = middle[middle.length - 1];
      head = next >= height - LIFT;
      const share = head && next > y ? clamp((height - y) / (next - y), 0, 1) : 1;
      middle.push([px + (x - px) * share, pz + (z - pz) * share]);
      y = next;
    }
    const [a, b] = [corners[k], corners[(k + 1) % corners.length]];
    const bank = (side: 1 | -1): Corner[] => {
      const points = offset(middle, side * half);
      // A primeira quina fica na linha da parede cortada.
      const [[px, pz], [qx, qz]] = points;
      const hit = crossing(px - (qx - px) * 50, pz - (qz - pz) * 50, qx, qz, a.x, a.z, b.x, b.z);
      if (!hit) throw new Error(`Vale em (${path[0][0]}, ${path[0][1]}) perto demais de uma quina do maciço de ${height} m`);
      points[0] = [a.x + (b.x - a.x) * hit.u, a.z + (b.z - a.z) * hit.u];
      return points.map(([x, z]) => ({ x, z, wall: true }));
    };
    const [right, left] = [bank(1), bank(-1).reverse()];
    right[right.length - 1] = { ...right[right.length - 1], wall: !head };
    return [...corners.slice(0, k + 1), ...right, ...left, ...corners.slice(k + 1)];
  }
  return [...corners];
}

/** Distância da linha de uma parede ao meio de uma passagem de 1,6 m presa a ela: a beira de dentro entra na rocha. */
const BESIDE = JUT + 0.7;

/** Caminho por fora de uma parede, dados os pontos da linha dela com a rocha à direita: as quinas saem no lugar certo. */
export function beside(line: readonly (readonly [x: number, z: number, y: number])[], out = BESIDE): [x: number, z: number, y: number][] {
  return offset(line.map(([x, z]) => [x, z]), -out).map(([x, z], i) => [x, z, line[i][2]]);
}

/** Linha paralela ao caminho, `by` metros à direita de quem o segue. */
function offset(path: readonly (readonly [number, number])[], by: number): [number, number][] {
  const normals = path.slice(1).map(([x, z], i) => {
    const [dx, dz] = [x - path[i][0], z - path[i][1]];
    const length = Math.hypot(dx, dz);
    return [-dz / length, dx / length];
  });
  return path.map(([x, z], i) => {
    const [n, m] = [normals[Math.max(0, i - 1)], normals[Math.min(normals.length - 1, i)]];
    const reach = by / (1 + n[0] * m[0] + n[1] * m[1]);
    return [x + (n[0] + m[0]) * reach, z + (n[1] + m[1]) * reach];
  });
}

/** Onde o segmento `pq` cruza o `ab`, em partes de cada um. */
function crossing(px: number, pz: number, qx: number, qz: number, ax: number, az: number, bx: number, bz: number): { t: number; u: number } | null {
  const [dx, dz, ex, ez] = [qx - px, qz - pz, bx - ax, bz - az];
  const cross = dx * ez - dz * ex;
  if (Math.abs(cross) < 1e-9) return null;
  const t = ((ax - px) * ez - (az - pz) * ex) / cross;
  const u = ((ax - px) * dz - (az - pz) * dx) / cross;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}

const away = ([ax, az, bx, bz]: Segment, x: number, z: number): number => {
  const [ex, ez] = [bx - ax, bz - az];
  const t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1);
  return Math.sqrt((x - ax - ex * t) ** 2 + (z - az - ez * t) ** 2);
};

/** Se o ponto está no maciço. */
export const isOver = (mass: Mass, x: number, z: number): boolean => wallDistance(mass, x, z) >= 0;

/** Distância à parede mais próxima do maciço, por dentro, ou -1 fora dele. */
export function wallDistance({ sides, x0, x1, z0, z1 }: Mass, x: number, z: number): number {
  if (x < x0 || x > x1 || z < z0 || z > z1) return -1;
  let nearest = Infinity;
  let inside = false;
  // Roda a cada altura pedida: sem objetos temporários.
  for (let i = 0; i < sides.length; i++) {
    const { ax, az, bx, bz, wall } = sides[i];
    const [ex, ez, px, pz] = [bx - ax, bz - az, x - ax, z - az];
    if (az > z !== bz > z && px < (ex * pz) / ez) inside = !inside;
    if (!wall) continue;
    const along = (px * ex + pz * ez) / (ex * ex + ez * ez);
    const t = along < 0 ? 0 : along > 1 ? 1 : along;
    const [dx, dz] = [px - ex * t, pz - ez * t];
    nearest = Math.min(nearest, dx * dx + dz * dz);
  }
  return inside ? Math.sqrt(nearest) : -1;
}

/** Os trechos à vista das paredes de um maciço: o que fica dentro de um mais alto some nele. */
function wallLines(mass: Mass, higher: readonly Mass[], coast: readonly Point[], depth: number): WallLine[] {
  const { sides } = mass;
  const heading = ({ ax, az, bx, bz }: Side): [number, number] => {
    const length = Math.hypot(bx - ax, bz - az);
    return [(bx - ax) / length, (bz - az) / length];
  };
  /** Quanto beirada e face passam da quina entre dois lados. */
  const corner = (from: Side, to: Side, other: Side): readonly [ledge: number, face: number] => {
    if (!other.wall) return [depth, 0];
    const [[ux, uz], [vx, vz]] = [heading(from), heading(to)];
    const turn = Math.atan2(vz * ux - vx * uz, ux * vx + uz * vz);
    const half = Math.tan(Math.min(Math.abs(turn), 2) / 2);
    return turn > 0 ? [JUT * half, JUT * half] : [Math.min(depth * half, 2 * depth), 0];
  };

  return sides.flatMap((side, i): WallLine[] => {
    if (!side.wall) return [];
    const { ax, az, bx, bz } = side;
    const [ux, uz] = heading(side);
    const at = (t: number): Point => [ax + (bx - ax) * t, az + (bz - az) * t];
    const cuts = [0, 1];
    for (const other of higher) {
      for (const o of other.sides) {
        const hit = crossing(ax, az, bx, bz, o.ax, o.az, o.bx, o.bz);
        if (hit) cuts.push(hit.t);
        else if (away([ax, az, bx, bz], o.ax, o.az) < TOUCH) cuts.push(clamp(((o.ax - ax) * ux + (o.az - az) * uz) / Math.hypot(bx - ax, bz - az), 0, 1));
      }
    }
    cuts.sort((p, q) => p - q);
    const length = Math.hypot(bx - ax, bz - az);
    const spans: [number, number][] = [];
    for (let k = 1; k < cuts.length; k++) {
      const [t0, t1] = [cuts[k - 1], cuts[k]];
      if ((t1 - t0) * length < TOUCH) continue;
      // Um pouco para dentro da rocha: duas paredes na mesma linha ficam com a mais alta.
      const [x, z] = at((t0 + t1) / 2);
      if (higher.some((other) => isOver(other, x - uz * TOUCH, z + ux * TOUCH))) continue;
      const last = spans[spans.length - 1];
      if (last && (t0 - last[1]) * length < TOUCH) last[1] = t1;
      else spans.push([t0, t1]);
    }
    const [before, after] = [sides[(i + sides.length - 1) % sides.length], sides[(i + 1) % sides.length]];
    return spans.map(([t0, t1]) => {
      const [first, last] = [t0 * length < TOUCH ? corner(before, side, before) : [depth, 0], (1 - t1) * length < TOUCH ? corner(side, after, after) : [depth, 0]];
      const [a, b] = [at(t0), at(t1)];
      const sea = [a, at((t0 + t1) / 2), b].every(([x, z]) => Math.abs(coastDistance(coast, x, z)) < TOUCH);
      return { a, b, mass, sea, ledge: [first[0], last[0]], face: [first[1], last[1]] };
    });
  });
}

/** As partes do lado `from`-`to` da costa que nenhum paredão cobre. */
function without(from: Point, to: Point, sea: readonly Segment[]): Segment[] {
  const [ex, ez] = [to[0] - from[0], to[1] - from[1]];
  const square = ex * ex + ez * ez;
  const along = (x: number, z: number): number => ((x - from[0]) * ex + (z - from[1]) * ez) / square;
  const own: Segment = [...from, ...to];
  const covered = sea
    .filter(([ax, az, bx, bz]) => away(own, ax, az) < TOUCH && away(own, bx, bz) < TOUCH)
    .map(([ax, az, bx, bz]) => [along(ax, az), along(bx, bz)].sort((p, q) => p - q))
    .sort((p, q) => p[0] - q[0]);
  const left: Segment[] = [];
  let start = 0;
  for (const [t0, t1] of [...covered, [1, 1]]) {
    if ((t0 - start) * Math.sqrt(square) > TOUCH) left.push([from[0] + ex * start, from[1] + ez * start, from[0] + ex * t0, from[1] + ez * t0]);
    start = Math.max(start, t1);
  }
  return left;
}

const nearest = (segments: readonly Segment[], x: number, z: number): number => {
  let found = Infinity;
  for (const segment of segments) found = Math.min(found, away(segment, x, z));
  return found;
};

/** Quanto do chão baixo há no ponto: nenhum no pé de um paredão do mar, onde ele apareceria à frente da rocha. */
export function footing({ sea }: Massif, step: number, x: number, z: number): number {
  if (sea.length === 0) return 1;
  const setback = setbackOf(step);
  return clamp((nearest(sea, x, z) - setback) / (2 * setback), 0, 1);
}

/** Fundo a `out` metros da costa: sapata diante dos paredões e `beach`, o fundo comum, diante das praias. */
export function seabedBy({ sea, beach }: Massif, shelf: number, x: number, z: number, out: number, common: number): number {
  if (sea.length === 0) return common;
  const [wall, sand] = [nearest(sea, x, z), nearest(beach, x, z)];
  const share = sand === Infinity ? 1 : smoothstep(0.35, 0.65, sand / (wall + sand || 1));
  if (share === 0) return common;
  const drop = shelf + FOOT_DEPTH - SHELF_DEPTH;
  const foot = out < shelf ? -Math.min(SHELF_DEPTH, (SHELF_DEPTH * out) / SHELF_EDGE) : out < drop ? shelf - SHELF_DEPTH - out : -FOOT_DEPTH - (out - drop) / FOOT_RUN;
  return common + (foot - common) * share;
}

/** Altura com os maciços por cima de `base`. `bump` é a ondulação do ponto, que só volta longe das beiradas. */
export function withMasses({ masses }: Massif, step: number, x: number, z: number, base: number, bump: number): number {
  const setback = setbackOf(step);
  let height = base;
  for (const mass of masses) {
    if (mass.height <= height) continue;
    const inside = wallDistance(mass, x, z);
    if (inside <= setback) continue;
    // Uma célula além da beirada, o platô ainda é liso: as duas se encontram na mesma altura.
    const top = mass.height + bump * clamp((inside - ledgeOf(step) - setback) / 6, 0, 1);
    height = Math.max(height, base + (top - base) * Math.min(1, (inside - setback) / RISER));
  }
  return height;
}

/** Corta e aterra até o fundo dos vales, a `shore` metros da costa. */
export function graded(valleys: readonly Valley[], step: number, x: number, z: number, height: number, shore: number): number {
  for (const { path, width } of valleys) {
    let [sum, weights, near] = [0, 0, Infinity];
    let from = path[0];
    for (const to of path) {
      const [ex, ez, px, pz] = [to[0] - from[0], to[1] - from[1], x - from[0], z - from[1]];
      const length = ex * ex + ez * ez;
      const t = length === 0 ? 0 : clamp((px * ex + pz * ez) / length, 0, 1);
      const square = (px - ex * t) ** 2 + (pz - ez * t) ** 2;
      // Nas curvas, o fundo muda aos poucos de um trecho para o outro.
      if (from !== to || path.length === 1) {
        const weight = 1 / (square ** 3 + 1e-6);
        sum += weight * (from[2] + (to[2] - from[2]) * t);
        weights += weight;
        near = Math.min(near, square);
      }
      from = to;
    }
    const off = VALLEY_BANK * Math.max(0, Math.sqrt(near) - width / 2 - JUT - setbackOf(step));
    const floor = Math.min(sum / weights, VALLEY_EXIT.slope * shore + VALLEY_EXIT.beyond * Math.max(0, shore - VALLEY_EXIT.run));
    height = clamp(height, floor - off, floor + off);
  }
  return height;
}
