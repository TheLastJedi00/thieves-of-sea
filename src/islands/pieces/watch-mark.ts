import type { Vector3 } from 'three';
import type { MeshBuilder, UV } from '../../core/mesh-builder';
import { masonryPaint } from './piece';

/** Um traço: a barra de `a` a `b`, com a grossura dada, cortada na vertical para emendar na seguinte. */
const stroke = ([ax, ay]: UV, [bx, by]: UV, thick: number): readonly UV[] => [[ax, ay - thick / 2], [bx, by - thick / 2], [bx, by + thick / 2], [ax, ay + thick / 2]];
const line = (points: readonly UV[], thick: number): (readonly UV[])[] => points.slice(1).map((to, i) => stroke(points[i], to, thick));

/** O símbolo dos vigias do norte, em pedras de um metro: um olho aberto sobre três ondas. */
export const WATCH_MARK: readonly (readonly UV[])[] = [
  ...line([[0.06, 0.72], [0.28, 0.89], [0.5, 0.94], [0.72, 0.89], [0.94, 0.72]], 0.075),
  ...line([[0.06, 0.7], [0.3, 0.55], [0.5, 0.51], [0.7, 0.55], [0.94, 0.7]], 0.075),
  [[0.5, 0.6], [0.62, 0.725], [0.5, 0.85], [0.38, 0.725]],
  ...[0.34, 0.2, 0.06].flatMap((y) => line([[0.08, y], [0.29, y + 0.07], [0.5, y], [0.71, y + 0.07], [0.92, y]], 0.06)),
];
/** Pedra clara, incrustada na escura. */
const PALE = '#d3cfbd';

/** Desenha o símbolo; `at` leva um ponto do metro quadrado dele à face, já com o relevo. */
export function watchMark(b: MeshBuilder, at: (uv: UV) => Vector3): void {
  const pale = masonryPaint('slab', PALE);
  for (const [p, q, r, s] of WATCH_MARK) b.quad(at(p), at(q), at(r), at(s), pale);
}
