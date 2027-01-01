import { PCFShadowMap, PerspectiveCamera, Scene, WebGLRenderer, type Object3D } from 'three';
import { Lighting } from '../lighting/lighting';
import { installToneMapping } from '../lighting/tone-mapping';
import type { RoomId } from '../ships/layout';
import type { LampUniforms } from '../textures/surface-material';
import type { GpuTimer } from './gpu-timer';
import { VIEW_RANGE } from './view-range';

export type UpdateFn = (dt: number, time: number) => void;

/** Escalas de render disponíveis: frações da resolução nativa, só para desempenho. */
export const RENDER_SCALES = [1, 0.75, 0.5] as const;
export type RenderScale = (typeof RENDER_SCALES)[number];

/** Densidade máxima de pixels: menor em telas de toque, onde a GPU costuma ser mais fraca. */
export const maxPixelRatio = (): number => (window.matchMedia('(pointer: coarse)').matches ? 1.5 : 2);

/** O cômodo de um navio, com as luminárias dele. */
export interface LitRoom {
  readonly id: RoomId;
  readonly ship: Object3D;
  readonly lamps: LampUniforms;
}

/** Quem leva a cena à tela no lugar do render direto (nível Ultra). */
export interface FrameOutput {
  /** Memória dos alvos de render. */
  readonly bytes: number;
  /** O cômodo do navio em que está quem olha: os lampiões dele têm luz no ar. */
  room: LitRoom | null;
  /** Desfoque de movimento. */
  blur: boolean;
  /** Ainda não está pronto: a imagem anterior fica na tela, e o mundo segue. */
  readonly waiting: boolean;
  render(): void;
  dispose(): void;
}

/** Renderer, cena, câmera, iluminação e loop de animação do visualizador. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly lighting = new Lighting();
  /** Mede o quadro enquanto as estatísticas estão à vista. */
  gpu: GpuTimer | null = null;
  /** `null` = direto na tela, com o MSAA nativo. */
  output: FrameOutput | null = null;
  readonly camera = new PerspectiveCamera(50, 1, VIEW_RANGE.near, VIEW_RANGE.far);
  readonly canvas: HTMLCanvasElement;

  private readonly updaters: UpdateFn[] = [];
  private readonly beforeRender: UpdateFn[] = [];
  private readonly afterRender: UpdateFn[] = [];
  private lastTime = 0;
  private elapsed = 0;
  private scale: RenderScale = 1;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'scene-canvas';
    container.appendChild(this.canvas);
    // Um quadro tem vários renders (a água tem os seus): as contagens só zeram no começo dele.
    this.renderer.info.autoReset = false;

    this.renderer.toneMapping = installToneMapping();
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    // O quadro tem até três renders, e o mapa de sombras vale para todos: um pedido por quadro.
    this.renderer.shadowMap.autoUpdate = false;
    this.scene.add(this.lighting);

    this.camera.position.set(30, 18, 30);
    this.camera.lookAt(0, 0, 0);

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
  }

  /** Registra uma função chamada a cada frame, antes do render. */
  onUpdate(fn: UpdateFn): void {
    this.updaters.push(fn);
  }

  /** Registra uma função chamada depois das atualizações, com a câmera já no lugar (renders extras). */
  onBeforeRender(fn: UpdateFn): void {
    this.beforeRender.push(fn);
  }

  /** Registra uma função chamada a cada frame, logo após o render da cena. */
  onAfterRender(fn: UpdateFn): void {
    this.afterRender.push(fn);
  }

  get renderScale(): RenderScale {
    return this.scale;
  }

  /** Renderiza em uma fração da resolução; o navegador amplia o canvas com filtragem suave. */
  set renderScale(value: RenderScale) {
    this.scale = value;
    this.resize();
  }

  /** Pixels renderizados por pixel CSS (densidade limitada × escala de render). */
  get pixelRatio(): number {
    return this.renderer.getPixelRatio();
  }

  resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio()) * this.scale);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  start(): void {
    this.renderer.setAnimationLoop((now: number) => this.frame(now / 1000));
  }

  private frame(now: number): void {
    const dt = this.lastTime === 0 ? 0 : Math.min(now - this.lastTime, 0.1);
    this.lastTime = now;
    this.elapsed += dt;
    this.renderer.info.reset();
    for (const fn of this.updaters) fn(dt, this.elapsed);
    this.lighting.setCamera(this.camera);
    if (this.output?.waiting) return;
    this.renderer.shadowMap.needsUpdate = true;
    const { gpu } = this;
    gpu?.begin();
    for (const fn of this.beforeRender) fn(dt, this.elapsed);
    if (this.output) this.output.render();
    else this.renderer.render(this.scene, this.camera);
    gpu?.end();
    for (const fn of this.afterRender) fn(dt, this.elapsed);
  }
}
