import { organicField, shiftRGB, type Material, type PixelArt, type Rect, type Rng } from './pixel-art';

/** Fundo com manchas suaves do material. */
export function drawBase(art: PixelArt, rng: Rng, d: Rect, ramp: Material, contrast: number): void {
  const field = organicField(rng, art.size, 7, 7);
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) art.pixel(d.x + x, d.y + y, { color: shiftRGB(ramp.base, field(x, y) * contrast, ramp), height: 0.6 + field(x, y) * 0.08 });
}

/** Pixels de um lado do meio da célula, com o espelho do outro. */
export function both(art: PixelArt, d: Rect, fromMiddle: number, y: number, w: number, h: number, delta: number, ramp: Material): void {
  const middle = d.x + d.w / 2;
  art.shift(middle + fromMiddle, d.y + y, w, h, delta, ramp);
  art.shift(middle - fromMiddle - w, d.y + y, w, h, delta, ramp);
}
