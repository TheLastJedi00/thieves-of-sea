import { v3, type MeshBuilder, type Paint, type UV } from '../../core/mesh-builder';
import { TEXELS_PER_METER, type DecalDef } from '../../textures/surfaces';
import { shipPaint } from './looks';
import type { Vector3 } from 'three';

/** Quanto se desenha: a silhueta de longe, o nível Baixo e os outros dois. */
export type Lod = 0 | 1 | 2;

/** Faces de uma caixa: minúscula, o lado menor do eixo; maiúscula, o maior. */
type Faces = string;
const ALL: Faces = 'xXyYzZ';

/** Caixa de um canto a outro, com a textura em metros no espaço dela e só as faces pedidas. `along` corre as tábuas do alto em X. */
export function slab(b: MeshBuilder, [x0, x1]: readonly [number, number], [y0, y1]: readonly [number, number], [z0, z1]: readonly [number, number], paint: Paint, faces: Faces = ALL, along = false): void {
  const face = (name: string, p: readonly Vector3[], uv: (v: Vector3) => UV): void => {
    if (faces.includes(name)) b.quad(p[0], p[1], p[2], p[3], paint, { uvs: p.map(uv) });
  };
  const at = (sx: number, sy: number, sz: number): Vector3 => v3(sx ? x1 : x0, sy ? y1 : y0, sz ? z1 : z0);
  const flat = ({ x, z }: Vector3): UV => (along ? [z, x] : [x, z]);
  // Uma peça comprida e em pé leva o veio consigo.
  const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
  const side = (across: number, up: number): UV => [across, up];
  const grain = (across: number, up: number): UV => [up, across];
  const sideX = h > 2 * d && h > 2 * w ? grain : side;
  face('Z', [at(0, 0, 1), at(1, 0, 1), at(1, 1, 1), at(0, 1, 1)], ({ x, y }) => sideX(x, y));
  face('z', [at(1, 0, 0), at(0, 0, 0), at(0, 1, 0), at(1, 1, 0)], ({ x, y }) => sideX(-x, y));
  face('X', [at(1, 0, 1), at(1, 0, 0), at(1, 1, 0), at(1, 1, 1)], ({ y, z }) => sideX(-z, y));
  face('x', [at(0, 0, 0), at(0, 0, 1), at(0, 1, 1), at(0, 1, 0)], ({ y, z }) => sideX(z, y));
  face('Y', [at(0, 1, 1), at(1, 1, 1), at(1, 1, 0), at(0, 1, 0)], flat);
  face('y', [at(0, 0, 0), at(1, 0, 0), at(1, 0, 1), at(0, 0, 1)], flat);
}

/** Caixa pelo meio da base. */
export const post = (b: MeshBuilder, x: number, z: number, width: number, depth: number, y0: number, y1: number, paint: Paint, faces: Faces = 'xXYzZ'): void =>
  slab(b, [x - width / 2, x + width / 2], [y0, y1], [z - depth / 2, z + depth / 2], paint, faces);

/** Recorte esticado num quadrilátero: canto de baixo à esquerda, e os outros contra o relógio. */
export function picture(b: MeshBuilder, corners: readonly [Vector3, Vector3, Vector3, Vector3], decal: DecalDef, paint: Paint = shipPaint(decal.surface)): void {
  const [u0, v0, u1, v1] = [decal.x, decal.y, decal.x + decal.w, decal.y + decal.h].map((px) => px / TEXELS_PER_METER);
  b.quad(...corners, paint, { uvs: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] });
}

/** Recorte de frente para -Z ou +Z, pelo meio da base. */
export function front(b: MeshBuilder, x: number, y: number, z: number, width: number, height: number, side: 1 | -1, decal: DecalDef, paint?: Paint): void {
  const half = (side * width) / 2;
  picture(b, [v3(x - half, y, z), v3(x + half, y, z), v3(x + half, y + height, z), v3(x - half, y + height, z)], decal, paint);
}

/** Peça quadrada inclinada, de um ponto a outro, sem as pontas. */
export function strut(b: MeshBuilder, from: Vector3, to: Vector3, width: number, paint: Paint, sides = 4): void {
  b.cylinder(from, to, width * Math.SQRT1_2, width * Math.SQRT1_2, sides, paint);
}

/** Tronco de pirâmide em pé, de base retangular. */
export function taper(b: MeshBuilder, [x, z]: readonly [number, number], [w0, d0]: readonly [number, number], [w1, d1]: readonly [number, number], y0: number, y1: number, paint: Paint, top = false): void {
  const ring = (w: number, d: number, y: number): Vector3[] => [v3(x - w / 2, y, z + d / 2), v3(x + w / 2, y, z + d / 2), v3(x + w / 2, y, z - d / 2), v3(x - w / 2, y, z - d / 2)];
  const [low, high] = [ring(w0, d0, y0), ring(w1, d1, y1)];
  for (let k = 0; k < 4; k++) {
    const n = (k + 1) % 4;
    const [half0, half1] = [low[k].distanceTo(low[n]) / 2, high[k].distanceTo(high[n]) / 2];
    const rise = Math.hypot(y1 - y0, k % 2 ? (w0 - w1) / 2 : (d0 - d1) / 2);
    if (half1 < 0.01) b.tri(low[k], low[n], high[k], paint, { uvs: [[-half0, y0], [half0, y0], [0, y0 + rise]] });
    else b.quad(low[k], low[n], high[n], high[k], paint, { uvs: [[-half0, y0], [half0, y0], [half1, y0 + rise], [-half1, y0 + rise]] });
  }
  if (top) b.quad(high[0], high[1], high[2], high[3], paint);
}

/** Número entre -1 e 1 que não muda de uma vez para a outra. */
export const jitter = (k: number): number => 2 * (((Math.sin(k * 127.1 + 11.7) * 43758.5453) % 1 + 1) % 1) - 1;
