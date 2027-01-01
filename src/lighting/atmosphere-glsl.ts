import { Color, DataTexture, RedFormat, Vector3, Vector4 } from 'three';
import { FLASH_COLOR } from '../atmosphere/storm-sky';
import { MAX_WALLS } from '../atmosphere/storm-wall';
import { STORM_RADIUS } from '../climate/storms';

/** Até as nuvens chegarem, nada tapa o sol. */
const clear = new DataTexture(new Uint8Array(1), 1, 1, RedFormat);
clear.needsUpdate = true;

/**
 * Valores da atmosfera para os shaders: um objeto só, dividido por todos os materiais da cena e
 * pelo céu, e atualizado por `Lighting`.
 */
export const ATMOSPHERE_UNIFORMS = {
  atmosphereZenith: { value: new Color() },
  atmosphereHorizon: { value: new Color() },
  /** Brilho em volta do astro, já com a força. */
  atmosphereGlow: { value: new Color() },
  /** Do mundo para o astro. */
  atmosphereSun: { value: new Vector3(0, 1, 0) },
  /** Cor da luz direta, já com a intensidade. */
  atmosphereSunLight: { value: new Color() },
  /** Quanto do astro está visível: apaga os brilhos com o céu encoberto. */
  atmosphereSunClear: { value: 1 },
  /** Luz média da cena, para o que não tem normal (cabos e jatos). */
  atmosphereFlatLight: { value: new Color(1, 1, 1) },
  /** Densidade, altura, início e fim da névoa (ver `fogAt`, em `src/atmosphere`). */
  atmosphereFog: { value: new Vector4(0, 1, 1e4, 1e5) },
  /** Altura da câmera no mundo. */
  atmosphereEye: { value: 0 },
  /** 0 nos renders auxiliares da água, que recebem a névoa só no quadro final. */
  atmosphereAmount: { value: 1 },
  /** Tempestades à vista: centro a partir do olho, em raios, densidade e luz do clarão. */
  atmosphereStorms: { value: Array.from({ length: MAX_WALLS }, () => new Vector4()) },
  atmosphereStormCount: { value: 0 },
  /** Alto das nuvens acima do olho, em raios. */
  atmosphereStormTop: { value: 0 },
  /** Cor das nuvens junto à água e no alto. */
  atmosphereStormLow: { value: new Color() },
  atmosphereStormHigh: { value: new Color() },
  /** Sombra das nuvens ao nível do mar (ver `cloud-shade.ts`): canto e lado do mapa, em metros, e força. */
  atmosphereShades: { value: clear },
  atmosphereShadeFrame: { value: new Vector4(0, 0, 1, 0) },
  /** 1: a beira da sombra tem um degrau no meio. */
  atmosphereShadeStepped: { value: 0 },
  /** Nuvens no reflexo da água, por rumo e altura, com a cor média delas e a força. */
  atmosphereMirrors: { value: clear },
  atmosphereMirrorTint: { value: new Color() },
  atmosphereMirrorShare: { value: 0 },
};

/** Trecho do olhar dentro de uma tempestade e nuvem atravessada nele: a mesma conta de `storm-wall.ts`, conferida por teste. */
export const STORM_DEPTH_GLSL = /* glsl */ `
vec2 stormChord(vec4 storm, vec3 dir, float reach, float top) {
  float flatness = max(dir.x * dir.x + dir.z * dir.z, 0.0001);
  float toward = storm.x * dir.x + storm.y * dir.z;
  float outside = storm.x * storm.x + storm.y * storm.y - 1.0;
  float halfway = sqrt(max(toward * toward - flatness * outside, 0.0)) / flatness;
  float last = min(reach, top / max(dir.y, 0.0001));
  return vec2(clamp(toward / flatness - halfway, 0.0, last), clamp(toward / flatness + halfway, 0.0, last));
}

float stormDepth(vec4 storm, vec3 dir, float from, float to) {
  float flatness = max(dir.x * dir.x + dir.z * dir.z, 0.0001);
  float toward = storm.x * dir.x + storm.y * dir.z;
  float outside = storm.x * storm.x + storm.y * storm.y - 1.0;
  return max((to - from) * (toward * (to + from) - outside - (flatness * (to * to + to * from + from * from)) / 3.0), 0.0);
}
`;

/** Cor do céu e da névoa. A mesma função nos dois faz o mar sumir no horizonte sem linha. */
export const ATMOSPHERE_GLSL = /* glsl */ `
uniform vec3 atmosphereZenith;
uniform vec3 atmosphereHorizon;
uniform vec3 atmosphereGlow;
uniform vec3 atmosphereSun;
uniform vec3 atmosphereSunLight;
uniform float atmosphereSunClear;
uniform vec3 atmosphereFlatLight;
uniform vec4 atmosphereFog;
uniform float atmosphereEye;
uniform float atmosphereAmount;
uniform vec4 atmosphereStorms[${MAX_WALLS}];
uniform int atmosphereStormCount;
uniform float atmosphereStormTop;
uniform vec3 atmosphereStormLow;
uniform vec3 atmosphereStormHigh;
uniform sampler2D atmosphereShades;
uniform vec4 atmosphereShadeFrame;
uniform float atmosphereShadeStepped;
uniform sampler2D atmosphereMirrors;
uniform vec3 atmosphereMirrorTint;
uniform float atmosphereMirrorShare;
/** Quanto da luz do astro chega a este ponto, com as nuvens de bom tempo. */
float atmosphereSunShare = 1.0;

/** A mesma parte, num ponto do mundo. A beira da sombra é em blocos de 4 m. */
float atmosphereShadeAt(vec3 point) {
  if (atmosphereShadeFrame.w <= 0.0) return 1.0;
  vec2 ground = (floor((point.xz - atmosphereSun.xz * max(point.y, 0.0) / max(atmosphereSun.y, 0.25)) / 4.0) + 0.5) * 4.0;
  vec2 at = (ground - atmosphereShadeFrame.xy) / atmosphereShadeFrame.z;
  // Fora do mapa a sombra some com a névoa.
  float here = texture2D(atmosphereShades, at).r * step(abs(at.x - 0.5), 0.49) * step(abs(at.y - 0.5), 0.49);
  float shade = mix(step(0.5, here), 0.5 * (step(0.42, here) + step(0.58, here)), atmosphereShadeStepped);
  return 1.0 - atmosphereShadeFrame.w * shade;
}
${STORM_DEPTH_GLSL}
/** Céu dessas cores na direção \`dir\` (unitária), sem disco nem estrelas. Abaixo do horizonte, segue a cor dele. */
vec3 skyOf(vec3 horizon, vec3 zenith, vec3 glow, vec3 dir) {
  vec3 color = mix(horizon, zenith, 1.0 - exp(-4.0 * max(dir.y, 0.0)));
  float facing = max(dot(dir, atmosphereSun), 0.0);
  return color + glow * (0.35 * pow(facing, 6.0) + 0.65 * pow(facing, 40.0));
}

vec3 atmosphereSky(vec3 dir) {
  return skyOf(atmosphereHorizon, atmosphereZenith, atmosphereGlow, dir);
}

/** Quanto a névoa encobre um ponto a \`ray\` da câmera; a mesma conta de \`fogAt\`. */
float atmosphereVeil(vec3 ray) {
  float distance = length(ray);
  float low = max(atmosphereEye, 0.0) / atmosphereFog.y;
  float high = max(atmosphereEye + ray.y, 0.0) / atmosphereFog.y;
  float thinning = abs(high - low) < 1e-3 ? exp(-low) : (exp(-low) - exp(-high)) / (high - low);
  float reach = atmosphereFog.x * distance;
  float veil = exp(-reach * reach * thinning) * (1.0 - smoothstep(atmosphereFog.z, atmosphereFog.w, distance));
  return atmosphereAmount * (1.0 - veil);
}

const vec3 FLASH_COLOR = vec3(${FLASH_COLOR.join(', ')});

/** Põe uma tempestade diante de \`color\`; \`air\` é o céu nessa direção, e a névoa do caminho encobre a nuvem. */
vec3 atmosphereCloud(vec3 color, vec3 air, vec3 cloud, vec3 dir, vec2 chord, float depth) {
  return mix(color, mix(cloud, air, atmosphereVeil(dir * chord.x * ${STORM_RADIUS}.0)), atmosphereAmount * (1.0 - exp(-depth)));
}

/** As tempestades entre o olho e um ponto a \`distance\` metros. Sem nenhuma à vista, só um desvio por uniform. */
vec3 atmosphereStormed(vec3 color, vec3 air, vec3 dir, float distance) {
  for (int i = 0; i < ${MAX_WALLS}; i++) {
    if (i >= atmosphereStormCount) break;
    vec4 storm = atmosphereStorms[i];
    vec2 chord = stormChord(storm, dir, distance / ${STORM_RADIUS}.0, atmosphereStormTop);
    if (chord.y <= chord.x) continue;
    vec3 cloud = mix(atmosphereStormLow, atmosphereStormHigh, 1.0 - exp(-4.0 * max(dir.y, 0.0))) + storm.w * FLASH_COLOR;
    color = atmosphereCloud(color, air, cloud, dir, chord, storm.z * stormDepth(storm, dir, chord.x, chord.y));
  }
  return color;
}

/** Céu refletido na água, com as tempestades numa conta mais barata: ele pesa pouco na cor dela. */
vec3 atmosphereMirrored(vec3 dir) {
  vec3 color = atmosphereSky(dir);
  if (atmosphereMirrorShare > 0.0) {
    float cloud = texture2D(atmosphereMirrors, vec2(atan(dir.x, -dir.z) * 0.1591549 + 0.5, asin(clamp(dir.y, 0.0, 1.0)) * 0.6366198)).r;
    color = mix(color, atmosphereMirrorTint * (atmosphereHorizon + atmosphereSunLight * 0.12 * atmosphereSunClear), atmosphereMirrorShare * cloud);
  }
  for (int i = 0; i < ${MAX_WALLS}; i++) {
    if (i >= atmosphereStormCount) break;
    vec4 storm = atmosphereStorms[i];
    vec2 chord = stormChord(storm, dir, 1e3, atmosphereStormTop);
    float seen = clamp(1.0 - chord.x * ${STORM_RADIUS}.0 / atmosphereFog.z, 0.0, 1.0);
    color = mix(color, atmosphereStormLow, seen * min(storm.z * stormDepth(storm, dir, chord.x, chord.y), 1.0));
  }
  return color;
}

vec3 atmosphereFogged(vec3 color, vec3 ray) {
  float distance = length(ray);
  vec3 dir = ray / distance;
  vec3 air = atmosphereSky(dir);
  return atmosphereStormed(mix(color, air, atmosphereVeil(ray)), air, dir, distance);
}
`;
