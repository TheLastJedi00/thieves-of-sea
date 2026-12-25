import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';

export type UpdateFn = (dt: number, time: number) => void;

export const SKY_COLOR = new Color('#7fb8d6');

/** Altura interna, em pixels, da renderização no modo pixelado. */
export const PIXEL_HEIGHT = 240;

/** Renderer, cena, câmera, luzes e loop de animação do visualizador. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 1000);
  readonly canvas: HTMLCanvasElement;

  private readonly updaters: UpdateFn[] = [];
  private readonly afterRender: UpdateFn[] = [];
  private lastTime = 0;
  private elapsed = 0;
  private pixelatedMode = true;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'scene-canvas';
    container.appendChild(this.canvas);

    this.scene.background = SKY_COLOR;
    this.scene.fog = new Fog(SKY_COLOR, 140, 420);

    const hemi = new HemisphereLight('#dff1ff', '#3a5466', 1.6);
    const sun = new DirectionalLight('#fff2d6', 2.2);
    sun.position.set(40, 80, 30);
    this.scene.add(hemi, sun);

    this.camera.position.set(30, 18, 30);
    this.camera.lookAt(0, 0, 0);

    new ResizeObserver(() => this.resize()).observe(container);
    this.pixelated = true;
  }

  /** Registra uma função chamada a cada frame, antes do render. */
  onUpdate(fn: UpdateFn): void {
    this.updaters.push(fn);
  }

  /** Registra uma função chamada a cada frame, logo após o render da cena. */
  onAfterRender(fn: UpdateFn): void {
    this.afterRender.push(fn);
  }

  get pixelated(): boolean {
    return this.pixelatedMode;
  }

  /**
   * No modo pixelado o canvas é renderizado com altura de PIXEL_HEIGHT e o CSS
   * (`image-rendering: pixelated`) o amplia com nearest-neighbor até a tela inteira.
   */
  set pixelated(value: boolean) {
    this.pixelatedMode = value;
    this.canvas.classList.toggle('pixelated', value);
    this.resize();
  }

  resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    if (this.pixelatedMode) {
      const internalHeight = Math.min(PIXEL_HEIGHT, Math.round(height * window.devicePixelRatio));
      const internalWidth = Math.max(1, Math.round((internalHeight * width) / height));
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(internalWidth, internalHeight, false);
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.setSize(width, height, false);
    }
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
    for (const fn of this.updaters) fn(dt, this.elapsed);
    this.renderer.render(this.scene, this.camera);
    for (const fn of this.afterRender) fn(dt, this.elapsed);
  }
}
