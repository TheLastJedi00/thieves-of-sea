import { Group, Mesh, PerspectiveCamera, Scene, Vector2, Vector3, Vector4, type Camera, type WebGLRenderer } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { WaterPasses } from './water-passes';

/** Renderer de mentira: anota cada render com a câmera usada e o que ela enxerga. */
class FakeRenderer {
  renders: { camera: PerspectiveCamera; visible: string[] }[] = [];
  getClearAlpha = () => 1;
  getClearColor = () => undefined;
  setClearColor = () => undefined;
  setRenderTarget = () => undefined;
  getDrawingBufferSize = (size: Vector2) => size.set(1920, 1080);
  render(scene: Scene, camera: Camera): void {
    const visible: string[] = [];
    scene.traverse((object) => {
      if (object instanceof Mesh && object.layers.test(camera.layers)) visible.push(object.name);
    });
    this.renders.push({ camera: (camera as PerspectiveCamera).clone(), visible });
    const matrices = this.renders[this.renders.length - 1].camera;
    matrices.projectionMatrix.copy((camera as PerspectiveCamera).projectionMatrix);
    matrices.matrixWorldInverse.copy(camera.matrixWorldInverse);
  }
}

const mesh = (name: string) => Object.assign(new Mesh(), { name });
const ship = () => new Group().add(mesh('hull'), mesh('sails'), mesh('rigging'), mesh('moving'));

describe('renders extras da água', () => {
  let passes: WaterPasses;
  let renderer: FakeRenderer;
  let scene: Scene;
  let camera: PerspectiveCamera;
  const render = () => passes.render(renderer as unknown as WebGLRenderer, scene, camera);

  beforeEach(() => {
    passes = new WaterPasses();
    renderer = new FakeRenderer();
    scene = new Scene();
    const [first, second] = [ship(), ship()];
    scene.add(first, second, mesh('ocean'));
    passes.setShips([first, second]);
    camera = new PerspectiveCamera(50, 16 / 9, 0.1, 1000);
    camera.position.set(20, 6, 9);
    camera.lookAt(0, 2, 0);
  });

  it('desenham só os cascos e o navio em foco, nunca o oceano', () => {
    render();
    expect(renderer.renders.map((r) => r.visible)).toEqual([['hull', 'hull'], ['hull', 'sails', 'moving']]);
    expect(camera.layers.mask).toBe(1);
  });

  it('são pulados quando desligados', () => {
    passes.enabled = false;
    render();
    expect(renderer.renders).toHaveLength(0);
    expect(passes.uniforms.waterPasses.value).toBe(0);
  });

  it('o espelho põe cada ponto refletido no mesmo lugar da tela, em qualquer quadro', () => {
    for (const height of [0, 1.5, -2]) {
      passes.mirrorHeight = height;
      render();
      camera.updateMatrixWorld();
      for (const point of [new Vector3(0, 4, 0), new Vector3(-3, 9, 2)]) {
        // A imagem do ponto está abaixo do plano, na mesma distância.
        const image = point.clone().setY(2 * height - point.y).project(camera);
        const uv = new Vector4(point.x, point.y, point.z, 1).applyMatrix4(passes.uniforms.mirrorMatrix.value);
        expect(uv.x / uv.w).toBeCloseTo(0.5 - image.x / 2, 6);
        expect(uv.y / uv.w).toBeCloseTo(0.5 + image.y / 2, 6);
      }
    }
  });

  it('partem do centro da malha do mar: longe da origem, as matrizes são as mesmas', () => {
    const matrices = () => [passes.uniforms.waterViewProjection, passes.uniforms.mirrorMatrix].flatMap(({ value }) => value.elements);
    render();
    const near = matrices();
    passes.center.set(4992, 0, -5296);
    camera.position.add(passes.center);
    render();
    matrices().forEach((value, i) => expect(value).toBeCloseTo(near[i], 6));
  });

  it('o espelho corta o que está abaixo do plano e mantém o que está acima', () => {
    for (const height of [0, 1.5, -2]) {
      passes.mirrorHeight = height;
      render();
      const mirror = renderer.renders[renderer.renders.length - 1].camera;
      const depth = (y: number) => {
        const p = new Vector4(0, y, 0, 1).applyMatrix4(mirror.matrixWorldInverse).applyMatrix4(mirror.projectionMatrix);
        return p.z / p.w;
      };
      expect(depth(height - 2)).toBeLessThan(-1);
      for (const y of [0.1, 3, 12]) {
        expect(depth(height + y)).toBeGreaterThan(-1);
        expect(depth(height + y)).toBeLessThan(1);
      }
    }
  });
});
