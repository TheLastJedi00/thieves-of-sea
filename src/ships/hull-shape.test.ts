import { describe, expect, it } from 'vitest';
import { HullShape } from './hull-shape';
import type { ShipConfig } from './types';

const config: ShipConfig = {
  id: 'test',
  name: 'Teste',
  hull: { length: 20, beam: 6, draft: 2, freeboard: 1.5, bulwark: 1, sheerBow: 1, sheerStern: 0.5, transom: 0.6, tumblehome: 0.9, stations: 10 },
  castles: [
    { from: 0, to: 0.3, height: 2 },
    { from: 0, to: 0.1, height: 4 },
  ],
  masts: [],
  bowsprit: { length: 4, angle: 15 },
  cannons: { perSide: 0, from: 0.3, to: 0.6, style: 'deck' },
  helm: { s: 0.2 },
  colors: { paint: '#123456', trim: '#abcdef' },
};

describe('HullShape', () => {
  const shape = new HullShape(config);

  it('tem popa em +Z e proa em -Z', () => {
    expect(shape.z(0)).toBe(10);
    expect(shape.z(1)).toBe(-10);
  });

  it('afina até zero na proa e mantém o espelho na popa', () => {
    expect(shape.halfBeam(0.5)).toBeCloseTo(3);
    expect(shape.halfBeam(0)).toBeCloseTo(1.8);
    expect(shape.halfBeam(1)).toBe(0);
  });

  it('sobe o convés nos castelos sobrepostos, usando o mais alto', () => {
    expect(shape.castleHeight(0.5)).toBe(0);
    expect(shape.castleHeight(0.2)).toBe(2);
    expect(shape.castleHeight(0.05)).toBe(4);
    expect(shape.deckY(0.05)).toBeCloseTo(shape.mainDeckY(0.05) + 4);
  });

  it('gera seções com alturas crescentes e largura dentro da boca', () => {
    for (const s of shape.stations()) {
      const section = shape.section(s);
      expect(section).toHaveLength(5);
      for (let i = 1; i < section.length; i++) expect(section[i].y).toBeGreaterThan(section[i - 1].y);
      for (const p of section) expect(p.x).toBeLessThanOrEqual(3 + 1e-9);
    }
  });

  it('inclui as bordas dos castelos nas cavernas, ordenadas e sem repetição', () => {
    const stations = shape.stations();
    expect(stations).toContain(0.3);
    expect(stations).toContain(0.1);
    expect(stations[0]).toBe(0);
    expect(stations[stations.length - 1]).toBe(1);
    for (let i = 1; i < stations.length; i++) expect(stations[i]).toBeGreaterThan(stations[i - 1]);
  });

  it('interpola a meia-largura pela altura', () => {
    expect(shape.halfWidthAt(0.5, 0)).toBeCloseTo(3);
    expect(shape.halfWidthAt(0.5, -10)).toBe(0);
    expect(shape.halfWidthAt(0.5, 100)).toBeCloseTo(3 * 0.9);
  });
});
