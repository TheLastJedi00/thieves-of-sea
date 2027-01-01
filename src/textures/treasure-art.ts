import { PALETTE } from './palette';
import { hex, mixRGB, organicField, shiftRGB, type Material, type PixelArt, type Rect, type Rng } from './pixel-art';
import { block, lump, stroke } from './relief-art';
import { quantize } from './structure-art';
import { TREASURE_DECALS as CUTS } from './treasure-cuts';

/** O desenho dos tesouros: mapa, louça, astrolábio, chapas, brocado e especiaria. */

const tone = (shadow: string, base: string, light: string): Material => ({ shadow: hex(shadow), base: hex(base), light: hex(light) });
const INK = tone('#2a1710', '#5a3422', '#8a5a3c');
const COBALT = tone('#16224a', '#33508f', '#7a98c8');
const GLAZE = tone('#8a8674', '#e2dcc6', '#fffaea');
const CRIMSON = tone('#33101a', '#96303c', '#dc7a74');
const SAFFRON = tone('#6a2a0c', '#cf7a22', '#ffc860');
const RED = hex('#a3261f');

/** Fundo de um material, com manchas largas. */
function ground(art: PixelArt, rng: Rng, { x, y, w, h }: Rect, ramp: Material, rough = 0.35, height = 0.5): void {
  const field = organicField(rng, art.size, 5, 5);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) art.pixel(x + i, y + j, { color: shiftRGB(ramp.base, quantize(field(x + i, y + j) * rough), ramp), height: height + quantize(field(x + i, y + j)) * 0.15 });
}
/** Uso e sujeira: manchas largas que escurecem ou clareiam um pouco o que já está desenhado, e o amassam. */
function worn(art: PixelArt, rng: Rng, { x, y, w, h }: Rect): void {
  const field = organicField(rng, art.size, 9, 9);
  for (let j = y; j < y + h; j++) {
    for (let i = x; i < x + w; i++) {
      const step = quantize(field(i, j) * 0.5);
      const color = art.getColor(i, j);
      art.pixel(i, j, { color: mixRGB(color, step < 0 ? hex('#2a1c24') : hex('#fff0cc'), Math.abs(step) * 0.28), height: art.getHeight(i, j) + step * 0.12 });
    }
  }
}
/** Percorre um disco, com a distância ao meio de 0 a 1 e o ângulo. */
function disc({ x, y, w, h }: Rect, each: (x: number, y: number, r: number, angle: number) => void): void {
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const [dx, dy] = [(i + 0.5 - w / 2) / (w / 2), (j + 0.5 - h / 2) / (h / 2)];
      const r = Math.hypot(dx, dy);
      if (r <= 1) each(x + i, y + j, r, Math.atan2(dy, dx));
    }
  }
}

function drawMap(art: PixelArt, rng: Rng, cut: Rect): void {
  const { paper } = PALETTE;
  ground(art, rng, cut, paper, 0.3);
  const { x, y, w, h } = cut;
  // Bordas gastas e duas dobras.
  for (let i = 0; i < w; i++) for (const j of [0, h - 1]) art.pixel(x + i, y + j, { color: shiftRGB(paper.base, -0.7, paper), height: 0.35 });
  for (let j = 0; j < h; j++) for (const i of [0, w - 1]) art.pixel(x + i, y + j, { color: shiftRGB(paper.base, -0.7, paper), height: 0.35 });
  for (const i of [13, 26]) {
    art.shift(x + i, y + 1, 1, h - 2, -0.3, paper);
    art.shift(x + i + 1, y + 1, 1, h - 2, 0.25, paper);
  }
  // A costa, a tinta, com um tom de terra por dentro.
  const coast = (angle: number): number => 10.5 + 2.2 * Math.sin(angle * 2 + 0.6) + 1.4 * Math.sin(angle * 5);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const [dx, dy] = [(i - 19) / 1.25, j - 16];
      const edge = Math.hypot(dx, dy) - coast(Math.atan2(dy, dx));
      if (edge < -0.6) art.pixel(x + i, y + j, { color: mixRGB(paper.base, INK.light, 0.28), height: 0.5 });
      else if (edge < 0.6) art.pixel(x + i, y + j, { color: INK.base, height: 0.42 });
    }
  }
  // O caminho pontilhado e o X.
  for (const [i, j] of [[9, 10], [12, 12], [15, 12], [18, 14]]) art.rect(x + i, y + j, 2, 1, { color: INK.shadow, height: 0.45 });
  for (let k = -3; k <= 3; k++) for (const s of [1, -1]) for (const wide of [0, 1]) art.pixel(x + 24 + k + wide, y + 18 + s * k, { color: RED, height: 0.45 });
}

function drawAstrolabe(art: PixelArt, cut: Rect): void {
  const { gold, darkWood } = PALETTE;
  art.rect(cut.x, cut.y, cut.w, cut.h, { color: shiftRGB(darkWood.base, -0.3, darkWood), height: 0.2 });
  disc(cut, (x, y, r, angle) => {
    const mark = r > 0.74 && r < 0.9 && Math.abs(Math.sin(angle * 12)) < 0.3;
    const line = mark || Math.abs(r - 0.72) < 0.035 || Math.abs(r - 0.42) < 0.035;
    art.pixel(x, y, { color: shiftRGB(gold.base, line ? -0.75 : quantize(-Math.sin(angle + 0.8) * 0.25 * r + (r > 0.9 ? 0.3 : 0)), gold), height: line ? 0.5 : r > 0.9 ? 1 : 0.8 });
  });
  // A régua que se aponta para o astro, e o pino.
  const [mx, my] = [cut.x + 16, cut.y + 16];
  stroke(art, mx - 9, my - 9, mx + 9, my + 9, 2.4, gold, 1);
  lump(art, mx, my, 2.5, 2.5, PALETTE.iron, 1);
}

function drawPlate(art: PixelArt, cut: Rect): void {
  art.rect(cut.x, cut.y, cut.w, cut.h, { color: GLAZE.shadow, height: 0.3 });
  disc(cut, (x, y, r, angle) => {
    const petal = r < 0.42 && Math.abs(Math.sin(angle * 3)) * 0.42 > r - 0.06;
    const rim = (r > 0.78 && r < 0.86) || (r > 0.58 && r < 0.78 && Math.sin(angle * 8) > 0.45);
    const ramp = petal || rim ? COBALT : GLAZE;
    art.pixel(x, y, { color: shiftRGB(ramp.base, quantize(-Math.sin(angle + 0.8) * 0.45 * r + (r > 0.93 ? 0.3 : 0)), ramp), height: 0.5 + Math.round(r * r * 5) / 10 });
  });
}

function drawPlates(art: PixelArt, rng: Rng): void {
  const { gold, iron } = PALETTE;
  const { crownPlate: a, padlock: b, blade: c } = CUTS;
  // Coroa em relevo sobre o esmalte vermelho, com a moldura dourada.
  block(art, a.x, a.y, a.w, a.h, gold, 0.9);
  block(art, a.x + 2, a.y + 2, a.w - 4, a.h - 4, CRIMSON, 0.6);
  block(art, a.x + 4, a.y + 6, 12, 3, gold, 1);
  for (const [x, top] of [[5, 15], [10, 18], [15, 15]]) {
    stroke(art, a.x + x, a.y + 9, a.x + x, a.y + top - 2, 2.4, gold);
    lump(art, a.x + x, a.y + top, 1.7, 1.7, gold, 1);
  }
  // Chapa de ferro com rebites, o cadeado e o furo da chave.
  block(art, b.x, b.y, b.w, b.h, iron, 0.7);
  for (const x of [2, 13]) for (const y of [2, 17]) lump(art, b.x + x, b.y + y, 1.2, 1.2, { ...iron, base: iron.light }, 1);
  stroke(art, b.x + 5, b.y + 10, b.x + 5, b.y + 15, 2, iron, 1);
  stroke(art, b.x + 11, b.y + 10, b.x + 11, b.y + 15, 2, iron, 1);
  stroke(art, b.x + 5, b.y + 16, b.x + 11, b.y + 16, 2, iron, 1);
  block(art, b.x + 3, b.y + 3, 10, 8, gold, 1);
  art.rect(b.x + 7, b.y + 5, 2, 4, { color: iron.shadow, height: 0.3 });
  // Lâmina gasta: fio claro embaixo e a nervura no meio.
  block(art, c.x, c.y, c.w, c.h, iron, 0.8);
  // Chapa batida: amassados largos, a nervura alta e o fio que afina.
  const dents = organicField(rng, art.size, 7, 7);
  for (let j = 1; j < c.h - 1; j++) {
    for (let i = 1; i < c.w - 1; i++) {
      const rise = 0.12 * quantize(dents(c.x + i, c.y + j)) + (i === 7 || i === 8 ? 0.25 : 0) - (j < 4 ? 0.1 * (4 - j) : 0);
      art.pixel(c.x + i, c.y + j, { color: shiftRGB(iron.base, quantize(dents(c.x + i, c.y + j) * 0.5), iron), height: 0.7 + rise });
    }
  }
  art.shift(c.x, c.y, c.w, 4, 0.5, iron);
  art.shift(c.x + 7, c.y + 4, 2, c.h - 4, 0.3, iron);
  art.shift(c.x + 9, c.y + 4, 1, c.h - 4, -0.45, iron);
  for (const [x, y] of [[3, 13], [11, 9], [5, 7]]) art.cluster(rng, c.x + x, c.y + y, 2, 1.6, -0.5, PALETTE.rust, c);
}

function drawSoft(art: PixelArt, rng: Rng): void {
  const { brocade: a, relicPane: b, spiceHeap: c } = CUTS;
  const { linen, gold } = PALETTE;
  // Losangos com uma flor em cada um, em claro, para a peça tingir.
  for (let j = 0; j < a.h; j++) {
    for (let i = 0; i < a.w; i++) {
      const [u, v] = [Math.abs(((i + 4) % 8) - 4), Math.abs(((j + 5) % 11) - 5)];
      const line = Math.abs(u / 4 + v / 5.5 - 1) < 0.16;
      const flower = u / 4 + v / 5.5 < 0.4;
      art.pixel(a.x + i, a.y + j, { color: shiftRGB(linen.base, line ? 0.55 : flower ? 0.3 : quantize(-0.25 - (j % 2) * 0.1), linen), height: line || flower ? 0.9 : 0.6 });
    }
  }
  // Janela em ogiva, de esmalte azul, com a estrela dos navegantes.
  block(art, b.x, b.y, b.w, b.h, gold, 0.95);
  for (let j = 0; j < 17; j++) {
    const half = Math.min(5, Math.sqrt(Math.max(0, 17 - j)) * 1.7);
    for (let i = -Math.round(half); i < Math.round(half); i++) art.pixel(b.x + 8 + i, b.y + 2 + j, { color: shiftRGB(COBALT.base, quantize((j - 8) * 0.04), COBALT), height: 0.45 });
  }
  stroke(art, b.x + 8, b.y + 5, b.x + 8, b.y + 13, 1.6, gold);
  stroke(art, b.x + 5, b.y + 9, b.x + 11, b.y + 9, 1.6, gold);
  // Pó em montes, com grãos mais claros.
  ground(art, rng, c, SAFFRON, 0.5, 0.6);
  for (let k = 0; k < 16; k++) art.cluster(rng, rng.range(c.x + 2, c.x + c.w - 2), rng.range(c.y + 2, c.y + c.h - 2), 2, 1.4, k % 3 ? 0.45 : -0.45, SAFFRON, c);
}

export function drawTreasures(art: PixelArt, rng: Rng): void {
  drawMap(art, rng, CUTS.treasureMap);
  drawAstrolabe(art, CUTS.astrolabe);
  drawPlate(art, CUTS.plate);
  drawPlates(art, rng);
  drawSoft(art, rng);
  for (const cut of [CUTS.crownPlate, CUTS.padlock, CUTS.brocade, CUTS.relicPane]) worn(art, rng, cut);
}
