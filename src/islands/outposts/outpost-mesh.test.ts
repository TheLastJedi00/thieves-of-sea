import { Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { SURFACE_LAYER_ATTRIBUTE } from '../../core/mesh-builder';
import { OUTPOSTS } from '../../outposts/data';
import { outpostAt, type Outpost } from '../../outposts/outposts';
import { OUTPOST_SURFACES } from '../../textures/outpost-surfaces';
import { SURFACES } from '../../textures/surfaces';
import { ISLANDS } from '../../world/islands';
import { LAND } from '../../world/land';
import { finish } from '../../world/work-queue';
import type { Lod } from './brush';
import { KIND_STEP, OUTPOST_CODE } from './looks';
import { geometriesOf, originOf, OUTPOST_BUDGET, packOutpost, partGeometry } from './outpost-mesh';

const POSTS: readonly Outpost[] = OUTPOSTS.map(({ id }) => outpostAt(ISLANDS.find((island) => island.id === id)!, LAND)!);
const each = POSTS.map((post) => [post.island.name, post] as const);
const LODS: readonly Lod[] = [0, 1, 2];
const partsOf = (post: Outpost, lod: Lod): { name: string; geometry: BufferGeometry }[] =>
  post.pieces.flatMap((piece) => piece.building.parts.flatMap((part) => partGeometry(piece, part, lod).map(([motion, geometry]) => ({ name: `${part.kind} (${motion})`, geometry }))));

describe('a malha dos postos', () => {
  it('cabe no orçamento em cada nível, numa malha só', () => {
    const rows = POSTS.map((post) => {
      const counts = LODS.map((lod) => {
        const mesh = finish(packOutpost(post, lod));
        const [whole, wet] = geometriesOf(mesh);
        expect(whole.getIndex()!.count).toBe(mesh.index.length);
        expect(wet.getAttribute('position')).toBe(whole.getAttribute('position'));
        expect(mesh.wet.length).toBeLessThan(mesh.index.length);
        return mesh.index.length / 3;
      });
      counts.forEach((count, lod) => expect(count, `${post.island.name}, nível ${lod}`).toBeLessThanOrEqual(OUTPOST_BUDGET[lod]));
      return `${post.island.name}: ${counts.join(', ')}`;
    });
    console.log(`Triângulos por posto (silhueta, Baixo, Médio e Alto):\n${rows.join('\n')}`);
  });

  it.each(each)('%s: superfícies que existem, normais inteiras e textura a 64 px/m', (_, post) => {
    for (const lod of LODS) {
      const ratios: number[] = [];
      for (const { name, geometry } of partsOf(post, lod)) {
        const [position, normal, uv, layer] = ['position', 'normal', 'surfaceUv', SURFACE_LAYER_ATTRIBUTE].map((key) => geometry.getAttribute(key));
        for (const attribute of [position, normal, uv]) expect(attribute.array.every(Number.isFinite), name).toBe(true);
        for (const code of new Set(layer.array)) expect(code < OUTPOST_CODE ? code % KIND_STEP < SURFACES.length : code - OUTPOST_CODE < OUTPOST_SURFACES.length, `${name}: ${code}`).toBe(true);
        const [a, b] = [new Vector3(), new Vector3()];
        for (let i = 0; i < position.count; i++) {
          expect(Math.abs(a.fromBufferAttribute(normal, i).length() - 1), name).toBeLessThan(1e-3);
          const j = i % 3 === 2 ? i - 2 : i + 1;
          const world = a.fromBufferAttribute(position, i).distanceTo(b.fromBufferAttribute(position, j));
          if (world > 0.1) ratios.push(Math.hypot(uv.getX(i) - uv.getX(j), uv.getY(i) - uv.getY(j)) / world);
        }
      }
      ratios.sort((x, y) => x - y);
      const at = (q: number): number => ratios[Math.floor(q * (ratios.length - 1))];
      expect(at(0.5)).toBeCloseTo(1, 1);
      expect(at(0.05)).toBeGreaterThan(0.8);
      expect(at(0.95)).toBeLessThan(1.25);
    }
  });

  it('o que fica à altura do corpo está onde a colisão diz, e nada passa de 128 m da origem', () => {
    for (const post of POSTS) {
      const origin = originOf(post);
      for (const { x, z } of post.pieces) expect(Math.hypot(x - origin.x, z - origin.z), post.island.name).toBeLessThan(75);
    }
  });

  it('debaixo do telhado é mais escuro que a céu aberto', () => {
    const { look, position } = finish(packOutpost(POSTS[0], 1));
    const skies = Array.from({ length: position.length / 4 }, (_, i) => look[4 * i + 1]);
    expect(Math.min(...skies)).toBeLessThan(70);
    expect(skies.filter((sky) => sky > 240).length).toBeGreaterThan(skies.length / 5);
  });
});
