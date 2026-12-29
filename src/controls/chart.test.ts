import { describe, expect, it } from 'vitest';
import { MAP_HALF } from '../world/map';
import { CHART, centerOn, inChart, metersPerPixel, pan, restView, shipOnChart, snapView, toChart, toWorld, zoomBy, zoomTo, ZOOMS, type ChartView } from './chart';

const MIDDLE = { x: CHART.width / 2, y: CHART.height / 2 };
const at = (x: number, z: number, zoom: ChartView['zoom'] = 2): ChartView => ({ x, z, zoom });

describe('mundo e mapa', () => {
  it('ida e volta dão no mesmo ponto, em toda aproximação', () => {
    for (const zoom of ZOOMS) {
      const view = at(1234, -987, zoom);
      for (const [x, z] of [[0, 0], [3700, 1900], [-5000, 5000]]) {
        const back = toWorld(view, toChart(view, x, z));
        expect(back.x).toBeCloseTo(x, 6);
        expect(back.z).toBeCloseTo(z, 6);
      }
    }
  });

  it('o centro da vista fica sob a mira, com o norte no alto e o leste à direita', () => {
    const view = at(500, 700);
    expect(toChart(view, 500, 700)).toEqual(MIDDLE);
    expect(toChart(view, 500, 600).y).toBeLessThan(MIDDLE.y);
    expect(toChart(view, 600, 700).x).toBeGreaterThan(MIDDLE.x);
  });

  it('o desenho anda em pixels inteiros, a menos de meio pixel da vista', () => {
    for (const zoom of ZOOMS) {
      const [view, east] = [at(1234, -987, zoom), at(1234 + 3 * metersPerPixel(at(0, 0, zoom)), -987, zoom)];
      const p = toChart(view, snapView(view).x, snapView(view).z);
      expect(Math.max(Math.abs(p.x - MIDDLE.x), Math.abs(p.y - MIDDLE.y))).toBeLessThanOrEqual(0.5);
      expect(toChart(snapView(view), 0, 0).x - toChart(snapView(east), 0, 0).x).toBeCloseTo(3, 6);
      expect(snapView(snapView(view))).toEqual(snapView(view));
    }
  });

  it('1× mostra o mapa todo, e 8×, 1,25 km de altura', () => {
    const whole = at(0, 0, 1);
    for (const x of [-MAP_HALF, MAP_HALF]) for (const z of [-MAP_HALF, MAP_HALF]) expect(inChart(toChart(whole, x, z))).toBe(true);
    expect(metersPerPixel(at(0, 0, 8)) * CHART.height).toBe(1250);
  });
});

describe('vista', () => {
  it('arrastar para a borda para nela, e o resto do gesto segue ao longo', () => {
    expect(pan(at(4900, 0), 500, 300)).toEqual(at(MAP_HALF, 300));
    expect(pan(at(0, -4900), 0, -500)).toEqual(at(0, -MAP_HALF));
  });

  it('todo canto do mapa pode ficar sob a mira, em qualquer aproximação', () => {
    for (const zoom of ZOOMS) expect(pan(at(0, 0, zoom), -1e5, 1e5)).toEqual(at(-MAP_HALF, MAP_HALF, zoom));
  });

  it('aproximar mantém o ponto na mira e para nas pontas', () => {
    expect(zoomBy(at(10, 20), 1)).toEqual(at(10, 20, 4));
    expect(zoomBy(at(10, 20), 9)).toEqual(at(10, 20, 8));
    expect(zoomBy(at(10, 20), -9)).toEqual(at(10, 20, 1));
    expect(zoomTo(at(10, 20), 3)).toEqual(at(10, 20, 8));
  });

  it('sem mudança, a vista é o mesmo objeto', () => {
    const view = at(MAP_HALF, 0, 8);
    expect(pan(view, 10, 0)).toBe(view);
    expect(zoomBy(view, 1)).toBe(view);
    expect(zoomTo(view, 3)).toBe(view);
    // Número de lista que não é aproximação.
    expect(zoomTo(view, 6)).toBe(view);
  });
});

describe('navio no mapa', () => {
  it('coincide com a posição real em qualquer aproximação', () => {
    for (const zoom of ZOOMS) {
      const view = at(300, 300, zoom);
      const { x, y, heading } = shipOnChart(view, { x: 400, z: 250, heading: 1.2 });
      const back = toWorld(view, { x, y });
      expect(Math.hypot(back.x - 400, back.z - 250)).toBeLessThan(metersPerPixel(view));
      expect(heading).toBe(1.2);
    }
  });

  it('além da borda, fica preso a ela, com o rumo real', () => {
    const view = at(0, 0, 1);
    expect(shipOnChart(view, { x: 5200, z: -9000, heading: 2 })).toEqual({ ...toChart(view, MAP_HALF, -MAP_HALF), heading: 2 });
    expect(centerOn({ x: 5200, z: 100 })).toEqual(at(MAP_HALF, 100));
  });

  it('fora da janela, não aparece', () => {
    expect(inChart(shipOnChart(at(0, 0, 8), { x: 3000, z: 0, heading: 0 }))).toBe(false);
  });

  it('sem ninguém na mesa, a vista muda aos saltos e nunca perde o navio', () => {
    const views = new Set<string>();
    for (let x = -5300; x <= 5300; x += 50) {
      const view = restView({ x, z: 777 });
      views.add(JSON.stringify(view));
      const { x: px, y } = shipOnChart(view, { x, z: 777, heading: 0 });
      expect(Math.hypot(px - MIDDLE.x, y - MIDDLE.y)).toBeLessThan(CHART.height / 8);
    }
    expect(views.size).toBeLessThanOrEqual(21);
  });
});
