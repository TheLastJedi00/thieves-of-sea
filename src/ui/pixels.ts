import type { RGB } from '../textures/pixel-art';

export const cssColor = (color: RGB): string => `rgb(${color.join()})`;

/** Pinta um desenho num canvas, um pixel por célula. O tamanho na tela vem de quem o usa. */
export function paintPixels(width: number, height: number, colorAt: (x: number, y: number) => string | null): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  canvas.className = 'pixels';
  canvas.setAttribute('aria-hidden', 'true');
  const g = canvas.getContext('2d')!;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = colorAt(x, y);
      if (!color) continue;
      g.fillStyle = color;
      g.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

/** O mesmo, com cada pixel do desenho valendo `scale` pixels de CSS: inteiro, para nenhum sair maior que o outro. */
export function scaledPixels(scale: number, ...drawing: Parameters<typeof paintPixels>): HTMLCanvasElement {
  const canvas = paintPixels(...drawing);
  canvas.style.width = `${canvas.width * scale}px`;
  canvas.style.height = `${canvas.height * scale}px`;
  return canvas;
}
