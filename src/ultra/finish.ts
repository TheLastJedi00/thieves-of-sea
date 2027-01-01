import { Color, Matrix3, Matrix4, Vector2, Vector4, type Mesh, type PerspectiveCamera, type ShaderMaterial, type Texture, type Vector3 } from 'three';
import { smoothstep } from '../core/math';
import { ATMOSPHERE_UNIFORMS } from '../lighting/atmosphere-glsl';
import { zoneOf } from '../ships/lamp-zones';
import { LAMP_LIGHT } from '../textures/surface-material';
import type { LitRoom } from '../viewer/stage';
import { OPEN_SKY } from './bloom';
import { pass } from './fullscreen';
import { VIEW_AT } from './occlusion';

/** Quanto a oclusão de tela escurece, no máximo: a dos vértices já faz a parte maior. */
const OCCLUSION = 0.6;
/** Luminárias do cômodo de quem olha com luz no ar. */
const MAX_AIR = 8;
/** Parte do giro de um quadro em que a imagem se arrasta, com o desfoque ligado. */
const SWEEP = 0.45;
const MAX_SWEEP = 0.035;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D scene;
uniform sampler2D occlusion;
uniform sampler2D bloomNear;
uniform sampler2D bloomWide;
uniform sampler2D rays;
uniform vec3 raysColor;
uniform float raysShare;
uniform vec4 airLamps[${MAX_AIR}];
uniform int airCount;
uniform vec3 airLight;
uniform vec3 gradeLight;
uniform vec3 gradeShade;
uniform float gradeDay;
uniform mat3 sweep;
uniform vec2 sweepLens;
uniform float sweepShare;
${VIEW_AT}
/** Luz dos lampiões espalhada no ar entre o olho e \`seen\`: a integral exata de um ponto de luz ao longo do olhar. */
float haze(vec3 seen) {
  float far = length(seen);
  vec3 ray = seen / max(far, 1e-4);
  float sum = 0.0;
  for (int i = 0; i < ${MAX_AIR}; i++) {
    if (i >= airCount) break;
    vec3 lamp = airLamps[i].xyz;
    float mid = dot(lamp, ray);
    float miss = sqrt(max(dot(lamp, lamp) - mid * mid, 0.0) + 0.05);
    sum += (atan((far - mid) / miss) + atan(mid / miss)) / miss * max(1.0 - miss / airLamps[i].w, 0.0);
  }
  return min(sum, 9.0);
}
void main() {
  vec4 seen = texture2D(scene, vUv);
  vec3 point = viewAt(vUv);
  // O que está na mão anda com o olhar, e fica nítido.
  if (sweepShare > 0.0 && -point.z > 1.2) {
    vec3 was = sweep * vec3((vUv * 2.0 - 1.0) * sweepLens, -1.0);
    vec2 slide = (was.xy / max(-was.z, 0.1) / sweepLens * 0.5 + 0.5 - vUv) * sweepShare;
    slide *= min(1.0, ${MAX_SWEEP} / max(length(slide), 1e-5));
    for (int i = 1; i < 8; i++) seen += textureLod(scene, vUv + slide * (float(i) / 7.0 - 0.5), 0.0);
    seen /= 8.0;
  }
  vec3 color = sRGBTransferEOTF(vec4(seen.rgb, 1.0)).rgb;
  // O que emite luz não escurece.
  color *= mix(1.0, texture2D(occlusion, vUv).r, ${OCCLUSION} * (1.0 - clamp((seen.a - ${OPEN_SKY}) * 2.0, 0.0, 1.0)));
  color += texture2D(bloomNear, vUv).rgb * 0.35 + texture2D(bloomWide, vUv).rgb * 0.3;
  if (airCount > 0) color += airLight * haze(point);
  color = sRGBTransferOETF(vec4(color, 1.0)).rgb;
  if (raysShare > 0.0) color += raysColor * texture2D(rays, vUv).r;
  // Cor: as luzes puxam para o astro e as sombras para o céu, com um pouco mais de contraste de dia. À noite nada escurece.
  color = min(color, 1.0);
  float tone = dot(color, vec3(0.299, 0.587, 0.114));
  color = mix(vec3(tone), color, 1.06);
  color *= mix(gradeShade, gradeLight, smoothstep(0.1, 0.8, tone));
  color = clamp(color, 0.0, 1.0);
  color = mix(color, color * color * (3.0 - 2.0 * color), 0.16 * gradeDay);
  // Meio passo de ruído, como no céu: os halos não formam faixas em 8 bits.
  gl_FragColor = vec4(color + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0, 1.0);
}
`;

const luminance = ({ r, g, b }: Color): number => 0.299 * r + 0.587 * g + 0.114 * b;

/** Um tom de mesma claridade, a `share` do caminho entre o branco e \`color\`. */
export function tintOf(color: Color, share: number, out: Color): Color {
  const light = Math.max(luminance(color), 1e-3);
  out.set(1, 1, 1).lerp(new Color(color.r / light, color.g / light, color.b / light), share);
  return out.multiplyScalar(1 / luminance(out));
}

/** O passe final: oclusão, bloom, ar dos cômodos, raios, cor e, se alguém pediu, o desfoque do giro. */
export class Finish {
  /** Desfoque de movimento. */
  blur = false;
  readonly mesh: Mesh;
  private readonly uniforms;
  private readonly turn = new Matrix4();
  private readonly before = new Matrix4();
  private fresh = true;

  constructor(textures: { scene: Texture; occlusion: Texture; bloom: readonly [Texture, Texture]; rays: Texture; depths: Texture }, raysColor: { value: Color | Vector3 }) {
    this.uniforms = {
      scene: { value: textures.scene },
      occlusion: { value: textures.occlusion },
      bloomNear: { value: textures.bloom[0] },
      bloomWide: { value: textures.bloom[1] },
      rays: { value: textures.rays },
      depths: { value: textures.depths },
      unproject: { value: new Matrix4() },
      raysColor,
      raysShare: { value: 0 },
      airLamps: { value: Array.from({ length: MAX_AIR }, () => new Vector4()) },
      airCount: { value: 0 },
      airLight: { value: new Color() },
      gradeLight: { value: new Color() },
      gradeShade: { value: new Color() },
      gradeDay: { value: 0 },
      sweep: { value: new Matrix3() },
      sweepLens: { value: new Vector2() },
      sweepShare: { value: 0 },
    };
    this.mesh = pass(FRAGMENT, this.uniforms);
  }

  /** `exposure`: a do quadro. Nos alvos, a cor já a tem. */
  prepare(camera: PerspectiveCamera, room: LitRoom | null, rays: boolean, exposure: number): void {
    const { uniforms } = this;
    uniforms.unproject.value.copy(camera.projectionMatrixInverse);
    uniforms.raysShare.value = rays ? 1 : 0;

    uniforms.airCount.value = 0;
    if (room) {
      const { surfaceLamps, surfaceLampZones } = room.lamps;
      const { x: first, y: count } = surfaceLampZones.value[zoneOf(room.id)];
      const place = new Matrix4().multiplyMatrices(camera.matrixWorldInverse, room.ship.matrixWorld);
      for (let i = 0; i < Math.min(count, MAX_AIR); i++) {
        const { x, y, z, w } = surfaceLamps.value[first + i];
        uniforms.airLamps.value[uniforms.airCount.value++].set(x, y, z, 1).applyMatrix4(place).setW(w);
      }
      uniforms.airLight.value.copy(LAMP_LIGHT).multiplyScalar(0.005 * exposure);
    }

    const { atmosphereSunLight, atmosphereSunClear, atmosphereZenith } = ATMOSPHERE_UNIFORMS;
    const sun = atmosphereSunLight.value as Color;
    tintOf(sun, 0.05, uniforms.gradeLight.value);
    tintOf(atmosphereZenith.value as Color, 0.05, uniforms.gradeShade.value);
    uniforms.gradeDay.value = smoothstep(0.4, 1.6, luminance(sun) * atmosphereSunClear.value);

    this.turn.extractRotation(camera.matrixWorld);
    const { elements } = camera.projectionMatrixInverse;
    uniforms.sweepLens.value.set(elements[0], elements[5]);
    uniforms.sweepShare.value = this.blur && !this.fresh ? SWEEP : 0;
    uniforms.sweep.value.setFromMatrix4(this.before.transpose().multiply(this.turn));
    this.before.copy(this.turn);
    this.fresh = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as ShaderMaterial).dispose();
  }
}
