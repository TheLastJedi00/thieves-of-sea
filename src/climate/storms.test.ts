import { describe, expect, it } from 'vitest';
import { regionAt } from '../world/map';
import { STORM_LIFE, stormStrengthAt, stormsAt, type Storm } from './storms';

const MINUTE = 60;
/** Nascimento de uma tempestade da rota 0, com o relógio em dezenas de milhões de segundos. */
const NOW = 600 * 9 * 5741;
const CYCLE = 90 * MINUTE;

const find = (t: number, id: number): Storm | undefined => stormsAt(t).find((storm) => storm.id === id);

describe('agenda das tempestades', () => {
  it('são sempre três, uma nova a cada 10 min, cada uma na sua rota', () => {
    for (let t = NOW; t < NOW + CYCLE; t += 37) {
      const ids = stormsAt(t).map(({ id }) => id);
      const newest = Math.floor(t / 600);
      expect(ids).toEqual([newest - 2, newest - 1, newest]);
    }
  });

  it('seguem a tabela em 30 min, em linha reta, entre 3,6 e 3,9 m/s', () => {
    const ends = [
      [4300, -3700, -2700, -3900], [4600, -1300, 3000, 5000], [-600, 3300, -4800, -1600],
      [2700, -1900, -4300, -2500], [2300, -2100, 2500, 4700], [1300, 4500, -4900, 2400],
      [1500, -4700, -4600, -1300], [4700, 900, -1300, 4300], [-1900, 4700, -2300, -1900],
    ];
    ends.forEach(([fromX, fromZ, toX, toZ], route) => {
      const id = NOW / 600 + route;
      const born = NOW + route * 600;
      const [start, middle, end] = [0, STORM_LIFE / 2, STORM_LIFE - 1e-6].map((age) => find(born + age, id)!);
      expect([start.x, start.z]).toEqual([fromX, fromZ]);
      expect(middle.x).toBeCloseTo((fromX + toX) / 2);
      expect(middle.z).toBeCloseTo((fromZ + toZ) / 2);
      expect(end.x).toBeCloseTo(toX);
      expect(end.z).toBeCloseTo(toZ);
      expect(start.radius).toBe(1000);
      expect(start.speed).toBeGreaterThan(3.55);
      expect(start.speed).toBeLessThan(3.95);
      // O rumo e a velocidade anunciados são os do movimento.
      const later = find(born + 100, id)!;
      expect(later.x - start.x).toBeCloseTo(100 * start.speed * Math.sin(start.heading), 4);
      expect(later.z - start.z).toBeCloseTo(-100 * start.speed * Math.cos(start.heading), 4);
    });
  });

  it('nascem e somem sem salto, em 3 min', () => {
    const id = NOW / 600;
    expect(find(NOW - 1e-3, id)).toBeUndefined();
    expect(find(NOW, id)!.strength).toBe(0);
    expect(find(NOW + 90, id)!.strength).toBeCloseTo(0.5);
    for (const age of [180, 900, STORM_LIFE - 180]) expect(find(NOW + age, id)!.strength).toBe(1);
    expect(find(NOW + STORM_LIFE - 1e-3, id)!.strength).toBeLessThan(1e-6);
    expect(find(NOW + STORM_LIFE, id)).toBeUndefined();
  });

  it('nenhuma passa a menos de 2.100 m do centro do mapa', () => {
    for (let t = NOW; t < NOW + CYCLE; t += 10) {
      for (const { x, z } of stormsAt(t)) {
        expect(Math.hypot(x, z)).toBeGreaterThan(2100);
        expect(regionAt(x, z)).not.toBe('middle');
      }
    }
  });

  it('a resposta não depende da ordem das chamadas', () => {
    const times = Array.from({ length: 50 }, (_, i) => NOW + i * 173.3);
    const forward = times.map(stormsAt);
    expect([...times].reverse().map(stormsAt).reverse()).toEqual(forward);
  });
});

describe('força da tempestade num ponto', () => {
  it('é total até 500 m do centro dela e cai a zero em 1.000 m', () => {
    const t = NOW + 900;
    const [storm] = stormsAt(t).filter(({ id }) => id === NOW / 600);
    const at = (distance: number) => stormStrengthAt([storm], storm.x + distance, storm.z);
    expect(at(0)).toBe(1);
    expect(at(500)).toBe(1);
    expect(at(750)).toBeCloseTo(0.5);
    expect(at(1000)).toBe(0);
    expect(at(1500)).toBe(0);
    expect(stormStrengthAt([], 0, 0)).toBe(0);
  });

  it('duas sobrepostas não passam da força total', () => {
    const storm: Storm = { id: 0, x: 0, z: 0, radius: 1000, strength: 0.5, heading: 0, speed: 3.7 };
    expect(stormStrengthAt([storm, { ...storm, id: 1 }], 0, 0)).toBeCloseTo(0.75);
  });
});
