import { Color, SRGBColorSpace } from 'three';
import type { LinearRGB } from '../atmosphere/atmosphere';
import { regionWeights, type RegionBlend } from '../climate/regions';
import { clamp, lerp } from '../core/math';
import { SEA_STATES, type SeaMix } from '../sea/waves';
import { PALETTE, SEA_RAMPS } from '../textures/palette';
import type { Material, RGB } from '../textures/pixel-art';
import { REGION_IDS, type RegionId } from '../world/map';

/** A água rasa de uma região: aparência nova se ajusta aqui. */
export interface RegionWater {
  /** `light` na beira, sobre a areia, `base` no baixio e `shadow` onde ele acaba. */
  readonly ramp: Material;
  /** Profundidade em que a água fica opaca, em metros, com mar de Litoral. */
  readonly opaqueDepth: number;
  /** Força da espuma da praia: 1 é a das Palmeiras. */
  readonly foam: number;
}

export const REGION_WATER: Readonly<Record<RegionId, RegionWater>> = {
  middle: { ramp: PALETTE.shoalMiddle, opaqueDepth: 8, foam: 1 },
  palms: { ramp: PALETTE.shoalPalms, opaqueDepth: 8, foam: 1 },
  // Areia preta: o fundo não devolve a luz, e a água fica escura até a beira.
  embers: { ramp: PALETTE.shoalEmbers, opaqueDepth: 5, foam: 0.9 },
  crags: { ramp: PALETTE.shoalCrags, opaqueDepth: 5, foam: 1.25 },
};

/** A cor da água de uma região passa à da outra em 300 m. */
export const WATER_BLEND: RegionBlend = { half: 150, middle: [750, 1050] };

/** Até onde vai a cor da beira e onde a água tem a do baixio, a do fim dele e a do mar aberto, em metros. */
export const SHALLOW_STOPS = [1.5, 4.5, 8, 12] as const;

/** Lugar de uma profundidade na rampa: 0 é a beira, 1 o baixio, 2 o fim dele e 3 o mar aberto. */
export const shallowRamp = (depth: number): number => SHALLOW_STOPS.slice(1).reduce((sum, stop, i) => sum + clamp((depth - SHALLOW_STOPS[i]) / (stop - SHALLOW_STOPS[i]), 0, 1), 0);

export const linear = ([r, g, b]: RGB): Color => new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);

/** Quanto do baixio da região há na água vista de dentro: o resto é a cor do mar aberto dali. */
const SHOAL_SHARE = 0.35;
const SEA_BASES = SEA_STATES.map(({ id }) => ({ id, color: linear(SEA_RAMPS[id].base).toArray() }));
const SHOAL_BASES = REGION_IDS.map((id) => ({ id, color: linear(REGION_WATER[id].ramp.shadow).toArray() }));

/** Cor da água num ponto do mundo, vista de dentro dela e sem luz. */
export function waterColorAt(mix: SeaMix, x: number, z: number): LinearRGB {
  const regions = regionWeights(x, z, WATER_BLEND);
  const channel = (i: number): number => {
    const open = SEA_BASES.reduce((sum, { id, color }) => sum + mix[id] * color[i], 0);
    const shoal = SHOAL_BASES.reduce((sum, { id, color }) => sum + regions[id] * color[i], 0);
    // A água agitada pela Tempestade perde a cor da região.
    return lerp(open, shoal, SHOAL_SHARE * (1 - mix.storm));
  };
  return [channel(0), channel(1), channel(2)];
}

const float = (value: number): string => (Number.isInteger(value) ? `${value}.0` : value.toPrecision(7));
const columns = (tone: keyof Material): string => REGION_IDS.map((id) => linear(REGION_WATER[id].ramp[tone]).toArray().map(float).join(', ')).join(', ');
const [a, b, c, d] = SHALLOW_STOPS;

/** A rampa e o peso das regiões (as contas de `shallowRamp` e `regionWeights`), com uma cor por região em cada matriz. */
export const SHALLOWS_GLSL = /* glsl */ `
const mat4x3 SHALLOW_SHADOWS = mat4x3(${columns('shadow')});
const mat4x3 SHALLOW_BASES = mat4x3(${columns('base')});
const mat4x3 SHALLOW_LIGHTS = mat4x3(${columns('light')});
const vec4 SHALLOW_FOAM = vec4(${REGION_IDS.map((id) => float(REGION_WATER[id].foam)).join(', ')});

float shallowRamp(float depth) {
  vec3 reached = clamp((depth - vec3(${[a, b, c].map(float).join(', ')})) / vec3(${[b - a, c - b, d - c].map(float).join(', ')}), 0.0, 1.0);
  return reached.x + reached.y + reached.z;
}

/** Peso do Mar do Meio, das Palmeiras, das Brasas e dos Rochedos num ponto do mundo. */
vec4 waterRegions(vec2 world) {
  float middle = 1.0 - smoothstep(${float(WATER_BLEND.middle[0])}, ${float(WATER_BLEND.middle[1])}, length(world));
  float east = -world.y * ${float(Math.sqrt(3) / 2)} - world.x * 0.5;
  float west = east + world.x;
  vec3 sectors = smoothstep(-${float(WATER_BLEND.half)}, ${float(WATER_BLEND.half)}, vec3(min(-west, -world.x), min(-east, world.x), min(east, west)));
  return vec4(middle, sectors * (1.0 - middle) / (sectors.x + sectors.y + sectors.z));
}
`;
