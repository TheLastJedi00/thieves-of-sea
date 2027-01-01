import { AddEquation, BufferGeometry, Camera, Color, CustomBlending, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, LinearFilter, Mesh, OneMinusSrcAlphaFactor, Scene, ShaderMaterial, SrcAlphaFactor, OneFactor, WebGLRenderTarget, type BufferAttribute, type WebGLRenderer } from 'three';
import type { WakeEffects } from '../atmosphere/quality';
import { armAt, crestHeading, crestPhase, startWake, stepWake, wakeInSea, wakePath, WAKE_STEP, WAKE_TIME, type WakePoint, type WakeShip, type WakeTrail } from '../sea/wake';
import type { SeaMix } from '../sea/waves';
import type { Ocean } from './ocean';

/** Navios com esteira num mapa: os mais perto do foco. */
export const MAX_WAKES = 6;
/** Pontos de um caminho: as amostras, a proa e o meio do navio. */
const POINTS = Math.ceil(WAKE_TIME / WAKE_STEP) + 3;
/** Dois braços e a faixa da popa, com dois vértices por ponto. */
const RIBBONS = 3;
const VERTICES = POINTS * RIBBONS * 2;
export const WAKE_TRIANGLES = MAX_WAKES * RIBBONS * (POINTS - 1) * 2;
/** Força abaixo da qual um navio não pesa no mapa. */
const LEAST = 0.01;

const VERTEX = /* glsl */ `
attribute vec2 place;
attribute vec4 look;
attribute vec3 crest;
varying vec4 vLook;
varying vec3 vCrest;
void main() {
  vLook = look;
  vCrest = crest;
  gl_Position = vec4(place, 0.0, 1.0);
}
`;

/** `look`: de -1 a 1 através da fita, idade, força e se é a faixa da popa. `crest`: rumo e fase das cristas. */
const FRAGMENT = /* glsl */ `
varying vec4 vLook;
varying vec3 vCrest;
void main() {
  float across = abs(vLook.x);
  float age = vLook.y;
  vec2 slope = vec2(0.0);
  float foam;
  float share;
  if (vLook.w > 0.5) {
    share = vLook.z * (1.0 - smoothstep(0.6, 1.0, across));
    // Espuma grossa até uns 3 s atrás; depois, só manchas.
    foam = mix(1.0, 0.5, smoothstep(1.5, 4.0, age)) * (1.0 - smoothstep(4.0, 10.0, age));
  } else {
    // Cheia no meio do braço e com a beira curta: as cristas são pedaços soltos, um atrás do outro.
    share = vLook.z * (1.0 - smoothstep(0.45, 1.0, across));
    slope = vCrest.xy * -sin(vCrest.z);
    foam = smoothstep(0.1, 0.8, cos(vCrest.z)) * (1.0 - smoothstep(3.0, 12.0, age));
  }
  gl_FragColor = vec4(slope * 0.5 + 128.0 / 255.0, foam, share);
}
`;

/** Um navio que pode ter esteira neste quadro. */
export interface WakeMaker extends WakeShip {
  readonly key: string;
}

/**
 * A esteira de todos os navios, desenhada de cima num alvo pequeno em volta do foco, num draw call. A cor guarda a
 * inclinação (xy) e a espuma (z), já pesadas pela força, que fica no alfa. Sem navio em marcha por perto, não há render.
 */
export class WakeMap {
  private readonly trails = new Map<string, WakeTrail>();
  private readonly target = new WebGLRenderTarget(1, 1, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  private readonly geometry = new BufferGeometry();
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  private readonly clear = new Color();
  private settings: WakeEffects = { size: 256, reach: 96, seconds: 10, detail: false };
  private pending = false;

  constructor(private readonly ocean: Pick<Ocean, 'setWake'>) {
    const vertices = MAX_WAKES * VERTICES;
    for (const [name, size] of [['place', 2], ['look', 4], ['crest', 3]] as const) {
      const attribute = new Float32BufferAttribute(new Float32Array(vertices * size), size);
      attribute.setUsage(DynamicDrawUsage);
      this.geometry.setAttribute(name, attribute);
    }
    this.geometry.setIndex(Array.from({ length: 3 * WAKE_TRIANGLES }, () => 0));
    this.geometry.setDrawRange(0, 0);
    const mesh = new Mesh(
      this.geometry,
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        side: DoubleSide,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: SrcAlphaFactor,
        blendDst: OneMinusSrcAlphaFactor,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: OneMinusSrcAlphaFactor,
      }),
    );
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  set effects(settings: WakeEffects) {
    this.settings = settings;
    this.target.setSize(settings.size, settings.size);
  }

  get bytes(): number {
    return 4 * this.settings.size ** 2;
  }

  /** Se há esteira para desenhar neste quadro. */
  get active(): boolean {
    return this.pending;
  }

  get triangles(): number {
    return this.geometry.drawRange.count / 3;
  }

  /** Leva os caminhos adiante e monta as fitas. Chamar depois de `ocean.update`. `mixAt`: o mar no lugar de cada navio. */
  update(ships: readonly WakeMaker[], mixAt: (x: number, z: number) => SeaMix, t: number, focus: { readonly x: number; readonly z: number }): void {
    const { size, reach, seconds, detail } = this.settings;
    const seen = new Set(ships.map(({ key }) => key));
    for (const key of this.trails.keys()) if (!seen.has(key)) this.trails.delete(key);
    for (const ship of ships) {
      const trail = this.trails.get(ship.key);
      this.trails.set(ship.key, trail ? stepWake(trail, ship, t) : startWake(ship, t));
    }
    // O mapa anda em texels inteiros: parado no mundo, o desenho não treme.
    const texel = reach / size;
    const [x, z] = [Math.round(focus.x / texel) * texel, Math.round(focus.z / texel) * texel];
    const paths = ships
      .filter(({ key }) => this.trails.get(key)!.length > 0)
      .map((ship) => ({ ship, path: wakePath(this.trails.get(ship.key)!, ship, t, seconds) }))
      .map((one) => ({ ...one, away: Math.min(...one.path.map((p) => Math.max(Math.abs(p.x - x), Math.abs(p.z - z)))) }))
      .filter(({ path, away }) => away < reach * 0.75 && path.some(({ force }) => force > LEAST))
      .sort((a, b) => a.away - b.away)
      .slice(0, MAX_WAKES);
    let [vertex, index] = [0, 0];
    for (const { ship, path } of paths) {
      const chop = wakeInSea(mixAt(path[0].x, path[0].z));
      for (const ribbon of [0, -1, 1] as const) {
        const points = ribbon === 0 ? path.filter(({ away }) => away >= ship.length * 0.9) : path;
        points.forEach((point, i) => {
          this.put(vertex, point, ribbon, ship.beam, chop, x, z, reach);
          vertex += 2;
          if (i === 0) return;
          const indices = this.geometry.index!;
          for (const corner of [-4, -3, -2, -2, -3, -1]) indices.setX(index++, vertex + corner);
        });
      }
    }
    this.pending = index > 0;
    this.geometry.setDrawRange(0, index);
    if (this.pending) for (const attribute of [this.geometry.index!, ...Object.values(this.geometry.attributes)]) (attribute as BufferAttribute).needsUpdate = true;
    this.ocean.setWake(this.pending ? { texture: this.target.texture, x, z, reach, detail } : null);
  }

  /** Antes do quadro. */
  render(renderer: WebGLRenderer): void {
    if (!this.pending) return;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clear);
    renderer.setRenderTarget(this.target);
    // Direto no WebGL: a cor de limpeza do Three.js passaria pela conversão de espaço de cor.
    const gl = renderer.getContext();
    renderer.state.buffers.color.setMask(true);
    gl.clearColor(128 / 255, 128 / 255, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(null);
    // Um valor diferente do que o Three.js guarda, para ele voltar a mandar o dele.
    renderer.state.buffers.color.reset();
    renderer.setClearColor(this.clear, alpha);
  }

  /** Os dois vértices de uma fita num ponto do caminho: o de dentro e o de fora. */
  private put(vertex: number, point: WakePoint, ribbon: -1 | 0 | 1, beam: number, chop: number, x: number, z: number, reach: number): void {
    const { place, look, crest } = this.geometry.attributes as Record<string, BufferAttribute>;
    const { aheadX, aheadZ } = point;
    const arm = armAt(point.away);
    const middle = ribbon * (arm.middle + 0.15 * beam);
    const half = ribbon === 0 ? beam * (0.5 + 0.012 * point.age) : arm.half;
    const [crestX, crestZ] = ribbon === 0 ? [0, 0] : crestHeading(point, ribbon);
    for (const end of [-1, 1]) {
      const side = middle + end * half;
      const i = vertex + (end + 1) / 2;
      // Estibordo do rumo (x, z) é (-z, x).
      place.setXY(i, (point.x - aheadZ * side - x) / (reach / 2), (point.z + aheadX * side - z) / (reach / 2));
      look.setXYZW(i, end, point.age, point.force * chop, ribbon === 0 ? 1 : 0);
      crest.setXYZ(i, crestX, crestZ, ribbon === 0 ? 0 : crestPhase(point, ribbon * side));
    }
  }
}
