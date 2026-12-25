import { BoxGeometry, BufferGeometry, Group, LineBasicMaterial, LineSegments, Mesh, Vector3 } from 'three';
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

  it('ignora objetos invisíveis e geometrias vazias', () => {
    const group = new Group();
    const hidden = new Mesh(new BoxGeometry());
    hidden.visible = false;
    group.add(hidden, new Mesh(new BufferGeometry()));
    expect(measure(group)).toEqual({ triangles: 0, drawCalls: 0 });
  });
});
