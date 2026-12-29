import { expect } from 'vitest';
import type { PixelArt, Rect } from './pixel-art';

/** FNV-1a, para comparar imagens sem guardá-las. */
export const hash = (bytes: Uint8Array): string => {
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
export const expectSeamless = (art: PixelArt, cut: Rect, name: string, slack = 1.1): void => {
  for (const alongU of [true, false]) {
    const last = (alongU ? cut.w : cut.h) - 1;
    const inner = Array.from({ length: last }, (_, k) => step(art, cut, k, alongU));
    expect(step(art, cut, last, alongU), `${name} em ${alongU ? 'u' : 'v'}`).toBeLessThanOrEqual(Math.max(...inner) * slack);
  }
};

export const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;
