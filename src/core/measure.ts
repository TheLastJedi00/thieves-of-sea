import { BufferGeometry, InstancedBufferGeometry, InstancedMesh, Line, Mesh, Object3D, Points } from 'three';

export interface RenderCost {
  triangles: number;
  drawCalls: number;
}

function triangleCount(geometry: BufferGeometry): number {
  const count = geometry.index ? geometry.index.count : geometry.getAttribute('position')?.count ?? 0;
  // Um buffer de tamanho fixo pode estar só em parte em uso.
  const { start, count: drawn } = geometry.drawRange;
  return Math.floor(Math.max(0, Math.min(count - start, drawn)) / 3);
}

/** Quantas vezes a malha é desenhada no mesmo draw call. */
function instancesOf(mesh: Mesh): number {
  if (mesh instanceof InstancedMesh) return mesh.count;
  return mesh.geometry instanceof InstancedBufferGeometry ? mesh.geometry.instanceCount : 1;
}

/**
 * Custo estimado de renderização de um objeto e seus filhos visíveis, sem precisar de WebGL:
 * um draw call por mesh/linha/ponto com geometria não vazia (um material por objeto). Cada instância de uma
 * malha instanciada conta os seus triângulos.
 */
export function measure(root: Object3D): RenderCost {
  const cost: RenderCost = { triangles: 0, drawCalls: 0 };
  root.traverseVisible((object) => {
    if (object instanceof Mesh) {
      const triangles = triangleCount(object.geometry) * instancesOf(object);
      if (triangles === 0) return;
      cost.triangles += triangles;
      cost.drawCalls += 1;
    } else if (object instanceof Line || object instanceof Points) {
      if ((object.geometry.getAttribute('position')?.count ?? 0) > 0) cost.drawCalls += 1;
    }
  });
  return cost;
}
