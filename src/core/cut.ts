import { Plane, Vector3 } from 'three';
import type { UV } from './mesh-builder';

/** Vértice de um polígono em recorte, com o que se interpola ao dividir uma aresta. */
export interface CutVertex {
  p: Vector3;
  uv: UV;
  n: Vector3;
}

/** Volume convexo a retirar da geometria: o lado de dentro fica atrás de todos os planos. */
export type CutVolume = readonly Plane[];

/** Abaixo desta distância, em metros, o vértice conta como sobre o plano. */
const EPSILON = 1e-5;

/** Prisma retangular em volta de um vão: `width` × `height` no plano da parede e `depth` ao longo de `normal`. */
export function cutPrism(center: Vector3, normal: Vector3, width: number, height: number, depth: readonly [number, number]): CutVolume {
  const n = normal.clone().normalize();
  const right = new Vector3(0, 1, 0).cross(n).normalize();
  const up = new Vector3().crossVectors(n, right);
  const side = (axis: Vector3, offset: number) => new Plane().setFromNormalAndCoplanarPoint(axis, center.clone().addScaledVector(axis, offset));
  const back = (axis: Vector3) => axis.clone().negate();
  return [side(right, width / 2), side(back(right), width / 2), side(up, height / 2), side(back(up), height / 2), side(n, depth[1]), side(back(n), -depth[0])];
}

/** Caixa alinhada aos eixos. */
export function cutBox(min: Vector3, max: Vector3): CutVolume {
  const plane = (x: number, y: number, z: number, d: number) => new Plane(new Vector3(x, y, z), d);
  return [plane(1, 0, 0, -max.x), plane(-1, 0, 0, min.x), plane(0, 1, 0, -max.y), plane(0, -1, 0, min.y), plane(0, 0, 1, -max.z), plane(0, 0, -1, min.z)];
}

/** Divide um polígono convexo por um plano: [atrás, à frente], cada lado vazio se não houver área. */
function split(polygon: CutVertex[], plane: Plane): [CutVertex[], CutVertex[]] {
  const distances = polygon.map((v) => plane.distanceToPoint(v.p));
  if (distances.every((d) => d <= EPSILON)) return [polygon, []];
  if (distances.every((d) => d >= -EPSILON)) return [[], polygon];
  const behind: CutVertex[] = [];
  const front: CutVertex[] = [];
  polygon.forEach((a, i) => {
    const j = (i + 1) % polygon.length;
    const b = polygon[j];
    const [da, db] = [distances[i], distances[j]];
    if (da <= EPSILON) behind.push(a);
    if (da >= -EPSILON) front.push(a);
    if ((da > EPSILON && db < -EPSILON) || (da < -EPSILON && db > EPSILON)) {
      const t = da / (da - db);
      const cut = { p: a.p.clone().lerp(b.p, t), uv: [a.uv[0] + (b.uv[0] - a.uv[0]) * t, a.uv[1] + (b.uv[1] - a.uv[1]) * t] as UV, n: a.n.clone().lerp(b.n, t).normalize() };
      behind.push(cut);
      front.push(cut);
    }
  });
  return [behind, front];
}

/** O que sobra de um polígono convexo fora do volume, em polígonos convexos. Quem não o toca volta inteiro. */
export function subtract(polygon: CutVertex[], volume: CutVolume): CutVertex[][] {
  const outside: CutVertex[][] = [];
  let rest = polygon;
  for (const plane of volume) {
    const [behind, front] = split(rest, plane);
    if (behind.length === 0) return [polygon];
    if (front.length > 0) outside.push(front);
    rest = behind;
  }
  return outside;
}
