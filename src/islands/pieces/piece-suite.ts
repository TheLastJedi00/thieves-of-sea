import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3, type BufferGeometry } from 'three';
import { expect } from 'vitest';
import { MeshBuilder, SURFACE_LAYER_ATTRIBUTE, SURFACE_UV_ATTRIBUTE } from '../../core/mesh-builder';
import { SURFACES } from '../../textures/surfaces';
import type { SolidPiece } from '../../world/solids';
import { drawnPiece } from './drawn-piece';
import { ISLAND_CODE, MASONRY_CELLS, MASONRY_CODE, type PieceLevel } from './piece';

/** A malha de um nível de uma peça, no espaço dela. */
export function meshOf(piece: SolidPiece, level: PieceLevel): BufferGeometry {
  const b = new MeshBuilder();
  drawnPiece(piece)!.build(b, level);
  return b.toGeometry();
}

export const trianglesOf = (geometry: BufferGeometry): number => geometry.getAttribute('position').count / 3;

/**
 * Malha sem número inválido nem face sem área, com códigos de superfície que existem e a textura a 64 px/m. A
 * rocha das grutas alarga e encurva: ali, `stretch` deixa a textura esticar mais. A lava, com a textura vista de
 * cima, estica na encosta: `middle` é o menor valor do meio.
 */
export function expectSound(geometry: BufferGeometry, stretch = 1.2, middle = 0.93): void {
  for (const name of ['position', 'normal', SURFACE_UV_ATTRIBUTE]) expect(geometry.getAttribute(name).array.every(Number.isFinite), name).toBe(true);
  for (const code of new Set(geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE).array)) {
    expect(code < ISLAND_CODE ? code < SURFACES.length : code < MASONRY_CODE ? code < ISLAND_CODE + 16 : code < MASONRY_CODE + MASONRY_CELLS.length, `superfície ${code}`).toBe(true);
  }
  const [position, normal, uv] = ['position', 'normal', SURFACE_UV_ATTRIBUTE].map((name) => geometry.getAttribute(name));
  const [a, b] = [new Vector3(), new Vector3()];
  const ratios: number[] = [];
  for (let i = 0; i < position.count; i++) {
    expect(a.fromBufferAttribute(normal, i).length()).toBeCloseTo(1, 3);
    const j = i % 3 === 2 ? i - 2 : i + 1;
    const world = a.fromBufferAttribute(position, i).distanceTo(b.fromBufferAttribute(position, j));
    if (world > 0.1) ratios.push(Math.hypot(uv.getX(i) - uv.getX(j), uv.getY(i) - uv.getY(j)) / world);
  }
  ratios.sort((x, y) => x - y);
  const at = (q: number): number => ratios[Math.floor(q * (ratios.length - 1))];
  expect(at(0.5)).toBeGreaterThan(middle);
  expect(at(0.5)).toBeLessThan(1.05);
  expect(at(0.05)).toBeGreaterThan(1 / stretch);
  expect(at(0.95)).toBeLessThan(stretch);
}

/** Distância à malha num raio, ou `Infinity`. */
export function rayOn(geometry: BufferGeometry): (from: Vector3, to: Vector3) => number {
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
  const caster = new Raycaster();
  return (from, to) => {
    caster.set(from, to.clone().sub(from).normalize());
    return caster.intersectObject(mesh)[0]?.distance ?? Infinity;
  };
}

/** Todo vértice à altura do corpo fica junto de algo que barra ou apoia: o que se vê é o que se toca. */
export function expectSolid(piece: SolidPiece, geometry: BufferGeometry, slack = 0.12): void {
  const { nav, obstacles } = piece;
  const [sin, cos] = [Math.sin(piece.heading), Math.cos(piece.heading)];
  const columns = obstacles.map((o) => ({ ...o, x: (o.x - piece.x) * cos + (o.z - piece.z) * sin, z: (o.z - piece.z) * cos - (o.x - piece.x) * sin, y0: o.y0 - piece.y, y1: o.y1 - piece.y }));
  const position = geometry.getAttribute('position');
  const loose = new Set<string>();
  const rects = [...nav.blocks, ...nav.ramps.map((ramp) => ({ ...ramp, y0: -Infinity, y1: Math.max(ramp.from, ramp.to) }))];
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const held =
      rects.some((r) => x > r.x0 - slack && x < r.x1 + slack && z > r.z0 - slack && z < r.z1 + slack && y > r.y0 - slack && y < r.y1 + slack) ||
      columns.some((o) => Math.hypot(x - o.x, z - o.z) < o.radius + slack && y > o.y0 - slack && y < o.y1 + slack) ||
      nav.walls.some((w) => y > w.y0 - slack && y < w.y1 + slack && segmentDistance(x, z, w.ax, w.az, w.bx, w.bz) < slack);
    if (!held) loose.add(`${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`);
  }
  const ground = [...loose].filter((at) => Number(at.split(', ')[1]) > LOOSE);
  expect(ground).toEqual([]);
}

/** Entulho: até aqui, a partir da origem da peça, nada precisa barrar. */
const LOOSE = 0.75;

function segmentDistance(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const [dx, dz] = [bx - ax, bz - az];
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
}
