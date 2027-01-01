import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  NoBlending,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type IUniform,
  type Material,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { smoothstep } from '../core/math';
import { ATMOSPHERE_UNIFORMS } from './atmosphere-glsl';

/** Camada de visibilidade do que faz sombra nos raios. */
const OCCLUDER_LAYER = 3;
const OCCLUDERS = ['hull', 'sails', 'moving'];
/** Fração da resolução da tela em que os raios são calculados. */
const SCALE = 1 / 4;
const SAMPLES = 28;
/** Quanto do caminho até o astro cada pixel percorre. */
const REACH = 0.85;
const STRENGTH = 0.42;
/** Distância do astro ao centro da tela (1 = borda) em que os raios começam a sumir e em que acabam. */
const FADE = [0.9, 1.35] as const;

/** Força dos raios com o astro em `ndc` (−1 a 1 dentro da tela); 0 com ele atrás da câmera. */
export function raysVisibility(ndc: { x: number; y: number }, inFront: boolean): number {
  if (!inFront) return 0;
  return 1 - smoothstep(FADE[0], FADE[1], Math.max(Math.abs(ndc.x), Math.abs(ndc.y)));
}

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BLUR = /* glsl */ `
varying vec2 vUv;
uniform sampler2D mask;
uniform vec2 sun;
uniform float aspect;
/** Altura do olhar (y no mundo) em cada ponto da tela, no plano a 1 m: a + b·u + c·v. */
uniform vec3 climb;

void main() {
  vec2 stride = (sun - vUv) * ${REACH} / ${SAMPLES}.0;
  // Cada pixel começa num ponto diferente do passo: o ruído esconde os degraus, e o filtro o suaviza.
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 uv = vUv + stride * jitter;
  float light = 0.0;
  float total = 0.0;
  for (int i = 0; i < ${SAMPLES}; i++) {
    float weight = 1.0 - float(i) / ${SAMPLES}.0;
    vec2 away = (uv - sun) * vec2(aspect, 1.0);
    // A luz vem do céu claro em volta do astro, e só de cima do horizonte.
    float sky = step(0.0, climb.x + climb.y * uv.x + climb.z * uv.y);
    light += weight * texture2D(mask, uv).r * sky * exp(-dot(away, away) * 9.0);
    total += weight;
    uv += stride;
  }
  gl_FragColor = vec4(vec3(light / total), 1.0);
}
`;

const COMPOSITE = /* glsl */ `
varying vec2 vUv;
uniform sampler2D rays;
uniform vec3 color;
void main() {
  gl_FragColor = vec4(color * texture2D(rays, vUv).r, 1.0);
}
`;

const triangle = (): BufferGeometry => new BufferGeometry().setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

const createTarget = (depthBuffer: boolean): WebGLRenderTarget => new WebGLRenderTarget(1, 1, { depthBuffer, minFilter: LinearFilter, magFilter: LinearFilter });

/**
 * Raios crepusculares: a silhueta do navio contra o céu, em 1/4 da resolução, borrada na direção
 * do astro e somada ao quadro. O próprio objeto é o triângulo da soma, dentro da cena, então o
 * quadro continua com o MSAA nativo. Custa 5 draw calls, e nada com o astro fora da tela.
 */
export class SunRays extends Mesh<BufferGeometry, ShaderMaterial> {
  /** Desligado nos interiores e nos níveis de qualidade sem raios. */
  enabled = false;
  /** Quanto do astro o relevo encobre, de 0 a 1. */
  covered = 0;
  /** Outro passe desenha os raios, com `beam` e a cor deste. */
  taken = false;
  /** Se há raios neste quadro. */
  shining = false;
  private readonly mask = createTarget(true);
  private readonly blurred = createTarget(false);
  private readonly black = new MeshBasicMaterial({ color: 0x000000, fog: false });
  private readonly blur = new Mesh(
    triangle(),
    new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: BLUR,
      uniforms: { mask: { value: this.mask.texture }, sun: { value: new Vector2() }, aspect: { value: 1 }, climb: { value: new Vector3() } },
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    }),
  );
  private readonly size = new Vector2();
  private readonly clearColor = new Color();
  private occluders: Mesh[] = [];

  constructor() {
    super(
      triangle(),
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: COMPOSITE,
        uniforms: { rays: { value: null }, color: { value: new Color() } },
        transparent: true,
        blending: AdditiveBlending,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.material.uniforms.rays.value = this.blurred.texture;
    this.name = 'sun-rays';
    this.frustumCulled = false;
    this.blur.frustumCulled = false;
    this.renderOrder = 10;
    this.visible = false;
  }

  /** Lugar do astro na tela, proporção dela e altura do olhar. */
  get beam(): Record<'sun' | 'aspect' | 'climb', IUniform> {
    return this.blur.material.uniforms as Record<'sun' | 'aspect' | 'climb', IUniform>;
  }

  /** Memória dos alvos: cor nos dois e profundidade no da máscara, com 4 bytes cada. */
  get bytes(): number {
    return this.enabled && !this.taken ? this.mask.width * this.mask.height * 12 : 0;
  }

  setShip(ship: Object3D): void {
    for (const object of this.occluders) object.layers.disable(OCCLUDER_LAYER);
    this.occluders = OCCLUDERS.map((name) => ship.getObjectByName(name) as Mesh);
    for (const object of this.occluders) object.layers.enable(OCCLUDER_LAYER);
  }

  /** Chamar com a câmera já no lugar, antes do quadro. */
  prepare(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
    const { atmosphereSun, atmosphereGlow, atmosphereSunClear } = ATMOSPHERE_UNIFORMS;
    const direction = atmosphereSun.value;
    const forward = new Vector3(0, 0, -1).transformDirection(camera.matrixWorld);
    const ndc = direction.clone().multiplyScalar(camera.far * 0.5).add(new Vector3().setFromMatrixPosition(camera.matrixWorld)).project(camera);
    const visibility = this.enabled ? raysVisibility(ndc, forward.dot(direction) > 0.05) * atmosphereSunClear.value * (1 - this.covered) : 0;
    this.shining = visibility > 0.01;
    this.visible = this.shining && !this.taken;
    if (!this.shining) return;

    this.material.uniforms.color.value.copy(atmosphereGlow.value).multiplyScalar(STRENGTH * visibility);

    const { uniforms } = this.blur.material;
    uniforms.sun.value.set(ndc.x * 0.5 + 0.5, ndc.y * 0.5 + 0.5);
    uniforms.aspect.value = camera.aspect;
    const e = camera.matrixWorld.elements;
    const [halfX, halfY] = [camera.projectionMatrixInverse.elements[0], camera.projectionMatrixInverse.elements[5]];
    // Altura do olhar no centro e quanto ela muda por unidade de u e de v.
    const [middle, du, dv] = [-e[9], e[1] * halfX * 2, e[5] * halfY * 2];
    uniforms.climb.value.set(middle - du / 2 - dv / 2, du, dv);

    if (this.taken) return;
    renderer.getDrawingBufferSize(this.size).multiplyScalar(SCALE).ceil();
    this.mask.setSize(this.size.x, this.size.y);
    this.blurred.setSize(this.size.x, this.size.y);
    const { mask } = camera.layers;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    renderer.setClearColor(0xffffff, 1);
    camera.layers.set(OCCLUDER_LAYER);
    // As malhas que se deformam trazem a própria silhueta: um `overrideMaterial` ignoraria a forma delas.
    const own = this.occluders.map((object) => object.material);
    for (const object of this.occluders) object.material = (object.userData.mask as Material | undefined) ?? this.black;
    renderer.setRenderTarget(this.mask);
    renderer.render(scene, camera);
    this.occluders.forEach((object, i) => (object.material = own[i]));
    camera.layers.mask = mask;
    renderer.setRenderTarget(this.blurred);
    renderer.render(this.blur, camera);
    renderer.setRenderTarget(null);
    renderer.setClearColor(this.clearColor, alpha);
  }
}
