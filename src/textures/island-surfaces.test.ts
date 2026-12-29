import { describe, expect, it } from 'vitest';
import { ISLAND_SURFACES } from './island-surfaces';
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
      /** Diferença média de cor entre a linha (ou coluna) k e a seguinte. */
      const step = (k: number, alongU: boolean) =>
        mean(
          Array.from({ length: LAYER_SIZE }, (_, i) => {
            const a = alongU ? art.getColor(k, i) : art.getColor(i, k);
            const b = alongU ? art.getColor(k + 1, i) : art.getColor(i, k + 1);
            return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
          }),
        );
      for (const alongU of [true, false]) {
        const inner = Array.from({ length: LAYER_SIZE - 1 }, (_, k) => step(k, alongU));
        expect(step(LAYER_SIZE - 1, alongU), `${name} em ${alongU ? 'u' : 'v'}`).toBeLessThanOrEqual(Math.max(...inner) * 1.1);
      }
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

  it('areia e rocha são claras e neutro-quentes, para aceitar a tinta da região', () => {
    for (const name of ['sand', 'islandRock']) {
      const art = drawSurface(surfaceNamed(name));
      const [r, g, b] = [0, 1, 2].map((channel) => mean(Array.from({ length: LAYER_SIZE ** 2 }, (_, i) => art.color[i * 4 + channel])));
      expect(b, name).toBeGreaterThan(135);
      expect(r, name).toBeGreaterThanOrEqual(g);
      expect(g, name).toBeGreaterThanOrEqual(b);
      expect(r - b, name).toBeLessThan(40);
    }
  });
});
