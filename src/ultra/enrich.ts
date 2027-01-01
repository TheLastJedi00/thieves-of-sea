import type { IUniform, Texture, WebGLProgramParametersWithUniforms } from 'three';
import { ShaderChunk } from 'three';
import type { Enrichment } from '../lighting/atmosphere-material';
import { ISLAND_CODE } from '../islands/pieces/piece';
import { LAYER_SIZE, SURFACES, TEXELS_PER_METER } from '../textures/surfaces';
import { isPlanked, MATTE, surfaceRoughness } from './looks';
import { SKY_LODS } from './sky-cube';

const before = (source: string, chunk: string, code: string): string => {
  const include = `#include <${chunk}>`;
  if (!source.includes(include)) throw new Error(`Shader sem ${include}`);
  return source.replace(include, () => `${code}\n${include}`);
};

const PARS = /* glsl */ `
uniform samplerCube ultraSky;
uniform vec2 ultraRough[${SURFACES.length}];

float ultraHash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1137) + 0.17);
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float ultraNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f *= f * (3.0 - 2.0 * f);
  return mix(mix(ultraHash(i), ultraHash(i + vec2(1.0, 0.0)), f.x), mix(ultraHash(i + vec2(0.0, 1.0)), ultraHash(i + 1.0), f.x), f.y);
}
/** Da posição de um ponto à do centro do texel dele: o brilho sai nos pixels da superfície, e não nos da tela. */
vec2 ultraHop(vec2 texel) {
  vec2 gap = floor(texel) + 0.5 - texel;
  vec2 ux = dFdx(texel), uy = dFdy(texel);
  float det = ux.x * uy.y - ux.y * uy.x;
  // De longe o centro não muda nada, e a conta perde a precisão.
  if (abs(det) < 1e-6 || abs(det) > 1.0) return vec2(0.0);
  return vec2(gap.x * uy.y - gap.y * uy.x, ux.x * gap.y - ux.y * gap.x) / det;
}
/** Parte do ambiente que uma superfície reflete (Karis). */
vec3 ultraFresnel(vec3 f0, float rough, float nv) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a + r.zw;
  return f0 * ab.x + ab.y;
}
float ultraTone(vec3 c) {
  return clamp(dot(c, vec3(0.3, 0.6, 0.1)) * 1.6, 0.0, 1.0);
}
vec3 ultraSkyAt(vec3 viewDir, float rough) {
  return textureLod(ultraSky, viewDir * mat3(viewMatrix), rough * ${SKY_LODS.toFixed(1)}).rgb;
}
`;

/** O que muda de um material para o outro: texel, céu à vista, rugosidade e metal. */
interface Kind {
  /** Coordenada da superfície, em texels. */
  readonly texel: string;
  readonly sky: string;
  /** Define `rough` e `metal`, a partir do que o material já calculou. */
  readonly rough: string;
  /** Tom por tábua, para as superfícies de madeira. */
  readonly planked?: string;
  /** Quanto a superfície emite luz própria, para o halo. */
  readonly glow: string;
}

const PLANKS = SURFACES.map((_, i) => i).filter(isPlanked);
const plankedIn = (layer: string): string => PLANKS.map((i) => `${layer} == ${i}`).join(' || ');

const KINDS: readonly [prefix: string, kind: Kind][] = [
  ['surface-material', { texel: `vSurfaceUv * ${LAYER_SIZE}.0`, sky: '(gl_FrontFacing ? vSurfaceAo.x : vSurfaceAo.y)', rough: 'vec2 look = ultraRough[int(vSurfaceLayer + 0.5)]; rough = look.x; metal = look.y;', planked: plankedIn('int(vSurfaceLayer + 0.5)'), glow: 'vPartLit * ultraTone(diffuseColor.rgb)' }],
  ['island-pieces', { texel: `vPieceUv * ${TEXELS_PER_METER}.0`, sky: '(gl_FrontFacing ? vPieceSky.x : vPieceSky.y)', rough: `if (pieceCode < ${ISLAND_CODE}) { vec2 look = ultraRough[min(pieceCode, ${SURFACES.length - 1})]; rough = look.x; metal = look.y; } else rough = 0.8;`, glow: 'ultraTone(totalEmissiveRadiance)' }],
  ['outpost', { texel: `vPieceUv * ${TEXELS_PER_METER}.0`, sky: '(gl_FrontFacing ? vPieceSky.x : vPieceSky.y)', rough: 'rough = 0.72;', glow: 'ultraTone(totalEmissiveRadiance)' }],
  // A areia que a onda acabou de molhar espelha o céu.
  ['terrain', { texel: 'uv * 64.0', sky: 'vTerrainFar.z', rough: 'rough = 0.9; if (vTerrainPoint.y < terrainWash && vTerrainPoint.y > -0.25 && groundNormal.y > 0.8) rough = mix(0.28, rough, blur);', glow: 'ultraTone(totalEmissiveRadiance)' }],
];

/** Tom por tábua ou por mancha de texels, em degraus: os blocos de 2 m da textura não se repetem à vista. */
const variation = ({ texel, planked }: Kind): string => /* glsl */ `
{
  vec2 cell = floor(${texel});
  float tone = floor((0.6 * ultraNoise(cell / 19.0) + 0.4 * ultraNoise(cell / 5.0)) * 4.0) / 3.0 - 0.5;
  tone *= 0.07;
  ${planked ? `if (${planked}) tone += 0.16 * (ultraHash(vec2(floor(cell.x / ${LAYER_SIZE}.0), floor(cell.y / 16.0))) - 0.5);` : ''}
  diffuseColor.rgb *= 1.0 + tone * vec3(1.1, 1.0, 0.85);
}
`;

const LAMPS = /* glsl */ `
  int ultraRoom = int((gl_FrontFacing ? vSurfaceZones.x : vSurfaceZones.y) + 0.5);
  vec2 ultraZone = surfaceLampZones[ultraRoom];
  // As derivadas ficam fora do desvio: dentro dele, a placa não as garante.
  vec3 at = vShipPosition + hop.x * dFdx(vShipPosition) + hop.y * dFdy(vShipPosition);
  mat3 grain = surfaceTangentFrame(-vViewPosition, normal, vSurfaceUv);
  if (ultraZone.y > 0.5 && rough < ${MATTE}) {
    // O veio claro é gasto e liso; a fresta e o veio escuro, foscos. Ao longo do veio, o brilho se alonga.
    float gloss = mix(mix(0.03, 0.8, worn), 0.8, metal);
    vec2 spread = mix(vec2(rough * 0.8, rough * 1.35), vec2(0.3), metal);
    spread *= spread;
    float sum = 0.0;
    for (int i = int(ultraZone.x + 0.5); i < int(ultraZone.x + ultraZone.y + 0.5); i++) {
      vec4 lamp = surfaceLamps[i];
      vec3 toLamp = lamp.xyz - at;
      float d2 = dot(toLamp, toLamp);
      float fade = max(1.0 - d2 / (lamp.w * lamp.w), 0.0);
      vec3 l = normalize((modelViewMatrix * vec4(toLamp, 0.0)).xyz);
      vec3 h = normalize(l + toEye);
      float nh = max(dot(normal, h), 0.02);
      vec2 along = vec2(dot(normalize(grain[0]), h), dot(normalize(grain[1]), h)) / spread;
      float lobe = exp(-dot(along, along) / (nh * nh)) * max(dot(normal, l), 0.0);
      float edge = 1.0 + 3.0 * pow(1.0 - max(dot(h, toEye), 0.0), 5.0);
      sum += gloss / (spread.x + spread.y) * lobe * edge * fade * fade / (1.0 + 0.3 * d2);
    }
    // Satura aos poucos e sai em 16 degraus finos: o centro não vira uma mancha chapada.
    sum = 0.2 * (1.0 - exp(-sum / 0.2));
    sum = floor(sum * 80.0 + 0.5) / 80.0;
    outgoingLight += surfaceLampLight * sum * (0.1 + 2.8 * diffuseColor.rgb);
  }
`;

const light = ({ texel, sky, rough }: Kind, lamps: boolean, wet: boolean): string => /* glsl */ `
{
  float rough = 1.0;
  float metal = 0.0;
  ${rough}
  float worn = smoothstep(0.08, 0.5, dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));
  rough = rough >= ${MATTE} ? 1.0 : clamp(rough * mix(1.2, 0.85, worn), 0.05, 0.98);
  ${wet ? 'rough = mix(rough, 0.2, wetShown * 0.85);' : ''}
  vec2 hop = ultraHop(${texel});
  vec3 toEye = normalize(vViewPosition + hop.x * dFdx(vViewPosition) + hop.y * dFdy(vViewPosition));
  float nv = clamp(dot(normal, toEye), 0.02, 1.0);
  float open = ${sky};
  vec3 f0 = mix(vec3(0.04), 0.25 + diffuseColor.rgb, metal);
  if (rough < ${MATTE}) {
    // O céu refletido, só até onde ele se vê do ponto; virado para baixo, o que há é mar.
    vec3 away = reflect(-toEye, normal);
    float upward = (away * mat3(viewMatrix)).y;
    outgoingLight += ultraSkyAt(away, rough) * ultraFresnel(f0, rough, nv) * open * open * mix(0.35, 1.0, smoothstep(-0.3, 0.15, upward));
    // O astro, com a sombra que a luz direta já tem aqui.
    vec3 toSun = (viewMatrix * vec4(atmosphereSun, 0.0)).xyz;
    float facing = max(dot(normal, toSun), 0.0);
    if (facing > 0.0) {
      float reached = clamp(reflectedLight.directDiffuse.g / max(facing * atmosphereSunLight.g * BRDF_Lambert(diffuseColor.rgb).g, 1e-5), 0.0, 1.0);
      vec3 h = normalize(toSun + toEye);
      float nh = max(dot(normal, h), 0.0);
      float a = rough * rough;
      float a2 = a * a;
      float d = nh * nh * (a2 - 1.0) + 1.0;
      float k = a * 0.5;
      float shine = a2 / (PI * d * d) * 0.25 / ((facing * (1.0 - k) + k) * (nv * (1.0 - k) + k));
      shine = min(floor(shine * facing * 24.0 + 0.5) / 24.0, 3.0);
      outgoingLight += atmosphereSunLight * shine * reached * (f0 + (1.0 - f0) * pow(1.0 - max(dot(h, toEye), 0.0), 5.0)) * atmosphereSunClear;
    }
  }
  // A luz do céu tem lado: quem olha para o astro recebe a cor dele, e o outro lado, a do alto.
  vec3 side = ultraSkyAt(normal, 1.0) - ultraSkyAt((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, 1.0);
  outgoingLight = max(outgoingLight + 0.3 * side * diffuseColor.rgb * open * open, 0.0);
  ${lamps ? LAMPS : ''}
}
`;

/** Caminho do astro na água: o lóbulo de hoje, que ao longe perde as marolas para não chiar, e um largo e fraco. */
const GLINT = 'float glint = pow(max(dot(reflect(-toEye, waterNormal), atmosphereSun), 0.0), waterGloss);\nglint = mix(floor(glint * 4.0 + 0.5) / 4.0, glint, waterSoft);';
const PATH = /* glsl */ `
float ultraFar = smoothstep(60.0, 150.0, distance(waterEye, waterPoint));
float core = pow(max(dot(reflect(-toEye, normalize(mix(waterNormal, waveNormal, ultraFar))), atmosphereSun), 0.0), waterGloss);
float path = pow(max(dot(reflect(-toEye, normalize(mix(waveNormal, waterNormal, 0.3 * (1.0 - ultraFar)))), atmosphereSun), 0.0), 16.0);
core = mix(floor(core * 4.0 + 0.5) / 4.0, core, waterSoft);
path = mix(floor(path * 4.0 + 0.5) / 4.0, path, waterSoft);
float glint = core + 0.3 * path;
`;

const swap = (source: string, from: string, to: string): string => {
  if (!source.includes(from)) throw new Error(`O shader mudou: ${from.slice(0, 40)}`);
  return source.replace(from, () => to);
};

const sea = (source: string): string => {
  const path = swap(source, GLINT, PATH);
  // No espelho, o alfa do que emite luz passa de 1.
  const mirror = swap(path, 'vec4 ship = texture(mirrorMap, mirrorUv);', 'vec4 ship = min(texture(mirrorMap, mirrorUv), vec4(vec3(64.0), 1.0));');
  // Só o centro do caminho ganha halo.
  return swap(mirror, '#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a += 0.35 * atmosphereSunClear * atmosphereSunShare * step(0.7, core) * (1.0 - foamCover);');
};

/** Beira da sombra das nuvens: dois degraus intermediários, em vez de um. */
const SHADE = '0.5 * (step(0.42, here) + step(0.58, here))';
const SHADE_STEPS = '(step(0.36, here) + step(0.5, here) + step(0.64, here)) / 3.0';

/** Penumbra lisa: 16 leituras num disco parado, sem o sorteio por pixel das 5 do Three.js. */
const FEW = /vec2 texelSize = vec2\( 1\.0 \) \/ shadowMapSize;[\s\S]*?\) \* 0\.2;/;
const SOFT = /* glsl */ `
vec2 radius = shadowRadius / shadowMapSize;
shadow = 0.0;
for ( int i = 0; i < 16; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 16, 0.0 ) * radius, shadowCoord.z ) );
shadow /= 16.0;
`;

export function softShadows(chunk: string = ShaderChunk.shadowmap_pars_fragment): string {
  if (!FEW.test(chunk)) throw new Error('O Three.js mudou o filtro das sombras');
  return chunk.replace(FEW, SOFT);
}

/** O que o Ultra acrescenta a cada material da cena: tom, reflexo do céu e do astro, lampiões e penumbra. */
export function createEnrichment(sky: Texture): Enrichment {
  const uniforms: Record<string, IUniform> = { ultraSky: { value: sky }, ultraRough: { value: surfaceRoughness() } };
  return {
    name: 'ultra',
    apply(shader: WebGLProgramParametersWithUniforms, base: string): void {
      let { fragmentShader: source } = shader;
      if (!source.includes('#include <shadowmap_pars_fragment>')) return;
      source = source.replace('#include <shadowmap_pars_fragment>', () => softShadows());
      source = swap(source, SHADE, SHADE_STEPS);
      if (source.includes('vec3 waterNormal')) source = sea(source);
      const kind = KINDS.find(([prefix]) => base.startsWith(prefix))?.[1];
      // A silhueta dos postos e a vela vista de longe não têm texel nem brilho.
      if (kind && !base.startsWith('outpost-far')) {
        Object.assign(shader.uniforms, uniforms);
        source = before(source, 'clipping_planes_pars_fragment', PARS);
        source = source.replace('#include <emissivemap_fragment>', (include) => `${include}\n${variation(kind)}`);
        source = before(source, 'opaque_fragment', light(kind, source.includes('surfaceLampZones'), source.includes('float wetShown')));
        // Só as peças móveis do navio têm luminária.
        if (!kind.glow.includes('vPartLit') || source.includes('vPartLit')) source = swap(source, '#include <opaque_fragment>', `#include <opaque_fragment>\ngl_FragColor.a += ${kind.glow};`);
      }
      shader.fragmentShader = source;
    },
  };
}
