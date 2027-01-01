import { Vector3, type BufferGeometry } from 'three';
import { clamp } from '../../core/math';
import { MeshBuilder, SURFACE_LAYER_ATTRIBUTE, SURFACE_UV_ATTRIBUTE } from '../../core/mesh-builder';
import type { Work } from '../../world/work-queue';
import { isFar, PIECE_LEVELS, type IslandPiece, type PieceLevel } from './piece';

/** Passos por metro das posições e da textura, em 16 bits: 4 mm, e até 128 m da origem da peça. */
export const PIECE_STEPS = 256;
/** Bytes por vértice. */
export const VERTEX_BYTES = 24;
const WORDS = VERTEX_BYTES / 4;

/** A malha de uma peça nos três níveis, pronta para o buffer comum. */
export interface PackedMesh {
  readonly vertices: number;
  /** Quatro números por vértice; o quarto é o lugar da peça e do pulso, posto por quem a guarda. */
  readonly position: Int16Array;
  readonly normal: Int8Array;
  /** Raiz da tinta linear, para os tons escuros não perderem degraus; o quarto número é o calor. */
  readonly tint: Uint8Array;
  readonly uv: Int16Array;
  /** Código da superfície e céu visto de frente e do verso; o quarto número sobra. */
  readonly look: Uint8Array;
  /** Triângulos de cada nível, contados a partir do primeiro vértice da peça. */
  readonly levels: readonly Uint32Array[];
  /** Ponto mais baixo e mais alto, no mundo. */
  readonly low: number;
  readonly high: number;
}

/** Do ponto da face, em que direção e a que distância se mede o céu dela. */
const SKY_STEP = 0.15;

/** Constrói e empacota os níveis de uma peça, de `finest` em diante, uma fatia por nível; os mais finos ficam vazios. Os vértices iguais são um só, também entre níveis. */
export function* packPiece(piece: IslandPiece, finest: PieceLevel = 0): Work<PackedMesh> {
  const rows = new VertexTable();
  const levels: Uint32Array[] = [];
  const [sin, cos] = [Math.sin(piece.heading), Math.cos(piece.heading)];
  for (const level of PIECE_LEVELS) {
    if (level < finest || (level === 2 && !isFar(piece))) {
      levels.push(new Uint32Array(0));
      continue;
    }
    const b = new MeshBuilder();
    piece.build(b, level);
    yield;
    levels.push(yield* addLevel(rows, b.toGeometry(), piece, sin, cos));
    yield;
  }
  return { ...rows.split(), levels, low: piece.y + rows.low, high: piece.y + rows.high };
}

const point = new Vector3();
const normal = new Vector3();

/** Vértices por fatia: o céu de cada um pode custar caro numa gruta. */
const SLICE = 6;
/** Face com mais textura que isto, em metros, não cabe em 16 bits contada de uma quina. */
const WIDE = 120;

function* addLevel(rows: VertexTable, geometry: BufferGeometry, piece: IslandPiece, sin: number, cos: number): Work<Uint32Array> {
  const [positions, normals, colors, uvs, layers] = ['position', 'normal', 'color', SURFACE_UV_ATTRIBUTE, SURFACE_LAYER_ATTRIBUTE].map((name) => geometry.getAttribute(name).array);
  const index = new Uint32Array(layers.length);
  const skyAt = (side: number): number => {
    if (!piece.sky) return 255;
    normal.multiplyScalar(side);
    point.addScaledVector(normal, SKY_STEP);
    const sky = piece.sky(point, normal);
    point.addScaledVector(normal, -SKY_STEP);
    return Math.round(255 * clamp(sky, 0, 1));
  };
  let [shiftU, shiftV] = [0, 0];
  for (let i = 0; i < index.length; i++) {
    if (i % SLICE === SLICE - 1) yield;
    const [x, y, z] = [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]];
    const [nx, ny, nz] = [normals[3 * i], normals[3 * i + 1], normals[3 * i + 2]];
    // A textura repete a cada 2 m: cada triângulo cabe perto do zero, seja qual for o comprimento da peça.
    if (i % 3 === 0) {
      [shiftU, shiftV] = [0, 1].map((k) => {
        const [first, ...others] = [uvs[2 * i + k], uvs[2 * i + 2 + k], uvs[2 * i + 4 + k]];
        // Numa parede de 140 m, a face vai do pé ao alto: conta-se do meio dela.
        const wide = others.some((other) => Math.abs(other - first) > WIDE);
        return 2 * Math.round((wide ? (Math.min(first, ...others) + Math.max(first, ...others)) / 2 : first) / 2);
      });
    }
    point.set(x, y, z);
    normal.set(nx, ny, nz);
    const front = skyAt(1);
    const back = piece.closed ? front : skyAt(-1);
    const heat = piece.heat?.(point) ?? 0;
    index[i] = rows.add(
      [x * cos - z * sin, y, x * sin + z * cos],
      [nx * cos - nz * sin, ny, nx * sin + nz * cos],
      [colors[3 * i], colors[3 * i + 1], colors[3 * i + 2]],
      heat,
      [uvs[2 * i] - shiftU, uvs[2 * i + 1] - shiftV],
      [layers[i], front, back],
    );
  }
  return index;
}

/** Vértices sem repetição, já nos números que vão para a placa de vídeo. */
export class VertexTable {
  low = Infinity;
  high = -Infinity;
  private count = 0;
  private data = new ArrayBuffer(VERTEX_BYTES * 1024);
  private words = new Uint32Array(this.data);
  private places = new Int32Array(4096).fill(-1);
  private readonly row = new DataView(new ArrayBuffer(VERTEX_BYTES));
  private readonly rowWords = new Uint32Array(this.row.buffer);

  add(position: readonly number[], normal: readonly number[], tint: readonly number[], heat: number, uv: readonly number[], look: readonly number[]): number {
    const { row, rowWords } = this;
    this.low = Math.min(this.low, position[1]);
    this.high = Math.max(this.high, position[1]);
    for (let k = 0; k < 3; k++) {
      row.setInt16(2 * k, inShort(position[k]), true);
      row.setInt8(8 + k, Math.round(127 * clamp(normal[k], -1, 1)));
      row.setUint8(12 + k, Math.round(255 * Math.sqrt(clamp(tint[k], 0, 1))));
      row.setUint8(20 + k, look[k]);
    }
    row.setUint8(15, Math.round(255 * clamp(heat, 0, 1)));
    row.setInt16(16, inShort(uv[0]), true);
    row.setInt16(18, inShort(uv[1]), true);

    let hash = 0;
    for (let k = 0; k < WORDS; k++) hash = Math.imul(hash ^ rowWords[k], 0x9e3779b1) ^ (hash >>> 15);
    if (2 * this.count >= this.places.length) this.grow();
    const mask = this.places.length - 1;
    for (let at = (hash ^ (hash >>> 16)) & mask; ; at = (at + 1) & mask) {
      const place = this.places[at];
      if (place < 0) {
        if ((this.count + 1) * WORDS > this.words.length) this.widen();
        this.words.set(rowWords, this.count * WORDS);
        this.places[at] = this.count;
        return this.count++;
      }
      if (rowWords.every((word, k) => this.words[place * WORDS + k] === word)) return place;
    }
  }

  /** Os vértices, um vetor por atributo. */
  split(): Omit<PackedMesh, 'levels' | 'low' | 'high'> {
    const { count, words } = this;
    const column = (word: number, width: number): ArrayBuffer => {
      const out = new Uint32Array(count * width);
      for (let i = 0; i < count; i++) for (let k = 0; k < width; k++) out[i * width + k] = words[i * WORDS + word + k];
      return out.buffer;
    };
    return { vertices: count, position: new Int16Array(column(0, 2)), normal: new Int8Array(column(2, 1)), tint: new Uint8Array(column(3, 1)), uv: new Int16Array(column(4, 1)), look: new Uint8Array(column(5, 1)) };
  }

  private widen(): void {
    const data = new ArrayBuffer(2 * this.data.byteLength);
    const words = new Uint32Array(data);
    words.set(this.words);
    [this.data, this.words] = [data, words];
  }

  private grow(): void {
    const old = this.places;
    this.places = new Int32Array(2 * old.length).fill(-1);
    const mask = this.places.length - 1;
    for (const place of old) {
      if (place < 0) continue;
      let hash = 0;
      for (let k = 0; k < WORDS; k++) hash = Math.imul(hash ^ this.words[place * WORDS + k], 0x9e3779b1) ^ (hash >>> 15);
      let at = (hash ^ (hash >>> 16)) & mask;
      while (this.places[at] >= 0) at = (at + 1) & mask;
      this.places[at] = place;
    }
  }
}

function inShort(metres: number): number {
  const steps = Math.round(metres * PIECE_STEPS);
  if (steps < -0x8000 || steps > 0x7fff) throw new Error(`Peça grande demais: ponto a ${metres} m da origem`);
  return steps;
}
