import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { measure } from '../../core/measure';
import { v3, type MeshBuilder } from '../../core/mesh-builder';
import { SUBMERGED_LAYER } from '../../ocean/water-passes';
import { PAINTS } from '../../ships/paints';
import { IslandTextures } from '../../textures/island-textures';
import { ISLANDS } from '../../world/islands';
import type { HoleBox } from '../../world/solids';
import { finish } from '../../world/work-queue';
import type { Seen } from '../loader';
import { reachOf } from '../sight';
import { packPiece, PIECE_STEPS } from './packed-mesh';
import { islandPaint, MASONRY_CODE, masonryPaint, type IslandPiece, type PieceLevel } from './piece';
import { PIECE_BYTES, Pieces } from './pieces';
import { Slab } from './slab';

const isle = ISLANDS.find(({ id }) => id === 'papagaio-rei')!;
const textures = new IslandTextures();

/** Caixa de 4 m, com `4 - 2 × nível` tampas a mais, para os níveis terem contas diferentes. */
const cube = (id: string, dx: number, extra: Partial<IslandPiece> = {}): IslandPiece => ({
  id: `${isle.id}.${id}`, island: isle.id, kind: 'rock', x: isle.x + dx, y: 3, z: isle.z, heading: 0.5, obstacles: [], holes: [],
  nav: { floors: [], ramps: [], walls: [], blocks: [{ x0: -2, x1: 2, z0: -2, z1: 2, y0: 0, y1: 4 }] },
  build(b: MeshBuilder, level: PieceLevel) {
    b.box(v3(0, 2, 0), v3(4, 4, 4), islandPaint('islandRock', '#8b8070'));
    for (let i = level; i < 2; i++) b.box(v3(0, 4.5 + i, 0), v3(1, 1, 1), masonryPaint('slab', '#c9bda0'));
  },
  ...extra,
});

function setUp(pieces: IslandPiece[]) {
  const seen: Seen[] = ISLANDS.map((island) => ({ island, away: Infinity, forms: [null, null, null] }));
  const group = new Pieces(seen, { piecesOf: (island) => (island === isle ? pieces : []) }, textures.uniforms, () => 0);
  const opened: (readonly HoleBox[])[] = [];
  group.onHoles = (holes) => opened.push(holes);
  /** Olha do ponto a `dx` metros a leste da ilha, com tudo já carregado. */
  const look = (dx: number, options: { detail?: number; farthest?: number } = {}): void => {
    const eye = new Vector3(isle.x + dx, 5, isle.z);
    for (const one of seen) (one as { away: number }).away = Math.max(0, Math.hypot(eye.x - one.island.x, eye.z - one.island.z) - one.island.radius);
    const view = { eye, detail: 40, farthest: 5000, bedReach: 150, sightOf: () => 1, ...options };
    for (let i = 0; i < 40; i++) {
      group.update(view, eye, 0.1);
      group.run(1e9);
      if (group.pending === 0 && i > 2) break;
    }
  };
  const triangles = (): number => group.stats.triangles;
  return { group, look, triangles, opened };
}

describe('malha empacotada', () => {
  it('gira a peça para o rumo dela, une vértices iguais e guarda o código da superfície', () => {
    const mesh = finish(packPiece(cube('caixa', 0, { heading: Math.PI / 2, build: (b) => b.quad(v3(0, 0, -3), v3(1, 0, -3), v3(1, 1, -3), v3(0, 1, -3), masonryPaint('column', '#ffffff')) })));
    expect(mesh.vertices).toBe(4);
    expect(mesh.levels.map((own) => own.length)).toEqual([6, 6, 0]);
    // De frente para leste, o -Z da peça vira +X.
    expect(mesh.position[0] / PIECE_STEPS).toBeCloseTo(3);
    expect(mesh.look[0]).toBe(MASONRY_CODE + 2);
    expect(mesh.look[1]).toBe(255);
    expect(mesh.low).toBe(3);
  });

  it('grava o céu dos dois lados da face, e recusa ponto além do alcance de 16 bits', () => {
    const wall = (b: MeshBuilder): void => b.quad(v3(0, 0, 0), v3(1, 0, 0), v3(1, 1, 0), v3(0, 1, 0), PAINTS.deck);
    const mesh = finish(packPiece(cube('muro', 0, { build: wall, sky: (_, n) => (n.z > 0 ? 1 : 0.2) })));
    expect([mesh.look[1], mesh.look[2]]).toEqual([255, 51]);
    expect(() => finish(packPiece(cube('longe', 0, { build: (b) => b.box(v3(200, 0, 0), v3(1, 1, 1), PAINTS.deck) })))).toThrow('grande demais');
  });
});

describe('trechos do buffer', () => {
  it('reaproveitam o espaço largado e dizem quando não cabe', () => {
    const slab = new Slab(100);
    expect([slab.take(40), slab.take(30), slab.take(30), slab.take(1)]).toEqual([0, 40, 70, null]);
    slab.free(40);
    expect(slab.take(31)).toBeNull();
    expect([slab.take(10), slab.take(20)]).toEqual([40, 50]);
    expect(slab.held).toBe(100);
  });
});

describe('peças na cena', () => {
  it('são uma malha só, com um draw call no quadro e um no render submerso', () => {
    const { group, look } = setUp([cube('a', 0, { y: -1 }), cube('b', 30, { y: -1 }), cube('c', 60)]);
    expect(measure(group).drawCalls).toBe(0);
    look(0);
    const [surface, bed] = group.children;
    expect(surface.layers.mask).toBe(1);
    expect(bed.layers.mask).toBe(1 << SUBMERGED_LAYER);
    expect(measure(surface)).toEqual({ triangles: 3 * 36, drawCalls: 1 });
    // A terceira fica fora d'água.
    expect(measure(bed)).toEqual({ triangles: 2 * 36, drawCalls: 1 });
  });

  it('trocam de nível a 150 e a 400 m, e além disso só fica o que muda a silhueta', () => {
    const { look, triangles } = setUp([cube('a', 0), cube('alta', 0, { skyline: true })]);
    look(100);
    expect(triangles()).toBe(2 * 36);
    look(200);
    expect(triangles()).toBe(2 * 24);
    look(500);
    expect(triangles()).toBe(12);
    look(reachOf(isle) + isle.radius + 100);
    expect(triangles()).toBe(0);
    look(3000, { farthest: 2500 });
    expect(triangles()).toBe(0);
  });

  it('trezentas peças cabem num draw call, cada uma na sua origem', () => {
    const { group, look, triangles } = setUp(Array.from({ length: 300 }, (_, i) => cube(`p${i}`, i % 40)));
    look(0);
    expect(group.stats.count).toBe(300);
    group.budget = Infinity;
    look(1);
    expect(measure(group.children[0]).drawCalls).toBe(1);
    expect(triangles()).toBe(300 * 36);
  });

  it('um paredão continua no último nível até onde o terreno recua', () => {
    const { look, triangles } = setUp([cube('parede', 0, { reach: 1200 })]);
    look(500);
    expect(triangles()).toBe(12);
    look(isle.radius + 1300);
    expect(triangles()).toBe(0);
  });

  it('o índice só é refeito quando um nível muda, e na divisa não fica alternando', () => {
    const { group, look } = setUp([cube('a', 0)]);
    look(100);
    const before = group.rebuilt;
    for (let dx = 100; dx < 150; dx++) look(dx);
    expect(group.rebuilt).toBe(before);
    look(153);
    expect(group.rebuilt).toBe(before + 1);
    look(148);
    expect(group.rebuilt).toBe(before + 1);
    look(140);
    expect(group.rebuilt).toBe(before + 2);
  });

  it('o furo só abre onde o terreno da boca é o do primeiro nível', () => {
    const hole: HoleBox = { x: isle.x, z: isle.z, heading: 0, width: 2, depth: 4, y0: 3, y1: 6 };
    const { look, triangles, opened } = setUp([cube('gruta', 0, { holes: [hole] })]);
    look(20, { detail: 24 });
    expect(opened.at(-1)).toEqual([hole]);
    // Célula de 4 m: no nível Baixo, até uns 69 m.
    look(80, { detail: 24 });
    expect(opened.at(-1)).toEqual([]);
    expect(triangles()).toBe(24);
    look(80, { detail: 40 });
    expect(opened.at(-1)).toEqual([hole]);
  });

  it('acima do orçamento, descem as mais distantes, e nunca aquela em que se está', () => {
    const { group, look, triangles } = setUp([cube('a', 0), cube('b', 50), cube('c', 100)]);
    group.budget = 90;
    look(0);
    expect(triangles()).toBe(36 + 24 + 24);
    group.budget = 40;
    look(1);
    expect(triangles()).toBe(36);
  });

  it('a memória é fixa, até 4 MiB, e não cresce em 50 idas e voltas', () => {
    expect(PIECE_BYTES).toBeLessThanOrEqual(4 * 1024 * 1024);
    const { group, look } = setUp([cube('a', 0), cube('b', 50)]);
    look(0);
    const { bytes } = group.stats;
    expect(bytes).toBeGreaterThan(0);
    for (let i = 0; i < 50; i++) {
      look(6000);
      expect(group.stats.bytes).toBe(0);
      look(0);
    }
    expect(group.stats.bytes).toBe(bytes);
  });

  describe('com mais peças de perto do que a memória guarda', () => {
    let built = 0;
    /** Trinta peças de uns 5 mil vértices cada no nível 0, e 24 nos outros. */
    const heavy = Array.from({ length: 30 }, (_, k) =>
      cube(`pesada-${k}`, 3 * k, {
        reach: 1200,
        build(b, level) {
          built++;
          for (let i = 0; i < (level === 0 ? 210 : 1); i++) b.box(v3(0, 2 + i / 8, 0), v3(1, 1, 1), islandPaint('islandRock', '#8b8070'));
        },
      }),
    );

    it('a fila esvazia, em vez de montar para sempre a que não cabe', () => {
      const { group, look } = setUp(heavy);
      look(0);
      expect(group.stats.count).toBeGreaterThan(20);
      expect(group.stats.count).toBeLessThan(30);
      const before = built;
      for (let i = 0; i < 5; i++) look(0);
      expect(built).toBe(before);
      expect(group.pending).toBe(0);
    });

    it('de longe cabem todas, porque o detalhe de perto não fica na memória, e ao voltar ele entra de novo', () => {
      const { group, look } = setUp(heavy);
      look(700);
      expect(group.stats.count).toBe(30);
      const { bytes } = group.stats;
      look(0);
      expect(group.stats.bytes).toBeGreaterThan(50 * bytes);
      look(700);
      expect(group.stats).toMatchObject({ count: 30, bytes });
      expect(group.pending).toBe(0);
    });
  });
});
