import { describe, expect, it } from 'vitest';
import { ISLANDS } from '../world/islands';
import { metersPerPixel, ZOOMS, type ChartView } from './chart';
import { islandUnderAim, markerUnderAim, MAX_MARKERS, toggleMarker, type Marker } from './chart-markers';

const at = (x: number, z: number, zoom: ChartView['zoom'] = 8): ChartView => ({ x, z, zoom });
const THUNDER = ISLANDS.find(({ name }) => name === 'Monte Trovão')!;
const SMALLEST = ISLANDS.reduce((a, b) => (b.radius < a.radius ? b : a));

describe('marcadores', () => {
  it('põe no mar, no ponto da mira, em metros inteiros', () => {
    expect(toggleMarker([], at(100.4, 700.6))).toEqual({ markers: [{ x: 100, z: 701 }], outcome: 'placed' });
  });

  it('com a mira sobre um marcador, tira só ele, em qualquer aproximação', () => {
    const markers: Marker[] = [{ x: 0, z: 700 }, { x: 2000, z: 700 }];
    for (const zoom of ZOOMS) {
      const near = at(3 * metersPerPixel(at(0, 0, zoom)), 700, zoom);
      expect(toggleMarker(markers, near)).toEqual({ markers: [markers[1]], outcome: 'removed' });
      const away = at(12 * metersPerPixel(at(0, 0, zoom)), 700, zoom);
      expect(markerUnderAim(markers, away)).toBeNull();
    }
  });

  it('entre dois, vale o mais perto da mira', () => {
    const markers: Marker[] = [{ x: 0, z: 700 }, { x: 150, z: 700 }];
    expect(markerUnderAim(markers, at(100, 700, 1))).toBe(markers[1]);
  });

  it('sobre uma ilha, guarda o centro dela, e a ilha nunca tem dois', () => {
    const shore = at(THUNDER.x + THUNDER.radius - 20, THUNDER.z);
    const { markers } = toggleMarker([], shore);
    expect(markers).toEqual([{ x: THUNDER.x, z: THUNDER.z }]);
    expect(toggleMarker(markers, at(THUNDER.x - THUNDER.radius + 20, THUNDER.z))).toEqual({ markers: [], outcome: 'removed' });
  });

  it('a menor ilha se acerta em 1×, a um pixel e meio do centro', () => {
    const off = 1.5 * metersPerPixel(at(0, 0, 1));
    expect(islandUnderAim(at(SMALLEST.x + off, SMALLEST.z, 1))).toBe(SMALLEST);
    expect(islandUnderAim(at(SMALLEST.x + off, SMALLEST.z, 8))).toBeNull();
  });

  it('com 8, não entra mais nenhum, e tirar ainda funciona', () => {
    let markers: readonly Marker[] = [];
    for (let i = 0; i < MAX_MARKERS; i++) ({ markers } = toggleMarker(markers, at(-400 + i * 100, 700)));
    expect(markers).toHaveLength(8);
    const full = toggleMarker(markers, at(0, 4990));
    expect(full.outcome).toBe('full');
    expect(full.markers).toBe(markers);
    expect(toggleMarker(markers, at(-400, 700)).markers).toHaveLength(7);
  });
});
