import { BoxGeometry, BufferGeometry, Group, InstancedBufferGeometry, InstancedMesh, LineBasicMaterial, LineSegments, Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { measure } from './measure';

describe('measure', () => {
  it('soma triângulos e draw calls de meshes e linhas', () => {
    const group = new Group();
    group.add(new Mesh(new BoxGeometry()));
    group.add(new Mesh(new BoxGeometry().toNonIndexed()));
    group.add(new LineSegments(new BufferGeometry().setFromPoints([new Vector3(), new Vector3(1, 0, 0)]), new LineBasicMaterial()));
    expect(measure(group)).toEqual({ triangles: 24, drawCalls: 3 });
  });

  it('conta cada instância, em um só draw call', () => {
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(new BoxGeometry().index);
    geometry.instanceCount = 5;
    const [own, meshes] = [new Mesh(geometry), new InstancedMesh(new BoxGeometry(), undefined, 3)];
    expect(measure(own)).toEqual({ triangles: 60, drawCalls: 1 });
    expect(measure(meshes)).toEqual({ triangles: 36, drawCalls: 1 });
    meshes.count = 0;
    expect(measure(meshes)).toEqual({ triangles: 0, drawCalls: 0 });
  });

  it('ignora objetos invisíveis e geometrias vazias', () => {
    const group = new Group();
    const hidden = new Mesh(new BoxGeometry());
    hidden.visible = false;
    group.add(hidden, new Mesh(new BufferGeometry()));
    expect(measure(group)).toEqual({ triangles: 0, drawCalls: 0 });
  });
});
