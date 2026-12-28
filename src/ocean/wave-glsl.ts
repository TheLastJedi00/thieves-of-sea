import { WAVES } from '../sea/waves';
import { FOAM_TRAIL } from './foam';
import { OCEAN_REACH, waveReach } from './ocean-grid';

const float = (value: number): string => {
  const text = value.toPrecision(9);
  return /[.e]/.test(text) ? text : `${text}.0`;
};

const N = WAVES.length;
/** Fração do alcance de uma onda em que ela começa a sumir. */
const FADE_START = 0.75;

/**
 * As ondas de `src/sea/waves.ts` em GLSL, com as mesmas constantes. `p` é o ponto de repouso,
 * em metros, relativo à origem das fases; `distance`, a distância do navio em foco, que apaga
 * as ondas curtas onde a malha é grossa demais para elas.
 */
export const WAVES_GLSL = /* glsl */ `
uniform float waveAmplitudes[${N}];
uniform float wavePhases[${N}];

// xy: direção de propagação, z: número de onda, w: alcance.
const vec4 OCEAN_WAVES[${N}] = vec4[${N}](
${WAVES.map((w) => {
  const reach = Math.min(waveReach(w.length), 100 * OCEAN_REACH);
  return `  vec4(${float(w.dirX)}, ${float(w.dirZ)}, ${float(w.k)}, ${float(reach)})`;
}).join(',\n')}
);

// Avanço da fase de cada onda (cosseno e seno) até o instante de cada trecho do rastro de espuma.
const vec2 OCEAN_PAST[${N * FOAM_TRAIL.length}] = vec2[${N * FOAM_TRAIL.length}](
${FOAM_TRAIL.map(({ age }) => WAVES.map((w) => `  vec2(${float(Math.cos(w.omega * age))}, ${float(Math.sin(w.omega * age))})`).join(',\n')).join(',\n')}
);

/**
 * Deslocamento da água. Devolve também a normal e a compressão (jacobiano) da água agora e
 * nos instantes do rastro de espuma.
 */
vec3 oceanWave(vec2 p, float distance, out vec3 waveNormal, out vec3 compression) {
  vec3 offset = vec3(0.0);
  float xx = 1.0, xz = 0.0, zz = 1.0, yx = 0.0, yz = 0.0;
  vec3 past[${FOAM_TRAIL.length}] = vec3[${FOAM_TRAIL.length}](${FOAM_TRAIL.map(() => 'vec3(1.0, 0.0, 1.0)').join(', ')}); // xx, xz, zz
  for (int i = 0; i < ${N}; i++) {
    vec4 w = OCEAN_WAVES[i];
    float amplitude = waveAmplitudes[i] * (1.0 - smoothstep(w.w * ${float(FADE_START)}, w.w, distance));
    float f = w.z * dot(w.xy, p) + wavePhases[i];
    float c = amplitude * cos(f);
    float s = amplitude * sin(f);
    offset += vec3(-w.x * s, c, -w.y * s);
    xx -= w.z * w.x * w.x * c;
    xz -= w.z * w.x * w.y * c;
    zz -= w.z * w.y * w.y * c;
    yx -= w.z * w.x * s;
    yz -= w.z * w.y * s;
    vec3 stretch = w.z * vec3(w.x * w.x, w.x * w.y, w.y * w.y);
    for (int j = 0; j < ${FOAM_TRAIL.length}; j++) {
      vec2 turn = OCEAN_PAST[j * ${N} + i];
      past[j] -= stretch * (c * turn.x - s * turn.y);
    }
  }
  vec3 n = vec3(xz * yz - yx * zz, xx * zz - xz * xz, yx * xz - xx * yz);
  waveNormal = normalize(n);
  compression = vec3(n.y, ${FOAM_TRAIL.map((_, j) => `past[${j}].x * past[${j}].z - past[${j}].y * past[${j}].y`).join(', ')});
  return offset;
}
`;
