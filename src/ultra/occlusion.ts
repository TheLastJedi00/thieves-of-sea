import { LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, RedFormat, ShaderMaterial, Vector2, WebGLRenderTarget, type PerspectiveCamera, type Texture, type WebGLRenderer } from 'three';
import { FULLSCREEN_VERTEX, fullscreen } from './fullscreen';

/** Metros em volta do ponto em que algo ainda o sombreia. */
const RADIUS = 0.7;
/** Até onde a oclusão vale, e de onde começa a sumir, em metros: dali em diante, é menor que um pixel. */
const REACH = [35, 70] as const;
const SAMPLES = 12;

const VIEW_AT = /* glsl */ `
uniform sampler2D depths;
uniform mat4 unproject;
vec3 viewAt(vec2 uv) {
  vec4 p = unproject * vec4(vec3(uv, textureLod(depths, uv, 0.0).r) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
`;

const GATHER = /* glsl */ `
varying vec2 vUv;
uniform vec2 pixel;
uniform float scale;
${VIEW_AT}
void main() {
  vec3 here = viewAt(vUv);
  float fade = 1.0 - smoothstep(${REACH[0]}.0, ${REACH[1]}.0, -here.z);
  if (fade <= 0.0) {
    gl_FragColor = vec4(1.0);
    return;
  }
  // A face, pelo vizinho mais perto de cada lado: numa beira, o de trás a entortaria.
  vec3 right = viewAt(vUv + vec2(pixel.x, 0.0)) - here, left = here - viewAt(vUv - vec2(pixel.x, 0.0));
  vec3 up = viewAt(vUv + vec2(0.0, pixel.y)) - here, down = here - viewAt(vUv - vec2(0.0, pixel.y));
  vec3 face = normalize(cross(abs(right.z) < abs(left.z) ? right : left, abs(up.z) < abs(down.z) ? up : down));
  // Perto demais, o disco tomaria a tela.
  float reach = min(${RADIUS} * scale / -here.z, 0.12);
  // O giro se repete a cada 4 pixels, e o passe seguinte o apaga por inteiro.
  ivec2 cell = ivec2(gl_FragCoord.xy) & 3;
  float turn = float((cell.x * 5 + cell.y * 7) & 15) / 16.0;
  float shade = 0.0;
  for (int i = 0; i < ${SAMPLES}; i++) {
    float away = (float(i) + 0.5 + 0.5 * turn) / ${SAMPLES}.5;
    float angle = 2.399963 * float(i) + 6.283185 * turn;
    vec3 to = viewAt(vUv + away * reach * vec2(cos(angle) * pixel.x / pixel.y, sin(angle))) - here;
    float far = length(to);
    shade += max(dot(face, to) / max(far, 1e-4) - 0.12, 0.0) * (1.0 - smoothstep(0.5 * ${RADIUS}, ${RADIUS}, far));
  }
  gl_FragColor = vec4(vec3(1.0 - fade * min(shade * 1.9 / ${SAMPLES}.0, 1.0)), 1.0);
}
`;

/** Média dos 4 × 4 vizinhos da mesma superfície. */
const SMOOTH = /* glsl */ `
varying vec2 vUv;
uniform sampler2D rough;
uniform vec2 pixel;
${VIEW_AT}
void main() {
  float here = viewAt(vUv).z;
  float sum = 0.0, total = 0.0;
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
    vec2 at = vUv + (vec2(x, y) + 0.5) * pixel;
    float weight = max(0.0, 1.0 - abs(viewAt(at).z - here) / (0.05 * -here + 0.05)) + 1e-4;
    sum += weight * textureLod(rough, at, 0.0).r;
    total += weight;
  }
  gl_FragColor = vec4(vec3(sum / total), 1.0);
}
`;

const target = (): WebGLRenderTarget => new WebGLRenderTarget(1, 1, { format: RedFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });

/** Oclusão em espaço de tela, em meia resolução e só a partir da profundidade do quadro. */
export class Occlusion {
  private readonly first = target();
  private readonly second = target();
  private readonly pixel = { value: new Vector2() };
  private readonly unproject = { value: new Matrix4() };
  private readonly scale = { value: 1 };
  private readonly gather: Mesh;
  private readonly smooth: Mesh;

  constructor(depths: Texture) {
    depths.minFilter = depths.magFilter = NearestFilter;
    const common = { depths: { value: depths }, pixel: this.pixel, unproject: this.unproject };
    const pass = (fragmentShader: string, uniforms: object): Mesh => fullscreen(new ShaderMaterial({ vertexShader: FULLSCREEN_VERTEX, fragmentShader, uniforms: { ...common, ...uniforms }, depthTest: false, depthWrite: false, blending: NoBlending }));
    this.gather = pass(GATHER, { scale: this.scale });
    this.smooth = pass(SMOOTH, { rough: { value: this.first.texture } });
  }

  get texture(): Texture {
    return this.second.texture;
  }

  get bytes(): number {
    return this.first.width * this.first.height * 2;
  }

  render(renderer: WebGLRenderer, camera: PerspectiveCamera, width: number, height: number): void {
    const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)];
    this.first.setSize(w, h);
    this.second.setSize(w, h);
    this.pixel.value.set(1 / w, 1 / h);
    this.unproject.value.copy(camera.projectionMatrixInverse);
    this.scale.value = camera.projectionMatrix.elements[5] / 2;
    renderer.setRenderTarget(this.first);
    renderer.render(this.gather, camera);
    renderer.setRenderTarget(this.second);
    renderer.render(this.smooth, camera);
    renderer.setRenderTarget(null);
  }

  dispose(): void {
    this.first.dispose();
    this.second.dispose();
    for (const { geometry, material } of [this.gather, this.smooth]) {
      geometry.dispose();
      (material as ShaderMaterial).dispose();
    }
  }
}
