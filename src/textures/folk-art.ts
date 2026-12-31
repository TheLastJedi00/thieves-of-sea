import { PALETTE } from './palette';
import { organicField, PixelArt, Rng, shiftRGB, type Material, type Rect } from './pixel-art';
import { DECALS, SURFACES, surfaceLayer, type SurfaceDef } from './surfaces';

/** O que a spec 019 vai desenhar na camada: rostos dos vendedores e roupas. Até lá, fica vazio. */
export const FOLK_RESERVED: readonly Rect[] = [
  { x: 0, y: 16, w: 128, h: 16 },
  { x: 0, y: 64, w: 128, h: 64 },
];

/** Desenha a parte dos jogadores. As costas espelham a frente, e o meio da célula é o meio do corpo. */
function drawFolk(art: PixelArt, rng: Rng): void {
  art.fill({ color: [0, 0, 0], height: 0.5 });
  for (let i = 0; i < 4; i++) drawFace(art, rng, DECALS[`face${i as 0 | 1 | 2 | 3}`], i);
  drawLocks(art, rng, DECALS.hair, 0.4);
  drawLocks(art, rng, DECALS.beard, 0.75);
  drawKerchief(art, rng, DECALS.kerchief);
  drawFelt(art, rng, DECALS.hat);
  drawShirt(art, rng, DECALS.shirt);
  drawTrousers(art, rng, DECALS.trousers);
  drawBoots(art, rng, DECALS.boots);
  drawBelt(art, rng, DECALS.belt);
  drawBase(art, rng, DECALS.skin, PALETTE.skin, 0.16);
}

/** A camada `folk` pintada. Só se baixa com quem a veste: `repaint` a põe no lugar da lisa. */
export const FOLK: SurfaceDef = { ...SURFACES[surfaceLayer('folk')], draw: drawFolk };

/** Fundo com manchas suaves do material. */
function drawBase(art: PixelArt, rng: Rng, d: Rect, ramp: Material, contrast: number): void {
  const field = organicField(rng, art.size, 7, 7);
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) art.pixel(d.x + x, d.y + y, { color: shiftRGB(ramp.base, field(x, y) * contrast, ramp), height: 0.6 + field(x, y) * 0.08 });
}

/** Pixels de um lado do meio da célula, com o espelho do outro. */
function both(art: PixelArt, d: Rect, fromMiddle: number, y: number, w: number, h: number, delta: number, ramp: Material): void {
  const middle = d.x + d.w / 2;
  art.shift(middle + fromMiddle, d.y + y, w, h, delta, ramp);
  art.shift(middle - fromMiddle - w, d.y + y, w, h, delta, ramp);
}

/**
 * Rosto de 25 cm: queixo embaixo, boca, nariz, olhos e sobrancelhas. Os quatro mudam na boca, nas sobrancelhas e nas marcas,
 * em traços de 2 pixels, para a expressão ainda se ler a 5 m.
 */
function drawFace(art: PixelArt, rng: Rng, d: Rect, kind: number): void {
  const { skin } = PALETTE;
  drawBase(art, rng, d, skin, 0.1);
  const put = (x: number, y: number, w: number, h: number, delta: number) => art.shift(d.x + x, d.y + y, w, h, delta, skin);
  // Têmporas, faces e sombra do queixo.
  both(art, d, 6, 0, 2, 16, -0.28, skin);
  both(art, d, 3, 5, 3, 2, -0.12, skin);
  put(0, 0, 16, 1, -0.4);
  // Órbitas, olhos e sobrancelhas.
  both(art, d, 1, 8, 4, 3, -0.3, skin);
  for (const [x, pupil] of [[4, 5], [10, 10]]) {
    art.rect(d.x + x, d.y + 9, 2, 1, { color: [246, 240, 228], height: 0.6 });
    art.rect(d.x + pupil, d.y + 9, 1, 1, { color: [38, 26, 24], height: 0.6 });
  }
  const brow = [0, 1, 0, 1][kind];
  both(art, d, 1 + brow, 11, 4, 1, -0.95, skin);
  if (brow) both(art, d, 1, 10, 2, 1, -0.95, skin);
  // Nariz: dorso claro e asa escura.
  put(7, 7, 2, 4, 0.55);
  put(6, 6, 4, 1, -0.45);
  const [w, y] = [[4, 3], [4, 4], [6, 4], [4, 3]][kind];
  put(8 - w / 2, y, w, 1, -0.85);
  if (kind === 2) for (const x of [4, 11]) put(x, y + 1, 1, 1, -0.7);
  // Marcas de cada um: cicatriz na face, rugas na testa, bigode aparado.
  if (kind === 1) for (let k = 0; k < 4; k++) put(11 + (k >> 1), 4 + k, 1, 1, 0.9);
  if (kind === 2) for (const row of [13, 15]) put(4, row, 8, 1, -0.25);
  if (kind === 3) put(5, 5, 6, 1, -0.8);
}

/** Mechas que caem, em grupos de 2 a 3 pixels. `rough`: quanto elas se separam. */
function drawLocks(art: PixelArt, rng: Rng, d: Rect, rough: number): void {
  const { hair } = PALETTE;
  drawBase(art, rng, d, hair, 0.15);
  for (let x = 0; x < d.w; ) {
    const w = 2 + rng.int(2);
    const cut = rng.int(6);
    for (let k = 0; k < w && x + k < d.w; k++) {
      const edge = k === 0 ? -rough : k === 1 ? 0.35 : 0;
      for (let y = 0; y < d.h; y++) {
        const tip = (y + cut) % 8 === 0 ? -0.3 : 0;
        art.shift(d.x + x + k, d.y + y, 1, 1, edge + tip, hair);
        art.raise(d.x + x + k, d.y + y, 1, 1, k === 0 ? -0.3 : 0.15);
      }
    }
    x += w;
  }
}

/** Pano amarrado: dobras largas que correm para o nó, e bolas claras. */
function drawKerchief(art: PixelArt, rng: Rng, d: Rect): void {
  const { linen } = PALETTE;
  drawBase(art, rng, d, linen, 0.12);
  for (let x = 0; x < d.w; x++) {
    for (let y = 0; y < d.h; y++) {
      const fold = (x + Math.floor(y / 2)) % 8;
      if (fold < 2) art.shift(d.x + x, d.y + y, 1, 1, fold === 0 ? -0.4 : -0.18, linen);
      if (x % 5 === 2 && (y + (x % 2) * 3) % 6 < 2) art.pixel(d.x + x, d.y + y, { color: linen.light });
    }
  }
  art.shift(d.x, d.y, d.w, 1, -0.6, linen);
}

/** Feltro: liso, com a fita junto da copa e a aba gasta na beira. */
function drawFelt(art: PixelArt, rng: Rng, d: Rect): void {
  const { leather } = PALETTE;
  drawBase(art, rng, d, leather, 0.3);
  art.shift(d.x, d.y, d.w, 3, -0.65, leather);
  art.shift(d.x, d.y + 3, d.w, 1, 0.5, leather);
  art.shift(d.x, d.y + d.h - 1, d.w, 1, 0.45, leather);
  art.raise(d.x, d.y, d.w, 3, 0.25);
}

/** Camisa: gola aberta com cadarço, dobras que caem dos ombros e a barra presa no cinto. */
function drawShirt(art: PixelArt, rng: Rng, d: Rect): void {
  const { linen } = PALETTE;
  drawBase(art, rng, d, linen, 0.14);
  for (const [from, sway, delta] of [[4, 2, -0.35], [9, -1, -0.22], [13, 1, -0.3]]) {
    for (let y = 0; y < 26; y++) both(art, d, from + Math.round(sway * Math.sin(y / 6)), y, 1, 1, delta * (y < 3 || y > 22 ? 0.6 : 1), linen);
  }
  // Costura do ombro e franzido na cintura.
  both(art, d, 3, 27, 13, 1, -0.4, linen);
  for (let x = 0; x < 16; x += 3) both(art, d, x, 0, 1, 3, -0.45, linen);
  // Abertura da gola, com o cadarço cruzado.
  for (let y = 0; y < 11; y++) {
    const half = Math.ceil(y / 4);
    both(art, d, 0, 21 + y, Math.max(half, 1), 1, -0.75, linen);
    both(art, d, Math.max(half, 1), 21 + y, 1, 1, 0.8, linen);
    if (y % 4 === 1) both(art, d, 0, 21 + y, Math.max(half, 1), 1, 1.4, linen);
  }
}

/** Calça de lona: costura do lado, remendo e joelho gasto. */
function drawTrousers(art: PixelArt, rng: Rng, d: Rect): void {
  const { linen } = PALETTE;
  drawBase(art, rng, d, linen, 0.2);
  art.vein(rng, { x: d.x + 5, y: d.y, length: 32, vertical: true, sway: 1.5 }, -0.35, linen, d);
  art.vein(rng, { x: d.x + 25, y: d.y, length: 32, vertical: true, sway: 1.5 }, -0.35, linen, d);
  both(art, d, 0, 0, 1, 32, -0.45, linen);
  art.cluster(rng, d.x + 12, d.y + 6, 4, 3, 0.4, linen, d);
  art.cluster(rng, d.x + 21, d.y + 7, 3, 3, 0.35, linen, d);
  art.shift(d.x + 9, d.y + 17, 6, 6, 0.3, linen);
  art.frame(d.x + 9, d.y + 17, 6, 6, 1, { height: 0.8 });
  for (let k = 0; k < 6; k += 2) for (const [x, y] of [[9 + k, 17], [9 + k, 22], [9, 17 + k], [14, 17 + k]]) art.shift(d.x + x, d.y + y, 1, 1, -0.7, linen);
}

/** Bota de cano dobrado: sola, vincos no tornozelo e a vira mais clara. */
function drawBoots(art: PixelArt, rng: Rng, d: Rect): void {
  const { leather } = PALETTE;
  drawBase(art, rng, d, leather, 0.25);
  art.rect(d.x, d.y, d.w, 2, { height: 0.9 });
  art.shift(d.x, d.y, d.w, 2, -0.7, leather);
  art.shift(d.x, d.y + 2, d.w, 1, 0.35, leather);
  for (const [x, y, w] of [[3, 7, 7], [18, 8, 8], [8, 10, 9], [22, 11, 6], [2, 13, 6]]) {
    art.shift(d.x + x, d.y + y, w, 1, -0.5, leather);
    art.shift(d.x + x, d.y + y + 1, w, 1, 0.25, leather);
  }
  art.shift(d.x, d.y + 19, d.w, 1, -0.75, leather);
  art.shift(d.x, d.y + 20, d.w, 6, 0.4, leather);
  art.raise(d.x, d.y + 20, d.w, 6, 0.25);
}

/** Cinto de couro com fivela de latão no meio. */
function drawBelt(art: PixelArt, rng: Rng, d: Rect): void {
  const { leather, gold } = PALETTE;
  drawBase(art, rng, d, leather, 0.3);
  art.shift(d.x, d.y, d.w, d.h, -0.5, leather);
  art.shift(d.x, d.y + d.h - 1, d.w, 1, 0.3, leather);
  art.shift(d.x, d.y, d.w, 1, -0.5, leather);
  for (let x = 2; x < d.w; x += 5) art.shift(d.x + x, d.y + 3, 1, 1, -0.6, leather);
  art.rect(d.x + 13, d.y, 6, 6, { color: gold.base, height: 1 });
  art.shift(d.x + 13, d.y + 5, 6, 1, 0.8, gold);
  art.shift(d.x + 13, d.y, 6, 1, -0.5, gold);
  art.rect(d.x + 15, d.y + 2, 2, 2, { color: gold.shadow, height: 0.6 });
}
