import { HalfFloatType, Vector2, WebGLRenderTarget, type Camera, type Mesh, type ShaderMaterial, type Texture, type WebGLRenderer } from 'three';
import { pass } from './fullscreen';

/** Alfa do quadro: 1 é uma superfície comum, até `OPEN_SKY` é céu limpo, e o que passa disso é luz própria. */
export const OPEN_SKY = 1.05;

const EXTRACT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D scene;
uniform vec2 pixel;
vec3 lightAt(vec2 uv) {
  vec4 seen = texture2D(scene, uv);
  // Quem emite luz se declara no alfa: areia, nuvem e espuma claras nunca entram.
  return sRGBTransferEOTF(vec4(min(seen.rgb, 1.5), 1.0)).rgb * clamp(seen.a - ${OPEN_SKY} - 0.01, 0.0, 1.5);
}
void main() {
  vec2 d = pixel * 0.25;
  gl_FragColor = vec4(0.25 * (lightAt(vUv + d) + lightAt(vUv - d) + lightAt(vUv + vec2(d.x, -d.y)) + lightAt(vUv + vec2(-d.x, d.y))), 1.0);
}
`;

/** Nove pontos de uma gaussiana, em cinco leituras entre texels. */
const BLUR = /* glsl */ `
varying vec2 vUv;
uniform sampler2D from;
uniform vec2 stride;
void main() {
  vec3 sum = texture2D(from, vUv).rgb * 0.2270270;
  sum += (texture2D(from, vUv + stride * 1.3846154).rgb + texture2D(from, vUv - stride * 1.3846154).rgb) * 0.3162162;
  sum += (texture2D(from, vUv + stride * 3.2307692).rgb + texture2D(from, vUv - stride * 3.2307692).rgb) * 0.0702703;
  gl_FragColor = vec4(sum, 1.0);
}
`;

const target = (): WebGLRenderTarget => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });

/** Halo curto do que emite luz, em dois tamanhos: 1/4 e 1/8 da tela. */
export class Bloom {
  private readonly near = [target(), target()] as const;
  private readonly wide = [target(), target()] as const;
  private readonly pixel = { value: new Vector2() };
  private readonly from = { value: null as Texture | null };
  private readonly stride = { value: new Vector2() };
  private readonly extract: Mesh;
  private readonly blur: Mesh;

  constructor(scene: Texture) {
    this.extract = pass(EXTRACT, { scene: { value: scene }, pixel: this.pixel });
    this.blur = pass(BLUR, { from: this.from, stride: this.stride });
  }

  get textures(): readonly [near: Texture, wide: Texture] {
    return [this.near[0].texture, this.wide[0].texture];
  }

  get bytes(): number {
    return [...this.near, ...this.wide].reduce((sum, { width, height }) => sum + width * height * 8, 0);
  }

  render(renderer: WebGLRenderer, camera: Camera, width: number, height: number): void {
    const draw = (to: WebGLRenderTarget, mesh: Mesh): void => {
      renderer.setRenderTarget(to);
      renderer.render(mesh, camera);
    };
    const blur = (to: WebGLRenderTarget, from: WebGLRenderTarget, x: number, y: number): void => {
      this.from.value = from.texture;
      this.stride.value.set(x / from.width, y / from.height);
      draw(to, this.blur);
    };
    for (const [pair, share] of [[this.near, 4], [this.wide, 8]] as const) for (const it of pair) it.setSize(Math.ceil(width / share), Math.ceil(height / share));
    const [near, wide] = [this.near, this.wide];
    this.pixel.value.set(1 / near[0].width, 1 / near[0].height);
    draw(near[0], this.extract);
    blur(near[1], near[0], 1, 0);
    blur(near[0], near[1], 0, 1);
    blur(wide[1], near[0], 2, 0);
    blur(wide[0], wide[1], 0, 1);
    renderer.setRenderTarget(null);
  }

  dispose(): void {
    for (const it of [...this.near, ...this.wide]) it.dispose();
    for (const { geometry, material } of [this.extract, this.blur]) {
      geometry.dispose();
      (material as ShaderMaterial).dispose();
    }
  }
}
