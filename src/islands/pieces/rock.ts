import { Vector3 } from 'three';
import { v3, type MeshBuilder, type Paint, type UV } from '../../core/mesh-builder';

/** Ponto de uma grade de rocha, com a UV em metros. */
export interface GridPoint {
  readonly p: Vector3;
  readonly uv: UV;
}

/**
 * Pele de rocha sobre uma grade de pontos, com normais suaves. As faces olham para `(i + 1) × (j + 1)`: para o
 * outro lado, inverta a ordem das linhas. `open` diz as células que faltam.
 */
export function rockSkin(b: MeshBuilder, grid: readonly (readonly GridPoint[])[], paint: Paint, closed = false, open: (i: number, j: number) => boolean = () => false): void {
  const normals = grid.map((row) => row.map(() => new Vector3()));
  const [across, along, face] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < grid.length - 1; i++) {
    for (let j = 0; j < grid[i].length - 1; j++) {
      across.subVectors(grid[i + 1][j + 1].p, grid[i][j].p);
      along.subVectors(grid[i][j + 1].p, grid[i + 1][j].p);
      face.crossVectors(across, along);
      for (const [di, dj] of [[0, 0], [1, 0], [1, 1], [0, 1]]) normals[i + di][j + dj].add(face);
    }
  }
  // Numa volta inteira, a primeira e a última coluna são a mesma aresta.
  if (closed) for (const row of normals) row[row.length - 1].copy(row[0].add(row[row.length - 1]));
  for (const row of normals) for (const n of row) if (n.lengthSq() > 0) n.normalize();
    else n.set(0, 1, 0);
  for (let i = 0; i < grid.length - 1; i++) {
    for (let j = 0; j < grid[i].length - 1; j++) {
      if (open(i, j)) continue;
      const cells = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      const [a, c, d, e] = cells.map(([ci, cj]) => grid[ci][cj]);
      const [na, nc, nd, ne] = cells.map(([ci, cj]) => normals[ci][cj]);
      if (triangleArea(a.p, c.p, d.p) > 1e-4) b.tri(a.p, c.p, d.p, paint, { uvs: [a.uv, c.uv, d.uv], normals: [na, nc, nd] });
      if (triangleArea(a.p, d.p, e.p) > 1e-4) b.tri(a.p, d.p, e.p, paint, { uvs: [a.uv, d.uv, e.uv], normals: [na, nd, ne] });
    }
  }
}

const [_u, _v] = [new Vector3(), new Vector3()];
const triangleArea = (a: Vector3, b: Vector3, c: Vector3): number => _u.subVectors(b, a).cross(_v.subVectors(c, a)).length() / 2;

/** Distância acumulada ao longo de uma fila de pontos. */
export function lengths(points: readonly Vector3[]): number[] {
  const out = [0];
  for (let i = 1; i < points.length; i++) out.push(out[i - 1] + points[i].distanceTo(points[i - 1]));
  return out;
}

/** Pedra solta: um tonel irregular, de lado quase a prumo e tampa arredondada, com o pé enterrado. */
export function boulder(b: MeshBuilder, base: Vector3, radius: number, height: number, sides: number, jitter: (...at: readonly number[]) => number, paint: Paint): void {
  const rings = [[1.02, 0], [1.08, 0.45], [0.92, 0.8], [0.5, 1]];
  const points = rings.map(([wide, up], ring) =>
    Array.from({ length: sides }, (_, k) => {
      const angle = (2 * Math.PI * (k + 0.35 * jitter(ring, k))) / sides;
      const away = radius * wide * (0.84 + 0.2 * jitter(ring, k, 1));
      return v3(base.x + away * Math.cos(angle), base.y + height * up * (ring < 2 ? 1 : 0.94 + 0.12 * jitter(ring, k, 2)), base.z + away * Math.sin(angle));
    }),
  );
  const top = v3(base.x, base.y + height * 1.04, base.z);
  const rows = points.map((row) => [...row, row[0]]);
  const around = rows.map(lengths);
  let rise = 0;
  const grid = rows.map((row, ring) => {
    if (ring > 0) rise += row[0].distanceTo(rows[ring - 1][0]);
    return row.map((p, k): GridPoint => ({ p, uv: [around[1][k], rise] }));
  });
  rockSkin(b, grid, paint, true);
  const last = rows[rows.length - 1];
  for (let k = 0; k < sides; k++) b.tri(top, last[k + 1], last[k], paint);
}
