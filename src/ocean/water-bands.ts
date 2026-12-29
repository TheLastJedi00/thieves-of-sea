import { invLerp, smoothstep } from '../core/math';

/**
 * Densidade da textura por distância do casco mais próximo ou do foco, em texels por metro. Cada faixa
 * tem a metade da anterior: o texel dobra, e a repetição da textura também.
 */
export const WATER_BANDS = [
  { until: 12, density: 64 },
  { until: 30, density: 32 },
  { until: 70, density: 16 },
  { until: 150, density: 8 },
] as const;

/** Depois da última faixa: malha azul só com o normal map, em escala larga. */
export const FAR_BAND = WATER_BANDS.length;
export const FAR_DENSITY = 4;

/** Fração do limite de uma faixa em que ela começa a dar lugar à seguinte. */
const BLEND_START = 0.72;

/** Faixa na distância dada e, perto do limite, quanto da seguinte já aparece (0 a 1). */
export function waterBand(distance: number): { band: number; share: number } {
  const band = WATER_BANDS.findIndex(({ until }) => distance < until);
  if (band < 0) return { band: FAR_BAND, share: 0 };
  return { band, share: invLerp(BLEND_START, 1, distance / WATER_BANDS[band].until) };
}

/** Quanto do detalhe (espuma, reflexo, tom das ondas) sobra: some ao longo da última faixa. */
export const waterDetail = (distance: number): number => 1 - smoothstep(WATER_BANDS[FAR_BAND - 2].until, WATER_BANDS[FAR_BAND - 1].until, distance);

const float = (value: number): string => (Number.isInteger(value) ? `${value}.0` : String(value));

/** `waterBand` e `waterDetail` em GLSL. Precisa de `hullDistance` (`hull-cutouts.ts`). */
export const WATER_BANDS_GLSL = /* glsl */ `
uniform vec2 waveFocus;
const float WATER_BAND_LIMITS[${FAR_BAND}] = float[${FAR_BAND}](${WATER_BANDS.map((b) => float(b.until)).join(', ')});

/** Distância de quem está perto da água: o casco mais próximo ou o foco, a partir do centro da malha. */
float detailDistance(vec2 point) {
  return min(hullDistance(point), length(point - waveFocus));
}

/**
 * Faixa de resolução em \`meters\` e quanto da seguinte já aparece. A distância é a do texel
 * da faixa mais grossa, então um texel grande nunca é cortado. As marolas das duas faixas se
 * misturam antes de a cor virar degraus: a troca não borra os pixels nem mostra uma linha.
 * \`toPoint\` leva a posição da textura à do centro da malha.
 */
int waterBand(vec2 meters, vec2 toPoint, out float share) {
  float density = ${float(WATER_BANDS[0].density)};
  share = 0.0;
  for (int band = 0; band < ${FAR_BAND}; band++) {
    density *= 0.5;
    float reach = detailDistance((floor(meters * density) + 0.5) / density + toPoint) / WATER_BAND_LIMITS[band];
    if (reach >= 1.0) continue;
    share = max(0.0, (reach - ${float(BLEND_START)}) / ${float(1 - BLEND_START)});
    return band;
  }
  return ${FAR_BAND};
}

float waterDetail(float distance) {
  return 1.0 - smoothstep(WATER_BAND_LIMITS[${FAR_BAND - 2}], WATER_BAND_LIMITS[${FAR_BAND - 1}], distance);
}
`;
