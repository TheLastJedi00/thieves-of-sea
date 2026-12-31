import {
  Color,
  DepthTexture,
  HalfFloatType,
  Matrix4,
  NearestFilter,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
  PerspectiveCamera,
  Plane,
  Vector3,
  Vector4,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from 'three';

/** Camadas de visibilidade do que aparece por baixo da água e no reflexo. As luzes da cena precisam estar nelas. */
export const SUBMERGED_LAYER = 1;
const MIRROR_LAYER = 2;
/**
 * Quanto do navio abaixo do plano do espelho ainda é refletido, em metros: nos vales, a água
 * encosta no casco abaixo da altura média, e o reflexo precisa começar ali.
 */
const MIRROR_MARGIN = 1.2;
const UP = new Vector3(0, 1, 0);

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
 * para a transparência, e o navio em foco espelhado, para o reflexo. Só entram objetos
 * marcados por `setShips`, nunca o oceano.
 */
export class WaterPasses {
  /** Desligue nas câmeras que não veem o mar. */
  enabled = true;
  /** Altura do plano do espelho: a média da água sob o navio em foco. */
  mirrorHeight = 0;
  /** Centro da malha do mar: as matrizes da água partem dele, para a GPU só ver coordenadas pequenas. */
  readonly center = new Vector3();
  private readonly submerged = createTarget(true);
  private readonly mirror = createTarget(false);
  private readonly mirrorCamera = new PerspectiveCamera();
  private readonly size = new Vector2();
  private readonly clearColor = new Color();
  private hulls: Object3D[] = [];
  private mirrored: Object3D[] = [];

  readonly uniforms = {
    submergedMap: { value: this.submerged.texture },
    submergedDepth: { value: this.submerged.depthTexture },
    mirrorMap: { value: this.mirror.texture },
    /** Leva um ponto, a partir de `center`, à posição (homogênea) no alvo do espelho. */
    mirrorMatrix: { value: new Matrix4() },
    /** 1 com os renders extras em dia; 0 sem eles. */
    waterPasses: { value: 0 },
    waterViewProjection: { value: new Matrix4() },
    /** Perto e longe da câmera do quadro. */
    waterDepthRange: { value: new Vector2() },
  };

  /** O navio do jogador é o primeiro, e só ele entra nos dois renders: os outros custariam um a mais cada. O cordame fica fora dos dois renders. */
  setShips(ships: readonly Object3D[]): void {
    for (const object of this.hulls) object.layers.disable(SUBMERGED_LAYER);
    for (const object of this.mirrored) object.layers.disable(MIRROR_LAYER);
    const parts = (ship: Object3D | undefined, names: string[]) => names.map((name) => ship?.getObjectByName(name)).filter((part) => part !== undefined);
    this.hulls = parts(ships[0], ['hull']);
    this.mirrored = parts(ships[0], ['hull', 'sails', 'moving']);
    for (const object of this.hulls) object.layers.enable(SUBMERGED_LAYER);
    for (const object of this.mirrored) object.layers.enable(MIRROR_LAYER);
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
    const active = this.enabled && this.hulls.length > 0;
    this.uniforms.waterPasses.value = active ? 1 : 0;
    if (!active) return;
    this.resize(renderer, camera);

    camera.updateMatrixWorld();
    this.uniforms.waterViewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.toWorld());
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

    this.placeMirrorCamera(camera);
    renderer.setRenderTarget(this.mirror);
    renderer.render(scene, this.mirrorCamera);

    camera.layers.mask = mask;
    renderer.setRenderTarget(null);
    renderer.setClearColor(this.clearColor, clearAlpha);
    scene.background = background;
  }

  /** Compila `sample` para a tela e para os alvos daqui, que pedem outros programas. Não bloqueia: a promessa espera a GPU. */
  async compile(renderer: WebGLRenderer, sample: Object3D, scene: Scene, camera: PerspectiveCamera): Promise<void> {
    const shown = renderer.compileAsync(sample, camera, scene);
    renderer.setRenderTarget(this.submerged);
    const auxiliary = renderer.compileAsync(sample, camera, scene);
    renderer.setRenderTarget(null);
    await Promise.all([shown, auxiliary]);
  }

  private toWorld = (): Matrix4 => new Matrix4().makeTranslation(this.center);

  private resize(renderer: WebGLRenderer, camera: PerspectiveCamera): void {
    const height = Math.min(targetHeight(), renderer.getDrawingBufferSize(this.size).y);
    const width = Math.max(1, Math.round(height * camera.aspect));
    this.submerged.setSize(width, height);
    this.mirror.setSize(width, height);
  }

  /** Põe a câmera do espelho abaixo do plano da água, vendo o navio como a água o vê. */
  private placeMirrorCamera(camera: PerspectiveCamera): void {
    const mirror = this.mirrorCamera;
    const height = this.mirrorHeight;
    const reflect = (v: Vector3): Vector3 => v.setY(2 * height - v.y);
    mirror.position.copy(reflect(new Vector3().setFromMatrixPosition(camera.matrixWorld)));
    const target = reflect(new Vector3(0, 0, -1).applyMatrix4(camera.matrixWorld));
    mirror.up.set(0, 1, 0).transformDirection(camera.matrixWorld).reflect(UP);
    mirror.lookAt(target);
    mirror.near = camera.near;
    mirror.far = camera.far;
    mirror.layers.set(MIRROR_LAYER);
    mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(camera.projectionMatrix);

    // Antes do corte oblíquo, que só mexe na profundidade. De recorte (−1 a 1) para textura (0 a 1).
    this.uniforms.mirrorMatrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(mirror.projectionMatrix)
      .multiply(mirror.matrixWorldInverse)
      .multiply(this.toWorld());

    // Projeção oblíqua (Lengyel): o plano próximo passa a ser o da água, e o que está abaixo some.
    const plane = new Plane(UP.clone(), MIRROR_MARGIN - height).applyMatrix4(mirror.matrixWorldInverse);
    const clip = new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = mirror.projectionMatrix.elements;
    const corner = new Vector4((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(corner));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1;
    e[14] = clip.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  }
}
