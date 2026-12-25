import { BufferGeometry, Line, Mesh, Object3D, Points } from 'three';

export interface RenderCost {
  triangles: number;
  drawCalls: number;
}

function triangleCount(geometry: BufferGeometry): number {
  const count = geometry.index ? geometry.index.count : geometry.getAttribute('position')?.count ?? 0;
  return Math.floor(count / 3);
}

/**
 * Custo estimado de renderização de um objeto e seus filhos visíveis, sem precisar de WebGL:
 * um draw call por mesh/linha/ponto com geometria não vazia (um material por objeto).
 */
export function measure(root: Object3D): RenderCost {
  const cost: RenderCost = { triangles: 0, drawCalls: 0 };
  root.traverseVisible((object) => {
    if (object instanceof Mesh) {
      const triangles = triangleCount(object.geometry);
      if (triangles === 0) return;
      cost.triangles += triangles;
      cost.drawCalls += 1;
    } else if (object instanceof Line || object instanceof Points) {
      if ((object.geometry.getAttribute('position')?.count ?? 0) > 0) cost.drawCalls += 1;
    }
  });
  return cost;
}
