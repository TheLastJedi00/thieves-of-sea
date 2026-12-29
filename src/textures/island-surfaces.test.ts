import { describe, expect, it } from 'vitest';
import { CUTOUT, cutoutLevels, coverage, cutAlpha } from './foliage-art';
import { ISLAND_DECALS, ISLAND_SURFACES, type IslandDecalDef } from './island-surfaces';
import type { PixelArt, Rect } from './pixel-art';
import { generateSurfaceData } from './surface-textures';
import { LAYER_SIZE, SURFACES, drawSurface, type SurfaceDef } from './surfaces';

/** Camadas que se repetem no chão, sem atlas. */
const GROUNDS = ['sand', 'grass', 'forestFloor', 'islandRock'];
const surfaceNamed = (name: string): SurfaceDef => ISLAND_SURFACES.find((s) => s.name === name)!;

/** FNV-1a, para comparar imagens sem guardá-las. */
const hash = (bytes: Uint8Array): string => {
  let h = 0x811c9dc5;
  for (const byte of bytes) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  return h.toString(16);
};

/** Diferença média de cor entre a linha (ou coluna) k do recorte e a seguinte, dando a volta nele. */
const step = (art: PixelArt, cut: Rect, k: number, alongU: boolean): number => {
  const at = (along: number, i: number) =>
    alongU ? art.getColor(cut.x + (along % cut.w), cut.y + i) : art.getColor(cut.x + i, cut.y + (along % cut.h));
  return mean(
    Array.from({ length: alongU ? cut.h : cut.w }, (_, i) => {
      const [a, b] = [at(k, i), at(k + 1, i)];
      return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    }),
  );
};

/** A emenda não muda mais que a maior troca de dentro do desenho. */
const expectSeamless = (art: PixelArt, cut: Rect, name: string, slack = 1.1): void => {
  for (const alongU of [true, false]) {
    const last = (alongU ? cut.w : cut.h) - 1;
    const inner = Array.from({ length: last }, (_, k) => step(art, cut, k, alongU));
    expect(step(art, cut, last, alongU), `${name} em ${alongU ? 'u' : 'v'}`).toBeLessThanOrEqual(Math.max(...inner) * slack);
  }
};

const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;

describe('texturas dos navios', () => {
  it('continuam idênticas, byte a byte', () => {
    // Mudou o desenho de um navio de propósito? Atualize os dois valores.
    const { color, normal } = generateSurfaceData();
    expect([hash(color), hash(normal)]).toEqual(['cd95c2b', '1d6eba68']);
  });
});

describe('superfícies das ilhas', () => {
  it('têm nome próprio, diferente dos do catálogo dos navios', () => {
    const names = [...ISLAND_SURFACES, ...SURFACES].map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('são determinísticas, com relevo e variação de cor', () => {
    for (const def of ISLAND_SURFACES) {
      const [a, b] = [drawSurface(def), drawSurface(def)];
      expect(hash(a.color), def.name).toBe(hash(b.color));
      expect(new Set(a.height).size, def.name).toBeGreaterThan(8);
      expect(a.height.every((h) => Number.isFinite(h)), def.name).toBe(true);
    }
  });

  it('os solos são opacos e repetem sem emenda', () => {
    for (const name of GROUNDS) {
      const art = drawSurface(surfaceNamed(name));
      for (let i = 3; i < art.color.length; i += 4) if (art.color[i] !== 255) throw new Error(`${name} tem pixel transparente`);
      expectSeamless(art, { x: 0, y: 0, w: LAYER_SIZE, h: LAYER_SIZE }, name);
    }
  });

  it('os solos não têm lado claro nem lado escuro, que denunciaria a repetição', () => {
    for (const name of GROUNDS) {
      const art = drawSurface(surfaceNamed(name));
      const blocks: number[] = [];
      for (let y = 0; y < LAYER_SIZE; y += 32) {
        for (let x = 0; x < LAYER_SIZE; x += 32) {
          blocks.push(mean(Array.from({ length: 32 * 32 }, (_, i) => mean(art.getColor(x + (i % 32), y + Math.floor(i / 32))))));
        }
      }
      const middle = mean(blocks);
      for (const block of blocks) expect(Math.abs(block / middle - 1), name).toBeLessThan(0.08);
    }
  });

  it('areia, rocha e alvenaria são claras e neutro-quentes, para aceitar a tinta da região', () => {
    for (const name of ['sand', 'islandRock', 'masonry']) {
      const art = drawSurface(surfaceNamed(name));
      const [r, g, b] = [0, 1, 2].map((channel) => mean(Array.from({ length: LAYER_SIZE ** 2 }, (_, i) => art.color[i * 4 + channel])));
      expect(b, name).toBeGreaterThan(135);
      expect(r, name).toBeGreaterThanOrEqual(g);
      expect(g, name).toBeGreaterThanOrEqual(b);
      expect(r - b, name).toBeLessThan(40);
    }
  });
});

describe('recortes das ilhas', () => {
  // Os atlas das regiões têm testes próprios.
  const decals = (Object.entries(ISLAND_DECALS) as [string, IslandDecalDef][]).filter(([, d]) => ISLAND_SURFACES.some((s) => s.name === d.surface));
  const foliage = drawSurface(surfaceNamed('foliage'));
  const masonry = drawSurface(surfaceNamed('masonry'));
  const artOf = (decal: IslandDecalDef) => (decal.surface === 'foliage' ? foliage : masonry);
  /** Recortes vazados: os demais são opacos. */
  const cutouts = decals.filter(([, d]) => cutAlpha(artOf(d), d).some((a) => a < 1));

  it('cabem na camada e não se sobrepõem', () => {
    for (const [i, [nameA, a]] of decals.entries()) {
      expect(Math.min(a.x, a.y), nameA).toBeGreaterThanOrEqual(0);
      expect(Math.max(a.x + a.w, a.y + a.h), nameA).toBeLessThanOrEqual(LAYER_SIZE);
      for (const [nameB, b] of decals.slice(i + 1)) {
        if (a.surface !== b.surface) continue;
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${nameA} × ${nameB}`).toBe(true);
      }
    }
  });

  it('têm desenho e relevo próprios', () => {
    for (const [name, d] of decals) {
      const art = artOf(d);
      const colors = new Set<string>();
      const heights = new Set<number>();
      for (let y = d.y; y < d.y + d.h; y++) {
        for (let x = d.x; x < d.x + d.w; x++) {
          colors.add(art.getColor(x, y).join());
          heights.add(art.getHeight(x, y));
        }
      }
      expect(colors.size, name).toBeGreaterThan(name === 'comb' || name === 'beak' ? 3 : 5);
      expect(heights.size, name).toBeGreaterThan(2);
    }
  });

  it('só as plantas, a asa e os peixes são vazados', () => {
    expect(cutouts.map(([name]) => name).sort()).toEqual(
      ['palmFrond', 'palmFar', 'treeCrown', 'bush', 'fern', 'treeFar', 'coral', 'mangroveFar', 'grassTuft', 'flowers', 'gullWing', 'reefFish', 'slimFish'].sort(),
    );
    for (const [name, d] of cutouts) {
      const shown = coverage(cutAlpha(foliage, d), d.w, d.h, 0);
      expect(shown, name).toBeGreaterThan(0.2);
      expect(shown, name).toBeLessThan(0.9);
    }
  });

  it('o alfa é nítido de perto: desenhado inteiro ou bem abaixo do limite', () => {
    for (const [name, d] of cutouts) for (const a of cutAlpha(foliage, d)) if (a !== 1 && a > CUTOUT - 0.03) throw new Error(`${name}: alfa ${a}`);
  });

  it('nos mipmaps, a planta não some nem vira um retângulo cheio', () => {
    for (const [name, d] of cutouts) {
      const alpha = cutAlpha(foliage, d);
      const near = coverage(alpha, d.w, d.h, 0);
      for (const level of cutoutLevels(d)) {
        const far = coverage(alpha, d.w, d.h, level) / near;
        expect(far, `${name}, nível ${level}`).toBeGreaterThan(0.7);
        expect(far, `${name}, nível ${level}`).toBeLessThan(1.45);
      }
    }
  });

  it('o que se repete casa na emenda', () => {
    for (const name of ['palmTrunk', 'bark', 'blocks', 'column'] as const) expectSeamless(artOf(ISLAND_DECALS[name]), ISLAND_DECALS[name], name, 1.25);
  });
});
