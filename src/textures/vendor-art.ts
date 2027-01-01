import { both, drawBase } from './folk-brush';
import { PALETTE } from './palette';
import type { PixelArt, Rect, Rng } from './pixel-art';
import type { DecalDef } from './surfaces';

/**
 * Os vendedores na camada `folk`, só na faixa reservada a eles (y de 16 a 31): quatro rostos e quatro detalhes. Ficam
 * fora de `DECALS`, que entra no começo do jogo.
 */
const cell = (n: number, w = 16, dx = 0): DecalDef => ({ surface: 'folk', x: 16 * n + dx, y: 16, w, h: 16 });
export const VENDOR_CELLS = {
  face0: cell(0),
  face1: cell(1),
  face2: cell(2),
  face3: cell(3),
  /** Metade do avental, do meio do corpo para o lado: a outra a espelha. */
  apron: cell(4),
  /** Pano listrado da faixa e do rolo. */
  sash: cell(5),
  /** Trançado do balaio. */
  wicker: cell(6),
  /** Página do livro de contas e, ao lado, a fita de medir. */
  page: cell(7, 12),
  tape: cell(7, 4, 12),
} as const;

export function drawVendors(art: PixelArt, rng: Rng): void {
  for (const kind of [0, 1, 2, 3] as const) drawFace(art, rng, VENDOR_CELLS[`face${kind}`], kind);
  drawApron(art, rng, VENDOR_CELLS.apron);
  drawSash(art, rng, VENDOR_CELLS.sash);
  drawWicker(art, rng, VENDOR_CELLS.wicker);
  drawPapers(art, rng);
}

/** Rostos que se contam de longe: 0, de faces coradas e sorriso; 1, de sobrancelha farta e monóculo; 2, de bigode torcido; 3, de sardas e sorriso torto. */
function drawFace(art: PixelArt, rng: Rng, d: Rect, kind: 0 | 1 | 2 | 3): void {
  const { skin, gold } = PALETTE;
  drawBase(art, rng, d, skin, 0.1);
  const put = (x: number, y: number, w: number, h: number, delta: number) => art.shift(d.x + x, d.y + y, w, h, delta, skin);
  both(art, d, 6, 0, 2, 16, -0.28, skin);
  put(0, 0, 16, 1, -0.4);
  // Olhos e pálpebras.
  both(art, d, 1, 8, 4, 3, -0.25, skin);
  for (const [x, pupil] of [[4, 5], [10, 10]]) {
    art.rect(d.x + x, d.y + 9, 2, 1, { color: [246, 240, 228], height: 0.6 });
    art.rect(d.x + pupil, d.y + 9, 1, 1, { color: [38, 26, 24], height: 0.6 });
  }
  if (kind === 0 || kind === 3) both(art, d, 2, 10, 3, 1, -0.9, skin);
  // Nariz: fino no rosto 3, batatudo no 1.
  put(7, 7, 2, 4, 0.5);
  put(kind === 1 ? 5 : 6, 6, kind === 1 ? 6 : 4, 1, -0.45);
  if (kind === 0) {
    both(art, d, 3, 5, 3, 2, -0.35, skin);
    both(art, d, 1, 12, 3, 1, -0.7, skin);
    put(5, 3, 6, 1, -0.85);
    put(5, 4, 1, 1, -0.6);
    put(10, 4, 1, 1, -0.6);
  } else if (kind === 1) {
    both(art, d, 1, 11, 5, 2, -1, skin);
    both(art, d, 3, 4, 1, 3, -0.3, skin);
    put(6, 3, 4, 1, -0.85);
    for (const [x, y] of [[10, 11], [11, 11], [9, 10], [12, 10], [9, 9], [12, 9], [9, 8], [12, 8], [10, 7], [11, 7], [12, 6], [13, 5]]) art.pixel(d.x + x, d.y + y, { color: gold.base, height: 1 });
  } else if (kind === 2) {
    both(art, d, 2, 11, 3, 1, -0.95, skin);
    both(art, d, 0, 4, 4, 2, -1, skin);
    both(art, d, 4, 5, 1, 2, -1, skin);
    put(6, 2, 4, 1, -0.7);
  } else {
    both(art, d, 1, 12, 4, 1, -0.85, skin);
    for (const [x, y] of [[3, 6], [5, 5], [4, 7], [11, 6], [12, 5], [10, 5]]) put(x, y, 1, 1, -0.5);
    put(6, 3, 5, 1, -0.85);
    put(11, 4, 1, 1, -0.8);
  }
}

/** Avental: dobras que caem da cintura, mancha de farinha e a bainha costurada. */
function drawApron(art: PixelArt, rng: Rng, d: Rect): void {
  const { linen } = PALETTE;
  drawBase(art, rng, d, linen, 0.12);
  for (const [x, delta] of [[4, -0.3], [5, 0.2], [10, -0.35], [11, 0.2]]) art.shift(d.x + x, d.y + 3, 1, 13, delta, linen);
  art.cluster(rng, d.x + 7, d.y + 9, 2, 2, 0.45, linen, d);
  art.shift(d.x, d.y + 2, d.w, 1, -0.55, linen);
  for (let x = 1; x < d.w; x += 3) art.shift(d.x + x, d.y + 1, 1, 1, -0.5, linen);
  art.shift(d.x + d.w - 1, d.y, 1, d.h, -0.55, linen);
  art.raise(d.x, d.y, d.w, 2, 0.2);
}

/** Listras atravessadas, três tons da mesma tinta, com a trama do pano. */
function drawSash(art: PixelArt, rng: Rng, d: Rect): void {
  const { linen } = PALETTE;
  drawBase(art, rng, d, linen, 0.1);
  for (let y = 0; y < d.h; y++) {
    const band = y % 8;
    if (band < 2) art.shift(d.x, d.y + y, d.w, 1, band === 0 ? -0.9 : -0.7, linen);
    else if (band === 4) art.shift(d.x, d.y + y, d.w, 1, 0.9, linen);
    for (let x = y % 2; x < d.w; x += 4) art.shift(d.x + x, d.y + y, 1, 1, -0.14, linen);
  }
}

/** Palha trançada: cada fita passa por cima de duas e por baixo de duas. */
function drawWicker(art: PixelArt, rng: Rng, d: Rect): void {
  const { rope } = PALETTE;
  drawBase(art, rng, d, rope, 0.15);
  for (let y = 0; y < d.h; y++) {
    for (let x = 0; x < d.w; x++) {
      const over = (Math.floor(x / 4) + Math.floor(y / 3)) % 2 === 0;
      const edge = y % 3 === 0;
      art.shift(d.x + x, d.y + y, 1, 1, edge ? -0.55 : over ? 0.4 : -0.1, rope);
      if (over && !edge) art.raise(d.x + x, d.y + y, 1, 1, 0.25);
    }
  }
  // Borda grossa.
  art.shift(d.x, d.y + d.h - 3, d.w, 2, 0.5, rope);
  art.shift(d.x, d.y + d.h - 3, d.w, 1, -0.7, rope);
}

/** Contas em duas colunas, e a fita com um traço a cada quatro pixels. */
function drawPapers(art: PixelArt, rng: Rng): void {
  const { paper, rust, darkWood } = PALETTE;
  const { page, tape } = VENDOR_CELLS;
  drawBase(art, rng, page, paper, 0.12);
  for (let y = 2; y < 14; y += 2) {
    art.shift(page.x + 1, page.y + y, 3 + rng.int(3), 1, -0.75, paper);
    art.rect(page.x + 8, page.y + y, 2 + rng.int(2), 1, { color: y % 4 === 0 ? rust.light : darkWood.base });
  }
  art.shift(page.x, page.y, 1, page.h, -0.4, paper);
  drawBase(art, rng, tape, paper, 0.05);
  for (let y = 0; y < tape.h; y += 4) art.rect(tape.x, tape.y + y, y % 8 === 0 ? 3 : 2, 1, { color: darkWood.shadow });
}
