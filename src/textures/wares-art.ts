import { PALETTE } from './palette';
import { hex, mixRGB, organicField, shiftRGB, type Material, type PixelArt, type Rect, type Rng } from './pixel-art';
import { quantize } from './structure-art';
import { SURFACES, surfaceLayer, type DecalDef, type SurfaceDef } from './surfaces';

/** Recortes da camada `wares`, das placas e das mercadorias dos postos. Ficam aqui, e não em `DECALS`, porque só se baixam com ela. */
export const WARES_DECALS = {
  /** Brasões das lojas: balança, barril e pincel. 0,5 m. */
  buyerSign: { surface: 'wares', x: 0, y: 0, w: 32, h: 32 },
  grocerSign: { surface: 'wares', x: 32, y: 0, w: 32, h: 32 },
  dyerSign: { surface: 'wares', x: 64, y: 0, w: 32, h: 32 },
  /** Carvão em brasa, 0,5 m: repete nos dois sentidos. */
  coals: { surface: 'wares', x: 96, y: 0, w: 32, h: 32 },
  /** O que cada loja tem numa prateleira: ~0,66 × 0,63 m. Uma emenda com a outra. */
  buyerGoods: { surface: 'wares', x: 0, y: 32, w: 42, h: 40 },
  grocerGoods: { surface: 'wares', x: 42, y: 32, w: 42, h: 40 },
  dyerGoods: { surface: 'wares', x: 84, y: 32, w: 42, h: 40 },
} as const satisfies Record<string, DecalDef>;

/** O lugar dos baús de tesouro, da pá e do mapa, que a entrega C vai desenhar. Até lá, fica vazio. */
export const WARES_RESERVED: Rect = { x: 0, y: 72, w: 128, h: 56 };

const tone = (shadow: string, base: string, light: string): Material => ({ shadow: hex(shadow), base: hex(base), light: hex(light) });
const SIGNS = { buyer: tone('#10231c', '#2c5a44', '#5f9a78'), grocer: tone('#331110', '#8a3026', '#cf6a48'), dyer: tone('#111c33', '#2d4f83', '#6b9ac4') };
const CLAY = tone('#3a1c12', '#a65a36', '#e0a070');
const GREEN = tone('#16291c', '#4b7a4a', '#a5c17a');
const INDIGO = tone('#141a33', '#3b4c86', '#8ea2d0');
const CRIMSON = tone('#33101a', '#96303c', '#dc7a74');
const OCHRE = tone('#3f270e', '#c08a35', '#f0cf7c');

/** Forma arredondada com a luz no alto, à esquerda. `ry` achata, e `flat` corta o pé. */
function lump(art: PixelArt, cx: number, cy: number, rx: number, ry: number, ramp: Material, lift = 0.8, flat = -Infinity): void {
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
function block(art: PixelArt, x: number, y: number, w: number, h: number, ramp: Material, lift = 0.8): void {
  art.rect(x, y, w, h, { color: ramp.base, height: lift });
  art.bevel(x, y, w, h, w > 4 && h > 4 ? [lift - 0.3, lift] : [lift], ramp, 0.5);
}

/** Traço grosso de um ponto a outro. */
function stroke(art: PixelArt, x0: number, y0: number, x1: number, y1: number, width: number, ramp: Material, lift = 0.95): void {
  const steps = 2 * Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  for (let k = 0; k <= steps; k++) lump(art, x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps, width / 2, width / 2, ramp, lift);
}

/** Escudo redondo pintado, de aro dourado. */
function shield(art: PixelArt, { x, y }: Rect, ramp: Material): void {
  art.rect(x, y, 32, 32, { color: shiftRGB(PALETTE.darkWood.base, -0.3, PALETTE.darkWood), height: 0.4 });
  lump(art, x + 16, y + 16, 15.6, 15.6, PALETTE.gold, 1);
  for (let j = 0; j < 32; j++) {
    for (let i = 0; i < 32; i++) {
      const r = Math.hypot(i - 15.5, j - 15.5);
      if (r < 13) art.pixel(x + i, y + j, { color: shiftRGB(ramp.base, r > 11.6 ? -0.6 : quantize((j - i) * 0.008), ramp), height: 0.5 });
    }
  }
}

function drawSigns(art: PixelArt): void {
  const { gold, paper, oak, iron } = PALETTE;
  const { buyerSign: a, grocerSign: b, dyerSign: c } = WARES_DECALS;
  shield(art, a, SIGNS.buyer);
  // Balança.
  stroke(art, a.x + 16, a.y + 7, a.x + 16, a.y + 25, 2, gold);
  stroke(art, a.x + 11, a.y + 6, a.x + 21, a.y + 6, 2, gold);
  stroke(art, a.x + 7, a.y + 23, a.x + 25, a.y + 23, 2, gold);
  for (const side of [8, 24]) {
    for (const foot of [-3, 3]) stroke(art, a.x + side, a.y + 22, a.x + side + foot, a.y + 14, 1, paper);
    lump(art, a.x + side, a.y + 13.5, 4, 3, gold, 1);
  }
  lump(art, a.x + 16, a.y + 26, 2, 2, paper, 1);
  shield(art, b, SIGNS.grocer);
  // Barril de frente, com os aros.
  for (let j = 0; j < 18; j++) {
    const half = 5.4 + 1.9 * Math.sin((Math.PI * (j + 0.5)) / 18);
    for (let i = -Math.round(half); i < Math.round(half); i++) {
      const hoop = j < 2 || j > 15 || (j > 4 && j < 7) || (j > 10 && j < 13);
      const ramp = hoop ? iron : oak;
      art.pixel(b.x + 16 + i, b.y + 7 + j, { color: shiftRGB(hoop ? iron.light : mixRGB(oak.base, paper.base, 0.35), quantize(-(i / half) * 0.35 - (i % 4 === 0 ? 0.3 : 0)), ramp), height: hoop ? 1 : 0.85 });
    }
  }
  shield(art, c, SIGNS.dyer);
  // Pincel atravessado e uma gota de tinta.
  stroke(art, c.x + 23, c.y + 24, c.x + 15, c.y + 15, 3, oak);
  stroke(art, c.x + 16, c.y + 16, c.x + 13, c.y + 13, 5, iron);
  stroke(art, c.x + 12, c.y + 12, c.x + 9, c.y + 8, 5, paper);
  lump(art, c.x + 9, c.y + 7.5, 2.5, 2, CRIMSON, 1);
  lump(art, c.x + 21.5, c.y + 10, 3, 3, CRIMSON, 1);
  stroke(art, c.x + 21.5, c.y + 12, c.x + 21.5, c.y + 15, 1.5, CRIMSON);
}

function drawCoals(art: PixelArt, rng: Rng, { x: x0, y: y0, w, h }: Rect): void {
  const { ember, charred } = PALETTE;
  const field = organicField(rng, 32, 5, 5);
  const crust = organicField(rng, 32, 3, 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // As frestas entre um carvão e outro ardem.
      const crack = 1 - Math.min(1, Math.abs(field(x, y)) * 3.4);
      const hot = Math.max(0, crack + crust(x, y) * 0.3);
      const color = hot > 0.35 ? shiftRGB(ember.base, quantize((hot - 0.65) * 1.5), ember) : shiftRGB(mixRGB(charred.base, ember.shadow, 0.35), quantize(crust(x, y) * 0.5), charred);
      art.pixel(x0 + x, y0 + y, { color, height: 0.85 - hot * 0.5 });
    }
  }
}

/** Fundo escuro de uma prateleira, com a tábua embaixo e a sombra da de cima. */
function bay(art: PixelArt, rng: Rng, { x, y, w, h }: Rect): void {
  const { darkWood } = PALETTE;
  const field = organicField(rng, art.size, 2, 20);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) art.pixel(x + i, y + j, { color: shiftRGB(darkWood.base, quantize(-0.55 + field(x + i, j) * 0.25 - (j > h - 7 ? 0.25 : 0)), darkWood), height: 0.1 });
  art.rect(x, y, w, 4, { color: shiftRGB(darkWood.base, 0.2, darkWood), height: 0.95 });
  art.shift(x, y + 3, w, 1, 0.45, darkWood);
  art.shift(x, y, w, 1, -0.5, darkWood);
}

function drawGoods(art: PixelArt, rng: Rng): void {
  const { gold, paper, oak, iron, canvas, linen } = PALETTE;
  const { buyerGoods: a, grocerGoods: b, dyerGoods: c } = WARES_DECALS;
  for (const cut of [a, b, c]) bay(art, rng, cut);
  const floor = a.y + 4;
  // Feitoria: caixa de ferragens, livros, uma jarra e um saco de moedas.
  block(art, a.x + 1, floor, 13, 10, oak);
  for (const x of [3, 10]) block(art, a.x + x, floor, 2, 10, iron, 1);
  block(art, a.x + 6, floor + 4, 3, 4, gold, 1);
  [SIGNS.buyer, CRIMSON, INDIGO].forEach((ramp, k) => block(art, a.x + 2, floor + 10 + 4 * k, 12 - k, 4, ramp));
  lump(art, a.x + 21, floor + 7, 5.5, 7, CLAY, 0.9, floor);
  block(art, a.x + 19, floor + 13, 4, 6, CLAY);
  block(art, a.x + 18, floor + 18, 6, 2, CLAY, 1);
  lump(art, a.x + 34, floor + 6, 7, 7, canvas, 0.9, floor);
  lump(art, a.x + 34, floor + 14, 3, 3, canvas);
  art.rect(a.x + 32, floor + 11, 5, 2, { color: oak.shadow, height: 0.7 });
  lump(art, a.x + 34, floor + 6, 3, 3, gold, 1);
  // Armazém: pães, queijo, potes e verduras.
  for (const [x, y] of [[7, 3], [18, 3], [12, 9]]) {
    lump(art, b.x + x, floor + y, 6, 4, OCHRE, 0.9, floor);
    for (const cut of [-2, 1]) stroke(art, b.x + x + cut, floor + y + 1, b.x + x + cut + 1, floor + y + 3, 1, oak);
  }
  block(art, b.x + 2, floor + 15, 11, 12, CLAY);
  block(art, b.x + 1, floor + 26, 13, 3, linen, 1);
  block(art, b.x + 16, floor + 15, 9, 9, GREEN);
  block(art, b.x + 15, floor + 23, 11, 3, linen, 1);
  lump(art, b.x + 33, floor + 7, 8, 7.5, OCHRE, 0.95, floor);
  for (const [x, y, ramp] of [[30, 17, CRIMSON], [37, 17, GREEN], [34, 22, CRIMSON]] as const) lump(art, b.x + x, floor + y, 3.6, 3.6, ramp, 0.9);
  // Ateliê: rolos de pano empilhados, dobras e potes de tinta.
  const rolls = [INDIGO, CRIMSON, OCHRE, GREEN, linen, CRIMSON];
  [[5, 5], [15, 5], [25, 5], [10, 13], [20, 13], [15, 21]].forEach(([x, y], k) => {
    lump(art, c.x + x, floor + y, 5, 5, rolls[k], 0.95, floor);
    lump(art, c.x + x, floor + y, 2, 2, { ...rolls[k], base: rolls[k].shadow }, 0.6);
  });
  [INDIGO, linen, GREEN].forEach((ramp, k) => block(art, c.x + 31, floor + 4 * k, 10, 4, ramp));
  for (const [x, ramp] of [[31, CRIMSON], [37, INDIGO]] as const) {
    block(art, c.x + x, floor + 13, 5, 6, paper);
    art.rect(c.x + x, floor + 17, 5, 2, { color: ramp.base, height: 1 });
  }
  for (const cut of [a, b, c]) [-0.5, -0.3, -0.15].forEach((delta, k) => art.shift(cut.x, cut.y + cut.h - 1 - k, cut.w, 1, delta, PALETTE.darkWood));
}

function drawWares(art: PixelArt, rng: Rng): void {
  art.fill({ color: PALETTE.darkWood.base, height: 0.5 });
  drawSigns(art);
  drawCoals(art, rng, WARES_DECALS.coals);
  drawGoods(art, rng);
}

/** A camada `wares` pintada. Baixa-se com os postos: `repaint` a põe no lugar da lisa. */
export const WARES: SurfaceDef = { ...SURFACES[surfaceLayer('wares')], draw: drawWares };
