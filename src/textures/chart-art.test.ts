import { describe, expect, it } from 'vitest';
import { CHART, toChart, ZOOMS, type ChartView } from '../controls/chart';
import { ISLANDS } from '../world/islands';
import { MAP_HALF, REGIONS } from '../world/map';
import { heightAt } from '../world/terrain';
import { CHART_TEXTURE, CHART_TEXTURE_BYTES, createChartPixels, drawChart, SEA_NAME_LAYOUT, SEA_NAMES, SPRITES } from './chart-art';
import { drawText, textWidth } from './pixel-font';

const { width: W, height: H } = CHART;
const draw = (view: ChartView): Uint32Array => {
  const pixels = createChartPixels();
  drawChart(view, pixels);
  return pixels;
};
/** Luminância média de um pixel, de 0 a 255. */
const light = (pixel: number): number => ((pixel & 255) + ((pixel >> 8) & 255) + ((pixel >> 16) & 255)) / 3;
const alpha = (pixel: number): number => pixel >>> 24;

describe('textura do mapa', () => {
  it('tem 256 × 192 de mapa e cabe em 256 KiB com as figuras', () => {
    expect([W, H, CHART_TEXTURE.width]).toEqual([256, 192, 256]);
    expect(CHART_TEXTURE_BYTES).toBeLessThanOrEqual(256 * 1024);
    expect(createChartPixels().byteLength).toBe(CHART_TEXTURE_BYTES);
    for (const { y, h } of Object.values(SPRITES)) {
      expect(y).toBeGreaterThanOrEqual(H);
      expect(y + h).toBeLessThanOrEqual(CHART_TEXTURE.height);
    }
  });

  it('é opaca, menos na beira rasgada, e não mexe nas figuras', () => {
    const [before, after] = [createChartPixels(), draw({ x: 0, z: 0, zoom: 2 })];
    expect(after.subarray(W * H)).toEqual(before.subarray(W * H));
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) expect(alpha(after[y * W + x])).toBe(255);
  });

  it('a mesma vista dá sempre o mesmo desenho', () => {
    expect(draw({ x: 1234, z: -987, zoom: 4 })).toEqual(draw({ x: 1234, z: -987, zoom: 4 }));
  });
});

describe('o que o mapa mostra', () => {
  it.each(ZOOMS)('nenhuma ilha some em %i×', (zoom) => {
    for (const { id, x, z, radius } of ISLANDS) {
      const view = { x, z, zoom };
      const pixels = draw(view);
      const reach = Math.max(3, Math.ceil((radius * zoom * H) / (2 * MAP_HALF)) + 2);
      // O contorno a tinta é bem mais escuro que qualquer água.
      let coast = 0;
      for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) if (light(pixels[Math.min(H - 1, Math.max(0, H / 2 + dy)) * W + W / 2 + dx]) < 60) coast++;
      expect(coast, id).toBeGreaterThanOrEqual(4);
    }
  });

  it.each(ZOOMS)('nenhuma ilha cobre o nome de um mar em %i×', (zoom) => {
    const { top, line: step, gap } = SEA_NAME_LAYOUT;
    const meters = (2 * MAP_HALF) / H / zoom;
    expect(SEA_NAMES.map(({ lines }) => lines.join(' ')).sort()).toEqual(Object.values(REGIONS).sort());
    for (const { region, x, z, lines } of SEA_NAMES) {
      let covered = 0;
      lines.forEach((line, i) => drawText(line, -Math.round(textWidth(line, gap) / 2), top + i * step, (px, py) => {
        if (heightAt(x + px * meters, z + py * meters) > 0) covered++;
      }, gap));
      expect(covered, region).toBe(0);
    }
  });

  it('cada posto tem a bandeira azul, com o pé no meio da ilha', () => {
    const blue = (pixel: number): boolean => ((pixel >> 16) & 255) > (pixel & 255) + 40;
    for (const { kind, id, x, z } of ISLANDS) {
      const pixels = draw({ x, z, zoom: 1 });
      const near = [2, 3, 4].some((dx) => blue(pixels[(H / 2 - 4) * W + W / 2 + dx]));
      if (kind === 'outpost') expect(near, id).toBe(true);
    }
  });

  it('além da borda é tudo preto, nos quatro lados', () => {
    for (const [x, z, dx, dy] of [[MAP_HALF, 0, 1, 0], [-MAP_HALF, 0, -1, 0], [0, MAP_HALF, 0, 1], [0, -MAP_HALF, 0, -1]]) {
      const pixels = draw({ x, z, zoom: 4 });
      const at = (away: number) => light(pixels[(H / 2 + dy * away) * W + W / 2 + dx * away]);
      for (let away = 5; away < 45; away++) {
        expect(at(away)).toBeLessThan(45);
        expect(at(-away)).toBeGreaterThan(45);
      }
    }
  });

  it('arrastar corre o desenho em pixels inteiros, sem redesenhar o relevo', () => {
    const step = (2 * MAP_HALF) / 8 / H;
    const [a, b] = [draw({ x: 1900, z: 1200, zoom: 8 }), draw({ x: 1900 + 3 * step, z: 1200 - 2 * step, zoom: 8 })];
    // O pergaminho fica parado: compara só o que é tinta de contorno.
    const coast = (pixels: Uint32Array, x: number, y: number) => light(pixels[y * W + x]) < 50;
    for (let y = 40; y < 140; y++) for (let x = 90; x < 170; x++) expect(coast(b, x - 3, y + 2)).toBe(coast(a, x, y));
  });

  it('os quadrantes levam a sua letra e o seu número', () => {
    // K11 começa no centro do mapa: a letra fica na faixa de cima, no meio da coluna.
    const view = { x: 250, z: 250, zoom: 8 } as const;
    const pixels = draw(view);
    const letter: string[] = [];
    drawText('K', Math.round(toChart(view, 250, 0).x) - 1, 2, (x, y) => letter.push(`${light(pixels[y * W + x]) < 70}`));
    expect(new Set(letter)).toEqual(new Set(['true']));
  });
});

describe('fonte do mapa', () => {
  it('escreve todos os nomes, com acentos', () => {
    for (const name of [...ISLANDS.map((island) => island.name), ...Object.values(REGIONS), '0123456789']) expect(() => textWidth(name), name).not.toThrow();
    const pixelsOf = (text: string) => {
      const list: string[] = [];
      drawText(text, 0, 0, (x, y) => list.push(`${x},${y}`));
      return list;
    };
    for (const [plain, marked] of [['A', 'Á'], ['A', 'ã'], ['C', 'Ç'], ['E', 'ê']]) {
      expect(pixelsOf(marked).length).toBeGreaterThan(pixelsOf(plain).length);
      expect(textWidth(marked)).toBe(textWidth(plain));
    }
    expect(() => textWidth('?')).toThrow();
  });
});
