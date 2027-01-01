import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { LIVERY_PARTS, mostOf } from '../economy/livery';
import { LOOKS } from '../economy/prices';
import { PALETTE } from '../textures/palette';
import { EMBLEMS, lookName, SETS, SWATCHES, type Swatch } from './livery-looks';
import { FLAG_COLOR } from './paints';
import { SHIPS } from './index';

/** Cor em CIELAB, já sobre a textura clara de cada superfície: nela, a distância é a diferença que se vê. */
function seen(tint: string, [r, g, b]: readonly number[]): [number, number, number] {
  const c = new Color(tint).multiply(new Color().setRGB(r / 255, g / 255, b / 255, 'srgb'));
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = [f((0.4124 * c.r + 0.3576 * c.g + 0.1805 * c.b) / 0.9505), f(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b), f((0.0193 * c.r + 0.1192 * c.g + 0.9505 * c.b) / 1.089)];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const apart = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((v, i) => v - b[i]));

const CLOTHS = { flag: PALETTE.linen.base, trim: PALETTE.trim.base, sails: PALETTE.canvas.base, hull: PALETTE.paint.base } as const;
/** Diferença entre duas cores da mesma lista: dez já se nota lado a lado. A área pequena e a grande pedem igual. */
const LEAST = 14;

describe('cores do Ateliê', () => {
  it('há uma por opção e uma por conjunto, cada uma com nome', () => {
    for (const part of LIVERY_PARTS) {
      const names = Array.from({ length: mostOf(part) + 1 }, (_, option) => lookName(part, option));
      expect(names.every(Boolean), part).toBe(true);
      expect(new Set(names).size, part).toBe(names.length);
    }
    expect(EMBLEMS).toHaveLength(LOOKS.emblem.options + LOOKS.set.options);
    expect(SETS.map(({ name }) => name)).toEqual(['Mar do Meio', 'Mar das Palmeiras', 'Mar das Brasas', 'Mar dos Rochedos']);
  });

  it.each(['flag', 'trim', 'sails', 'hull'] as const)('%s: nenhuma se confunde com outra', (part) => {
    const close: string[] = [];
    const list: readonly Swatch[] = SWATCHES[part];
    expect(list).toHaveLength(mostOf(part));
    let least = Infinity;
    list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
      const d = apart(seen(a.color, CLOTHS[part]), seen(b.color, CLOTHS[part]));
      least = Math.min(least, d);
      if (d < LEAST) close.push(`${a.name} e ${b.name}: ${d.toFixed(1)}`);
    }));
    console.info(`${part}: as duas mais próximas estão a ${least.toFixed(1)}`);
    expect(close).toEqual([]);
  });

  it('nenhuma repete a cor de graça', () => {
    const free = { flag: [FLAG_COLOR], sails: ['#ffffff'], trim: SHIPS.map(({ colors }) => colors.trim), hull: SHIPS.map(({ colors }) => colors.paint) };
    for (const part of ['flag', 'trim', 'sails', 'hull'] as const) {
      for (const plain of free[part]) for (const { name, color } of SWATCHES[part]) expect(apart(seen(plain, CLOTHS[part]), seen(color, CLOTHS[part])), `${part}: ${name} e ${plain}`).toBeGreaterThan(6);
    }
  });
});
