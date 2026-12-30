import { clamp, invLerp, lerp, smoothstep } from '../core/math';

/**
 * Espuma da praia: uma linha viva na beira e vagas que correm para ela. Só depende da profundidade e do
 * relógio: a praia de todo cliente é a mesma.
 */

/** Uma vaga leva este tempo do fundo à beira, em segundos. */
export const SURF_PERIOD = 7;
/** Vagas ao mesmo tempo, a intervalos iguais. */
const LINES = 2;
/** Profundidade em que a vaga nasce e em que se desfaz, em metros. */
const RUN = [2, 0.3] as const;
/** Quanto o rastro dela ocupa atrás da frente, em metros de profundidade. */
const TRAIL = 0.4;
/** Força da vaga: a beira viva vale 1. */
const LINE_FOAM = 0.62;
/** Profundidade até onde a beira fica viva, em metros, e quanto dela recua entre uma vaga e outra. */
const EDGE = 0.35;
const EBB = 0.45;
/** Acima da água, a espuma da beira some neste tanto, em metros. */
const DRY = 0.3;
/** Atraso máximo de um trecho da costa para outro, em partes do período: a vaga não fecha um anel perfeito. */
const LAG = 0.16;

/** Parte do período em que está o relógio do mar, de 0 a 1. */
export const surfPhase = (t: number): number => (t % SURF_PERIOD) / SURF_PERIOD;

/** Quanto a beira avança, de -1 a 1: mais alta quando uma vaga chega. */
export const surfSurge = (phase: number): number => Math.cos(2 * Math.PI * LINES * phase);

/** Espuma onde há `depth` metros de água, de 0 a 1. Em terra, `depth` é negativo. `edgeDepth` é a da beira viva, quando há medida melhor que a da janela. */
export function surfFoam(depth: number, phase: number, edgeDepth = depth): number {
  const edge = EDGE * (1 - EBB * (0.5 - 0.5 * surfSurge(phase)));
  let foam = (1 - clamp(edgeDepth / edge, 0, 1)) * invLerp(-DRY, 0, edgeDepth);
  for (let n = 0; n < LINES; n++) {
    const run = (phase + n / LINES) % 1;
    const behind = (depth - lerp(RUN[0], RUN[1], run)) / TRAIL;
    if (behind < 0 || behind >= 1) continue;
    foam = Math.max(foam, LINE_FOAM * (1 - behind) * smoothstep(0, 0.3, run) * (1 - smoothstep(0.85, 1, run)));
  }
  return foam;
}

/**
 * Espuma de um paredão: a onda quebra na rocha, sobre a sapata, e não por falta de fundo. Vai da parede até
 * `CLIFF_REACH` metros, mais ou menos `CLIFF_SWAY`: avança com a vaga e com a crista, e recua entre elas.
 */
export const CLIFF_REACH = 5;
export const CLIFF_SWAY = 1;
/** Espuma na rocha e na ponta da faixa. */
const CLIFF_FOAM = [0.95, 0.4] as const;
/** Água em repouso, em metros, em que a sapata acaba. */
const CLIFF_DEPTH = [1.6, 3] as const;
/** Para dentro da costa, em metros, e a altura da terra ali que faz dela um paredão. */
const CLIFF_INLAND = 12;
const CLIFF_HEIGHT = [3.5, 5.5] as const;

/** Espuma a `away` metros da parede, com `depth` metros de água em repouso e a superfície `height` metros acima dela, de 0 a 1. */
export function cliffFoam(away: number, depth: number, height: number, phase: number): number {
  const reach = CLIFF_REACH + CLIFF_SWAY * clamp(0.5 * surfSurge(phase) + height, -1, 1);
  const along = clamp(away / reach, 0, 1);
  return along < 1 ? lerp(...CLIFF_FOAM, along) * (1 - smoothstep(...CLIFF_DEPTH, depth)) : 0;
}

const float = (value: number): string => (Number.isInteger(value) ? `${value}.0` : value.toPrecision(7));

/** As contas de `surfSurge`, `surfFoam` e `cliffFoam`, para depois de `SHORE_GLSL`. `world` é o lugar no mundo, que atrasa a vaga de um trecho para outro. */
export const SURF_GLSL = /* glsl */ `
uniform float surfPhase;

float surfPhaseAt(vec2 world) {
  return surfPhase + ${float(LAG)} * sin(dot(world, vec2(0.043, 0.031)) + 1.7 * sin(dot(world, vec2(-0.017, 0.026))));
}

float surfSurge(vec2 world) {
  return cos(${float(2 * Math.PI * LINES)} * surfPhaseAt(world));
}

float surfFoam(float depth, float edgeDepth, vec2 world) {
  float phase = surfPhaseAt(world);
  float edge = ${float(EDGE)} * (1.0 - ${float(EBB)} * (0.5 - 0.5 * surfSurge(world)));
  float foam = (1.0 - clamp(edgeDepth / edge, 0.0, 1.0)) * clamp(1.0 + edgeDepth / ${float(DRY)}, 0.0, 1.0);
  for (int n = 0; n < ${LINES}; n++) {
    float run = fract(phase + float(n) / ${float(LINES)});
    float behind = (depth - mix(${float(RUN[0])}, ${float(RUN[1])}, run)) / ${float(TRAIL)};
    float line = step(0.0, behind) * max(1.0 - behind, 0.0);
    foam = max(foam, ${float(LINE_FOAM)} * line * smoothstep(0.0, 0.3, run) * (1.0 - smoothstep(0.85, 1.0, run)));
  }
  return foam;
}

float cliffFoam(float away, float depth, float height, vec2 world) {
  float reach = ${float(CLIFF_REACH)} + ${float(CLIFF_SWAY)} * clamp(0.5 * surfSurge(world) + height, -1.0, 1.0);
  float along = max(away, 0.0) / reach;
  return step(along, 1.0) * mix(${float(CLIFF_FOAM[0])}, ${float(CLIFF_FOAM[1])}, along) * (1.0 - smoothstep(${float(CLIFF_DEPTH[0])}, ${float(CLIFF_DEPTH[1])}, depth));
}

/** Se a costa mais próxima é um paredão, de 0 a 1: a terra já está alta logo atrás dela. */
float cliffBeside(vec2 p, float away) {
  const vec2 AROUND = vec2(4.0, 0.0);
  vec2 seaward = vec2(shoreDistance(p + AROUND.xy) - shoreDistance(p - AROUND.xy), shoreDistance(p + AROUND.yx) - shoreDistance(p - AROUND.yx));
  float slope = length(seaward);
  if (slope < 1e-3) return 0.0;
  return smoothstep(${float(CLIFF_HEIGHT[0])}, ${float(CLIFF_HEIGHT[1])}, -shoreBed(p - seaward / slope * (max(away, 0.0) + ${float(CLIFF_INLAND)})));
}
`;

/** Dali para o fundo, em metros, não há espuma da praia. */
export const SURF_DEPTH = RUN[0] + TRAIL;
/** O mesmo para a espuma dos paredões. */
export const CLIFF_SHELF = CLIFF_DEPTH[1];
