import { Vector2 } from 'three';
import { NODE_STEP } from '../climate/climate';
import { FAN, FAN_SHIFTS, FAN_STEP, SEA_STATES, SHELTER, SHOALING, TRAINS, WAVES, type SeaMoment } from '../sea/waves';
import { FOAM_TRAIL } from './foam';
import { waveReach } from './ocean-grid';
import { SHORE_GLSL, createShoreUniforms, setShoreUniforms } from './shore-map';

const float = (value: number): string => {
  const text = value.toPrecision(9);
  return /[.e]/.test(text) ? text : `${text}.0`;
};

const N = WAVES.length;
/** Nós por lado da janela de clima. */
const NODES = 4;
/** Fração do alcance de uma onda em que ela começa a sumir. */
const FADE_START = 0.75;

const amplitude = (state: number, wave: number): string => float(SEA_STATES[state].amplitudes[wave]);
const past = (omega: number, age: number): string => `${float(Math.cos(omega * age))}, ${float(Math.sin(omega * age))}`;

/** Uniforms de `WAVES_GLSL`: o mesmo `SeaMoment` que a CPU consulta. */
export const createWaveUniforms = () => ({
  /** As 96 fases, de quatro em quatro. */
  wavePhases: { value: new Float32Array(TRAINS.length) },
  /** Rumo do vento, Alto mar, Tempestade e cinza de cada nó, e o lugar do primeiro, a partir da origem das fases. */
  waveNodes: { value: new Float32Array(4 * NODES * NODES) },
  waveNodesAt: { value: new Vector2() },
  /** O que um mar imposto deixa às ondas: `WaveShares`. */
  waveShares: { value: new Vector2(0, 1) },
  ...createShoreUniforms(),
});

export function setWaveUniforms(uniforms: ReturnType<typeof createWaveUniforms>, { originX, originZ, phases, nodes, shares }: SeaMoment): void {
  const { wavePhases, waveNodes, waveNodesAt, waveShares } = uniforms;
  wavePhases.value.set(phases);
  waveNodes.value.set(nodes.values);
  waveNodesAt.value.set(nodes.x, nodes.z);
  waveShares.value.set(shares.open, shares.room);
  setShoreUniforms(uniforms, originX, originZ);
}

/**
 * As ondas de `src/sea/waves.ts` em GLSL, com as mesmas constantes e a mesma conta: o clima do ponto de
 * repouso reparte cada onda entre os dois trens vizinhos do vento, e a profundidade dele a diminui. `p` é
 * esse ponto, em metros, relativo à origem das fases; `depth`, a água em repouso ali; `distance`, a distância do navio em foco, que apaga as ondas curtas onde a malha
 * é grossa demais para elas.
 */
export const WAVES_GLSL = /* glsl */ `
${SHORE_GLSL}
uniform vec4 wavePhases[${TRAINS.length / 4}];
uniform vec4 waveNodes[${NODES * NODES}];
uniform vec2 waveNodesAt;
uniform vec2 waveShares;

// xy: primeira direção do leque, z: número de onda, w: alcance.
const vec4 OCEAN_WAVES[${N}] = vec4[${N}](
${WAVES.map((w, i) => {
  const { dirX, dirZ } = TRAINS[i * FAN];
  return `  vec4(${float(dirX)}, ${float(dirZ)}, ${float(w.k)}, ${float(waveReach(w.length))})`;
}).join(',\n')}
);
// xyz: amplitude no Litoral, no Alto mar e na Tempestade, w: onde o vento cai no leque, em passos.
const vec4 OCEAN_SWELL[${N}] = vec4[${N}](
${WAVES.map((_, i) => `  vec4(${amplitude(0, i)}, ${amplitude(1, i)}, ${amplitude(2, i)}, ${float(FAN_SHIFTS[i])})`).join(',\n')}
);
// Giro (cosseno e seno) de cada direção do leque em relação à primeira.
const vec2 OCEAN_FAN[${FAN}] = vec2[${FAN}](${Array.from({ length: FAN }, (_, j) => `vec2(${float(Math.cos(j * FAN_STEP))}, ${float(Math.sin(j * FAN_STEP))})`).join(', ')});
// Avanço da fase de cada onda (cosseno e seno) até o instante de cada um dos dois trechos do rastro de espuma.
const vec4 OCEAN_PAST[${N}] = vec4[${N}](
${WAVES.map(({ omega }) => `  vec4(${FOAM_TRAIL.map(({ age }) => past(omega, age)).join(', ')})`).join(',\n')}
);

/** Rumo do vento, Alto mar, Tempestade e cinza em \`p\`: a conta de \`climateAt\`. */
vec4 oceanClimate(vec2 p) {
  vec2 at = clamp((p - waveNodesAt) / ${float(NODE_STEP)}, 0.0, ${float(NODES - 1)});
  vec2 cell = min(floor(at), ${float(NODES - 2)});
  vec2 f = at - cell;
  int n = int(cell.y) * ${NODES} + int(cell.x);
  return mix(mix(waveNodes[n], waveNodes[n + 1], f.x), mix(waveNodes[n + ${NODES}], waveNodes[n + ${NODES + 1}], f.x), f.y);
}

/** Peso do Litoral, do Alto mar e da Tempestade. */
vec3 oceanMix(vec4 climate) {
  return vec3(max(0.0, 1.0 - climate.y - climate.z), climate.yz);
}

/** O mesmo, só para as ondas: o abrigo das ilhas acalma o mar em volta delas. A conta de \`swellMix\`. */
vec3 oceanSwell(vec2 p, vec4 climate) {
  float offshore = waveShares.x + smoothstep(${SHELTER[0]}.0, ${SHELTER[1]}.0, coastAway(p)) * max(0.0, waveShares.y - climate.z);
  return vec3(max(0.0, 1.0 - offshore - climate.z), offshore, climate.z);
}

/**
 * Deslocamento da água com o rumo do vento, a mistura das ondas (\`oceanSwell\`) e a profundidade de \`p\`. Devolve também a normal e a compressão (jacobiano) da água
 * agora e nos instantes do rastro de espuma.
 */
vec3 oceanWave(vec2 p, float heading, vec3 seas, float depth, float distance, out vec3 waveNormal, out vec3 compression) {
  vec3 offset = vec3(0.0);
  float xx = 1.0, xz = 0.0, zz = 1.0, yx = 0.0, yz = 0.0;
  vec3 past1 = vec3(1.0, 0.0, 1.0), past2 = past1; // xx, xz, zz
  for (int i = 0; i < ${N}; i++) {
    vec4 w = OCEAN_WAVES[i];
    if (distance >= w.w) continue;
    float amplitude = dot(OCEAN_SWELL[i].xyz, seas) * (1.0 - smoothstep(w.w * ${float(FADE_START)}, w.w, distance));
    amplitude *= clamp(depth * w.z * ${float(1 / (SHOALING * 2 * Math.PI))}, 0.0, 1.0);
    float turn = heading * ${float(1 / FAN_STEP)} + OCEAN_SWELL[i].w;
    float share = (turn - floor(turn)) * ${float(Math.PI / 2)};
    // Resto em inteiros, a partir de um número positivo: em ponto flutuante, algumas GPUs o arredondam para ${FAN}.
    int first = int(floor(turn)) + ${100 * FAN};
    // Os dois trens vizinhos do vento.
    for (int side = 0; side < 2; side++) {
      int j = (first + side) % ${FAN};
      int n = i * ${FAN} + j;
      vec2 spin = OCEAN_FAN[j];
      vec2 d = vec2(w.x * spin.x - w.y * spin.y, w.x * spin.y + w.y * spin.x);
      float f = w.z * dot(d, p) + wavePhases[n >> 2][n & 3];
      float part = amplitude * (side == 0 ? cos(share) : sin(share));
      float c = part * cos(f);
      float s = part * sin(f);
      offset += vec3(-d.x * s, c, -d.y * s);
      vec3 stretch = w.z * vec3(d.x * d.x, d.x * d.y, d.y * d.y);
      xx -= stretch.x * c;
      xz -= stretch.y * c;
      zz -= stretch.z * c;
      yx -= w.z * d.x * s;
      yz -= w.z * d.y * s;
      past1 -= stretch * (c * OCEAN_PAST[i].x - s * OCEAN_PAST[i].y);
      past2 -= stretch * (c * OCEAN_PAST[i].z - s * OCEAN_PAST[i].w);
    }
  }
  vec3 n = vec3(xz * yz - yx * zz, xx * zz - xz * xz, yx * xz - xx * yz);
  waveNormal = normalize(n);
  compression = vec3(n.y, past1.x * past1.z - past1.y * past1.y, past2.x * past2.z - past2.y * past2.y);
  return offset;
}
`;
