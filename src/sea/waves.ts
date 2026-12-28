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
  /** Direção de propagação, unitária. */
  dirX: number;
  dirZ: number;
  phase: number;
}

/** Direção das ondas dominantes: 30° pela amura de estibordo de um navio com a proa em -Z. */
const WIND_ANGLE = Math.atan2(Math.cos(Math.PI / 6), -Math.sin(Math.PI / 6));

const wave = (length: number, spread: number, phase: number): Wave => {
  const k = TAU / length;
  const angle = WIND_ANGLE + (spread * Math.PI) / 180;
  return { length, k, omega: Math.sqrt(GRAVITY * k), dirX: Math.cos(angle), dirZ: Math.sin(angle), phase };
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

export type SeaStateId = 'coast' | 'open' | 'storm';

/** Modelos de mar, com a amplitude (em metros) de cada onda do banco. */
export const SEA_STATES: readonly { id: SeaStateId; label: string; amplitudes: readonly number[] }[] = [
  { id: 'coast', label: 'Litoral', amplitudes: [0.03, 0.05, 0.08, 0.08, 0.04, 0, 0, 0] },
  { id: 'open', label: 'Alto mar', amplitudes: [0.06, 0.1, 0.18, 0.32, 0.5, 0.75, 0.85, 0.5] },
  { id: 'storm', label: 'Tempestade', amplitudes: [0.06, 0.1, 0.18, 0.36, 0.5, 0.8, 1.4, 2.2] },
];

/** Peso de cada modelo de mar (soma 1). Amplitudes, cores e espuma saem desta mistura. */
export type SeaMix = Readonly<Record<SeaStateId, number>>;

/** O mar em um instante: o que basta para calcular a superfície, na CPU ou na GPU. */
export interface SeaMoment {
  readonly amplitudes: readonly number[];
  /**
   * Fase de cada onda na origem, em [0, 2π). Reduzida em precisão dupla, para o relógio
   * absoluto e as posições distantes não fazerem a água tremer na GPU.
   */
  readonly phases: readonly number[];
}

/** Soma de k·A: abaixo de 1, a superfície nunca se dobra sobre si mesma. */
export const steepness = (amplitudes: readonly number[]): number => WAVES.reduce((sum, w, i) => sum + w.k * amplitudes[i], 0);

/** Mar com a mistura `mix` no instante `t` (segundos), com posições relativas à origem dada. */
export function seaMoment(mix: SeaMix, t: number, { originX = 0, originZ = 0 } = {}): SeaMoment {
  return {
    amplitudes: WAVES.map((_, i) => SEA_STATES.reduce((sum, state) => sum + mix[state.id] * state.amplitudes[i], 0)),
    phases: WAVES.map((w) => {
      const phase = (w.k * (originX * w.dirX + originZ * w.dirZ) - w.omega * t + w.phase) % TAU;
      const positive = phase < 0 ? phase + TAU : phase;
      return positive < TAU ? positive : 0; // −ε + 2π arredonda para 2π
    }),
  };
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

/**
 * Superfície da água no ponto (x, z) do mundo. As ondas de Gerstner também deslocam a água na
 * horizontal: a busca iterativa acha o ponto de repouso que cai em (x, z).
 */
export function surfaceAt(sea: SeaMoment, x: number, z: number, tolerance = TOLERANCE): SurfaceSample {
  const { amplitudes, phases } = sea;
  let x0 = x;
  let z0 = z;
  for (let n = 0; n < (tolerance < TOLERANCE ? 60 : MAX_ITERATIONS); n++) {
    let nextX = x;
    let nextZ = z;
    for (let i = 0; i < WAVES.length; i++) {
      const w = WAVES[i];
      const shift = amplitudes[i] * Math.sin(w.k * (x0 * w.dirX + z0 * w.dirZ) + phases[i]);
      nextX += w.dirX * shift;
      nextZ += w.dirZ * shift;
    }
    const error = Math.hypot(nextX - x0, nextZ - z0);
    x0 = nextX;
    z0 = nextZ;
    if (error < tolerance) break;
  }

  let height = 0;
  let [xx, xz, zz, yx, yz] = [1, 0, 1, 0, 0]; // derivadas da posição pelo ponto de repouso
  const velocity = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < WAVES.length; i++) {
    const w = WAVES[i];
    const f = w.k * (x0 * w.dirX + z0 * w.dirZ) + phases[i];
    const c = amplitudes[i] * Math.cos(f);
    const s = amplitudes[i] * Math.sin(f);
    height += c;
    xx -= w.k * w.dirX * w.dirX * c;
    xz -= w.k * w.dirX * w.dirZ * c;
    zz -= w.k * w.dirZ * w.dirZ * c;
    yx -= w.k * w.dirX * s;
    yz -= w.k * w.dirZ * s;
    velocity.x += w.omega * w.dirX * c;
    velocity.y += w.omega * s;
    velocity.z += w.omega * w.dirZ * c;
  }
  // Produto vetorial das tangentes em z e em x.
  const nx = xz * yz - yx * zz;
  const ny = xx * zz - xz * xz;
  const nz = yx * xz - xx * yz;
  const length = Math.hypot(nx, ny, nz);
  return { height, normal: { x: nx / length, y: ny / length, z: nz / length }, velocity, compression: ny };
}
