import { ALGAE, PALETTE } from './palette';
import { PixelArt, Rng, mixRGB, organicField, shiftRGB, type Field, type Material, type RGB, type Ramp, type Rect } from './pixel-art';

/** Tons por material: poucos degraus largos, para o veio ler como pincelada e não como degradê. */
const TONE_STEP = 0.12;
export const quantize = (level: number) => Math.round(level / TONE_STEP) * TONE_STEP;

/** Desvio pequeno de temperatura (positivo = mais quente), para tábuas vizinhas não serem iguais. */
export const warm = (color: RGB, t: number): RGB => [color[0] * (1 + t), color[1], color[2] * (1 - t)].map((c) => Math.min(255, Math.round(c))) as unknown as RGB;

export interface BoardStyle {
  material: Material;
  /** Veio ao longo de v (vertical) em vez de u. */
  vertical: boolean;
  /** Tom de cada linha de pixels através da tábua, de baixo para cima (ou da esquerda para a direita). */
  levels: (across: number, width: number) => number;
  /** Altura de cada linha de pixels através da tábua. */
  heights: (across: number, width: number) => number;
  /** Força do veio. */
  grain: number;
  /** Variação de tom e de temperatura entre tábuas. */
  tone: number;
  warmth: number;
  /** Desvio do veio através da tábua, em pixels (padrão: ondulação lenta de ±1,4 px). */
  sway?: Field;
}

/** Campo do veio: comprido ao longo da tábua e fino através dela. */
export const woodField = (rng: Rng, size: number): Field => organicField(rng, size, 21, 2);

/** Uma tábua: veio contínuo em tons da rampa, mais o perfil de luz e de altura através dela. */
export function drawBoard(art: PixelArt, rng: Rng, field: Field, r: Rect, style: BoardStyle): void {
  const { material, vertical } = style;
  const width = vertical ? r.w : r.h;
  const length = vertical ? r.h : r.w;
  const base = warm(material.base, rng.range(-style.warmth, style.warmth));
  const tone = rng.range(-style.tone, style.tone);
  const shiftAlong = rng.int(art.size);
  const shiftAcross = rng.int(art.size);
  const phase = rng.range(0, Math.PI * 2);
  for (let l = 0; l < length; l++) {
    // O veio ondula devagar, em um número inteiro de períodos por camada.
    const wave = 1.4 * Math.sin(phase + (l / art.size) * Math.PI * 4);
    for (let k = 0; k < width; k++) {
      const grain = field(l + shiftAlong, k + shiftAcross + (style.sway?.(l, k) ?? wave));
      const level = quantize(tone + style.levels(k, width) + grain * style.grain);
      const height = style.heights(k, width) - (grain < -0.45 ? 0.07 : 0);
      art.pixel(vertical ? r.x + k : r.x + l, vertical ? r.y + l : r.y + k, { color: shiftRGB(base, level, material), height });
    }
  }
}

/** Cabeça de cravo de 2 × 2 px, oxidada, com luz no alto e um rastro que escorre para baixo. */
export function drawNail(art: PixelArt, rng: Rng, x: number, y: number, wood: Ramp, rust = 0): void {
  const { iron } = PALETTE;
  for (let k = 1; k <= rust; k++) {
    const t = 0.42 * (1 - k / (rust + 1));
    art.pixel(x, y - k, { color: mixRGB(art.getColor(x, y - k), PALETTE.rust.shadow, t) });
    if (k <= rust / 2) art.pixel(x + 1, y - k, { color: mixRGB(art.getColor(x + 1, y - k), PALETTE.rust.base, t * 0.7) });
  }
  art.shift(x, y - 1, 2, 1, -0.3, wood);
  const head = mixRGB(shiftRGB(iron.base, -0.45, iron), wood.shadow, 0.5);
  art.rect(x, y, 2, 2, { color: head, height: 1 });
  art.pixel(x, y + 1, { color: mixRGB(head, iron.light, 0.28 + rng.range(0, 0.1)) });
}

/**
 * Emendas de topo, em oitavos (costado) e em doze avos (convés) da camada: vizinhas ficam a
 * pelo menos um terço da camada, sem formar escada.
 */
const HULL_JOINTS = [0, 5, 2, 7, 3, 6, 1, 4];
const DECK_JOINTS = [0, 5, 9, 2, 7, 11, 4, 8, 1, 6, 10, 3];
const jointAt = (rng: Rng, slots: readonly number[], index: number, size: number) =>
  Math.round(((slots[index] + 0.3) / slots.length) * size) + rng.int(6);

// ---------------------------------------------------------------------------
// Costado
// ---------------------------------------------------------------------------

/** Altura da tábua do costado: 16 px = 0,25 m, o passo das linhas do casco (`PLANK`). */
const HULL_PLANK = 16;

/**
 * Trincado: a borda de baixo de cada tábua sobressai e cobre a de baixo, então o realce fica
 * embaixo, a altura cai para cima e o alto da tábua recebe a sombra da vizinha antes do breu.
 */
const clinkerLevel = (k: number) => [0.42, 0.2, 0.06][k] ?? (k === 15 ? -1 : k === 14 ? -0.5 : k === 13 ? -0.24 : k === 12 ? -0.08 : 0);
const clinkerHeight = (k: number) => (k === 15 ? 0 : k === 14 ? 0.3 : k === 0 ? 0.92 : 1 - (k / HULL_PLANK) * 0.5);

export interface HullStyle {
  material: Material;
  grain: number;
  tone: number;
  warmth: number;
  rust: number;
}

export function drawHullPlanks(art: PixelArt, rng: Rng, style: HullStyle): void {
  const { material } = style;
  const field = woodField(rng, art.size);
  for (let y = 0, row = 0; y < art.size; y += HULL_PLANK, row++) {
    drawBoard(art, rng, field, { x: 0, y, w: art.size, h: HULL_PLANK }, { ...style, vertical: false, levels: clinkerLevel, heights: clinkerHeight });
    const body = { x: 0, y: y + 2, w: art.size, h: 11 };
    for (let k = 0; k < 3; k++) {
      art.vein(rng, { x: rng.int(art.size), y: y + 3 + rng.int(9), length: 18 + rng.int(30), vertical: false, sway: 1.2 }, -0.3, material, { ...body, w: art.size * 2 });
    }
    // Emenda de topo, com um cravo de cada lado, desencontrados.
    const joint = jointAt(rng, HULL_JOINTS, row, art.size);
    art.rect(joint, y + 1, 1, 13, { color: shiftRGB(material.base, -0.85, material), height: 0.25 });
    art.shift(joint - 1, y + 1, 1, 13, -0.18, material);
    art.shift(joint + 1, y + 1, 1, 13, 0.16, material);
    drawNail(art, rng, joint - 5, y + 9, material, style.rust);
    drawNail(art, rng, joint + 4, y + 7, material, style.rust);
  }
}

/** Obras vivas: tábuas sob camadas de piche, com pinceladas, sal e limo. */
export function drawTar(art: PixelArt, rng: Rng): void {
  const { tar } = PALETTE;
  const field = organicField(rng, art.size, 18, 3);
  const stain = organicField(rng, art.size, 32, 9);
  const ragged = organicField(rng, art.size, 7, 3);
  for (let y = 0; y < art.size; y += HULL_PLANK) {
    drawBoard(art, rng, field, { x: 0, y, w: art.size, h: HULL_PLANK }, {
      material: tar,
      vertical: false,
      grain: 0.5,
      tone: 0.12,
      warmth: 0.03,
      levels: (k) => clinkerLevel(k) * 0.8,
      heights: (k) => clinkerHeight(k) * 0.8,
    });
  }
  for (let y = 0; y < art.size; y++) {
    for (let x = 0; x < art.size; x++) {
      const s = stain(x, y) + ragged(x, y) * 0.45;
      if (s > 0.25 && y % HULL_PLANK < 13) art.pixel(x, y, { color: mixRGB(art.getColor(x, y), ALGAE, s > 0.55 ? 0.4 : 0.2) });
    }
  }
  // Escorridos grossos de piche, com brilho na borda de cima.
  for (let k = 0; k < 16; k++) {
    const x = rng.int(art.size);
    const y = rng.int(8) * HULL_PLANK + 3 + rng.int(7);
    const w = 8 + rng.int(14);
    art.shift(x, y, w, 2, -0.35, tar);
    art.shift(x + 1, y + 2, w - 3, 1, 0.45, tar);
    art.raise(x, y, w, 2, 0.12);
  }
}

/** Faixa pintada: tinta clara (tingida pelo vértice), gasta nas bordas de baixo das tábuas. */
export function drawHullPaint(art: PixelArt, rng: Rng): void {
  const { paint } = PALETTE;
  drawHullPlanks(art, rng, { material: paint, grain: 0.2, tone: 0.1, warmth: 0.02, rust: 5 });
  // Lascas: a tinta falta em faixas curtas junto à quina, com a borda da película iluminada.
  for (let k = 0; k < 14; k++) {
    const y = rng.int(8) * HULL_PLANK + 1;
    const x = rng.int(art.size);
    const w = 4 + rng.int(9);
    art.shift(x, y, w, 1, -0.42, paint);
    art.shift(x + 1 + rng.int(3), y + 1, Math.ceil(w / 2), 1, -0.42, paint);
    art.shift(x + 1, y + 2, w - 2, 1, 0.3, paint);
    art.raise(x, y, w, 1, -0.12);
  }
}

// ---------------------------------------------------------------------------
// Convés, forro e madeira escura
// ---------------------------------------------------------------------------

/** Larguras das tábuas do convés, com a calafetagem: a soma fecha a camada de 128 px. */
export const DECK_WIDTHS = [12, 10, 11, 10, 11, 12, 10, 11, 10, 11, 10, 10];

/** Nó da madeira: miolo escuro e anéis alongados que o veio contorna, levemente tortos. */
function drawKnot(art: PixelArt, rng: Rng, cx: number, cy: number, material: Material, clip: Rect): void {
  const lean = rng.range(-0.25, 0.25);
  for (let dy = -8; dy <= 8; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      if (cx + dx < clip.x || cx + dx >= clip.x + clip.w) continue;
      const ring = Math.hypot((dx - dy * lean) / 1.5, dy / 2.7);
      if (ring > 2.7) continue;
      const level = ring < 0.6 ? -0.55 : ring < 1.1 ? -0.36 : ring < 1.6 ? 0.04 : ring < 2.1 ? -0.2 : 0.04;
      art.pixel(cx + dx, cy + dy, { color: shiftRGB(material.base, level, material), height: ring < 1.1 ? 0.8 : 1 });
    }
  }
}

/** Convés: tábuas ao longo de v, queimadas de sol, com calafetagem de breu entre elas. */
export function drawDeck(art: PixelArt, rng: Rng): void {
  const { deck } = PALETTE;
  const field = woodField(rng, art.size);
  let x = 0;
  DECK_WIDTHS.forEach((w, i) => {
    drawBoard(art, rng, field, { x, y: 0, w, h: art.size }, {
      material: deck,
      vertical: true,
      grain: 0.34,
      tone: 0.16,
      warmth: 0.03,
      levels: (k) => (k === w - 1 ? -0.95 : k === w - 2 ? -0.2 : k === 0 ? 0.16 : 0),
      heights: (k) => (k === w - 1 ? 0 : k === w - 2 || k === 0 ? 0.75 : 1),
    });
    const body = { x: x + 1, y: 0, w: w - 3, h: art.size * 2 };
    for (let k = 0; k < 2; k++) {
      art.vein(rng, { x: x + 2 + rng.int(w - 4), y: rng.int(art.size), length: 20 + rng.int(36), vertical: true, sway: 1 }, -0.24, deck, body);
    }
    const joint = jointAt(rng, DECK_JOINTS, i, art.size);
    art.rect(x, joint, w - 1, 1, { color: shiftRGB(deck.base, -0.85, deck), height: 0.2 });
    art.shift(x, joint + 1, w - 1, 1, 0.12, deck);
    art.shift(x, joint - 1, w - 1, 1, -0.16, deck);
    // Cavilhas de madeira alinhadas à emenda.
    for (const y of [joint - 5, joint + 4]) {
      for (const px of [x + 2, x + w - 5]) {
        art.rect(px, y, 2, 2, { color: shiftRGB(deck.base, -0.52, deck), height: 0.9 });
        art.pixel(px, y + 1, { color: shiftRGB(deck.base, -0.25, deck) });
      }
    }
    if (i % 6 === 2) drawKnot(art, rng, x + Math.floor((w - 1) / 2), joint + 44 + rng.int(30), deck, body);
    x += w;
  });
}

/** Tábuas estruturais lisas, chanfradas dos dois lados, ao longo de u. */
export function drawDarkWood(art: PixelArt, rng: Rng): void {
  const { darkWood } = PALETTE;
  const field = woodField(rng, art.size);
  for (let y = 0, row = 0; y < art.size; y += HULL_PLANK, row++) {
    drawBoard(art, rng, field, { x: 0, y, w: art.size, h: HULL_PLANK }, {
      material: darkWood,
      vertical: false,
      grain: 0.42,
      tone: 0.14,
      warmth: 0.04,
      levels: (k) => (k === 15 ? -0.9 : k === 14 ? 0.34 : k === 13 ? 0.1 : k === 0 ? -0.36 : k === 1 ? -0.12 : 0),
      heights: (k) => (k === 15 ? 0 : k === 14 || k === 0 ? 0.6 : 1),
    });
    const joint = jointAt(rng, HULL_JOINTS, row, art.size);
    art.rect(joint, y, 1, 15, { color: shiftRGB(darkWood.base, -0.8, darkWood), height: 0.25 });
    art.shift(joint + 1, y + 1, 1, 13, 0.2, darkWood);
    for (const x of [joint - 5, joint + 4]) drawNail(art, rng, x, y + 7, darkWood, 3);
  }
}

/** Larguras das tábuas do forro, com a fresta: a soma fecha a camada de 128 px. */
const LINING_WIDTHS = [13, 13, 12, 13, 13, 13, 12, 13, 13, 13];

/** Caverna (costela) do casco a cada 0,5 m. */
const FRAME_STEP = 32;
const FRAME_WIDTH = 8;

/** Forro interno: tábuas de carvalho escuro ao longo de u e cavernas chanfradas em relevo. */
export function drawHullLining(art: PixelArt, rng: Rng): void {
  const { lining } = PALETTE;
  const field = woodField(rng, art.size);
  let y = 0;
  for (const h of LINING_WIDTHS) {
    drawBoard(art, rng, field, { x: 0, y, w: art.size, h }, {
      material: lining,
      vertical: false,
      grain: 0.4,
      tone: 0.14,
      warmth: 0.04,
      levels: (k) => (k === h - 1 ? -0.9 : k === h - 2 ? 0.34 : k === 0 ? -0.1 : 0.12),
      heights: (k) => (k === h - 1 ? 0.15 : k === h - 2 || k === 0 ? 0.37 : 0.45),
    });
    y += h;
  }
  for (let x = 12; x < art.size; x += FRAME_STEP) {
    // Sombra da caverna sobre as tábuas, mais larga do lado oposto à luz.
    [-0.5, -0.3, -0.14].forEach((delta, k) => art.shift(x + FRAME_WIDTH + k, 0, 1, art.size, delta, lining));
    [-0.4, -0.18].forEach((delta, k) => art.shift(x - 1 - k, 0, 1, art.size, delta, lining));
    drawBoard(art, rng, field, { x, y: 0, w: FRAME_WIDTH, h: art.size }, {
      material: lining,
      vertical: true,
      grain: 0.36,
      tone: 0.06,
      warmth: 0.03,
      levels: (k) => [0.6, 0.4, 0.26, 0.2, 0.2, 0.14, -0.1, -0.35][k],
      heights: (k) => [0.6, 0.85, 1, 1, 1, 1, 0.85, 0.6][k],
    });
    for (let ny = 6; ny < art.size; ny += FRAME_STEP) drawNail(art, rng, x + 3, ny + rng.int(4), lining, 0);
  }
}

// ---------------------------------------------------------------------------
// Mastro, ferro e grade
// ---------------------------------------------------------------------------

/** Rebite em domo de 3 × 3 px: luz no alto à esquerda e sombra embaixo. */
export function drawRivet(art: PixelArt, x: number, y: number, metal: Material = PALETTE.iron): void {
  const levels = [
    [-0.3, -0.45, -0.7],
    [0.35, 0.2, -0.35],
    [0.6, 0.75, 0.1],
  ];
  art.shift(x, y - 1, 3, 1, -0.45, metal);
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++) {
      const corner = i !== 1 && j !== 1;
      art.pixel(x + i, y + j, { color: shiftRGB(metal.base, levels[j][i], metal), height: corner ? 1 : i === 1 && j === 1 ? 1.35 : 1.2 });
    }
  }
}

/** Ferro forjado: marteladas largas em tons vizinhos. `height` é a altura média da chapa. */
export function drawHammeredIron(art: PixelArt, rng: Rng, r: Rect, height: number, contrast = 0.3): void {
  const { iron } = PALETTE;
  const dents = organicField(rng, art.size, 8, 6);
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let x = r.x; x < r.x + r.w; x++) {
      const dent = dents(x, y);
      art.pixel(x, y, { color: shiftRGB(iron.base, quantize(dent * contrast), iron), height: height + dent * 0.08 });
    }
  }
}

/** Cinta de ferro horizontal, chanfrada em cima e embaixo. */
export function drawIronBand(art: PixelArt, rng: Rng, r: Rect, height = 1): void {
  const { iron } = PALETTE;
  drawHammeredIron(art, rng, r, height, 0.2);
  art.rect(r.x, r.y, r.w, 1, { height: height * 0.75 });
  art.rect(r.x, r.y + r.h - 1, r.w, 1, { height: height * 0.85 });
  art.shift(r.x, r.y + r.h - 1, r.w, 1, 0.7, iron);
  art.shift(r.x, r.y + r.h - 2, r.w, 1, 0.25, iron);
  art.shift(r.x, r.y, r.w, 1, -0.6, iron);
}

/** Mastro: veio longo, fendas de secagem e uma cinta de ferro rebitada a cada 2 m. */
export function drawMast(art: PixelArt, rng: Rng): void {
  const { mast } = PALETTE;
  const field = organicField(rng, art.size, 43, 2.4);
  const bend = organicField(rng, art.size, 43, 18);
  drawBoard(art, rng, field, { x: 0, y: 0, w: art.size, h: art.size }, {
    material: mast,
    sway: (along, across) => bend(along, across) * 5,
    vertical: true,
    grain: 0.42,
    tone: 0,
    warmth: 0,
    levels: () => 0,
    heights: () => 0.4,
  });
  for (let k = 0; k < 22; k++) {
    const vein = { x: rng.int(art.size), y: rng.int(art.size), length: 26 + rng.int(60), vertical: true, sway: 1.5 };
    art.vein(rng, vein, k % 3 === 0 ? -0.55 : -0.28, mast);
  }
  const band = { x: 0, y: 112, w: art.size, h: 10 };
  [-0.45, -0.25, -0.1].forEach((delta, k) => art.shift(0, band.y - 1 - k, art.size, 1, delta, mast));
  art.shift(0, band.y + band.h, art.size, 1, -0.2, mast);
  drawIronBand(art, rng, band);
  for (let x = 6; x < art.size; x += 16) drawRivet(art, x, band.y + 3);
}

/** Ferro forjado com reforços a cada 0,5 m ao longo de v e ferrugem discreta sob eles. */
export function drawIron(art: PixelArt, rng: Rng): void {
  const { iron, rust } = PALETTE;
  drawHammeredIron(art, rng, { x: 0, y: 0, w: art.size, h: art.size }, 0.35, 0.28);
  const stain = organicField(rng, art.size, 9, 32);
  for (let y = 0; y < art.size; y += 32) {
    for (let k = 1; k <= 7; k++) {
      for (let x = 0; x < art.size; x++) {
        if (stain(x, y) > 0.2 + k * 0.05) art.pixel(x, y - k, { color: mixRGB(art.getColor(x, y - k), rust.base, 0.3 - k * 0.03) });
      }
    }
    art.shift(0, y - 1, art.size, 1, -0.45, iron);
    drawIronBand(art, rng, { x: 0, y, w: art.size, h: 6 });
  }
}

/** Grade da escotilha: barras de 6 px a cada 16 px, chanfradas, com o vão escurecendo para o fundo. */
export function drawGrating(art: PixelArt, rng: Rng): void {
  const { oak } = PALETTE;
  const step = 16;
  const bar = 6;
  const field = woodField(rng, art.size);
  const style = {
    material: oak,
    grain: 0.36,
    tone: 0.1,
    warmth: 0.03,
    heights: (k: number) => [0.6, 0.9, 0.9, 0.9, 0.9, 0.6][k],
  };
  art.fill({ color: shiftRGB(oak.base, -1, oak), height: 0 });
  for (let y = bar; y < art.size; y += step) {
    for (let x = bar; x < art.size; x += step) {
      // A luz que entra pelo alto ainda toca a parede de baixo do vão.
      art.rect(x, y, step - bar, step - bar, { color: [18, 13, 11] });
      art.rect(x, y, step - bar, 1, { color: shiftRGB(oak.base, -0.62, oak), height: 0.3 });
      art.rect(x, y + 1, step - bar, 1, { color: shiftRGB(oak.base, -0.85, oak), height: 0.15 });
    }
  }
  for (let x = 0; x < art.size; x += step) {
    drawBoard(art, rng, field, { x, y: 0, w: bar, h: art.size }, { ...style, vertical: true, levels: (k) => [0.3, 0.05, 0, 0, -0.1, -0.4][k] });
  }
  for (let y = 0; y < art.size; y += step) {
    // As barras de u passam por cima: sombra sobre as de v.
    for (let x = 0; x < art.size; x += step) {
      art.shift(x, y - 1, bar, 1, -0.45, oak);
      art.shift(x, y + bar, bar, 1, -0.2, oak);
    }
    drawBoard(art, rng, field, { x: 0, y, w: art.size, h: bar }, { ...style, vertical: false, levels: (k) => [-0.35, -0.05, 0.06, 0.06, 0.16, 0.5][k] });
    for (let x = 2; x < art.size; x += step) art.rect(x, y + 2, 2, 2, { color: shiftRGB(oak.base, -0.6, oak) });
  }
}

// ---------------------------------------------------------------------------
// Friso e entalhes
// ---------------------------------------------------------------------------

/** Perfil do friso a cada 16 px (uma tábua): sombra, cordão redondo, sulco, faixa lisa e filete. */
const TRIM_LEVELS = [-0.8, -0.2, 0.25, 0.7, 0.3, -0.5, -0.12, 0, 0.04, 0.04, 0, 0, -0.45, 0.2, 0.75, 0.1];
const TRIM_HEIGHTS = [0, 0.55, 0.85, 1, 0.8, 0.25, 0.5, 0.55, 0.55, 0.55, 0.55, 0.55, 0.25, 0.8, 1, 0.5];

/** Friso e alcatrate: moldura corrida ao longo de u, em madeira clara para receber a cor do navio. */
export function drawTrim(art: PixelArt, rng: Rng): void {
  const { trim } = PALETTE;
  const field = woodField(rng, art.size);
  for (let y = 0; y < art.size; y += HULL_PLANK) {
    drawBoard(art, rng, field, { x: 0, y, w: art.size, h: HULL_PLANK }, {
      material: trim,
      vertical: false,
      grain: 0.18,
      tone: 0.03,
      warmth: 0.01,
      levels: (k) => TRIM_LEVELS[k],
      heights: (k) => TRIM_HEIGHTS[k],
    });
    for (let k = 0; k < 2; k++) {
      art.vein(rng, { x: rng.int(art.size), y: y + 7 + rng.int(4), length: 14 + rng.int(20), vertical: false, sway: 0.6 }, -0.28, trim);
    }
  }
}

/** Menor distância de (x, y) a uma linha quebrada. */
function distanceTo(points: readonly (readonly [number, number])[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, ay] = points[i];
    const dx = points[i + 1][0] - ax;
    const dy = points[i + 1][1] - ay;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}

/** Período do entalhe: dois rolos de folhagem, um em cada sentido. */
const SCROLL_PERIOD = 32;

/**
 * Friso entalhado barroco: haste ondulada com volutas que enrolam nas cristas e nos vales,
 * folhas nas axilas e botões no centro, entre dois filetes, sobre fundo rebaixado.
 */
export function drawCarving(art: PixelArt, d: Rect): void {
  const { trim } = PALETTE;
  const mid = d.y + d.h / 2;
  const stem: [number, number][] = [];
  for (let x = -4; x <= SCROLL_PERIOD + 4; x++) stem.push([x, mid + 4.6 * Math.sin((x / SCROLL_PERIOD) * Math.PI * 2)]);
  const scroll = (cx: number, up: number): [number, number][] =>
    Array.from({ length: 26 }, (_, i) => {
      const t = i / 25;
      const angle = Math.PI * (0.1 + 2.3 * t);
      const radius = 5 * (1 - t) + 0.6;
      return [cx - Math.cos(angle) * radius, mid - up * 1.4 + up * Math.sin(angle) * radius * 0.95] as [number, number];
    });
  const scrolls = [scroll(8, 1), scroll(24, -1)];
  const height = (x: number, y: number) => {
    const u = ((x % SCROLL_PERIOD) + SCROLL_PERIOD) % SCROLL_PERIOD;
    const dStem = distanceTo(stem, u, y);
    const dScroll = Math.min(...scrolls.map((s) => distanceTo(s, u, y)));
    const button = Math.min(Math.hypot(u - 8, y - mid + 1.4), Math.hypot(u - 24, y - mid - 1.4));
    return Math.max(0.12, 1 - dStem * 0.42, 0.9 - dScroll * 0.48, 1.1 - button * 0.4);
  };
  for (let y = d.y; y < d.y + d.h; y++) {
    for (let x = d.x; x < d.x + d.w; x++) {
      const cx = x - d.x + 0.5;
      const cy = y + 0.5;
      const h = height(cx, cy);
      const slope = h - height(cx - 0.8, cy + 1);
      const level = Math.min(0.9, Math.max(-0.95, (h - 0.62) * 1.5 + slope * 0.9));
      art.pixel(x, y, { color: shiftRGB(trim.base, quantize(level), trim), height: Math.round(h * 4) / 4 });
    }
  }
  // Filetes de cima e de baixo, com sombra sobre o fundo.
  for (const y of [d.y, d.y + d.h - 3]) {
    [-0.35, 0.3, 0.75].forEach((level, k) => art.rect(d.x, y + k, d.w, 1, { color: shiftRGB(trim.base, level, trim), height: [0.7, 1, 0.9][k] }));
  }
  art.shift(d.x, d.y + d.h - 4, d.w, 1, -0.4, trim);
}

// ---------------------------------------------------------------------------
// Tecidos
// ---------------------------------------------------------------------------

/** Lona: linho cru em painéis verticais de 0,5 m, com costura dupla e manchas discretas de sal e tempo. */
export function drawCanvas(art: PixelArt, rng: Rng): void {
  const { canvas } = PALETTE;
  const warp = organicField(rng, art.size, 1.6, 26);
  const weft = organicField(rng, art.size, 22, 1.6);
  const age = organicField(rng, art.size, 32, 43);
  const panel = 32;
  const tones = Array.from({ length: art.size / panel }, () => rng.range(0.02, 0.16));
  for (let y = 0; y < art.size; y++) {
    for (let x = 0; x < art.size; x++) {
      const thread = warp(x, y) * 0.16 + weft(x, y) * 0.16;
      const level = tones[Math.floor(x / panel)] + thread + age(x, y) * 0.14;
      art.pixel(x, y, { color: shiftRGB(canvas.base, Math.round(level / 0.05) * 0.05, canvas), height: 0.5 + thread * 0.25 });
    }
  }
  // Costura: a ourela de um painel (4 px) sobe sobre o vizinho, presa por dois pespontos.
  for (let x = 0; x < art.size; x += panel) {
    [-0.08, -0.2].forEach((delta, k) => art.shift(x - 2 + k, 0, 1, art.size, delta, canvas));
    art.rect(x, 0, 5, art.size, { height: 0.9 });
    art.shift(x, 0, 1, art.size, 0.4, canvas);
    art.shift(x + 1, 0, 3, art.size, 0.1, canvas);
    art.shift(x + 4, 0, 1, art.size, -0.2, canvas);
    art.shift(x + 5, 0, 1, art.size, -0.08, canvas);
    for (let y = 0; y < art.size; y += 4) {
      art.shift(x + 1, y, 1, 2, -0.3, canvas);
      art.shift(x + 3, y + 2, 1, 2, -0.26, canvas);
    }
  }
}

/** Tecido da bandeira: sarja diagonal leve em tom claro (o vértice aplica a cor), com desbotado irregular. */
export function drawCloth(art: PixelArt, rng: Rng): void {
  const { paint } = PALETTE;
  const fade = organicField(rng, art.size, 26, 18);
  const thread = organicField(rng, art.size, 18, 2);
  for (let y = 0; y < art.size; y++) {
    for (let x = 0; x < art.size; x++) {
      const twill = (x + y) % 4 < 2 ? 0 : -0.07;
      const level = Math.round((fade(x, y) * 0.1 + thread(x, y) * 0.12) / 0.06) * 0.06 + twill;
      art.pixel(x, y, { color: shiftRGB(paint.base, level, paint), height: twill === 0 ? 0.25 : 0 });
    }
  }
}
