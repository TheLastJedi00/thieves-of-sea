import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat, RepeatWrapping, UnsignedByteType, Vector2 } from 'three';
import { mod } from '../core/math';
import { COAST_REACH, COAST_STEP, coastNodeAt } from '../world/coast-nodes';
import { SHORE_REACH, shoreDistance } from '../world/shore';
import { DEEP, DEPTH_STEPS, SHORE_STEP, nodeAt } from '../world/shore-nodes';
import { WorkQueue, type Work } from '../world/work-queue';

/** Nós de profundidade por lado: 1.024 m. */
const SIZE = 256;
/** Nós de distância à costa por lado: um a cada dois. */
const DISTANCE_SIZE = SIZE / 2;
/** Nós de abrigo por lado, e quantos de profundidade há entre dois deles. */
const COAST_SIZE = (SIZE * SHORE_STEP) / COAST_STEP;
const COAST_EVERY = COAST_STEP / SHORE_STEP;
/** Lado da janela, em metros. */
export const SHORE_SPAN = SIZE * SHORE_STEP;
/** A janela anda em passos deste tamanho, quando o foco passa de `SLACK` metros do centro dela: na divisa, ela não fica alternando. */
export const SHORE_JUMP = 64;
const SLACK = 48;
/** Do centro até onde a costa começa a se desfazer em mar fundo e até onde já se desfez, em metros. */
export const SHORE_FADE = [SHORE_SPAN / 2 - 108, SHORE_SPAN / 2 - 8] as const;
/** Mais longe que isto, em metros, o foco saltou no mapa: a janela é refeita de uma vez. */
const LEAP = 256;
/** Tempo por quadro para encher a janela, em milissegundos. */
const FILL_BUDGET = 0.5;

export const SHORE_MAP_BYTES = SIZE ** 2 * 2 + DISTANCE_SIZE ** 2 + COAST_SIZE ** 2;

/**
 * Janela da costa: a profundidade, a distância à costa e o abrigo das ilhas em volta do foco da água, para os shaders. O
 * lugar de cada nó na textura é o resto da posição dele no mundo: ao andar, só a faixa nova é calculada,
 * no lugar da que saiu. As texturas só vão à GPU com a janela pronta.
 */
export class ShoreMap {
  /** Centro da janela, no mundo. */
  readonly center = new Vector2(Infinity, Infinity);
  readonly depths = new Uint16Array(SIZE * SIZE);
  readonly distances = new Uint8Array(DISTANCE_SIZE * DISTANCE_SIZE);
  /** Distância à ilha mais próxima, em metros inteiros (`coast-nodes.ts`). */
  readonly shelter = new Uint8Array(COAST_SIZE * COAST_SIZE);
  readonly uniforms: Readonly<Record<'shoreDepthMap' | 'shoreDistanceMap' | 'shoreShelterMap', { value: DataTexture }>>;
  /** Nó do mundo em cada lugar. */
  private readonly columns = new Int32Array(SIZE * SIZE).fill(0x7fffffff);
  private readonly rows = new Int32Array(SIZE * SIZE);
  private readonly queue: WorkQueue<string>;
  /** Janela em preparo, pela chave na fila. */
  private filling: string | null = null;

  constructor(now: () => number = () => performance.now()) {
    this.queue = new WorkQueue(now);
    const depth = new DataTexture(this.depths, SIZE, SIZE, RedFormat, HalfFloatType);
    const distance = new DataTexture(this.distances, DISTANCE_SIZE, DISTANCE_SIZE, RedFormat, UnsignedByteType);
    distance.minFilter = distance.magFilter = LinearFilter;
    distance.wrapS = distance.wrapT = RepeatWrapping;
    const shelter = new DataTexture(this.shelter, COAST_SIZE, COAST_SIZE, RedFormat, UnsignedByteType);
    this.uniforms = { shoreDepthMap: { value: depth }, shoreDistanceMap: { value: distance }, shoreShelterMap: { value: shelter } };
  }

  /** Mantém a janela em volta do ponto. Chamar uma vez por quadro, antes de `setWaveUniforms`. */
  follow(x: number, z: number): void {
    const away = Math.max(Math.abs(x - this.center.x), Math.abs(z - this.center.y));
    if (away > SLACK) {
      const [cx, cz] = [Math.round(x / SHORE_JUMP) * SHORE_JUMP, Math.round(z / SHORE_JUMP) * SHORE_JUMP];
      const key = `${cx},${cz}`;
      if (!this.queue.has(key)) {
        if (this.filling) this.queue.cancel(this.filling);
        this.filling = key;
        this.queue.add(key, this.fill(cx / SHORE_STEP, cz / SHORE_STEP), 0, () => this.show(cx, cz));
      }
      if (away > LEAP) this.queue.finish(key);
    }
    this.queue.run(FILL_BUDGET);
  }

  private show(x: number, z: number): void {
    this.filling = null;
    this.center.set(x, z);
    for (const { value } of Object.values(this.uniforms)) value.needsUpdate = true;
  }

  /** Calcula os nós que faltam na janela com centro no nó dado, uma linha por fatia. */
  private *fill(column: number, row: number): Work<void> {
    const { columns, rows, depths, distances, shelter } = this;
    for (let j = row - SIZE / 2; j < row + SIZE / 2; j++) {
      const start = (j & (SIZE - 1)) * SIZE;
      let fresh = 0;
      for (let i = column - SIZE / 2; i < column + SIZE / 2; i++) {
        const slot = start + (i & (SIZE - 1));
        if (columns[slot] === i && rows[slot] === j) continue;
        columns[slot] = i;
        rows[slot] = j;
        depths[slot] = DataUtils.toHalfFloat(nodeAt(i, j) / DEPTH_STEPS);
        if ((i | j) % 2 === 0) {
          const near = shoreDistance(i * SHORE_STEP, j * SHORE_STEP) / SHORE_REACH;
          distances[((j >> 1) & (DISTANCE_SIZE - 1)) * DISTANCE_SIZE + ((i >> 1) & (DISTANCE_SIZE - 1))] = Math.round((0.5 + 0.5 * near) * 255);
        }
        if ((i | j) % COAST_EVERY === 0) {
          const [ci, cj] = [i / COAST_EVERY, j / COAST_EVERY];
          shelter[(cj & (COAST_SIZE - 1)) * COAST_SIZE + (ci & (COAST_SIZE - 1))] = coastNodeAt(ci, cj);
        }
        // Uma linha inteira nova, sobre uma ilha, passaria do tempo do quadro.
        if (++fresh % 32 === 0) yield;
      }
      if (fresh > 0) yield;
    }
  }
}

/** A janela do jogo: uma só, para a água, a chuva e o terreno. */
export const SHORE = new ShoreMap();

/** Uniforms de `SHORE_GLSL`, com posições relativas a uma origem, que cada material escolhe. */
export const createShoreUniforms = () => ({
  ...SHORE.uniforms,
  /** Origem das posições, no mundo, módulo o lado da janela. */
  shoreOrigin: { value: new Vector2() },
  /** Centro da janela, a partir da origem. */
  shoreWindow: { value: new Vector2() },
});

export function setShoreUniforms({ shoreOrigin, shoreWindow }: ReturnType<typeof createShoreUniforms>, originX: number, originZ: number): void {
  shoreOrigin.value.set(mod(originX, SHORE_SPAN), mod(originZ, SHORE_SPAN));
  shoreWindow.value.set(SHORE.center.x - originX, SHORE.center.y - originZ);
}

/** Leitura da janela, para qualquer shader. `p` é relativo à origem passada a `setShoreUniforms`. */
export const SHORE_GLSL = /* glsl */ `
uniform highp sampler2D shoreDepthMap;
uniform highp sampler2D shoreDistanceMap;
uniform highp sampler2D shoreShelterMap;
uniform vec2 shoreOrigin;
uniform vec2 shoreWindow;

/** 0 dentro da janela e 1 onde ela já se desfez em mar fundo. */
float shoreFade(vec2 p) {
  vec2 away = abs(p - shoreWindow);
  return smoothstep(${SHORE_FADE[0]}.0, ${SHORE_FADE[1]}.0, max(away.x, away.y));
}

float shoreNode(ivec2 node) {
  return texelFetch(shoreDepthMap, node & ${SIZE - 1}, 0).r;
}

/** Profundidade da água em repouso, negativa em terra: a interpolação de \`waterDepthAt\`, nos mesmos nós. */
float shoreBed(vec2 p) {
  float fade = shoreFade(p);
  if (fade >= 1.0) return ${DEEP}.0;
  vec2 at = (shoreOrigin + p) / ${SHORE_STEP}.0;
  ivec2 cell = ivec2(floor(at));
  vec2 f = at - vec2(cell);
  float corner = shoreNode(cell);
  float far = shoreNode(cell + 1);
  float side = shoreNode(cell + (f.x > f.y ? ivec2(1, 0) : ivec2(0, 1)));
  float bed = corner + (side - corner) * abs(f.x - f.y) + (far - corner) * min(f.x, f.y);
  return mix(bed, ${DEEP}.0, fade);
}

float shelterNode(ivec2 node) {
  return texelFetch(shoreShelterMap, node & ${COAST_SIZE - 1}, 0).r * 255.0;
}

/** Metros até a ilha mais próxima: a interpolação de \`coastAwayAt\`, nos mesmos nós. Fora da janela, é mar aberto. */
float coastAway(vec2 p) {
  float fade = shoreFade(p);
  if (fade >= 1.0) return ${COAST_REACH}.0;
  vec2 at = (shoreOrigin + p) / ${COAST_STEP}.0;
  ivec2 cell = ivec2(floor(at));
  vec2 f = at - vec2(cell);
  float north = mix(shelterNode(cell), shelterNode(cell + ivec2(1, 0)), f.x);
  float south = mix(shelterNode(cell + ivec2(0, 1)), shelterNode(cell + 1), f.x);
  return mix(mix(north, south, f.y), ${COAST_REACH}.0, fade);
}

/** Distância à costa, em metros, de -${SHORE_REACH} a ${SHORE_REACH}: negativa em terra. */
float shoreDistance(vec2 p) {
  // O centro do primeiro texel é o nó zero.
  vec2 uv = (shoreOrigin + p) / ${SHORE_SPAN}.0 + ${0.5 / DISTANCE_SIZE};
  return mix((textureLod(shoreDistanceMap, uv, 0.0).r * 2.0 - 1.0) * ${SHORE_REACH}.0, ${SHORE_REACH}.0, shoreFade(p));
}
`;
