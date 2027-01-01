import { Color, DataTexture, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, RedFormat, RepeatWrapping, ShaderMaterial, Float32BufferAttribute } from 'three';
import { CLOUD_LIGHTS, CLOUD_PIXEL } from '../atmosphere/cloud-pixel';
import type { Atmosphere } from '../atmosphere/atmosphere';
import type { CloudEffects } from '../atmosphere/quality';
import { CLOUD_HEIGHT, CLOUD_REACH, cloudsAround, type Cloud } from '../climate/clouds';
import type { SeaMix } from '../sea/waves';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS } from './atmosphere-glsl';
import { MIRROR_SIZE, paintMirror, paintShade, shadeCorner, SHADE_SIZE, SHADE_STEP } from './cloud-shade';
import { STORM_SKY_GLSL, STORM_SKY_UNIFORMS } from './storm-glsl';

/** Nuvens de bom tempo num quadro. */
export const MAX_CLOUDS = 300;
/** A maior largura aparente, em radianos (64 pixels): sobre a cabeça, uma nuvem em pé não poderia ser maior. */
const WIDEST = 0.32;
/** Bolas de cada nuvem: as de baixo fazem a base, e as outras, as cúpulas. */
const BALLS = { low: 7, all: 11 };
const ATTRIBUTES = { place: 4, look: 4, tint: 3 } as const;

export interface CloudSky {
  readonly t: number;
  readonly eye: { readonly x: number; readonly y: number; readonly z: number };
  readonly atmosphere: Atmosphere;
  readonly mix: SeaMix;
  readonly submerged: boolean;
}

const VERTEX = /* glsl */ `
attribute vec4 place;
attribute vec4 look;
attribute vec3 tint;
varying vec2 vAt;
varying vec3 vRay;
flat varying vec2 vSize;
flat varying vec4 vLook;
flat varying vec3 vTint;
flat varying vec3 vSun;
uniform vec3 atmosphereSun;
void main() {
  // Um quadro em pé, paralelo à tela e de nível com o mar: a base fica reta em qualquer canto dela.
  vec3 ahead = vec3(sin(place.x) * cos(place.y), sin(place.y), -cos(place.x) * cos(place.y));
  vec3 side = vec3(cos(place.x), 0.0, sin(place.x));
  vec3 gaze = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 across = normalize(cross(gaze, vec3(0.0, 1.0, 0.0)) + side * 1e-4);
  vec3 up = cross(across, gaze);
  vSize = place.zw;
  vAt = vec2(position.x * 0.62 * place.z, (position.y * 0.5 + 0.5) * 1.3 * place.w);
  vRay = ahead + across * vAt.x + up * vAt.y;
  vLook = look;
  vTint = tint;
  vSun = normalize(vec3(dot(side, atmosphereSun), atmosphereSun.y + 0.55, 0.35 - 0.55 * dot(normalize(vec3(ahead.x, 0.0, ahead.z)), atmosphereSun)));
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vRay, 1.0);
  gl_Position.z = gl_Position.w;
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
${ATMOSPHERE_GLSL}
varying vec2 vAt;
varying vec3 vRay;
flat varying vec2 vSize;
/** Semente, quanto da bruma a cobre, cinza de vulcão e número de bolas. */
flat varying vec4 vLook;
flat varying vec3 vTint;
flat varying vec3 vSun;
${STORM_SKY_GLSL}
void main() {
  vec2 at = (floor(vAt / ${CLOUD_PIXEL}) + 0.5) * ${CLOUD_PIXEL};
  float width = vSize.x;
  float height = vSize.y;
  float front = 0.0;
  vec3 normal = vec3(0.0);
  float lean = vLook.x - 0.5;
  int balls = int(vLook.w);
  for (int i = 0; i < ${BALLS.all}; i++) {
    if (i >= balls) break;
    float pick = hash(vec3(float(i), vLook.x * 97.0, 7.0));
    bool low = i < ${BALLS.low};
    float u = low ? float(i) / 3.0 - 1.0 : (float(i) - 8.5) / 1.5;
    // Cada bola respira no seu ritmo: as de baixo levam de 20 a 40 s, e as cúpulas, de 12 a 20.
    float swell = 1.0 + 0.07 * sin(6.2832 * (cloudClock * floor(low ? mix(180.0, 360.0, pick) : mix(360.0, 600.0, pick)) + pick));
    float r = (low ? height * mix(0.3, 0.44, pick) * (1.0 - 0.45 * u * u) : height * mix(0.27, 0.38, pick)) * swell;
    vec2 center = low ? vec2(u * width * 0.4, r * 0.3) : vec2((u * 0.19 + lean * 0.16) * width, height * mix(0.42, 0.68, pick) * (1.0 - 0.3 * u * u));
    vec2 off = (at - center) / r;
    float bulge = 1.0 - dot(off, off);
    if (bulge <= 0.0) continue;
    // As bolas se fundem umas nas outras: nada de emenda reta entre elas.
    float weight = bulge * bulge * r * (low ? 1.0 : 1.3);
    front += weight;
    normal += weight * vec3(off, sqrt(bulge));
  }
  if (front <= 0.0 || at.y < 0.0) discard;
  float rise = at.y / height;
  float light = clamp(0.42 + 0.55 * dot(normalize(normal), vSun), 0.0, 1.0) * mix(0.62, 1.0, smoothstep(0.0, 0.5, rise));
  light = floor(light * ${CLOUD_LIGHTS}.0 + 0.5) / ${CLOUD_LIGHTS}.0;
  vec3 shade = mix(atmosphereHorizon, atmosphereZenith, 0.45) * 0.82 * mix(vec3(1.0), vTint, 0.7);
  vec3 lit = vTint * (mix(atmosphereHorizon, vec3(dot(atmosphereHorizon, vec3(0.333))), 0.5) * 0.95 + atmosphereSunLight * 0.15 * atmosphereSunClear);
  vec3 color = mix(shade, max(lit, shade), light);
  // A cinza se avermelha por baixo com o astro rasante.
  color += vLook.z * vec3(0.13, 0.03, 0.01) * (1.0 - smoothstep(0.15, 0.5, atmosphereSun.y)) * step(rise + 0.35 * light, 0.42) * atmosphereSunClear;
  vec3 dir = normalize(vRay);
  vec3 air = atmosphereSky(dir);
  color = mix(color, air, 1.0 - (1.0 - vLook.y) * stormDetail);
  if (atmosphereStormCount > 0) color = stormSky(color, air, dir);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const snap = (angle: number): number => Math.round(angle / CLOUD_PIXEL) * CLOUD_PIXEL;
const map = (width: number, height: number): DataTexture => {
  const texture = new DataTexture(new Uint8Array(width * height), width, height, RedFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  return texture;
};

/**
 * As nuvens de bom tempo, presas ao mundo: um quadro em pé por nuvem, em 1 draw call, no fundo do céu e atrás
 * das tempestades. Delas saem também a sombra e as manchas do reflexo, em `ATMOSPHERE_UNIFORMS`.
 */
export class CloudBank extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  effects: CloudEffects = { plain: false, shade: 0, stepped: false, mirror: 0 };
  private readonly shades = map(SHADE_SIZE, SHADE_SIZE);
  private readonly mirror = map(MIRROR_SIZE.around, MIRROR_SIZE.up);

  constructor() {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, size] of Object.entries(ATTRIBUTES)) geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(MAX_CLOUDS * size), size));
    super(geometry, new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { ...ATMOSPHERE_UNIFORMS, ...STORM_SKY_UNIFORMS }, depthWrite: false }));
    this.name = 'clouds';
    this.frustumCulled = false;
    // Logo depois do céu, e atrás de tudo o que já se desenhou.
    this.renderOrder = 1.5;
    this.mirror.wrapS = RepeatWrapping;
    ATMOSPHERE_UNIFORMS.atmosphereShades.value = this.shades;
    ATMOSPHERE_UNIFORMS.atmosphereMirrors.value = this.mirror;
  }

  /** Bytes das duas texturas. */
  get textureBytes(): number {
    return this.shades.image.data!.byteLength + this.mirror.image.data!.byteLength;
  }

  update({ t, eye, atmosphere, mix, submerged }: CloudSky): void {
    const fair = 1 - mix.storm;
    this.visible = fair > 0 && !submerged;
    const u = ATMOSPHERE_UNIFORMS;
    const { lightDirection: sun, night } = atmosphere;
    // A sombra some à noite, com o astro rasante e com a tempestade por cima.
    const shade = this.effects.shade * fair * (1 - night) * Math.min(1, Math.max(0, (sun.y - 0.08) / 0.14));
    const mirror = submerged ? 0 : this.effects.mirror * fair;
    u.atmosphereShadeFrame.value.set(shadeCorner(eye.x), shadeCorner(eye.z), SHADE_SIZE * SHADE_STEP, shade);
    u.atmosphereShadeStepped.value = this.effects.stepped ? 1 : 0;
    u.atmosphereMirrorShare.value = mirror;
    if (!this.visible) return;

    const away = ({ x, z }: Cloud): number => Math.hypot(x - eye.x, z - eye.z);
    // Da mais longe à mais perto. Se passar do limite, as mais longes ficam de fora.
    const clouds = cloudsAround(eye.x, eye.z, t).sort((a, b) => away(b) - away(a)).slice(-MAX_CLOUDS);
    this.place(clouds, eye, away);
    if (shade > 0) {
      paintShade(this.shades.image.data as Uint8Array, clouds, sun, eye.x, eye.z);
      this.shades.needsUpdate = true;
    }
    if (mirror > 0) {
      paintMirror(this.mirror.image.data as Uint8Array, clouds, eye);
      this.mirror.needsUpdate = true;
      const tint = clouds.reduce((sum, cloud) => sum.add(new Color(...cloud.tint)), new Color(0, 0, 0)).multiplyScalar(1 / Math.max(clouds.length, 1));
      u.atmosphereMirrorTint.value.copy(tint);
    }
  }

  private place(clouds: readonly Cloud[], eye: CloudSky['eye'], away: (cloud: Cloud) => number): void {
    const { geometry } = this;
    const [place, look, tint] = (Object.keys(ATTRIBUTES) as (keyof typeof ATTRIBUTES)[]).map((name) => geometry.getAttribute(name) as InstancedBufferAttribute);
    clouds.forEach((cloud, i) => {
      const flat = away(cloud);
      const distance = Math.hypot(flat, CLOUD_HEIGHT - eye.y);
      const scale = Math.min(1 / distance, WIDEST / cloud.width);
      // Ela anda de pixel em pixel, e não escorre.
      place.setXYZW(i, snap(Math.atan2(cloud.x - eye.x, eye.z - cloud.z)), snap(Math.atan2(CLOUD_HEIGHT - eye.y, flat)), cloud.width * scale, cloud.height * scale);
      const haze = Math.min(1, flat / CLOUD_REACH);
      look.setXYZW(i, cloud.seed, haze * haze * haze, cloud.ember, this.effects.plain ? BALLS.low + 2 : BALLS.all);
      tint.setXYZ(i, ...cloud.tint);
    });
    for (const attribute of [place, look, tint]) attribute.needsUpdate = true;
    geometry.instanceCount = clouds.length;
  }
}
