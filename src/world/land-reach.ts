import { MAX_SLOPE, PLAYER_RADIUS, STEP_HEIGHT, blocksBody, isFooting, overlaps, type NavRect, type Vec3 } from '../player/nav';
import { MOVE_SPEED } from '../player/player';
import { drop, walk } from '../player/reach';
import { landDistance } from './coast';
import type { Island } from './islands';
import type { Land } from './land';
import { landSpaceOf, type LandSpace } from './land-space';
import { cornersOf, inHole, placed, type Obstacle, type SolidPiece, type Solids } from './solids';
import { leap, RUN_SPEED } from './test-walker';

/**
 * Aonde se chega numa ilha, saindo do mar, e de onde se volta a ele. Só para testes.
 *
 * O terreno aberto é uma grade de 1 m, em que uma conta barata diz se dá para ir de um nó a outro. Perto das
 * peças e das pedras em que se sobe, e dentro das grutas, os nós ficam a 0,3 m e cada passagem é andada de
 * verdade, com `move`. Os saltos são simulados onde levam a algum lugar a que andando não se chega.
 */

/** Distância entre os nós no terreno aberto e perto das peças, em metros. */
const COARSE = 1;
const FINE = 0.3;
/** Alturas mais próximas que isto, no mesmo lugar, são o mesmo nó. */
const SAME_LEVEL = 0.15;
/** Diferença de altura até a qual um ponto ainda é do nó de 1 m em que cai, numa encosta. */
const SAME_GROUND = 1.2;
/** Com o fundo abaixo disto, nada-se, e a inclinação não importa. */
export const SWIM = -1.1;
/** Faixa em volta das peças com nós a 0,3 m: mais que uma diagonal da grade de 1 m passa por cima. */
const ZONE_MARGIN = 1.2;
/** Alcance horizontal e altura de um salto, com folga: 4,3 m e 1,2 m. */
const LEAP_REACH = 4.5;
const LEAP_HEIGHT = 1.25;
/** Pedra em que se pode subir: raio e altura máxima sobre o chão. */
const CLIMB_RADIUS = 0.5;
const CLIMB_HEIGHT = 2.5;
/** Piso de rocha mais alto que isto, em metros, também conta sobre a água funda. */
const SPAN = 1;
/** Quantos nós sem volta procuram uma saída, por rodada. */
const SECOND_LOOK = 150;

const STEEP = 1;
const BLOCKED = 2;
/** Mar aberto: de onde se parte e aonde se volta. */
const SEA = 4;
const ZONE = 8;
/** Há um tronco ou pedra perto o bastante para barrar uma passagem. */
const NEAR = 16;
/** Dali se pode saltar para uma peça. */
const TEMPTING = 32;
/** Sobre o piso largo de uma peça: a altura do nó é a dele, e não a do terreno. */
const DECK = 64;
/** Ao pé da face de um piso largo: dali, cada passagem é andada de verdade. */
const FACE = 128;

/** Rumos em que se tenta saltar de cada nó. */
const HEADINGS = Array.from({ length: 16 }, (_, i) => (Math.PI * i) / 8);
/** Jeitos de saltar: parado no lugar e já andando, já correndo ou correndo até a beira. */
const LEAPS = [[MOVE_SPEED, 0], [RUN_SPEED, 0], [RUN_SPEED, 1.5]] as const;

const NEIGHBOURS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;

/** Lugares sem volta, juntos. */
export interface Trap {
  readonly at: Vec3;
  /** Nós presos a até 10 m dele. */
  readonly count: number;
}

export class LandReach {
  readonly space: LandSpace;
  private readonly side: number;
  private readonly west: number;
  private readonly north: number;
  private readonly heights: Float32Array;
  private readonly flags: Uint8Array;
  /** Nó do mar inteiro. Os de 1 m vêm antes, e os de 0,3 m, depois. */
  private readonly open: number;
  private readonly fine: Vec3[] = [];
  private readonly fineCells = new Map<string, number[]>();
  /** De onde se chegou a cada nó, e para onde se vai dele para o mar. */
  private readonly from = new Map<number, number>();
  private readonly back = new Map<number, number>();
  /** Chegadas a cada nó que não saem da conta da grade. */
  private readonly arrivals = new Map<number, number[]>();
  private readonly leaps = new Map<number, number[]>();
  /** Nós a que se chega sem saltar. */
  private readonly afoot: ReadonlySet<number>;
  /** Nós de onde se volta sem saltar. */
  private backAfoot: ReadonlySet<number> = new Set();

  constructor(
    readonly island: Island,
    private readonly land: Land,
    private readonly solids: Solids,
  ) {
    this.space = landSpaceOf(land, solids);
    const reach = Math.ceil((island.radius + island.shoal / 2) / COARSE);
    this.side = 2 * reach + 1;
    this.west = Math.floor(island.x / COARSE) - reach;
    this.north = Math.floor(island.z / COARSE) - reach;
    this.open = this.side * this.side;
    this.heights = new Float32Array(this.open);
    this.flags = new Uint8Array(this.open);
    this.survey(reach);
    // Os pisos largos antes: o que as outras peças têm debaixo deles não chega à superfície.
    const faced = solids.piecesOf(island).flatMap((piece) => this.stampDeck(piece));
    for (const { id, y, away } of faced) {
      if (this.flags[id] & SEA) continue;
      if (this.heights[id] >= y - LEAP_HEIGHT) this.flags[id] |= TEMPTING;
      if (this.heights[id] < y - STEP_HEIGHT && away < PLAYER_RADIUS + COARSE) this.flags[id] |= FACE;
    }
    for (const piece of solids.piecesOf(island)) if (!piece.deck) this.stampPiece(piece);
    for (const obstacle of solids.obstaclesOf(island)) this.stampObstacle(obstacle);

    const walked = this.flood(this.shores());
    this.afoot = new Set(this.from.keys());
    // Cada nó novo pode levar, saltando, a outros.
    for (let found = walked; found.length > 0; ) found = this.flood(found.flatMap((id) => this.leapFrom(id)));
    this.retreat();
  }

  /** Quantos nós se alcançam. */
  get count(): number {
    return this.from.size;
  }

  /** Todo lugar em terra a que se chega. */
  *reached(): Iterable<Vec3> {
    for (const id of this.from.keys()) if (!this.isSea(id)) yield this.at(id);
  }

  /** Alguns lugares alcançados, espalhados, com os de perto das peças em primeiro lugar em cada par. */
  sample(count: number): Vec3[] {
    const ids = [...this.from.keys()].filter((id) => !this.isSea(id) && this.at(id).y > 0);
    const close = ids.filter((id) => id > this.open);
    const pick = (list: readonly number[], many: number): Vec3[] =>
      Array.from({ length: Math.min(many, list.length) }, (_, i) => this.at(list[Math.floor(((i + 0.5) * list.length) / Math.min(many, list.length))]));
    const near = pick(close, Math.floor(count / 2));
    return [...near, ...pick(ids, count - near.length)];
  }

  /** Se se chega ao ponto, saltando se for preciso. */
  reaches(p: Vec3): boolean {
    return this.nodeNear(p, this.from) !== null;
  }

  /** Caminho a pé do mar até perto do ponto, ou `null` se não se chega lá sem saltar. */
  routeTo(goal: Vec3): Vec3[] | null {
    const id = this.nodeNear(goal, this.afoot);
    return id === null ? null : this.follow(id, this.from).reverse();
  }

  /** Caminho a pé do ponto até o mar, ou `null` se só se volta saltando, ou nem assim. */
  routeBack(start: Vec3): Vec3[] | null {
    const id = this.nodeNear(start, this.afoot);
    return id === null || !this.backAfoot.has(id) ? null : this.follow(id, this.back);
  }

  /** Se de um ponto qualquer, em que o corpo está, se chega ao mar. */
  returns(p: Vec3): boolean {
    const start = this.nodeAt(p);
    const seen = new Set([start]);
    for (const id of seen) {
      if (this.isSea(id) || this.back.has(id)) return true;
      if (seen.size > 2000) return false;
      for (const to of this.stepsFrom(id)) seen.add(to);
    }
    return false;
  }

  /** Lugares a que se chega e de onde não se volta ao mar, um por grupo. */
  traps(): Trap[] {
    const groups: { at: Vec3; count: number }[] = [];
    for (const id of this.from.keys()) {
      if (this.isSea(id) || this.back.has(id)) continue;
      const at = this.at(id);
      const group = groups.find((g) => Math.hypot(g.at.x - at.x, g.at.y - at.y, g.at.z - at.z) < 10);
      if (group) group.count++;
      else groups.push({ at, count: 1 });
    }
    return groups;
  }

  /** Altura, inclinação e mar em cada nó de 1 m. */
  private survey(reach: number): void {
    const { island, land, heights, flags, side } = this;
    const holes = this.solids.piecesOf(island).flatMap((piece) => piece.holes);
    for (let id = 0; id < this.open; id++) {
      const { x, z } = this.centre(id);
      const [i, j] = [id % side, Math.floor(id / side)];
      if (Math.hypot(i - reach, j - reach) >= reach) {
        flags[id] = SEA;
        heights[id] = SWIM;
        continue;
      }
      heights[id] = land.terrainAt(x, z);
      // Na boca de uma gruta marinha, o fundo que vale é o dela.
      if (heights[id] <= SWIM && landDistance(island, x - island.x, z - island.z) < 0 && !holes.some((hole) => inHole(hole, x, heights[id], z))) flags[id] = SEA;
      else if (land.slopeAt(x, z) > MAX_SLOPE) flags[id] = STEEP;
    }
  }

  /** Põe na grade de 1 m o piso largo de uma peça, como se fosse terreno, e devolve os nós em volta dele. */
  private stampDeck(piece: SolidPiece): { id: number; y: number; away: number }[] {
    const { deck } = piece;
    if (!deck) return [];
    const faced: { id: number; y: number; away: number }[] = [];
    const at = placed(piece);
    const [xs, zs] = [0, 1].map((k) => cornersOf(at).map((corner) => corner[k]));
    const { x0, x1, z0, z1 } = at.area;
    this.cells(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), LEAP_REACH, (id, x, z) => {
      const [px, pz] = [at.localX(x, z), at.localZ(x, z)];
      const inside = this.flags[id] & SEA ? -Infinity : this.heights[id];
      if (deck.covers(px, pz)) {
        if (inside > deck.y + STEP_HEIGHT) return;
        this.heights[id] = deck.y;
        this.flags[id] = (this.flags[id] & ~(STEEP | SEA)) | DECK;
        // Do lado de dentro, o platô continua no mesmo nível.
      } else if (px < x0 || Math.abs(inside - deck.y) > STEP_HEIGHT) faced.push({ id, y: deck.y, away: Math.max(x0 - px, px - x1, z0 - pz, pz - z1) });
    }, true);
    return faced;
  }

  /** Marca o que da peça chega à superfície. O que fica fundo não mexe com quem anda por cima. */
  private stampPiece(piece: SolidPiece): void {
    const at = placed(piece);
    const { floors, ramps, walls, blocks } = piece.nav;
    const stamp = ({ x0, x1, z0, z1 }: NavRect, top: number): void => {
      const corners = [[x0, z0], [x0, z1], [x1, z0], [x1, z1]].map(([x, z]) => [at.worldX(x, z), at.worldZ(x, z)]);
      const [xs, zs] = [corners.map(([x]) => x), corners.map(([, z]) => z)];
      this.cells(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), LEAP_REACH + ZONE_MARGIN, (id, x, z) => {
        if (top < this.heights[id] - 0.5) return;
        const [px, pz] = [at.localX(x, z), at.localZ(x, z)];
        const away = Math.max(x0 - px, px - x1, z0 - pz, pz - z1);
        // Sobre a água funda, só o que passa por cima dela interessa: uma ponte.
        if (away > ZONE_MARGIN && this.flags[id] & SEA) return;
        if (away <= ZONE_MARGIN) this.flags[id] = (this.flags[id] & ~SEA) | ZONE;
        else if (away <= LEAP_REACH + ZONE_MARGIN) this.flags[id] |= TEMPTING;
      }, (piece.kind === 'rock' || piece.kind === 'outpost') && top > SPAN);
    };
    for (const { z0, z1, height, halfWidth, center = () => 0 } of floors) {
      const parts = Math.max(1, Math.ceil((z1 - z0) / 4));
      for (let i = 0; i < parts; i++) {
        const [a, b] = [z0 + ((z1 - z0) * i) / parts, z0 + ((z1 - z0) * (i + 1)) / parts];
        const spots = [a, (a + b) / 2, b];
        stamp({ x0: Math.min(...spots.map((z) => center(z) - halfWidth(z))), x1: Math.max(...spots.map((z) => center(z) + halfWidth(z))), z0: a, z1: b }, piece.y + Math.max(height(a), height(b)));
      }
    }
    for (const ramp of ramps) stamp(ramp, piece.y + Math.max(ramp.from, ramp.to));
    for (const { ax, az, bx, bz, y1 } of walls) stamp({ x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) }, piece.y + y1);
    for (const block of blocks) stamp(block, piece.y + block.y1);
    for (const { x, z, width, depth } of piece.holes) {
      const half = Math.hypot(width, depth) / 2;
      this.cells(x - half, x + half, z - half, z + half, ZONE_MARGIN, (id) => (this.flags[id] |= ZONE));
    }
  }

  private stampObstacle(obstacle: Obstacle): void {
    const { x, z, radius, y0, y1 } = obstacle;
    const climbed = radius > CLIMB_RADIUS && y1 - this.land.terrainAt(x, z) <= CLIMB_HEIGHT;
    this.cells(x - radius, x + radius, z - radius, z + radius, climbed ? LEAP_REACH + ZONE_MARGIN : PLAYER_RADIUS + 2 * COARSE, (id, px, pz) => {
      const away = Math.hypot(px - x, pz - z) - radius;
      if (climbed) this.flags[id] |= away <= ZONE_MARGIN ? ZONE : TEMPTING;
      if (!blocksBody({ y0, y1 }, this.heights[id])) return;
      if (away < PLAYER_RADIUS) this.flags[id] |= BLOCKED;
      if (away < PLAYER_RADIUS + COARSE) this.flags[id] |= NEAR;
    });
  }

  /** Passa pelos nós de 1 m de um retângulo do mundo, com `margin` metros em volta. */
  private cells(x0: number, x1: number, z0: number, z1: number, margin: number, visit: (id: number, x: number, z: number) => void, sea = false): void {
    const span = (from: number, to: number, start: number): [number, number] => [
      Math.max(0, Math.floor((from - margin) / COARSE) - start),
      Math.min(this.side - 1, Math.floor((to + margin) / COARSE) - start),
    ];
    const [i0, i1] = span(x0, x1, this.west);
    const [j0, j1] = span(z0, z1, this.north);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const id = j * this.side + i;
        if (this.flags[id] & SEA && !sea) continue;
        const { x, z } = this.centre(id);
        visit(id, x, z);
      }
    }
  }

  private centre(id: number): { x: number; z: number } {
    return { x: (this.west + (id % this.side) + 0.5) * COARSE, z: (this.north + Math.floor(id / this.side) + 0.5) * COARSE };
  }

  private at(id: number): Vec3 {
    return id > this.open ? this.fine[id - this.open - 1] : { ...this.centre(id), y: this.heights[id] };
  }

  private isSea(id: number): boolean {
    return id === this.open || (id < this.open && (this.flags[id] & SEA) !== 0);
  }

  /** Vizinho do nó de 1 m, ou -1 fora da grade. */
  private beside(id: number, di: number, dj: number): number {
    const [i, j] = [(id % this.side) + di, Math.floor(id / this.side) + dj];
    return i < 0 || j < 0 || i >= this.side || j >= this.side ? -1 : j * this.side + i;
  }

  /** Nós de mar que tocam a costa. */
  private shores(): number[] {
    const shores: number[] = [];
    for (let id = 0; id < this.open; id++) {
      if (!(this.flags[id] & SEA)) continue;
      if (NEIGHBOURS.some(([di, dj]) => {
        const to = this.beside(id, di, dj);
        return to >= 0 && !(this.flags[to] & SEA);
      })) shores.push(id);
    }
    return shores;
  }

  /** Nó em que está um corpo parado no ponto. */
  private nodeAt(p: Vec3): number {
    const [i, j] = [Math.floor(p.x / COARSE) - this.west, Math.floor(p.z / COARSE) - this.north];
    if (i < 0 || j < 0 || i >= this.side || j >= this.side) return this.open;
    const id = j * this.side + i;
    const flags = this.flags[id];
    if (flags & SEA) return this.open;
    if (!(flags & (ZONE | BLOCKED)) && Math.abs(p.y - this.heights[id]) <= SAME_GROUND) return id;
    return this.fineAt(p, SAME_LEVEL) ?? this.addFine(p);
  }

  private fineKey = (x: number, z: number): string => `${Math.floor(x / FINE)},${Math.floor(z / FINE)}`;

  private fineAt({ x, y, z }: Vec3, level: number): number | null {
    return this.fineCells.get(this.fineKey(x, z))?.find((id) => Math.abs(this.at(id).y - y) <= level) ?? null;
  }

  private addFine({ x, y, z }: Vec3): number {
    const id = this.open + this.fine.push({ x, y, z });
    const key = this.fineKey(x, z);
    const cell = this.fineCells.get(key);
    if (cell) cell.push(id);
    else this.fineCells.set(key, [id]);
    return id;
  }

  /** Nó alcançado mais próximo do ponto, a até 1 m e na altura dele, com folga para a encosta. */
  private nodeNear({ x, y, z }: Vec3, among: { has(id: number): boolean }): number | null {
    let [nearest, best] = [1, null as number | null];
    const offer = (id: number | undefined): void => {
      if (id === undefined || !among.has(id)) return;
      const p = this.at(id);
      const away = Math.hypot(p.x - x, p.z - z);
      if (away < nearest && Math.abs(p.y - y) < 0.3 + 0.5 * away) [nearest, best] = [away, id];
    };
    const span = Math.ceil(1 / FINE);
    for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) this.fineCells.get(this.fineKey(x + i * FINE, z + j * FINE))?.forEach(offer);
    const id = this.nodeInGrid(x, z);
    if (id >= 0) for (const [di, dj] of [[0, 0], ...NEIGHBOURS]) offer(this.beside(id, di, dj));
    return best;
  }

  private nodeInGrid(x: number, z: number): number {
    const [i, j] = [Math.floor(x / COARSE) - this.west, Math.floor(z / COARSE) - this.north];
    return i < 0 || j < 0 || i >= this.side || j >= this.side ? -1 : j * this.side + i;
  }

  /** Se dá para ir andando, caindo ou nadando de um nó de 1 m ao vizinho, no terreno aberto. */
  private passes(from: number, to: number): boolean {
    const { heights, flags } = this;
    const [a, b] = [heights[from], heights[to]];
    if ((flags[from] | flags[to]) & NEAR && this.obstructed(from, to)) return false;
    if (b <= a || b <= SWIM) return true;
    // De um piso largo ou para ele, só no mesmo nível: entre os dois há uma parede.
    if ((flags[from] | flags[to]) & DECK) return b - a <= STEP_HEIGHT;
    if ((flags[from] | flags[to]) & STEEP) return false;
    const [p, q] = [this.centre(from), this.centre(to)];
    return [0.25, 0.5, 0.75].every((t) => this.land.slopeAt(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t) <= MAX_SLOPE);
  }

  private obstructed(from: number, to: number): boolean {
    const [p, q] = [this.centre(from), this.centre(to)];
    const [dx, dz] = [q.x - p.x, q.z - p.z];
    const length = dx * dx + dz * dz;
    const feet = Math.min(this.heights[from], this.heights[to]);
    return this.solids.obstaclesNear((p.x + q.x) / 2, (p.z + q.z) / 2, Math.sqrt(length) / 2 + PLAYER_RADIUS).some((o) => {
      if (!blocksBody(o, feet)) return false;
      const t = Math.min(1, Math.max(0, ((o.x - p.x) * dx + (o.z - p.z) * dz) / length));
      return Math.hypot(p.x + dx * t - o.x, p.z + dz * t - o.z) < o.radius + PLAYER_RADIUS;
    });
  }

  /** Nós a que se vai de um, andando ou caindo. Os que não saem da conta da grade ficam anotados em `arrivals`. */
  private stepsFrom(id: number): number[] {
    const found: number[] = [];
    if (id === this.open) return found;
    const p = this.at(id);
    const real = (x: number, z: number): void => {
      const end = walk(this.space, p, x, z);
      const landed = end.ground ? end : drop(this.space, end);
      if (!landed) return;
      const to = this.nodeAt(landed);
      if (to === id) return;
      this.note(this.arrivals, id, to);
      found.push(to);
    };
    if (id > this.open) {
      const [i, j] = [Math.floor(p.x / FINE), Math.floor(p.z / FINE)];
      for (const [di, dj] of NEIGHBOURS) real((i + di + 0.5) * FINE, (j + dj + 0.5) * FINE);
      return found;
    }
    for (const [di, dj] of NEIGHBOURS) {
      const to = this.beside(id, di, dj);
      if (to < 0 || this.flags[to] & (SEA | BLOCKED)) {
        if (to >= 0 && this.flags[to] & SEA) found.push(to);
        continue;
      }
      if (this.isWalked(id, to)) {
        const { x, z } = this.centre(to);
        real(x, z);
      } else if (this.passes(id, to)) found.push(to);
    }
    return found;
  }

  /** Se a passagem entre dois nós de 1 m é andada de verdade, em vez de sair da conta da grade. */
  private isWalked(from: number, to: number): boolean {
    const both = this.flags[from] | this.flags[to];
    return (this.flags[to] & ZONE) !== 0 || ((both & FACE) !== 0 && (both & DECK) === 0);
  }

  private note(edges: Map<number, number[]>, from: number, to: number): void {
    const list = edges.get(to);
    if (list) list.push(from);
    else edges.set(to, [from]);
  }

  /** Segue de `starts` a tudo a que se chega sem saltar. Devolve os nós novos. */
  private flood(starts: readonly number[]): number[] {
    const found: number[] = [];
    for (const id of starts) {
      if (!this.from.has(id)) this.from.set(id, id);
      found.push(id);
    }
    const slides: [from: number, to: number][] = [];
    const reach = (id: number, to: number): void => {
      if (this.from.has(to) || this.isSea(to)) return;
      this.from.set(to, id);
      found.push(to);
    };
    for (let i = 0; i < found.length || slides.length > 0; ) {
      // Como na volta, deslizar fica para o fim.
      if (i === found.length) {
        for (const [id, to] of slides.splice(0)) reach(id, to);
        continue;
      }
      const id = found[i++];
      for (const to of this.stepsFrom(id)) {
        if (to < this.open && (this.flags[id] | this.flags[to]) & STEEP) slides.push([id, to]);
        else reach(id, to);
      }
    }
    return found;
  }

  /** Nós novos a que se chega saltando deste. */
  private leapFrom(id: number): number[] {
    if (this.isSea(id)) return [];
    const p = this.at(id);
    if (id < this.open) {
      // No terreno aberto, só há o que saltar numa faixa íngreme.
      const barred = this.flags[id] & TEMPTING ? (id % this.side) + Math.floor(id / this.side) : this.facesSteep(id) ? 0 : 1;
      if (barred % 2 === 1 || this.flags[id] & STEEP) return [];
    } else if (Math.floor(p.x / FINE) % 2 !== 0 || Math.floor(p.z / FINE) % 2 !== 0) return [];
    const found: number[] = [];
    for (const heading of HEADINGS) {
      if (!this.tempts(p, heading)) continue;
      for (const [speed, run] of LEAPS) {
        const to = this.leapTo(id, heading, speed, run);
        if (to === null || this.isSea(to) || this.from.has(to)) continue;
        this.from.set(to, id);
        found.push(to);
      }
    }
    return found;
  }

  private facesSteep(id: number): boolean {
    return !(this.flags[id] & STEEP) && NEIGHBOURS.some(([di, dj]) => {
      const to = this.beside(id, di, dj);
      return to >= 0 && (this.flags[to] & STEEP) !== 0 && this.heights[to] > this.heights[id];
    });
  }

  /** Anda alguns metros de verdade: na beira de uma encosta, a grade de 1 m pode não ver a passagem. */
  private walkTo(id: number, heading: number): number | null {
    const p = this.at(id);
    const end = walk(this.space, p, p.x + Math.sin(heading) * 3, p.z - Math.cos(heading) * 3);
    return end.ground ? this.nodeAt(end) : null;
  }

  private leapTo(id: number, heading: number, speed: number, run: number): number | null {
    const from = this.at(id);
    const support = this.space.supportAt(from.x, from.z, from.y, 0.05);
    if (!support || !isFooting(support)) return null;
    const to = this.nodeAt(leap(this.space, from, heading, speed, run));
    if (to === id) return null;
    this.note(this.leaps, id, to);
    return to;
  }

  /** Se ao alcance de um salto há onde ficar em pé e a que ainda não se chegou. */
  private tempts(p: Vec3, heading: number): boolean {
    for (let away = 0.5; away <= LEAP_REACH; away += 0.5) {
      const [x, z] = [p.x + Math.sin(heading) * away, p.z - Math.cos(heading) * away];
      const support = this.space.supportAt(x, z, p.y, LEAP_HEIGHT);
      if (!support || !isFooting(support) || this.isKnown({ x, y: support.y, z })) continue;
      if (!overlaps(this.space, x, z, support.y)) return true;
    }
    return false;
  }

  private isKnown(p: Vec3): boolean {
    const id = this.nodeInGrid(p.x, p.z);
    if (id < 0 || this.flags[id] & SEA) return true;
    // Debaixo de um piso largo, atrás da face dele: ninguém entra.
    if (this.flags[id] & DECK && !(this.flags[id] & ZONE) && p.y < this.heights[id] - SAME_GROUND) return true;
    if (!(this.flags[id] & (ZONE | BLOCKED)) && Math.abs(p.y - this.heights[id]) <= SAME_GROUND) return this.from.has(id);
    for (const [di, dj] of [[0, 0], ...NEIGHBOURS]) {
      const near = this.fineAt({ x: p.x + di * FINE, y: p.y, z: p.z + dj * FINE }, 2 * SAME_LEVEL);
      if (near !== null && this.from.has(near)) return true;
    }
    return false;
  }

  /** Marca de onde se volta ao mar: andando, depois com os saltos já feitos e, por fim, procurando uma saída nó a nó. */
  private retreat(): void {
    const shores = [this.open, ...this.shores()];
    for (const id of shores) this.back.set(id, id);
    this.trace(shores, [this.arrivals]);
    this.backAfoot = new Set(this.back.keys());
    this.trace([...this.back.keys()], [this.arrivals, this.leaps]);
    for (let freed = true; freed; ) {
      const stuck = [...this.from.keys()].filter((id) => !this.back.has(id) && !this.isSea(id));
      const every = Math.max(1, stuck.length / SECOND_LOOK);
      const out: number[] = [];
      for (let i = 0; i < stuck.length; i += every) {
        const id = stuck[Math.floor(i)];
        const to = this.wayOut(id);
        if (to === null) continue;
        this.back.set(id, to);
        out.push(id);
      }
      this.trace(out, [this.arrivals, this.leaps]);
      freed = out.length > 0;
    }
  }

  /** Um nó com volta ao mar a que se vai deste, andando alguns metros ou saltando. */
  private wayOut(id: number): number | null {
    const free = (to: number | null): boolean => to !== null && this.back.has(to);
    for (const heading of HEADINGS) {
      const to = this.walkTo(id, heading);
      if (free(to)) return to;
    }
    for (const [speed, run] of LEAPS) {
      for (const heading of HEADINGS) {
        const to = this.leapTo(id, heading, speed, run);
        if (free(to)) return to;
      }
    }
    return null;
  }

  /** Volta pelas passagens, a partir de nós que já têm saída. */
  private trace(starts: readonly number[], edges: readonly Map<number, number[]>[]): void {
    const found = [...starts];
    const slides: [from: number, to: number][] = [];
    const free = (id: number, to: number): void => {
      if (this.back.has(id) || !this.from.has(id)) return;
      this.back.set(id, to);
      found.push(id);
    };
    for (let i = 0; i < found.length || slides.length > 0; ) {
      // Só desce deslizando quem não tem outro caminho: não se sabe bem onde se vai parar.
      if (i === found.length) {
        for (const [id, to] of slides.splice(0)) free(id, to);
        continue;
      }
      const to = found[i++];
      for (const arrivals of edges) for (const id of arrivals.get(to) ?? []) free(id, to);
      if (to >= this.open || this.flags[to] & ZONE) continue;
      for (const [di, dj] of NEIGHBOURS) {
        const id = this.beside(to, di, dj);
        if (id < 0 || this.back.has(id) || this.flags[id] & (ZONE | BLOCKED | SEA)) continue;
        if (this.flags[to] & SEA) free(id, to);
        else if (!this.isWalked(id, to) && this.passes(id, to)) {
          if ((this.flags[id] | this.flags[to]) & STEEP) slides.push([id, to]);
          else free(id, to);
        }
      }
    }
  }

  private follow(id: number, links: ReadonlyMap<number, number>): Vec3[] {
    const path = [this.at(id)];
    // O nó do mar inteiro não fica em lugar nenhum: o caminho acaba no último ponto antes dele.
    for (let next = links.get(id); next !== undefined && next !== id && next !== this.open; next = links.get(id)) path.push(this.at((id = next)));
    return path;
  }
}
