import { ACCENT, INK, drawIcon } from './icons';
import { PALETTE } from '../textures/palette';
import type { RGB } from '../textures/pixel-art';
import { scaledPixels } from './pixels';

/** Pixel do analógico, em pixels de CSS: o da borda dos botões. */
const PIXEL = 3;

const inside = (n: number, x: number, y: number): boolean => Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) <= n / 2;

/** O que há numa célula de um disco de `n` pixels: a borda, o miolo ou nada. */
export function discCell(n: number, x: number, y: number): 'rim' | 'fill' | null {
  if (!inside(n, x, y)) return null;
  return inside(n, x - 1, y) && inside(n, x + 1, y) && inside(n, x, y - 1) && inside(n, x, y + 1) ? 'fill' : 'rim';
}

const clear = (color: RGB, alpha: number): string => `rgba(${color.join()},${alpha})`;

/** Um círculo em degraus de pixel, centrado no elemento que o recebe. `dashes`: borda tracejada, em tantos traços. */
function disc(radius: number, fill: string | null, rim: string, dashes = 0): HTMLCanvasElement {
  const n = Math.round((2 * radius) / PIXEL);
  const canvas = scaledPixels(PIXEL, n, n, (x, y) => {
    const cell = discCell(n, x, y);
    if (cell !== 'rim') return cell && fill;
    const turn = Math.atan2(y + 0.5 - n / 2, x + 0.5 - n / 2) / (2 * Math.PI) + 1;
    return dashes > 0 && Math.floor(turn * dashes * 2) % 2 === 0 ? fill : rim;
  });
  const size = n * PIXEL;
  canvas.style.cssText += `;position:absolute;left:${-Math.round(size / 2)}px;top:${-Math.round(size / 2)}px`;
  return canvas;
}

/** As peças do analógico, na ordem em que se empilham. Cada uma tem o centro na origem do elemento. */
export function drawStick(radius: number, run: number, knob: number): Record<'ring' | 'base' | 'arrow' | 'knob' | 'running', HTMLCanvasElement> {
  const { paper } = PALETTE;
  const arrow = drawIcon('jump', 2);
  arrow.style.cssText += `;position:absolute;left:-16px;top:${-run - 34}px`;
  return {
    ring: disc(run, null, clear(INK, 0.4), 12),
    base: disc(radius, clear(paper.light, 0.2), clear(INK, 0.7)),
    arrow,
    knob: disc(knob, clear(paper.light, 0.5), clear(INK, 0.95)),
    running: disc(knob, clear(ACCENT, 1), clear(INK, 1)),
  };
}
