import { BufferAttribute, BufferGeometry, Group, Mesh, type MeshLambertMaterial, type Vector3 } from 'three';
import type { CaveWater } from '../../ocean/cave-shade';
import { invLerp } from '../../core/math';
import { SUBMERGED_LAYER } from '../../ocean/water-passes';
import type { IslandUniforms } from '../../textures/island-textures';
import type { Island } from '../../world/islands';
import type { Land } from '../../world/land';
import { stepOf } from '../../world/sheet';
import { placed, type HoleBox, type PlacedPiece, type Solids } from '../../world/solids';
import { finish, WorkQueue, type Work } from '../../world/work-queue';
import { pulseSlot } from '../heat-glow';
import { MORPH } from '../levels';
import type { Seen } from '../loader';
import { reachOf } from '../sight';
import { WALL_REACH } from './cliff-mesh';
import { drawnPiece } from './drawn-piece';
import { openSky } from './open-sky';
import { packPiece, type PackedMesh, VERTEX_BYTES } from './packed-mesh';
import { createPieceMaterial, createPieceUniforms, MAX_PIECES } from './piece-material';
import { isFar, type IslandPiece, type PieceLevel } from './piece';
import { Slab } from './slab';

/** Alcance dos níveis 0 e 1, em metros. Além do segundo, só paredões e o que muda a silhueta da ilha. */
export const PIECE_RANGES = [150, 400] as const;
/**
 * O nível 0 tem quase todos os vértices: só fica na memória de quem está perto, a partir da primeira distância, e sai
 * depois da segunda. A folga até `PIECE_RANGES[0]` é o tempo de montá-lo.
 */
export const FINE_RANGES = [220, 300] as const;
/** Quem não coube só tenta de novo se algo saiu da memória ou se chegou a esta parte da distância de então. */
const RETRY = 0.9;
/** Um nível mais fino só entra a esta parte do alcance dele, para não ficar alternando. */
const ENTER = 0.95;
/** Parte final do alcance em que a peça se desfaz em pontilhado, e quanto a mais ela fica na memória. */
const FADE = 0.1;
const SLACK = 1.1;
/** Quanto de uma peça que acaba de ficar pronta surge por segundo. */
const EMERGE = 1.5;
/** O que pode aparecer através da água: peças com algo abaixo desta altura, em metros. */
const WET = 1;

const VERTICES = 120_000;
const TRIANGLES = 24_000;
const BED_TRIANGLES = 12_000;
/** Memória fixa da malha, em bytes: vértices e os dois índices. */
export const PIECE_BYTES = VERTICES * VERTEX_BYTES + (TRIANGLES + BED_TRIANGLES) * 3 * 4;

/** Uma peça entre um quadro e outro. */
interface Held {
  readonly piece: IslandPiece;
  readonly at: PlacedPiece;
  readonly seen: Seen;
  /** Até onde o terreno na boca ainda é o do primeiro nível, por unidade de `detail`; zero sem furo. */
  readonly opening: number;
  readonly farthest: number;
  away: number;
  mesh: PackedMesh | null;
  /** Se a malha na memória, ou a última pedida, tem o nível 0. */
  fine: boolean;
  /** Distância em que a peça não coube na memória, e quantas já tinham saído dela até ali. */
  refused: { readonly away: number; readonly freed: number } | null;
  /** Lugar entre as origens e primeiro vértice no buffer; -1 fora da memória. */
  slot: number;
  start: number;
  level: PieceLevel | -1;
  emerged: number;
}

/** O que muda de quadro a quadro. */
export interface PieceView {
  readonly eye: Readonly<Vector3>;
  /** O `k` do nível de detalhe do terreno. */
  readonly detail: number;
  /** Até onde a névoa deixa ver e até onde o fundo do mar aparece, em metros. */
  readonly farthest: number;
  readonly bedReach: number;
  /** Quanto se vê de cada ilha, de 0 a 1. */
  sightOf(island: Island): number;
}

/** Distância do ponto à área da peça, no plano. Zero sobre ela. */
export function awayFrom({ area: { x0, x1, z0, z1 }, localX, localZ }: PlacedPiece, x: number, z: number): number {
  const [px, pz] = [localX(x, z), localZ(x, z)];
  return Math.hypot(Math.max(x0 - px, 0, px - x1), Math.max(z0 - pz, 0, pz - z1));
}

/**
 * Todas as peças das ilhas à vista, numa malha só: um draw call no quadro e outro no render submerso. Os
 * vértices ficam em trechos de um buffer fixo; mudar de nível só refaz o índice. Cada peça guarda pontos a partir
 * da própria origem, e a origem chega à placa de vídeo já a partir do olho: longe do centro do mapa, nada treme.
 */
export class Pieces extends Group {
  /** Triângulos por quadro. Passando disso, as mais distantes descem de nível. */
  budget = 18_000;
  /** Chamado com os furos a abrir e a água na sombra, dos mais próximos para os mais distantes, quando mudam. */
  onHoles: (holes: readonly HoleBox[], caves: readonly CaveWater[]) => void = () => {};
  /** Quantas vezes o índice foi refeito. */
  rebuilt = 0;
  private readonly uniforms = createPieceUniforms();
  private readonly origins = this.uniforms.pieceOrigins.value;
  private readonly surface: Mesh<BufferGeometry, MeshLambertMaterial>;
  private readonly bed: Mesh<BufferGeometry, MeshLambertMaterial>;
  private readonly slab = new Slab(VERTICES);
  private readonly slots = Array.from({ length: MAX_PIECES }, (_, i) => MAX_PIECES - 1 - i);
  private readonly pieces = new Map<Seen, Held[]>();
  private readonly shown: Held[] = [];
  private readonly queue: WorkQueue<Held | Seen>;
  /** Quantas peças já saíram da memória. */
  private freed = 0;
  private wet = '';
  private snap = true;

  constructor(
    private readonly islands: readonly Seen[],
    private readonly solids: Pick<Solids, 'piecesOf'> & Partial<Pick<Solids, 'gather'>>,
    textures: IslandUniforms,
    now: () => number,
    private readonly land?: Pick<Land, 'terrainAt'>,
  ) {
    super();
    this.name = 'pieces';
    this.queue = new WorkQueue(now);
    const shared = {
      position: new BufferAttribute(new Int16Array(4 * VERTICES), 4),
      normal: new BufferAttribute(new Int8Array(4 * VERTICES), 4, true),
      pieceTint: new BufferAttribute(new Uint8Array(4 * VERTICES), 4, true),
      pieceUv: new BufferAttribute(new Int16Array(2 * VERTICES), 2),
      pieceLook: new BufferAttribute(new Uint8Array(4 * VERTICES), 4),
    };
    const material = createPieceMaterial(this.uniforms, textures);
    const meshOf = (name: string, triangles: number): Mesh<BufferGeometry, MeshLambertMaterial> => {
      const geometry = new BufferGeometry();
      for (const [key, attribute] of Object.entries(shared)) geometry.setAttribute(key, attribute);
      // `position` chega ao shader com três números: o mesmo buffer, com outro nome, traz o quarto.
      geometry.setAttribute('piecePoint', shared.position);
      geometry.setIndex(new BufferAttribute(new Uint32Array(3 * triangles), 1));
      geometry.setDrawRange(0, 0);
      const mesh = new Mesh(geometry, material);
      mesh.name = name;
      // As posições só existem na placa de vídeo.
      mesh.frustumCulled = false;
      mesh.visible = false;
      return mesh;
    };
    this.surface = meshOf('pieces-surface', TRIANGLES);
    this.surface.receiveShadow = true;
    this.bed = meshOf('pieces-bed', BED_TRIANGLES);
    this.bed.layers.set(SUBMERGED_LAYER);
    this.add(this.surface, this.bed);
  }

  /** Peças no quadro, triângulos delas e memória em uso, em bytes. */
  get stats(): { readonly count: number; readonly triangles: number; readonly bytes: number } {
    return { count: this.shown.length, triangles: this.surface.geometry.drawRange.count / 3, bytes: this.slab.held * VERTEX_BYTES };
  }

  get pending(): number {
    return this.queue.size;
  }

  /** O próximo quadro mostra tudo já inteiro: no começo e nos saltos. */
  jump(): void {
    this.snap = true;
  }

  /** Trabalha na fila por até `budget` milissegundos. */
  run(budget: number): void {
    this.queue.run(budget);
  }

  /** Monta já as peças da ilha mais próxima. */
  settle(eye: Readonly<Vector3>): void {
    const nearest = this.islands.reduce((a, b) => (b.away < a.away ? b : a));
    if (nearest.away > PIECE_RANGES[1]) return;
    this.pieces.set(nearest, this.pieces.get(nearest) ?? finish(this.hold(nearest)));
    this.queue.cancel(nearest);
    for (const one of this.pieces.get(nearest)!) {
      one.away = awayFrom(one.at, eye.x, eye.z);
      if (one.away < one.farthest && (!one.mesh || (!one.fine && isFine(one)))) {
        const fine = isFine(one);
        this.store(one, finish(packPiece(one.piece, fine ? 0 : 1)), fine);
      }
      this.queue.cancel(one);
    }
  }

  /** Pede o que falta, larga o que sobra e escolhe o nível de cada peça. `origin` é a origem da malha, no mundo. */
  update(view: PieceView, origin: Readonly<Vector3>, dt: number): void {
    const { eye } = view;
    const levels: (PieceLevel | -1)[] = [];
    this.shown.length = 0;
    for (const seen of this.islands) {
      const sight = seen.away < Math.max(WALL_REACH, Math.min(reachOf(seen.island), view.farthest)) ? view.sightOf(seen.island) : 0;
      const held = this.pieces.get(seen);
      if (!held) {
        if (sight > 0 && !this.queue.has(seen)) this.queue.add(seen, this.hold(seen), seen.away, (pieces) => this.pieces.set(seen, pieces));
        continue;
      }
      for (const one of held) this.look(one, view, sight, origin, dt, levels);
    }
    this.snap = false;
    if (this.shown.length > 0) this.origins.needsUpdate = true;
    this.spare(levels);

    let changed = false;
    this.shown.forEach((one, i) => {
      changed ||= one.level !== levels[i];
      one.level = levels[i];
    });
    // Da água só interessa quem está perto e desce até ela.
    const wet = this.shown.filter((one) => one.mesh!.low < WET && one.away < view.bedReach);
    const key = wet.map(({ slot }) => slot).join();
    if (changed || this.dropped) this.fill(this.surface, this.shown);
    if (changed || this.dropped || key !== this.wet) this.fill(this.bed, wet);
    if (changed || this.dropped) this.openHoles(eye);
    this.dropped = false;
    this.wet = key;
  }

  dispose(): void {
    this.surface.geometry.dispose();
    this.bed.geometry.dispose();
    this.surface.material.dispose();
    this.origins.dispose();
  }

  /** Uma peça que estava no quadro saiu dele. */
  private dropped = false;

  private *hold(seen: Seen): Work<Held[]> {
    const { island } = seen;
    const sky = this.land && openSky(island, this.land);
    const solids = this.solids.gather ? yield* this.solids.gather(island) : this.solids.piecesOf(island);
    return solids.flatMap((solid): Held[] => {
      const piece = drawnPiece(solid, sky);
      if (!piece) return [];
      const opening = piece.holes.length > 0 ? MORPH[0] * stepOf(island) : 0;
      const farthest = piece.skyline ? reachOf(island) : (piece.reach ?? PIECE_RANGES[1]);
      return [{ piece, at: placed(piece), seen, opening, farthest, away: Infinity, mesh: null, fine: false, refused: null, slot: -1, start: -1, level: -1, emerged: 0 }];
    });
  }

  /** Distância, memória, nível e quanto aparece de uma peça. */
  private look(one: Held, view: PieceView, sight: number, origin: Readonly<Vector3>, dt: number, levels: (PieceLevel | -1)[]): void {
    const { piece, at, seen } = one;
    const { eye } = view;
    // Longe da ilha, a distância exata não importa.
    one.away = seen.away > 2 * WALL_REACH ? seen.away : awayFrom(at, eye.x, eye.z);
    const farthest = Math.min(one.farthest, view.farthest);
    const visible = sight * (1 - invLerp(1 - FADE, 1, one.away / farthest));
    if (!one.mesh) {
      if (one.away < farthest && sight > 0) {
        if (this.queue.has(one)) this.queue.prioritize(one, one.away);
        else if (!one.refused || one.refused.freed !== this.freed || one.away < RETRY * one.refused.away) this.request(one);
      } else this.queue.cancel(one);
      return;
    }
    if (one.away > SLACK * one.farthest) {
      this.queue.cancel(one);
      this.release(one);
      return;
    }
    if (isFine(one) === one.fine) this.queue.cancel(one);
    else if (this.queue.has(one)) this.queue.prioritize(one, one.away);
    else this.request(one);
    if (visible <= 0) {
      this.leave(one);
      return;
    }
    one.emerged = this.snap ? 1 : Math.min(1, one.emerged + EMERGE * dt);
    const { image } = this.origins;
    image.data!.set([piece.x - origin.x, piece.y - origin.y, piece.z - origin.z, visible * one.emerged], 4 * one.slot);
    this.shown.push(one);
    levels.push(levelAt(one, view.detail));
  }

  /** Pede a malha de uma peça, com o nível 0 só para as de perto. */
  private request(one: Held): void {
    const fine = isFine(one);
    this.queue.add(one, packPiece(one.piece, fine ? 0 : 1), one.away, (mesh) => this.store(one, mesh, fine));
  }

  /** Desce de nível as mais distantes até caber no orçamento. Aquela em que se está nunca desce. */
  private spare(levels: (PieceLevel | -1)[]): void {
    const cost = (one: Held, level: PieceLevel | -1): number => (level < 0 ? 0 : one.mesh!.levels[level].length / 3);
    let total = this.shown.reduce((sum, one, i) => sum + cost(one, levels[i]), 0);
    const order = this.shown.map((_, i) => i).sort((a, b) => this.shown[b].away - this.shown[a].away);
    for (let pass = 0; pass < 2 && total > this.budget; pass++) {
      for (const i of order) {
        const [one, level] = [this.shown[i], levels[i]];
        if (total <= this.budget) break;
        if (one.away === 0 || level < 0 || (pass === 0 && level > 0)) continue;
        const next = level === 0 ? 1 : level === 1 && isFar(one.piece) ? 2 : -1;
        total -= cost(one, level) - cost(one, next);
        levels[i] = next;
      }
    }
  }

  /** Põe a malha no buffer, no lugar da que houver: a troca não a faz surgir de novo. */
  private store(one: Held, mesh: PackedMesh, fine: boolean): void {
    const emerged = one.mesh ? one.emerged : 0;
    if (one.mesh) this.release(one);
    let start = this.slots.length > 0 ? this.slab.take(mesh.vertices) : null;
    while (start === null) {
      const rival = [...this.pieces.values()].flat().reduce<Held | null>((far, other) => (other.mesh && other.away > (far?.away ?? one.away) ? other : far), null);
      if (!rival) {
        one.refused = { away: one.away, freed: this.freed };
        return;
      }
      this.release(rival);
      start = this.slab.take(mesh.vertices);
    }
    one.mesh = mesh;
    one.fine = fine;
    one.refused = null;
    one.start = start;
    one.slot = this.slots.pop()!;
    one.emerged = emerged;
    const place = one.slot + MAX_PIECES * pulseSlot(one.seen.island);
    for (let i = 0; i < mesh.vertices; i++) mesh.position[4 * i + 3] = place;
    const { attributes } = this.surface.geometry;
    const put = (name: string, from: ArrayLike<number>, width: number): void => {
      const attribute = attributes[name] as BufferAttribute;
      attribute.array.set(from, start * width);
      attribute.addUpdateRange(start * width, from.length);
      attribute.needsUpdate = true;
    };
    put('position', mesh.position, 4);
    put('normal', mesh.normal, 4);
    put('pieceTint', mesh.tint, 4);
    put('pieceUv', mesh.uv, 2);
    put('pieceLook', mesh.look, 4);
  }

  private release(one: Held): void {
    this.leave(one);
    this.slab.free(one.start);
    this.slots.push(one.slot);
    one.mesh = null;
    this.freed++;
    one.slot = one.start = -1;
  }

  private leave(one: Held): void {
    if (one.level >= 0) this.dropped = true;
    one.level = -1;
  }

  /** Refaz o índice de uma das malhas. */
  private fill({ geometry }: Mesh, pieces: readonly Held[]): void {
    const index = geometry.index!;
    const array = index.array as Uint32Array;
    let count = 0;
    for (const { mesh, level, start } of pieces) {
      if (level < 0) continue;
      const own = mesh!.levels[level];
      if (count + own.length > array.length) continue;
      for (let i = 0; i < own.length; i++) array[count++] = own[i] + start;
    }
    geometry.setDrawRange(0, count);
    index.clearUpdateRanges();
    index.addUpdateRange(0, count);
    index.needsUpdate = true;
    (geometry === this.surface.geometry ? this.surface : this.bed).visible = count > 0;
    if (geometry === this.surface.geometry) this.rebuilt++;
  }

  private openHoles({ x, z }: Readonly<Vector3>): void {
    const open = this.shown.filter(({ level }) => level === 0);
    const away = (at: { readonly x: number; readonly z: number }): number => Math.hypot(at.x - x, at.z - z);
    const nearest = <T extends { readonly x: number; readonly z: number }>(list: T[]): T[] => list.sort((a, b) => away(a) - away(b));
    this.onHoles(nearest(open.flatMap(({ piece }) => piece.holes)), nearest(open.flatMap(({ piece }) => piece.cave ?? [])));
  }
}

/** Se a peça deve ter o nível 0 na memória. */
const isFine = ({ away, fine, mesh }: Held): boolean => away < FINE_RANGES[mesh && fine ? 1 : 0];

/** Nível de uma peça pela distância, entre os que estão na memória. Com furo, o primeiro só vale onde o terreno da boca não mudou de forma. */
function levelAt({ piece, opening, away, level, fine }: Held, detail: number): PieceLevel | -1 {
  const near = opening > 0 ? Math.min(PIECE_RANGES[0], opening * detail) : PIECE_RANGES[0];
  const within = (range: number, finest: PieceLevel): boolean => away < range * (level >= 0 && level <= finest ? 1 : ENTER);
  if (fine && within(near, 0)) return 0;
  if (!isFar(piece) || within(PIECE_RANGES[1], 1)) return away < PIECE_RANGES[1] ? 1 : -1;
  return 2;
}
