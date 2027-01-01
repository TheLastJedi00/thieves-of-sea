import { shiftRGB, type Material, type PixelArt } from './pixel-art';
import { quantize } from './structure-art';

/** Formas com relevo e luz do alto, à esquerda, de que se fazem placas, mercadorias e tesouros. */

/** Forma arredondada com a luz no alto, à esquerda. `ry` achata, e `flat` corta o pé. */
export function lump(art: PixelArt, cx: number, cy: number, rx: number, ry: number, ramp: Material, lift = 0.8, flat = -Infinity): void {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const [dx, dy] = [(x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry];
      const r = Math.hypot(dx, dy);
      if (r > 1 || y < flat) continue;
      art.pixel(x, y, { color: shiftRGB(ramp.base, quantize((dy - dx) * 0.42 - r * r * 0.3), ramp), height: lift - r * r * 0.35 });
    }
  }
}

/** Caixa de quinas chanfradas. */
export function block(art: PixelArt, x: number, y: number, w: number, h: number, ramp: Material, lift = 0.8): void {
  art.rect(x, y, w, h, { color: ramp.base, height: lift });
  art.bevel(x, y, w, h, w > 4 && h > 4 ? [lift - 0.3, lift] : [lift], ramp, 0.5);
}

/** Traço grosso de um ponto a outro. */
export function stroke(art: PixelArt, x0: number, y0: number, x1: number, y1: number, width: number, ramp: Material, lift = 0.95): void {
  const steps = 2 * Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  for (let k = 0; k <= steps; k++) lump(art, x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps, width / 2, width / 2, ramp, lift);
}
