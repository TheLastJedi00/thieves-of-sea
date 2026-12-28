import { WAVES } from '../sea/waves';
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

/** Deslocamento da água; devolve também a normal e a compressão da crista (jacobiano). */
vec3 oceanWave(vec2 p, float distance, out vec3 waveNormal, out float compression) {
  vec3 offset = vec3(0.0);
  float xx = 1.0, xz = 0.0, zz = 1.0, yx = 0.0, yz = 0.0;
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
  }
  vec3 n = vec3(xz * yz - yx * zz, xx * zz - xz * xz, yx * xz - xx * yz);
  waveNormal = normalize(n);
  compression = n.y;
  return offset;
}
`;
