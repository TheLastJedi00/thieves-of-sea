import { RedFormat, Vector2, WebGLRenderTarget, type Camera, type Mesh, type ShaderMaterial, type Texture, type WebGLRenderer } from 'three';
import type { SunRays } from '../lighting/sun-rays';
import { OPEN_SKY } from './bloom';
import { pass } from './fullscreen';

const SAMPLES = 40;

/** A conta dos raios do Alto, com a luz vinda do céu limpo do próprio quadro: navios, ilhas e nuvens a cortam. */
const MARCH = /* glsl */ `
varying vec2 vUv;
uniform sampler2D scene;
uniform vec2 sun;
uniform float aspect;
uniform vec3 climb;
void main() {
  vec2 stride = (sun - vUv) * 0.85 / ${SAMPLES}.0;
  // O desvio se repete a cada 4 pixels, e o passe seguinte o apaga por inteiro.
  ivec2 cell = ivec2(gl_FragCoord.xy) & 3;
  vec2 uv = vUv + stride * float((cell.x * 5 + cell.y * 7) & 15) / 16.0;
  float light = 0.0;
  float total = 0.0;
  for (int i = 0; i < ${SAMPLES}; i++) {
    float weight = 1.0 - float(i) / ${SAMPLES}.0;
    vec2 away = (uv - sun) * vec2(aspect, 1.0);
    float open = clamp((textureLod(scene, uv, 0.0).a - 1.0) / ${(OPEN_SKY - 1).toFixed(3)}, 0.0, 1.0);
    light += weight * open * step(0.0, climb.x + climb.y * uv.x + climb.z * uv.y) * exp(-dot(away, away) * 9.0);
    total += weight;
    uv += stride;
  }
  gl_FragColor = vec4(vec3(light / total), 1.0);
}
`;

const SMOOTH = /* glsl */ `
varying vec2 vUv;
uniform sampler2D rough;
uniform vec2 pixel;
void main() {
  float sum = 0.0;
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) sum += textureLod(rough, vUv + (vec2(x, y) + 0.5) * pixel, 0.0).r;
  gl_FragColor = vec4(vec3(sum / 16.0), 1.0);
}
`;

const target = (): WebGLRenderTarget => new WebGLRenderTarget(1, 1, { format: RedFormat, depthBuffer: false });

/** Raios de sol em 1/2 da resolução, tirados do quadro já desenhado. Tomam o lugar dos de 1/4 (`SunRays.taken`). */
export class DeepRays {
  private readonly first = target();
  private readonly second = target();
  private readonly pixel = { value: new Vector2() };
  private readonly march: Mesh;
  private readonly smooth: Mesh;

  constructor(scene: Texture, private readonly rays: SunRays) {
    const { sun, aspect, climb } = rays.beam;
    this.march = pass(MARCH, { scene: { value: scene }, sun, aspect, climb });
    this.smooth = pass(SMOOTH, { rough: { value: this.first.texture }, pixel: this.pixel });
    rays.taken = true;
  }

  get texture(): Texture {
    return this.second.texture;
  }

  get bytes(): number {
    return this.first.width * this.first.height * 2;
  }

  /** Devolve se há raios neste quadro. */
  render(renderer: WebGLRenderer, camera: Camera, width: number, height: number): boolean {
    for (const it of [this.first, this.second]) it.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
    if (!this.rays.shining) return false;
    this.pixel.value.set(1 / this.first.width, 1 / this.first.height);
    renderer.setRenderTarget(this.first);
    renderer.render(this.march, camera);
    renderer.setRenderTarget(this.second);
    renderer.render(this.smooth, camera);
    renderer.setRenderTarget(null);
    return true;
  }

  dispose(): void {
    this.rays.taken = false;
    this.first.dispose();
    this.second.dispose();
    for (const { geometry, material } of [this.march, this.smooth]) {
      geometry.dispose();
      (material as ShaderMaterial).dispose();
    }
  }
}
