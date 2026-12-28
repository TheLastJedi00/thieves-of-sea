import { describe, expect, it } from 'vitest';
import { CUTOUT_COLUMNS, CUTOUT_ROWS, cutoutHalfWidth, hullCutout } from './hull-cutout';
import { HullShape, LINING_INSET } from './hull-shape';
import { SHIPS } from './index';

/** Folga do recorte no shader (`HULL_INSET`), entre o costado e o forro. */
const INSET = 0.03;

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('recorte da água: $name', ({ config }) => {
  const shape = new HullShape(config);
  const cutout = hullCutout(shape, config);
  const top = shape.mainDeckY(1) + config.hull.bulwark;

  /** Largura do costado facetado, que é o que se vê, no ponto (z, y). */
  const facetedHalfWidth = (z: number, y: number): number => {
    const outline = shape.stations().map((s) => shape.sectionPointAt(s, y));
    let width = 0;
    for (let i = 1; i < outline.length; i++) {
      const [a, b] = [outline[i - 1], outline[i]];
      if (z > Math.max(a.z, b.z) || z < Math.min(a.z, b.z)) continue;
      const t = a.z === b.z ? 0 : (a.z - z) / (a.z - b.z);
      width = Math.max(width, a.x + (b.x - a.x) * t);
    }
    return width;
  };

  it('nunca passa do costado (2 cm de tolerância), da quilha ao alcatrate, de popa a proa', () => {
    for (let j = 0; j <= 60; j++) {
      const y = -config.hull.draft + (j / 60) * (config.hull.draft + top);
      for (let i = 0; i <= 90; i++) {
        const z = shape.length * (0.62 - (i / 90) * 1.24);
        const cut = cutoutHalfWidth(cutout, z, y) - INSET;
        if (cut > 0) expect(cut, `z ${z.toFixed(2)} y ${y.toFixed(2)}`).toBeLessThanOrEqual(facetedHalfWidth(z, y) + 0.02);
      }
    }
  });

  it('cobre a sala e o porão até o forro, em toda altura em que a água pode chegar', () => {
    const { cabin, hold } = config.interior;
    const ranges = [
      { from: 0.02, to: config.castles[cabin.castle].to, floor: (s: number) => shape.mainDeckY(s) + cabin.floor },
      { from: hold.from, to: hold.to, floor: (s: number) => shape.mainDeckY(s) - hold.depth },
    ];
    for (const { from, to, floor } of ranges) {
      for (let i = 0; i <= 40; i++) {
        const s = from + ((to - from) * i) / 40;
        for (let j = 0; j <= 20; j++) {
          const y = floor(s) + (j / 20) * (top - floor(s));
          if (y > shape.gunwaleY(s)) continue;
          const z = shape.zAt(s, y);
          const dry = cutoutHalfWidth(cutout, z, y) - INSET;
          expect(dry, `s ${s.toFixed(2)} y ${y.toFixed(2)}`).toBeGreaterThanOrEqual(facetedHalfWidth(z, y) - LINING_INSET - 0.01);
        }
      }
    }
  });

  it('acima do alcatrate continua tirando a água do convés', () => {
    const z = shape.z(0.5);
    expect(cutoutHalfWidth(cutout, z, top + 5)).toBeCloseTo(cutoutHalfWidth(cutout, z, top), 6);
    expect(cutoutHalfWidth(cutout, z, top)).toBeGreaterThan(config.hull.beam * 0.35);
  });

  it('acompanha a roda lançada e o espelho inclinado', () => {
    const ends = (y: number) => {
      const row = Math.round(((y - cutout.yMin) / (cutout.yMax - cutout.yMin)) * (CUTOUT_ROWS - 1));
      const i = row * CUTOUT_COLUMNS * 4;
      return { stern: cutout.data[i + 1], bow: cutout.data[i + 2] };
    };
    expect(ends(top).bow).toBeLessThan(ends(0).bow - 0.2);
    expect(ends(top).stern).toBeGreaterThan(ends(cutout.yMin).stern);
  });
});
