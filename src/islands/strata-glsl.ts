import { Color } from 'three';
import { DIP, PERIOD, STACK, STRATA_COUNT, TOPS, type StratumTone } from '../world/strata';
import { REGION_LOOKS } from './soil-looks';

/** Cor média de cada tom de camada. A fria é a do solo de rocha íngreme, que as outras tingem. */
const TONES: Readonly<Record<StratumTone, string>> = { cold: '#747b7d', neutral: '#868780', brown: '#8d8271' };
/** Pequena diferença de luz entre camadas do mesmo tom. */
const LIGHTS = [1, 1.06, 0.95, 1.1, 1, 1.14, 0.93, 1, 1.05, 1.12, 0.97, 1];
const MOSS = '#55683a';
const LICHEN = '#b08238';
const KELP = '#3a3d22';
/** Camadas que saem tanto assim têm beira iluminada em cima e sombra embaixo. */
const HARD = 0.8;

const vec = (color: string): string => {
  const { r, g, b } = new Color(color);
  return `vec3(${[r, g, b].map((v) => v.toFixed(4)).join(', ')})`;
};
/** Tinta sobre a cor da rocha. */
const ratio = (tone: StratumTone, k: number): string => {
  const [own, rock] = [new Color(TONES[tone]).multiplyScalar(LIGHTS[k]), new Color(REGION_LOOKS.crags.soils.cliff!.color)];
  return `vec3(${[own.r / rock.r, own.g / rock.g, own.b / rock.b].map((v) => v.toFixed(3)).join(', ')})`;
};
const list = (type: string, values: readonly string[]): string => `${type}[${STRATA_COUNT}](${values.join(', ')})`;

/**
 * As camadas de `strataAt` pintadas na rocha, com a mesma tabela: tom, beira das bancadas, musgo, líquen e a faixa
 * molhada pelo mar. Tudo sai do ponto no mundo, e por isso continua de uma peça a outra e delas ao terreno.
 */
export const STRATA_GLSL = /* glsl */ `
const float STRATA_TOPS[${STRATA_COUNT}] = ${list('float', TOPS.map((top) => top.toFixed(2)))};
const float STRATA_JUTS[${STRATA_COUNT}] = ${list('float', STACK.map(([, , jut]) => jut.toFixed(2)))};
const vec3 STRATA_TINTS[${STRATA_COUNT}] = ${list('vec3', STACK.map(([, tone], k) => ratio(tone, k)))};

float strataHash(ivec2 cell) {
  uvec2 q = uvec2(cell) * uvec2(1597334677u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334677u;
  n ^= n >> 15u;
  return float((n * 2246822519u) >> 8u) / 16777216.0;
}
float strataNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = p - cell;
  f *= f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(cell);
  return mix(mix(strataHash(c), strataHash(c + ivec2(1, 0)), f.x), mix(strataHash(c + ivec2(0, 1)), strataHash(c + ivec2(1, 1)), f.x), f.y);
}

/** Quanto resta de um detalhe de \`size\` metros, com pixels de \`pixel\` metros. */
float strataKeep(float size, float pixel) {
  return 1.0 - smoothstep(0.4 * size, 1.6 * size, pixel);
}

/** \`color\` já com a textura; \`base\`, a cor média; \`normal\` e \`point\`, no mundo; \`pixel\`, metros por pixel da tela. */
vec3 strataColor(vec3 color, vec3 base, highp vec3 point, vec3 normal, float pixel) {
  float grain = exp2(max(0.0, ceil(log2(pixel * 64.0)))) / 64.0;
  vec2 face = floor(vec2(abs(normal.x) > abs(normal.z) ? point.z : point.x, point.y) / grain) * grain;
  // A própria textura deixa a divisa das camadas lascada.
  float chip = (dot(color, vec3(0.333)) / max(dot(base, vec3(0.333)), 0.01) - 1.0) * 0.22 * strataKeep(0.3, pixel);
  float s = mod(point.y + ${DIP.toFixed(6)} * (point.x - point.z) + chip + 0.5 * (strataNoise(face / vec2(9.0, 40.0)) - 0.5), ${PERIOD.toFixed(2)});
  int k = 0;
  for (int i = 0; i < ${STRATA_COUNT - 1}; i++) if (s >= STRATA_TOPS[i]) k = i + 1;
  float above = s - (k == 0 ? 0.0 : STRATA_TOPS[k - 1]);
  float below = STRATA_TOPS[k] - s;
  int over = k == ${STRATA_COUNT - 1} ? 0 : k + 1;
  int under = k == 0 ? ${STRATA_COUNT - 1} : k - 1;
  bool hard = STRATA_JUTS[k] > ${HARD};
  vec3 rock = color * STRATA_TINTS[k];

  // Lâminas finas dentro de cada camada: a cada 0,3 a 1,4 m, outro tom.
  float leaf = floor(s / 0.7 + 0.8 * strataNoise(vec2(face.x / 7.0, s * 0.9)));
  rock *= 1.0 + 0.26 * (strataHash(ivec2(int(leaf), k)) - 0.5) * strataKeep(0.9, pixel);
  // Contrafortes e reentrâncias largos, que descem a parede inteira, e manchas em degraus.
  float gully = strataNoise(vec2(face.x / 6.5 + 0.35 * strataNoise(vec2(face.y / 9.0, face.x / 40.0)), 3.0 + face.y / 60.0));
  float patches = 0.55 * gully + 0.45 * strataNoise(face / vec2(9.0, 6.0) + 40.0);
  rock *= 0.92 + 0.42 * floor(clamp(patches * 1.7 - 0.35, 0.0, 0.999) * 5.0) / 4.0;
  // Fendas a prumo, desencontradas de uma camada a outra.
  float crack = strataNoise(vec2(face.x * 0.9 + 0.5 * strataNoise(face / 1.3), float(k) * 5.3 + face.y * 0.05));
  rock *= 1.0 - 0.5 * step(abs(crack - 0.5), 0.018) * strataKeep(0.12, pixel);
  // Escorridos debaixo das bancadas.
  float streak = strataNoise(vec2(face.x * 2.3, face.y * 0.12) + 90.0);
  rock *= 1.0 - 0.16 * step(0.7, streak) * strataKeep(0.5, pixel);

  // Junta entre camadas, beira clara das duras e garganta escura debaixo delas.
  rock *= 1.0 - 0.45 * step(above, 0.07) * strataKeep(0.09, pixel);
  if (hard) rock *= 1.0 + 0.32 * step(below, 0.2) * strataKeep(0.2, pixel);
  else if (STRATA_JUTS[over] > ${HARD}) rock *= 1.0 - (below < 0.35 ? 0.42 : below < 0.8 ? 0.24 : below < 1.4 ? 0.1 : 0.0) * strataKeep(1.0, pixel);

  // Musgo no alto das bancadas, mais nas faces viradas para o norte.
  float north = clamp(-normal.z, 0.0, 1.0);
  float moss = strataNoise(face / vec2(0.9, 0.35) + 7.0) * 0.7 + 0.3 * strataHash(ivec2(floor(face / grain)));
  float mossy = (!hard && STRATA_JUTS[under] > ${HARD} ? 1.0 - above / 1.1 : 0.0) + 0.9 * max(normal.y, 0.0) - 0.45 + 0.3 * north;
  if (mossy * strataKeep(0.8, pixel) > moss * 0.8) rock = mix(rock, ${vec(MOSS)} * (0.7 + 0.5 * rock / max(base, 0.01)), 0.75);
  // Líquen nas que pegam sol, acima do alcance do mar.
  float lichen = strataNoise(face / vec2(1.7, 1.1) + 130.0) + 0.5 * strataNoise(face / 0.22) + 0.22 * strataNoise(face / 21.0);
  if (point.y > 6.0 && lichen - 0.16 * max(normal.z, 0.0) * strataKeep(0.6, pixel) > 1.3 + 0.5 * (1.0 - strataKeep(0.6, pixel))) rock = mix(rock, ${vec(LICHEN)} * (0.6 + 0.6 * rock / max(base, 0.01)), 0.6);

  // Até onde o mar molha, com algas embaixo.
  float ragged = 0.7 * (strataNoise(face / vec2(1.3, 0.6)) - 0.5);
  if (point.y < 2.5 + ragged) rock *= vec3(0.5, 0.52, 0.56);
  if (point.y < 1.0 + ragged) rock = mix(rock, ${vec(KELP)} * (0.6 + 0.6 * rock / max(base, 0.01)), 0.6);
  return rock;
}
`;
