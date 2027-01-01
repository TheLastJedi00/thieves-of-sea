import { Color, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, PerspectiveCamera, Vector3, WebGLCubeRenderTarget, type Object3D, type Texture, type WebGLRenderer } from 'three';

const SIZE = 64;
/** Nível do cubo que uma superfície toda fosca lê: 2 pixels por face. */
export const SKY_LODS = 5;

/** Para onde olha cada face, e o que fica no alto dela, na ordem do WebGL. */
const FACES: readonly (readonly [look: Vector3, up: Vector3])[] = (
  [
    [[1, 0, 0], [0, -1, 0]],
    [[-1, 0, 0], [0, -1, 0]],
    [[0, 1, 0], [0, 0, 1]],
    [[0, -1, 0], [0, 0, -1]],
    [[0, 0, 1], [0, -1, 0]],
    [[0, 0, -1], [0, -1, 0]],
  ] as const
).map(([look, up]) => [new Vector3(...look), new Vector3(...up)]);

/** O céu do jogo num cubo pequeno, com os mipmaps como rugosidade. Uma face por quadro: mudar de hora não trava. */
export class SkyCube {
  private readonly target = new WebGLCubeRenderTarget(SIZE, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false });
  private readonly camera = new PerspectiveCamera(90, 1, 0.1, 10);
  private readonly clear = new Color();
  private next = 0;

  get texture(): Texture {
    return this.target.texture;
  }

  get bytes(): number {
    return Math.round(SIZE * SIZE * 6 * 8 * 1.34);
  }

  /** Redesenha `faces` faces. `skies`: o céu e o que vai por cima dele, em ordem. */
  draw(renderer: WebGLRenderer, skies: readonly Object3D[], faces = 1): void {
    const { autoClear } = renderer;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clear);
    for (let i = 0; i < faces; i++) {
      const [look, up] = FACES[this.next];
      this.camera.up.copy(up);
      this.camera.lookAt(look);
      this.camera.updateMatrixWorld();
      renderer.setRenderTarget(this.target, this.next);
      renderer.setClearColor(0x000000, 1);
      skies.forEach((sky, k) => {
        renderer.autoClear = k === 0;
        if (sky.visible) renderer.render(sky, this.camera);
      });
      this.next = (this.next + 1) % FACES.length;
    }
    renderer.autoClear = autoClear;
    renderer.setClearColor(this.clear, alpha);
    renderer.setRenderTarget(null);
  }

  dispose(): void {
    this.target.dispose();
  }
}
