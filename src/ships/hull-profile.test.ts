import { describe, expect, it } from 'vitest';
import { HullShape } from './hull-shape';
import { hullProfile, POINT_GAP } from './hull-profile';
import { SHIPS } from './index';

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('perfil do casco: $name', ({ config }) => {
  const shape = new HullShape(config);
  const profile = hullProfile(shape, config);
  const { points, bands, bow, slice, radius, draft } = profile;

  it('tem de 40 a 150 pontos, da quilha à linha d\'água, dentro do alcance', () => {
    console.info(`${config.name}: ${points.length} pontos, ${bands.length} fatias, ${radius.toFixed(1)} m de alcance`);
    expect(points.length).toBeGreaterThanOrEqual(40);
    expect(points.length).toBeLessThanOrEqual(150);
    expect(Math.min(...points.map(({ y }) => y))).toBeCloseTo(-draft, 6);
    expect(Math.max(...points.map(({ y }) => y))).toBe(0);
    for (const { x, z, outX, outZ } of points) {
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(radius);
      expect(Math.hypot(outX, outZ)).toBeCloseTo(1, 6);
      if (Math.abs(x) > 0.5 && Math.abs(outZ) < 0.9) expect(Math.sign(outX)).toBe(Math.sign(x));
    }
  });

  it('todo ponto do costado em cada nível tem uma sonda a até 2 m', () => {
    for (const y of [0, -0.8, -draft / 2]) {
      const near = points.filter((p) => Math.abs(p.y - y) < 0.02);
      for (let s = 0; s <= 1; s += 0.01) {
        if (shape.section(s)[0].y > y) continue;
        const { x, z } = shape.sectionPointAt(s, y);
        expect(Math.min(...near.map((p) => Math.hypot(p.x - x, p.z - z))), `s ${s.toFixed(2)} y ${y}`).toBeLessThanOrEqual(POINT_GAP);
      }
    }
  });

  it('as fatias cobrem o costado inteiro e, a meia-nau e fora d\'água, passam dele em até 0,6 m', () => {
    for (let s = 0; s <= 1; s += 0.01) {
      for (let y = shape.section(s)[0].y + 0.01; y < shape.gunwaleY(s); y += 0.23) {
        const { x, z } = shape.sectionPointAt(s, y);
        const { half } = bands.find((band) => y >= band.y0 && y <= band.y1)!;
        const width = half[Math.min(half.length - 1, Math.floor((z - bow) / slice))];
        expect(width, `s ${s.toFixed(2)} y ${y.toFixed(2)}`).toBeGreaterThanOrEqual(x - 0.06);
        if (s > 0.35 && s < 0.6 && y > 0) expect(width).toBeLessThanOrEqual(x + 0.6);
      }
    }
  });
});
