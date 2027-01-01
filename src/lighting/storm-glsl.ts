import { Vector4 } from 'three';
import { CLOUD_LIGHTS, CLOUD_PIXEL } from '../atmosphere/cloud-pixel';
import type { StormSky } from '../atmosphere/storm-sky';
import { MAX_WALLS, WALL_HEIGHT } from '../atmosphere/storm-wall';
import { STORM_RADIUS } from '../climate/storms';

/** O desenho das tempestades, dividido pelo céu e pelas nuvens de bom tempo, que ficam atrás delas. */
const WALL_TOP = WALL_HEIGHT / STORM_RADIUS;
/** Volta do relógio das nuvens, em segundos. Tudo o que elas fazem cabe nela um número inteiro de vezes. */
const CLOUD_LAP = 7200;
/** Quantas vezes por volta respira um tufo grande (um ciclo perto de 30 s), um pequeno (11 s) e um da nuvem rolo (16 s). */
export const BEATS = { large: 240, small: 655, roll: 450 };
/** Inclinação dos riscos da chuva, com o vento de lado. */
const RAIN_LEAN = 9;

export const STORM_SKY_UNIFORMS = {
  cloudClock: { value: 0 },
  stormFlashes: { value: Array.from({ length: MAX_WALLS }, () => new Vector4()) },
  stormLean: { value: new Array<number>(MAX_WALLS).fill(0) },
  stormDetail: { value: 0 },
};

export function updateStormSky({ walls, detail }: StormSky, t: number): void {
  const u = STORM_SKY_UNIFORMS;
  u.cloudClock.value = (t % CLOUD_LAP) / CLOUD_LAP;
  u.stormDetail.value = detail;
  walls.forEach(({ id, flash, heading, x, y }, i) => {
    u.stormFlashes.value[i].set(flash.across, flash.height * WALL_TOP, flash.strength, id % 97);
    // Quanto do vento dela cruza o olhar, da esquerda (-1) à direita (1).
    u.stormLean.value[i] = (RAIN_LEAN * (-y * Math.sin(heading) - x * Math.cos(heading))) / Math.max(Math.hypot(x, y), 1e-3);
  });
}

/** Precisa de `ATMOSPHERE_GLSL` antes. */
export const STORM_SKY_GLSL = /* glsl */ `
/** Relógio das nuvens, de 0 a 1 numa volta. */
uniform float cloudClock;
/** Clarão de cada tempestade: do meio às beiras e altura, em raios, e força; e a semente do desenho dela. */
uniform vec4 stormFlashes[${MAX_WALLS}];
uniform float stormLean[${MAX_WALLS}];
uniform float stormDetail;

float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

/**
 * Tufos redondos em volta de \`p\`: a altura do mais saliente, de 0 a 1, e para que lado ele se vira ali. Cada um
 * cresce, encolhe e balança no próprio ritmo, perto de \`beats\` vezes por volta do relógio, sempre um número
 * inteiro delas. A fileira se repete a cada \`around\` tufos, para poder rolar sem emenda.
 */
vec3 puffs(vec2 p, float seed, float beats, float around) {
  vec2 corner = floor(p - 0.5);
  float top = 0.0;
  vec3 sum = vec3(0.0, 0.0, 1e-4);
  for (int i = 0; i < 4; i++) {
    vec2 cell = corner + vec2(i & 1, i >> 1);
    float pick = hash(vec3(mod(cell.x, around), cell.y, seed));
    float beat = 6.2832 * (cloudClock * floor(beats * mix(0.75, 1.3, fract(pick * 31.0))) + pick);
    vec2 off = (p - cell - 0.5 - 0.5 * (vec2(pick, fract(pick * 57.0)) - 0.5) - 0.1 * vec2(sin(beat), cos(beat))) / (mix(0.55, 0.72, pick) * (1.0 + 0.14 * sin(beat + 2.0)));
    float bulge = 1.0 - dot(off, off);
    if (bulge <= 0.0) continue;
    top = max(top, bulge);
    sum += bulge * bulge * vec3(off, 1.0);
  }
  return vec3(top, sum.xy / sum.z);
}

/**
 * As tempestades sobre o céu, em pixels do tamanho dos do sol e presos a cada uma. A chuva é a de
 * \`atmosphereStormed\`, que o mar continua sem emenda; dela para cima, um maciço de tufos com beira
 * recortada, iluminado pelo astro em degraus, e o foco do clarão.
 */
vec3 stormSky(vec3 color, vec3 air, vec3 dir) {
  for (int i = 0; i < ${MAX_WALLS}; i++) {
    if (i >= atmosphereStormCount) break;
    vec4 storm = atmosphereStorms[i];
    float away = max(length(storm.xy), 0.001);
    vec2 toward = storm.xy / away;
    vec2 aside = vec2(-toward.y, toward.x);
    vec2 cell = (floor(vec2(atan(dot(aside, dir.xz), dot(toward, dir.xz)), asin(dir.y)) / ${CLOUD_PIXEL}) + 0.5) * ${CLOUD_PIXEL};
    cell.y = max(cell.y, 0.0);
    vec3 ray = vec3((toward * cos(cell.x) + aside * sin(cell.x)) * cos(cell.y), sin(cell.y)).xzy;
    // Lugar na frente da nuvem, em raios: para os lados e para cima.
    vec2 at = vec2(cell.x, tan(min(cell.y, 1.4))) * max(away - 0.4, 0.4);
    // As cúpulas passam do alto em que o mar e os navios veem a nuvem acabar.
    vec2 chord = stormChord(storm, ray, 1e3, atmosphereStormTop * (1.0 + stormDetail));
    if (chord.y <= chord.x) continue;
    float leave = atmosphereStormTop / max(ray.y, 0.0001);
    float depth = storm.z * stormDepth(storm, ray, min(chord.x, leave), min(chord.y, leave));
    vec3 cloud = mix(atmosphereStormLow, atmosphereStormHigh, 1.0 - exp(-4.0 * ray.y)) + storm.w * FLASH_COLOR;

    vec4 flash = stormFlashes[i];
    // Riscos da chuva sob a base, que deslizam, se inclinam com o vento e somem junto à água.
    float streak = hash(vec3(mod(floor(at.x * 26.0 + at.y * stormLean[i] + 3600.0 * cloudClock), 3600.0), flash.w, 2.0)) - 0.5;
    cloud *= 1.0 + 0.22 * streak * stormDetail * smoothstep(0.0, 0.08, at.y) * (1.0 - smoothstep(0.2, 0.32, at.y));
    vec2 off = (at - flash.xy) * vec2(2.6, 3.4);
    float glow = flash.z * smoothstep(0.0, 0.15, at.y) * exp(-dot(off, off));
    float spark = 0.4 * glow;

    // O maciço: base plana, corpo que sobe com cúpulas e, no alto, a bigorna. Fora dele, nenhum tufo a calcular.
    float crown = 0.74 + 0.05 * sin(at.x * 9.0 + flash.w) - 1.1 * at.x * at.x;
    float inner = min(crown - at.y, 0.44 + 0.06 * sin(at.y * 9.0 + flash.w) - abs(at.x));
    inner = max(inner, 0.32 * (1.0 - length((at - vec2(0.02, 0.55)) / vec2(0.62, 0.12))));
    // Ao lado dele, a chuva se desfaz antes de chegar ao alto.
    depth *= 1.0 - stormDetail * smoothstep(0.1, 0.28, at.y) * (1.0 - smoothstep(-0.08, 0.1, inner));
    if (at.y > 0.14 && inner > -0.08) {
      vec3 big = puffs(at * vec2(4.0, 5.0), flash.w, ${BEATS.large}.0, 4096.0);
      vec3 small = puffs(at * vec2(11.0, 13.0), flash.w + 5.0, ${BEATS.small}.0, 4096.0);
      float tuft = 0.65 * big.x + 0.35 * small.x;
      float mass = stormDetail * smoothstep(0.24, 0.3, at.y + 0.1 * tuft);
      depth = mix(depth, step(0.05, inner + 0.13 * tuft) * 1.4 * storm.z, mass);
      vec3 normal = vec3(0.8 * big.yz + 0.8 * small.yz, 0.6);
      vec3 sun = vec3(dot(aside, atmosphereSun.xz), atmosphereSun.y + 0.35, -dot(toward, atmosphereSun.xz));
      float light = clamp(0.35 + 0.6 * dot(normalize(normal), normalize(sun)), 0.0, 1.0) * mix(0.55, 1.0, smoothstep(0.2, 0.55, at.y));
      light = floor(light * ${CLOUD_LIGHTS}.0 + 0.5) / ${CLOUD_LIGHTS}.0;
      cloud = mix(cloud, cloud * mix(0.6, 1.65, light) + atmosphereSunLight * 0.08 * light * light, mass);
      spark = mix(spark, floor(glow * (0.25 + 0.5 * tuft + 0.4 * light) * 8.0 + 0.5) / 8.0, mass);
    }
    // A nuvem rolo: um cordão baixo e curvo de tufos, mais escuro, na frente da chuva, que gira devagar para dentro.
    float roll = at.y - (0.235 - 0.1 * at.x * at.x);
    if (abs(roll) < 0.09 && abs(at.x) < 0.64) {
      vec3 cord = puffs(vec2(at.x * 7.0 + 144.0 * cloudClock, roll * 11.0 + 0.5), flash.w + 9.0, ${BEATS.roll}.0, 144.0);
      vec3 curl = puffs(vec2(at.x * 17.0 + 360.0 * cloudClock, roll * 24.0 + 0.5), flash.w + 13.0, ${BEATS.small}.0, 360.0);
      float body = (0.03 + 0.055 * (0.6 * cord.x + 0.4 * curl.x)) * (1.0 - at.x * at.x / 0.4) - abs(roll);
      float there = stormDetail * step(0.0, body);
      float lit = clamp(0.3 + 0.35 * (0.6 * cord.z + 0.4 * curl.z) + 5.0 * roll, 0.0, 1.0);
      lit = floor(lit * ${CLOUD_LIGHTS}.0 + 0.5) / ${CLOUD_LIGHTS}.0;
      cloud = mix(cloud, mix(atmosphereStormLow, atmosphereStormHigh, 0.4) * mix(0.42, 1.25, lit) + storm.w * FLASH_COLOR, there);
      depth = max(depth, 1.5 * storm.z * there);
    }
    cloud += FLASH_COLOR * 0.75 * stormDetail * spark;
    // O alto da nuvem passa da bruma, já desbotado; no horizonte, ela some com a mesma névoa do mar.
    float gone = chord.x * ${STORM_RADIUS}.0;
    float low = exp(-10.0 * ray.y);
    float mist = low * atmosphereVeil(ray * gone);
    float haze = 0.6 * (1.0 - low) * smoothstep(300.0, 1700.0, gone);
    color = mix(color, mix(cloud, air, 1.0 - (1.0 - haze) * (1.0 - mist)), atmosphereAmount * (1.0 - exp(-depth)));
  }
  return color;
}
`;
