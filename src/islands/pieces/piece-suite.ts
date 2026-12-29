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
 * rocha das grutas alarga e encurva: ali, `stretch` deixa a textura esticar mais.
 */
export function expectSound(geometry: BufferGeometry, stretch = 1.2): void {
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
  expect(at(0.5)).toBeGreaterThan(0.93);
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
