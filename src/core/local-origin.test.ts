import { BufferAttribute, Matrix4, Object3D, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ORIGIN_REACH, recenter } from './local-origin';
import { transformSingle } from './single-precision';

const setup = () => {
  const mesh = new Object3D();
  const origin = new BufferAttribute(new Float32Array(6), 3);
  const at = (i: number) => new Vector3().fromBufferAttribute(origin, i).add(mesh.position);
  return { mesh, origin, at };
};

describe('centro das partículas', () => {
  it('só muda longe do foco, e nada sai do lugar no mundo', () => {
    const { mesh, origin, at } = setup();
    origin.setXYZ(0, 100.25, 3, -40.5);
    recenter(mesh, origin, { x: ORIGIN_REACH - 1, z: 0 });
    expect(mesh.position.x).toBe(0);
    recenter(mesh, origin, { x: 300.7, z: -900.2 });
    expect(mesh.position.toArray()).toEqual([301, 0, -900]);
    expect(at(0).toArray()).toEqual([100.25, 3, -40.5]);
    recenter(mesh, origin, { x: 310, z: -905 });
    expect(mesh.position.toArray()).toEqual([301, 0, -900]);
  });

  it('nas quinas do mapa, a partícula fica firme na tela; com a posição absoluta, tremeria', () => {
    const { mesh, origin } = setup();
    let [local, absolute] = [0, 0];
    for (const [cx, cz] of [[5000, 5000], [-5300, 5000], [5000, -5300], [-5000, -5000]]) {
      recenter(mesh, origin, { x: cx, z: cz });
      mesh.updateMatrixWorld();
      const camera = new PerspectiveCamera(75, 1, 0.1, 1000);
      for (let i = 0; i < 200; i++) {
        camera.position.set(cx + 0.137 * i, 3, cz - 0.0713 * i);
        camera.rotation.set(0.1 * Math.sin(i), i * 0.37, 0, 'YXZ');
        camera.updateMatrixWorld();
        const point = new Vector3(0.21, -0.15, -0.6).applyMatrix4(camera.matrixWorld);
        const exact = point.clone().applyMatrix4(camera.matrixWorldInverse);
        const view = new Matrix4().multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
        local = Math.max(local, transformSingle(view, point.clone().sub(mesh.position)).distanceTo(exact));
        absolute = Math.max(absolute, transformSingle(camera.matrixWorldInverse, point).distanceTo(exact));
      }
    }
    expect(local).toBeLessThan(5e-5);
    expect(absolute).toBeGreaterThan(5e-4);
  });
});
