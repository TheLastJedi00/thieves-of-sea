import { describe, expect, it } from 'vitest';
import type { Storm } from '../climate/storms';
import { ISLANDS } from '../world/islands';
import type { ChartView } from './chart';
import { aimInfo, aimTitle, distanceLabel, routeLabel } from './chart-info';

const at = (x: number, z: number): ChartView => ({ x, z, zoom: 4 });
const ship = (x: number, z: number, heading = 0) => ({ x, z, heading });
const degrees = (radians: number) => (radians * 180) / Math.PI;

describe('ponto na mira', () => {
  it('o rumo sai do navio para o ponto, pelos quatro lados, e não depende da proa', () => {
    for (const [dx, dz, bearing] of [[0, -800, 0], [800, 0, 90], [0, 800, 180], [-800, 0, 270], [800, 800, 135]]) {
      for (const heading of [0, 2]) {
        const info = aimInfo(at(1000 + dx, 700 + dz), ship(1000, 700, heading));
        expect((degrees(info.bearing) + 360) % 360).toBeCloseTo(bearing);
        expect(info.distance).toBeCloseTo(Math.hypot(dx, dz));
      }
    }
  });

  it('diz ilha, tipo e região no formato combinado', () => {
    const title = (name: string) => {
      const { x, z } = ISLANDS.find((island) => island.name === name)!;
      return aimTitle(aimInfo(at(x, z), ship(0, 400)));
    };
    expect(title('Monte Trovão')).toBe('Monte Trovão · ilha grande · Mar das Brasas');
    expect(title('Porto do Meio')).toBe('Porto do Meio · posto avançado · Mar do Meio');
    expect(title('Areia Mansa')).toBe('Areia Mansa · ilha média · Mar das Palmeiras');
    expect(title('Tição')).toBe('Tição · ilha pequena · Mar das Brasas');
  });

  it('no mar aberto, diz só a região', () => {
    const info = aimInfo(at(0, 4900), ship(0, 400));
    expect(info.island).toBeNull();
    expect(aimTitle(aimInfo(at(4900, 4900), ship(0, 400)))).toBe('Mar das Brasas');
    expect(aimTitle(aimInfo(at(0, -4900), ship(0, 400)))).toBe('Mar dos Rochedos');
  });

  it('sobre uma tempestade, diz para onde ela vai, e a ilha que ela cobre', () => {
    const storm = (x: number, z: number, heading: number, strength = 1): Storm => ({ id: 1, x, z, radius: 1000, strength, heading, speed: 3.7 });
    const title = (view: ChartView, ...storms: Storm[]) => aimTitle(aimInfo(view, ship(0, 400), storms));
    const southwest = storm(4300, -4900, 1.25 * Math.PI);
    expect(title(at(4900, -4900), southwest)).toBe('Tempestade · indo para SO');
    expect(title(at(4900, -4900), storm(4000, -4900, 0), southwest)).toBe('Tempestade · indo para SO');
    expect(title(at(2900, -4900), southwest)).toBe('Mar dos Rochedos');
    expect(title(at(4900, -4900), storm(4900, -4900, 0, 0))).toBe('Mar dos Rochedos');
    const { x, z } = ISLANDS.find((island) => island.name === 'Monte Trovão')!;
    expect(title(at(x, z), storm(x, z, 0))).toBe('Tempestade · indo para N · Monte Trovão');
  });

  it('rumo, distância e quadrante numa linha só', () => {
    const angle = (117 * Math.PI) / 180;
    const from = ship(3700 - 3200 * Math.sin(angle), 1900 + 3200 * Math.cos(angle));
    expect(routeLabel(aimInfo(at(3700, 1900), from))).toBe('117° SE · 3,2 km · R14');
    expect(routeLabel(aimInfo(at(0, 400), ship(0, 400)))).toBe('000° N · 0 m · K11');
  });

  it('de metros para quilômetros em 1 km, já arredondado', () => {
    expect(distanceLabel(640.4)).toBe('640 m');
    expect(distanceLabel(999.4)).toBe('999 m');
    expect(distanceLabel(999.6)).toBe('1,0 km');
    expect(distanceLabel(12_345)).toBe('12,3 km');
  });
});
