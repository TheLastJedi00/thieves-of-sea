import { Vector4 } from 'three';

/** Trecho de água dentro de uma gruta: uma faixa reta da boca para dentro, no mundo. */
export interface CaveWater {
  /** Meio da boca, na beira de fora. */
  readonly x: number;
  readonly z: number;
  /** Rumo de quem entra, em radianos de bússola. */
  readonly heading: number;
  readonly length: number;
  /** Meia largura da faixa: passa da rocha, atrás da qual não se vê água. */
  readonly half: number;
  /** Tamanho da boca: quanto maior, mais longe a luz chega. */
  readonly size: number;
  /** Se há outra boca no fim. */
  readonly through: boolean;
}

/** Quantas grutas marinhas escurecem a água ao mesmo tempo. */
export const MAX_CAVES = 2;

/** Quanto céu entra por uma boca, a `away` metros dela. A rocha (`grotto-mesh.ts`) e a água leem a mesma conta. */
export const mouthLight = (size: number, away: number): number => size ** 2 / (size ** 2 + 0.8 * Math.max(0, away) ** 2);

/** Divididos por todos os materiais da água, como os da atmosfera. */
export const CAVE_UNIFORMS = {
  /** Boca (x, z) e direção para dentro. */
  caveMouths: { value: Array.from({ length: MAX_CAVES }, () => new Vector4()) },
  /** Comprimento, meia largura, tamanho da boca e 1 se há saída do outro lado. */
  caveSpans: { value: Array.from({ length: MAX_CAVES }, () => new Vector4()) },
};

export function setCaves(caves: readonly CaveWater[]): void {
  for (let i = 0; i < MAX_CAVES; i++) {
    const cave = caves[i];
    if (cave) CAVE_UNIFORMS.caveMouths.value[i].set(cave.x, cave.z, Math.sin(cave.heading), -Math.cos(cave.heading));
    CAVE_UNIFORMS.caveSpans.value[i].set(cave?.length ?? 0, cave?.half ?? 0, cave?.size ?? 1, cave?.through ? 1 : 0);
  }
}

/** Claridade da água num ponto do mundo: 1 a céu aberto. */
export const CAVE_SHADE_GLSL = `
uniform vec4 caveMouths[${MAX_CAVES}];
uniform vec4 caveSpans[${MAX_CAVES}];
float caveLight(vec2 at) {
  float light = 1.0;
  for (int i = 0; i < ${MAX_CAVES}; i++) {
    vec4 span = caveSpans[i];
    vec2 away = at - caveMouths[i].xy;
    vec2 inward = caveMouths[i].zw;
    float along = dot(away, inward);
    if (along <= 0.0 || along >= span.x || abs(dot(away, vec2(-inward.y, inward.x))) > span.y) continue;
    float size = span.z * span.z;
    float left = span.x - along;
    light = min(light, size / (size + 0.8 * along * along) + span.w * size / (size + 0.8 * left * left));
  }
  return max(light, 0.05);
}
`;
