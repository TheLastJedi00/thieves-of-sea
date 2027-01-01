import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { stormsAt } from '../climate/storms';
import { CHART, metersPerPixel, shipOnChart, toChart, ZOOMS } from '../controls/chart';
import { MAX_MARKERS } from '../controls/chart-markers';
import { EMPTY_CHART, type Chart } from '../controls/chart-table';
import { measure } from '../core/measure';
import { SHIPS, buildShip } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { CHART_SIZE } from '../controls/chart';
import { ChartView } from './chart-view';

const TABLE = new Vector3(0, 0.8, 5);
const lamps = (buildShip(SHIPS[0]).userData as ShipUserData).parts.lamps.uniforms;
const corners = (view: ChartView, sprite: number): Vector3[] => {
  const p = view.geometry.getAttribute('position');
  return Array.from({ length: 6 }, (_, k) => new Vector3().fromBufferAttribute(p, (1 + sprite) * 6 + k));
};
/** Meio de uma figura, em pixels do desenho. */
const middle = (view: ChartView, sprite: number) => {
  const c = corners(view, sprite);
  const p = c[0].clone().add(c[2]).divideScalar(2);
  return { x: CHART.width / 2 - ((p.x - TABLE.x) * CHART.width) / CHART_SIZE.x, y: CHART.height / 2 - ((p.z - TABLE.z) * CHART.height) / CHART_SIZE.z };
};
const SHIP = MAX_MARKERS;
const reading = (x: number, z: number, zoom: (typeof ZOOMS)[number], markers: Chart['markers'] = []): Chart => ({ view: { x, z, zoom }, markers });

describe('mapa sobre a mesa', () => {
  it('custa um draw call e até 64 triângulos', () => {
    const { triangles, drawCalls } = measure(new ChartView(lamps, TABLE));
    expect(drawCalls).toBe(1);
    expect(triangles).toBeLessThanOrEqual(64);
  });

  it('fica sobre o tampo, voltado para cima e dentro dele', () => {
    const { geometry } = new ChartView(lamps, TABLE);
    const [p, n] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
    for (let i = 0; i < 6; i++) {
      expect(p.getY(i)).toBeGreaterThan(TABLE.y);
      expect(p.getY(i)).toBeLessThan(TABLE.y + 0.01);
      expect(Math.abs(p.getX(i) - TABLE.x)).toBeLessThan(0.5);
      expect(Math.abs(p.getZ(i) - TABLE.z)).toBeLessThan(0.375);
      expect(n.getY(i)).toBeCloseTo(1);
    }
  });

  it.each(ZOOMS)('em %i×, o navio fica a até um pixel da rota, com o rumo real', (zoom) => {
    const view = new ChartView(lamps, TABLE);
    const place = { x: 1234.5, z: -678.9, heading: 0 };
    for (const [dx, dz, heading] of [[0, 0, 0], [310, -200, 1.1], [-170, 90, 4]]) {
      const chart = reading(place.x + dx / zoom, place.z + dz / zoom, zoom);
      view.update(chart, { ...place, heading });
      const exact = shipOnChart(chart.view!, place);
      const drawn = middle(view, SHIP);
      expect(Math.hypot(drawn.x - exact.x, drawn.y - exact.y)).toBeLessThan(1);
      // Da popa à proa: o norte é a ré da mesa, e o leste, bombordo.
      const [aft, , , , , fore] = corners(view, SHIP);
      const along = fore.clone().sub(aft).normalize();
      expect(-along.x).toBeCloseTo(Math.sin(heading));
      expect(along.z).toBeCloseTo(Math.cos(heading));
    }
  });

  it('mostra o destino da entrega por cima dos marcadores, e só enquanto há uma', () => {
    const view = new ChartView(lamps, TABLE);
    const goal = MAX_MARKERS + 1;
    const size = (): number => corners(view, goal)[0].distanceTo(corners(view, goal)[2]);
    view.update(reading(0, 0, 8), { x: 0, z: 3000, heading: 0 }, [], { x: 100, z: 0 });
    expect(size()).toBeGreaterThan(0);
    expect(middle(view, goal).x).toBeCloseTo(CHART.width / 2 + 100 / metersPerPixel({ x: 0, z: 0, zoom: 8 }), 0);
    view.update(reading(0, 0, 8), { x: 0, z: 3000, heading: 0 });
    expect(size()).toBeCloseTo(0);
  });

  it('mostra os marcadores que cabem na vista e esconde o resto', () => {
    const view = new ChartView(lamps, TABLE);
    const shown = () => Array.from({ length: MAX_MARKERS + 1 }, (_, i) => i).filter((i) => corners(view, i)[0].distanceTo(corners(view, i)[2]) > 1e-6);
    view.update(reading(0, 0, 8, [{ x: 100, z: 0 }, { x: 4000, z: 0 }]), { x: 0, z: 3000, heading: 0 });
    expect(shown()).toEqual([0]);
    expect(middle(view, 0).x).toBeCloseTo(CHART.width / 2 + 100 / metersPerPixel({ x: 0, z: 0, zoom: 8 }), 0);
    view.update(EMPTY_CHART, { x: 0, z: 0, heading: 0 });
    expect(shown()).toEqual([SHIP]);
  });

  it.each(ZOOMS)('em %i×, as tempestades ficam no lugar e no tamanho reais, sem redesenhar a textura', (zoom) => {
    const view = new ChartView(lamps, TABLE);
    const chart = reading(1000, -1500, zoom);
    const place = { x: 0, z: 0, heading: 0 };
    const now = 600 * 5000;
    view.update(chart, place, stormsAt(now));
    const drawn = view.texture.version;
    for (const t of [now + 300, now + 590]) {
      view.update(chart, place, stormsAt(t));
      stormsAt(t).forEach((storm, i) => {
        const { x, y, z: radius, w: strength } = view.storms.value[i];
        const exact = toChart(chart.view!, storm.x, storm.z);
        expect(Math.hypot(x - exact.x, y - exact.y)).toBeLessThan(1);
        expect(radius * metersPerPixel(chart.view!)).toBeCloseTo(storm.radius);
        expect(strength).toBe(storm.strength);
      });
    }
    expect(view.texture.version).toBe(drawn);
    view.update(chart, place, []);
    expect(view.storms.value.every(({ w }) => w === 0)).toBe(true);
  });

  it('só redesenha a textura quando a vista muda', () => {
    const view = new ChartView(lamps, TABLE);
    const versions = () => view.texture.version;
    const chart = reading(0, 0, 2);
    view.update(chart, { x: 0, z: 0, heading: 0 });
    const drawn = versions();
    view.update({ ...chart, markers: [{ x: 9, z: 9 }] }, { x: 40, z: 10, heading: 2 });
    expect(versions()).toBe(drawn);
    // Menos de meio pixel também não muda nada.
    view.update(reading(2, 0, 2), { x: 40, z: 10, heading: 2 });
    expect(versions()).toBe(drawn);
    view.update(reading(300, 0, 2), { x: 40, z: 10, heading: 2 });
    expect(versions()).toBe(drawn + 1);
    // Sem ninguém lendo, o navio anda sem redesenho dentro do quadrante.
    view.update(EMPTY_CHART, { x: 0, z: 0, heading: 0 });
    const rest = versions();
    view.update(EMPTY_CHART, { x: 200, z: -200, heading: 0 });
    expect(versions()).toBe(rest);
  });
});
