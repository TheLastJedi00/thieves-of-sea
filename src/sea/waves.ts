import { climateAt, type ClimateNodes } from '../climate/climate';
import { smoothstep } from '../core/math';
import { coastAwayAt } from '../world/coast-nodes';
import { waterDepthAt } from '../world/shore-nodes';
import { seaNodes, waveSharesAt, type SeaState, type WaveShares } from './sea-state';

/**
 * Matemática das ondas: única fonte da superfície do mar, para a lógica (altura sob o navio)
 * e para o desenho (o GLSL do oceano sai das mesmas constantes). Sem WebGL, DOM nem estado
 * global: o mesmo relógio e o mesmo estado dão a mesma água em qualquer cliente.
 */

export const GRAVITY = 9.81;
const TAU = Math.PI * 2;

export interface Wave {
  /** Comprimento de onda, em metros. */
  length: number;
  /** Número de onda (2π / comprimento). */
  k: number;
  /** Frequência angular, pela dispersão em águas profundas. */
  omega: number;
  /** Quanto ela se desvia do rumo do vento, em radianos. */
  spread: number;
  phase: number;
}

const deg = (degrees: number): number => (degrees * Math.PI) / 180;

const wave = (length: number, spread: number, phase: number): Wave => {
  const k = TAU / length;
  return { length, k, omega: Math.sqrt(GRAVITY * k), spread: deg(spread), phase };
};

/** Banco fixo de ondas: os estados de mar só mudam as amplitudes, então as fases nunca saltam. */
export const WAVES: readonly Wave[] = [
  wave(6, 55, 0.3),
  wave(9, -40, 2.1),
  wave(14, 30, 4.4),
  wave(22, -25, 1.2),
  wave(35, 18, 5.6),
  wave(52, -12, 3.3),
  wave(78, 6, 0.9),
  wave(110, 0, 2.7),
];

/** Direções fixas de cada onda e o passo entre elas. */
export const FAN = 12;
export const FAN_STEP = TAU / FAN;

/** Onda numa das direções do leque. */
export interface Train {
  /** Direção de propagação, unitária. */
  readonly dirX: number;
  readonly dirZ: number;
  readonly phase: number;
}

/** Rumo da direção `j` da onda `i`. O leque de cada onda é defasado, para as oito não trocarem de vizinhos juntas. */
const trainHeading = (i: number, j: number): number => FAN_STEP * (j + i / WAVES.length);

/**
 * Os trens de onda, com as `FAN` direções de cada onda em seguida. Girar uma onda giraria a fase dela,
 * que longe da origem dá muitas voltas: em vez disso, o vento reparte a amplitude entre dois trens.
 */
export const TRAINS: readonly Train[] = WAVES.flatMap((w, i) =>
  Array.from({ length: FAN }, (_, j) => {
    const heading = trainHeading(i, j);
    // A razão áurea espalha as fases: nenhum trem repete a de outro.
    return { dirX: Math.sin(heading), dirZ: -Math.cos(heading), phase: (w.phase + (i * FAN + j) * TAU * 0.618034) % TAU };
  }),
);

/** Onde o rumo do vento cai no leque da onda `i`, em passos desde a direção 0. */
export const FAN_SHIFTS: readonly number[] = WAVES.map((w, i) => w.spread / FAN_STEP - i / WAVES.length);

/** Trens com amplitude num ponto: dois por onda, em seguida. */
export interface Swell {
  readonly trains: Uint8Array;
  readonly amplitudes: Float64Array;
}

export const createSwell = (): Swell => ({ trains: new Uint8Array(2 * WAVES.length), amplitudes: new Float64Array(2 * WAVES.length) });

/**
 * Reparte cada onda entre as duas direções vizinhas do vento, com cosseno e seno: a energia é sempre a
 * mesma, e quem entra ou sai do par está com amplitude zero. O rumo é um número real, em qualquer volta.
 */
export function swellFor(heading: number, { coast, open, storm }: SeaMix, out = createSwell()): Swell {
  for (let i = 0; i < WAVES.length; i++) {
    const amplitude = coast * AMPLITUDES[0][i] + open * AMPLITUDES[1][i] + storm * AMPLITUDES[2][i];
    const turn = heading / FAN_STEP + FAN_SHIFTS[i];
    const step = Math.floor(turn);
    const share = ((turn - step) * Math.PI) / 2;
    const first = ((step % FAN) + FAN) % FAN;
    out.trains[2 * i] = i * FAN + first;
    out.trains[2 * i + 1] = i * FAN + ((first + 1) % FAN);
    out.amplitudes[2 * i] = amplitude * Math.cos(share);
    out.amplitudes[2 * i + 1] = amplitude * Math.sin(share);
  }
  return out;
}

/** Uma onda começa a diminuir quando o fundo está a esta parte do comprimento dela. */
export const SHOALING = 0.2;
/** Dali para o fundo, em metros, nenhuma onda muda. */
export const SHOALING_DEPTH = SHOALING * WAVES[WAVES.length - 1].length;

/** O que sobra das ondas com `depth` metros de água: na costa ela fica plana, e a soma das amplitudes nunca passa de 0,83 da profundidade. */
export function shoal({ amplitudes }: Swell, depth: number): void {
  if (depth >= SHOALING_DEPTH) return;
  for (let i = 0; i < amplitudes.length; i++) amplitudes[i] *= Math.min(1, depth / (SHOALING * WAVES[i >> 1].length));
}

export type SeaStateId = 'coast' | 'open' | 'storm';

/** Modelos de mar, com a amplitude (em metros) de cada onda do banco. */
export const SEA_STATES: readonly { id: SeaStateId; label: string; amplitudes: readonly number[] }[] = [
  { id: 'coast', label: 'Litoral', amplitudes: [0.03, 0.05, 0.08, 0.08, 0.04, 0, 0, 0] },
  { id: 'open', label: 'Alto mar', amplitudes: [0.06, 0.1, 0.18, 0.32, 0.5, 0.75, 0.85, 0.5] },
  { id: 'storm', label: 'Tempestade', amplitudes: [0.06, 0.1, 0.18, 0.36, 0.5, 0.8, 1.4, 2.2] },
];

const AMPLITUDES = SEA_STATES.map(({ amplitudes }) => amplitudes);

/** Peso de cada modelo de mar (soma 1). Amplitudes, cores e espuma saem desta mistura. */
export type SeaMix = Readonly<Record<SeaStateId, number>>;

/** Distância à costa, em metros, até onde o mar é todo Litoral e de onde é todo Alto mar. */
export const SHELTER = [60, 120] as const;

/**
 * Mistura só das ondas: o abrigo de cada ilha acalma o mar em volta dela, em qualquer região, e a
 * Tempestade passa por cima. Cor, luz e vento continuam com a mistura do clima.
 */
export function swellMix({ storm }: SeaMix, { open, room }: WaveShares, away: number): SeaMix {
  const offshore = open + smoothstep(...SHELTER, away) * Math.max(0, room - storm);
  return { coast: Math.max(0, 1 - offshore - storm), open: offshore, storm };
}

/** Soma de k·A: abaixo de 1, a superfície nunca se dobra sobre si mesma. */
export const steepness = ({ amplitudes }: Swell): number => amplitudes.reduce((sum, amplitude, i) => sum + WAVES[i >> 1].k * amplitude, 0);

/** O mar em um instante, em volta de uma origem: o que basta para calcular a superfície, na CPU ou na GPU. */
export interface SeaMoment {
  /** De onde se contam as posições, no mundo. */
  readonly originX: number;
  readonly originZ: number;
  /** Profundidade da água em repouso num ponto do mundo, em metros. */
  readonly depthAt: (x: number, z: number) => number;
  /** Distância à costa mais próxima num ponto do mundo, em metros. */
  readonly awayAt: (x: number, z: number) => number;
  /** O que um mar imposto deixa às ondas de cada lugar. */
  readonly shares: WaveShares;
  /**
   * Fase de cada trem na origem, em [0, 2π). Reduzida em precisão dupla, para o relógio
   * absoluto e as posições distantes não fazerem a água tremer na GPU.
   */
  readonly phases: Float64Array;
  /** Clima em volta da origem, com posições relativas a ela: cobre pelo menos 500 m para cada lado. */
  readonly nodes: ClimateNodes;
}

/**
 * Mar no instante `t` (segundos), com posições relativas à origem dada: use uma perto dos pontos que vai
 * consultar. Com `lag`, as ondas são as de `lag` segundos atrás, e o clima, o de agora. `depthAt` e `awayAt` só mudam em testes.
 */
export function seaMoment(state: SeaState, t: number, { originX = 0, originZ = 0, lag = 0, depthAt = waterDepthAt, awayAt = coastAwayAt } = {}): SeaMoment {
  const { x, z, size, values } = seaNodes(state, originX, originZ, t);
  const phases = new Float64Array(TRAINS.length);
  WAVES.forEach(({ k, omega }, i) => {
    const past = omega * (t - lag);
    for (let n = i * FAN; n < (i + 1) * FAN; n++) {
      const { dirX, dirZ, phase } = TRAINS[n];
      const turned = (k * (originX * dirX + originZ * dirZ) - past + phase) % TAU;
      const positive = turned < 0 ? turned + TAU : turned;
      phases[n] = positive < TAU ? positive : 0; // −ε + 2π arredonda para 2π
    }
  });
  return { originX, originZ, depthAt, awayAt, shares: waveSharesAt(state, t), phases, nodes: { x: x - originX, z: z - originZ, size, values } };
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface SurfaceSample {
  height: number;
  normal: Vec3;
  /** Velocidade da partícula de água na superfície, em m/s. */
  velocity: Vec3;
  /** Jacobiano do deslocamento horizontal: 1 = água lisa; perto de 0, crista comprimida (espuma). */
  compression: number;
}

/** Tolerância padrão (metros) e limite de iterações ao procurar o ponto de repouso. */
const TOLERANCE = 0.005;
const MAX_ITERATIONS = 12;
/** Rascunho de `surfaceAt`, para ela não alocar a cada consulta. */
const swell = createSwell();

/**
 * Superfície da água no ponto (x, z), a partir da origem de `sea`. As ondas de Gerstner também deslocam a água na
 * horizontal: a busca iterativa acha o ponto de repouso que cai em (x, z).
 */
export function surfaceAt(sea: SeaMoment, x: number, z: number, tolerance = TOLERANCE): SurfaceSample {
  const { originX, originZ, depthAt, awayAt, shares, phases, nodes } = sea;
  const { trains, amplitudes } = swell;
  const count = trains.length;
  let x0 = x;
  let z0 = z;
  for (let n = 0; n < (tolerance < TOLERANCE ? 60 : MAX_ITERATIONS); n++) {
    // O clima, o abrigo e a profundidade são os do ponto de repouso, como na GPU.
    const { heading, mix } = climateAt(nodes, x0, z0);
    swellFor(heading, swellMix(mix, shares, awayAt(originX + x0, originZ + z0)), swell);
    shoal(swell, depthAt(originX + x0, originZ + z0));
    let nextX = x;
    let nextZ = z;
    for (let i = 0; i < count; i++) {
      const { dirX, dirZ } = TRAINS[trains[i]];
      const shift = amplitudes[i] * Math.sin(WAVES[i >> 1].k * (x0 * dirX + z0 * dirZ) + phases[trains[i]]);
      nextX += dirX * shift;
      nextZ += dirZ * shift;
    }
    const error = Math.hypot(nextX - x0, nextZ - z0);
    x0 = nextX;
    z0 = nextZ;
    if (error < tolerance) break;
  }

  let height = 0;
  let [xx, xz, zz, yx, yz] = [1, 0, 1, 0, 0]; // derivadas da posição pelo ponto de repouso
  const velocity = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < count; i++) {
    const { k, omega } = WAVES[i >> 1];
    const { dirX, dirZ } = TRAINS[trains[i]];
    const f = k * (x0 * dirX + z0 * dirZ) + phases[trains[i]];
    const c = amplitudes[i] * Math.cos(f);
    const s = amplitudes[i] * Math.sin(f);
    height += c;
    xx -= k * dirX * dirX * c;
    xz -= k * dirX * dirZ * c;
    zz -= k * dirZ * dirZ * c;
    yx -= k * dirX * s;
    yz -= k * dirZ * s;
    velocity.x += omega * dirX * c;
    velocity.y += omega * s;
    velocity.z += omega * dirZ * c;
  }
  // Produto vetorial das tangentes em z e em x.
  const nx = xz * yz - yx * zz;
  const ny = xx * zz - xz * xz;
  const nz = yx * xz - xx * yz;
  const length = Math.hypot(nx, ny, nz);
  return { height, normal: { x: nx / length, y: ny / length, z: nz / length }, velocity, compression: ny };
}

/** Altura da água num ponto do mundo. Para muitos pontos próximos no mesmo instante, use uma só `seaMoment`. */
export const waterHeight = (state: SeaState, x: number, z: number, t: number): number => surfaceAt(seaMoment(state, t, { originX: x, originZ: z }), 0, 0).height;
