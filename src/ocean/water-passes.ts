import {
  Color,
  DepthTexture,
  HalfFloatType,
  Matrix4,
  NearestFilter,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';

/** Camada de visibilidade do que aparece por baixo da água. As luzes da cena precisam estar nela. */
const SUBMERGED_LAYER = 1;

/** Altura máxima dos alvos, em pixels: a água é pixelada, então a baixa resolução não se nota. */
const TARGET_HEIGHT = 360;
const TOUCH_TARGET_HEIGHT = 240;
const targetHeight = (): number => (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches ? TOUCH_TARGET_HEIGHT : TARGET_HEIGHT);

const createTarget = (depth: boolean): WebGLRenderTarget => {
  // Meio float: guarda a luz linear da cena sem faixas nos tons escuros.
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter });
  if (depth) target.depthTexture = new DepthTexture(1, 1, UnsignedIntType);
  return target;
};

/**
 * Renders extras da água, em baixa resolução, antes do quadro: os cascos com profundidade,
 * para a transparência. Só entram objetos marcados por `setShips`, nunca o oceano.
 */
export class WaterPasses {
  /** Desligue nas câmeras que não veem o mar. */
  enabled = true;
  private readonly submerged = createTarget(true);
  private readonly size = new Vector2();
  private readonly clearColor = new Color();
  private marked: Object3D[] = [];

  readonly uniforms = {
    submergedMap: { value: this.submerged.texture },
    submergedDepth: { value: this.submerged.depthTexture },
    /** 1 com os renders extras em dia; 0 sem eles. */
    waterPasses: { value: 0 },
    waterViewProjection: { value: new Matrix4() },
    waterDepthRange: { value: new Vector2(0.1, 1000) },
  };

  setShips(ships: readonly Object3D[]): void {
    for (const object of this.marked) object.layers.disable(SUBMERGED_LAYER);
    this.marked = ships.map((ship) => ship.getObjectByName('hull')).filter((hull) => hull !== undefined);
    for (const object of this.marked) object.layers.enable(SUBMERGED_LAYER);
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
    const active = this.enabled && this.marked.length > 0;
    this.uniforms.waterPasses.value = active ? 1 : 0;
    if (!active) return;
    this.resize(renderer, camera);

    camera.updateMatrixWorld();
    this.uniforms.waterViewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.uniforms.waterDepthRange.value.set(camera.near, camera.far);

    // Sem o céu de fundo: onde não há navio, o alvo fica transparente.
    const { background } = scene;
    const { mask } = camera.layers;
    const clearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    scene.background = null;
    renderer.setClearColor(0x000000, 0);

    camera.layers.set(SUBMERGED_LAYER);
    renderer.setRenderTarget(this.submerged);
    renderer.render(scene, camera);

    camera.layers.mask = mask;
    renderer.setRenderTarget(null);
    renderer.setClearColor(this.clearColor, clearAlpha);
    scene.background = background;
  }

  private resize(renderer: WebGLRenderer, camera: PerspectiveCamera): void {
    const height = Math.min(targetHeight(), renderer.getDrawingBufferSize(this.size).y);
    const width = Math.max(1, Math.round(height * camera.aspect));
    this.submerged.setSize(width, height);
  }
}
