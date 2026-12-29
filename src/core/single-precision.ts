import { Vector3, type Matrix4 } from 'three';

/** Matriz × ponto em precisão simples, como na GPU: mede, nos testes, o erro longe do centro do mapa. */
export function transformSingle(matrix: Matrix4, { x, y, z }: Vector3): Vector3 {
  const f = Math.fround;
  const e = matrix.elements.map(f);
  const row = (i: number): number => f(f(f(f(e[i] * f(x)) + f(e[i + 4] * f(y))) + f(e[i + 8] * f(z))) + e[i + 12]);
  return new Vector3(row(0), row(1), row(2));
}
