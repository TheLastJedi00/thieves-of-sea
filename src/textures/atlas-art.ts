import { BOOKS, PALETTE, VOID } from './palette';
import { PixelArt, Rng, mixRGB, organicField, shiftRGB, type Field, type Material, type RGB, type Rect } from './pixel-art';
import { drawBoard, drawHammeredIron, drawIronBand, drawNail, drawRivet, quantize, warm, woodField } from './structure-art';

/** Tábuas de um atlas: larguras em pixels, com a fresta escura no fim de cada uma. */
function planks(art: PixelArt, rng: Rng, field: Field, r: Rect, widths: readonly number[], vertical: boolean, material: Material, height = 0.55): void {
  let at = 0;
  for (const width of widths) {
    const board = vertical ? { x: r.x + at, y: r.y, w: width, h: r.h } : { x: r.x, y: r.y + at, w: r.w, h: width };
    drawBoard(art, rng, field, board, {
      material,
      vertical,
      grain: 0.36,
      tone: 0.14,
      warmth: 0.05,
      levels: (k) => (k === width - 1 ? -0.9 : k === width - 2 ? (vertical ? -0.18 : 0.22) : k === 0 ? (vertical ? 0.2 : -0.2) : 0),
      heights: (k) => (k === width - 1 ? height - 0.4 : k === width - 2 || k === 0 ? height - 0.12 : height),
    });
    at += width;
  }
}

/** Peça de madeira aplicada (moldura, travessa, prateleira): veio ao longo dela e quinas chanfradas. */
function beam(art: PixelArt, rng: Rng, field: Field, r: Rect, material: Material, height = 1): void {
  const vertical = r.h > r.w;
  const width = vertical ? r.w : r.h;
  drawBoard(art, rng, field, r, { material, vertical, grain: 0.3, tone: 0.05, warmth: 0.03, levels: () => 0, heights: () => height });
  art.bevel(r.x, r.y, r.w, r.h, width > 4 ? [height - 0.35, height - 0.1, height] : [height - 0.25, height], material, 0.45);
}

/** Moldura de quatro peças: os montantes entre a verga e a soleira. */
function woodFrame(art: PixelArt, rng: Rng, field: Field, r: Rect, side: number, bottom: number, top: number, material: Material): void {
  beam(art, rng, field, { x: r.x, y: r.y + bottom, w: side, h: r.h - bottom - top }, material);
  beam(art, rng, field, { x: r.x + r.w - side, y: r.y + bottom, w: side, h: r.h - bottom - top }, material);
  beam(art, rng, field, { x: r.x, y: r.y + r.h - top, w: r.w, h: top }, material);
  beam(art, rng, field, { x: r.x, y: r.y, w: r.w, h: bottom }, material);
}

// ---------------------------------------------------------------------------
// Janelas
// ---------------------------------------------------------------------------

export interface WindowStyle {
  /** Folhas lado a lado, separadas por um mainel de 4 px. */
  lights: number;
  /** Vidraças em losango por folha (largura × altura). */
  diamonds: readonly [number, number];
  /** Altura do arco no alto de cada folha, em pixels (0 = reto). */
  arch: number;
  frame: number;
}

/**
 * Janela de popa: vidraças em losango na grade de chumbo, reflexo frio do céu no alto e luz
 * âmbar da cabine embaixo, com moldura chanfrada e peitoril saliente.
 */
export function drawWindow(art: PixelArt, rng: Rng, d: Rect, style: WindowStyle): void {
  const { glass, amber, lead, darkWood } = PALETTE;
  const field = woodField(rng, art.size);
  const sill = style.frame + 1;
  const mullion = 4;
  const height = d.h - sill - style.frame;
  const width = (d.w - 2 * style.frame - mullion * (style.lights - 1)) / style.lights;
  const [across, down] = style.diamonds;
  const cellW = width / across;
  const cellH = height / down;
  art.rect(d.x, d.y, d.w, d.h, { color: darkWood.base, height: 0.8 });

  for (let light = 0; light < style.lights; light++) {
    const x0 = d.x + style.frame + light * (width + mullion);
    const y0 = d.y + sill;
    const tones = Array.from({ length: 64 }, () => rng.range(-0.16, 0.16));
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const cx = i + 0.5;
        const cy = j + 0.5;
        const spring = height - style.arch;
        const inArch = cy <= spring || Math.hypot((cx - width / 2) / (width / 2), (cy - spring) / style.arch) <= 1;
        if (!inArch) {
          // Cantoneira entre o arco e a verga.
          art.pixel(x0 + i, y0 + j, { color: shiftRGB(darkWood.base, j === height - 1 ? -0.4 : 0.1, darkWood), height: 0.85 });
          continue;
        }
        const a = cx / cellW + cy / cellH;
        const b = cx / cellW - cy / cellH;
        const fa = a - Math.floor(a);
        const fb = b - Math.floor(b);
        const line = 0.62 / cellW;
        if (Math.min(fa, 1 - fa) < line || Math.min(fb, 1 - fb) < line) {
          art.pixel(x0 + i, y0 + j, { color: shiftRGB(lead.base, 0.15 + (cy / height) * 0.35, lead), height: 0.55 });
          continue;
        }
        const cell = (Math.floor(a) * 7 + Math.floor(b) * 3 + 128) % 64;
        const sky = shiftRGB(glass.base, quantize(-0.5 + (cy / height) * 0.95 + tones[cell]), glass);
        const glow = Math.max(0, 1 - Math.hypot((cx - width / 2) / (width * 0.85), (cy - height * 0.26) / (height * 0.52)));
        const warmth = Math.round(Math.min(1, glow * 1.5) * 5) / 5;
        let color = mixRGB(sky, shiftRGB(amber.base, quantize(glow * 0.8 - 0.25 + tones[cell] * 1.2), amber), warmth * 0.92);
        // Brilho na quina de cima de cada losango.
        if (fa > 0.62 && fb < 0.42 && fb > 0.2 && fa < 0.84) color = mixRGB(color, warmth > 0.4 ? amber.light : glass.light, 0.45);
        art.pixel(x0 + i, y0 + j, { color, height: 0.1 + (fa - 0.5) * 0.08 });
      }
    }
    // Sombra da verga e do montante sobre o vidro.
    [-0.5, -0.25].forEach((delta, k) => {
      art.shift(x0 + k, y0, 1, height, delta, glass);
      art.shift(x0, y0 + height - 1 - k, width, 1, delta, glass);
    });
    if (light > 0) beam(art, rng, field, { x: x0 - mullion, y: y0, w: mullion, h: height }, darkWood);
  }
  woodFrame(art, rng, field, d, style.frame, sill, style.frame, darkWood);
  // Peitoril gasto e claro.
  art.shift(d.x, d.y + sill - 2, d.w, 2, 0.3, darkWood);
}

/** Opacidade do vidro e do seu reflexo; o chumbo é opaco. */
const GLASS_ALPHA = 0.18;
const GLINT_ALPHA = 0.34;

/**
 * Vidraça que se repete a cada 2 m: losangos de 16 × 21 px em grade de chumbo opaca, com vidro
 * translúcido esverdeado, de tom próprio em cada losango, e um reflexo na quina de cima.
 */
export function drawGlass(art: PixelArt, rng: Rng): void {
  const { lead, pane } = PALETTE;
  const [across, down] = [8, 6];
  const tones = Array.from({ length: 2 * across * down }, () => rng.range(-0.3, 0.3));
  for (let y = 0; y < art.size; y++) {
    for (let x = 0; x < art.size; x++) {
      const u = ((x + 0.5) / art.size) * across;
      const v = ((y + 0.5) / art.size) * down;
      const [a, b] = [u + v, u - v];
      const [fa, fb] = [a - Math.floor(a), b - Math.floor(b)];
      const line = 0.055;
      if (Math.min(fa, 1 - fa, fb, 1 - fb) < line) {
        const lit = fa < line || 1 - fb < line ? 0.35 : -0.1;
        art.pixel(x, y, { color: shiftRGB(lead.base, lit, lead), height: 0.8 });
        continue;
      }
      // Os losangos (floor(a), floor(b)) se repetem com a textura: `i` avança com u e `j` com v.
      const i = Math.floor(a) + Math.floor(b);
      const j = Math.floor(a) - Math.floor(b);
      const cell = ((i % (2 * across)) + 2 * across) % (2 * across);
      const row = ((j % (2 * down)) + 2 * down) % (2 * down);
      const glint = fa > 0.6 && fa < 0.86 && fb > 0.16 && fb < 0.4;
      const tone = tones[(cell * down + (row >> 1)) % tones.length];
      art.pixel(x, y, { color: shiftRGB(pane.base, glint ? 0.8 : quantize(tone), pane), height: 0.2 + (fa - 0.5) * 0.1 });
      art.setAlpha(x, y, glint ? GLINT_ALPHA : GLASS_ALPHA + tone * 0.1);
    }
  }
}

// ---------------------------------------------------------------------------
// Portas e portinholas
// ---------------------------------------------------------------------------

/** Dobradiça em tira de ferro forjado, da esquerda para a direita, com ponta em lança. */
function drawStrapHinge(art: PixelArt, rng: Rng, x: number, y: number, length: number): void {
  const { iron, oak } = PALETTE;
  const tip = 9;
  // Meia largura da tira em cada coluna: reta, com um nó antes da lança que afina até a ponta.
  const half = (i: number) => {
    const t = i - (length - tip);
    return t < -3 ? 2 : t < 0 ? 1 : Math.max(0, 3.4 - Math.abs(t - 2) * (t < 2 ? 0.8 : 0.5));
  };
  const dents = organicField(rng, art.size, 6, 5);
  for (let i = 0; i < length; i++) {
    const h = Math.round(half(i));
    for (let j = -h; j <= Math.max(h - 1, 0); j++) {
      const edge = j === Math.max(h - 1, 0) ? 0.55 : j === -h ? -0.5 : 0.05;
      art.pixel(x + i, y + j, { color: shiftRGB(iron.base, quantize(edge + dents(x + i, y + j) * 0.2), iron), height: j === -h || j === h - 1 ? 0.9 : 1.05 });
    }
    art.shift(x + i, y - h - 1, 1, 1, -0.55, oak);
    art.shift(x + i, y - h - 2, 1, 1, -0.25, oak);
  }
  for (let i = 5; i < length - tip - 4; i += 9) {
    art.rect(x + i, y - 1, 2, 2, { color: shiftRGB(iron.base, 0.25, iron), height: 1.3 });
    art.pixel(x + i, y, { color: shiftRGB(iron.base, 0.85, iron) });
    art.pixel(x + i + 1, y - 1, { color: shiftRGB(iron.base, -0.5, iron) });
  }
}

/** Puxador em argola pendurada em um espelho de ferro. */
function drawRingPull(art: PixelArt, cx: number, cy: number): void {
  const { iron, oak } = PALETTE;
  art.rect(cx - 2, cy - 2, 5, 6, { color: shiftRGB(iron.base, -0.1, iron), height: 0.9 });
  art.bevel(cx - 2, cy - 2, 5, 6, [0.8, 1], iron, 0.5);
  for (let j = -9; j <= 0; j++) {
    for (let i = -5; i <= 5; i++) {
      const ring = Math.abs(Math.hypot(i, j + 4) - 3.8);
      if (ring > 0.8) continue;
      art.shift(cx + i + 1, cy + j - 1, 1, 1, -0.5, oak);
    }
  }
  for (let j = -9; j <= 0; j++) {
    for (let i = -5; i <= 5; i++) {
      const ring = Math.abs(Math.hypot(i, j + 4) - 3.8);
      if (ring <= 0.8) art.pixel(cx + i, cy + j, { color: shiftRGB(iron.base, i < 0 ? 0.65 : 0.15, iron), height: 1.2 });
    }
  }
  art.pixel(cx, cy, { color: iron.light, height: 1.3 });
}

/** Folha de porta: tábuas verticais, três travessas com ferragens nas dobradiças e argola. */
export function drawDoorLeaf(art: PixelArt, rng: Rng, d: Rect): void {
  const { oak } = PALETTE;
  const field = woodField(rng, art.size);
  planks(art, rng, field, d, [8, 9, 8, 8, 9, 8], true, oak);
  for (const at of [0.08, 0.47, 0.85]) {
    const y = d.y + Math.round(d.h * at);
    art.ao(d.x, y, d.w, 10, [-0.45, -0.2], oak);
    beam(art, rng, field, { x: d.x, y, w: d.w, h: 10 }, oak, 0.85);
    if (at !== 0.47) drawStrapHinge(art, rng, d.x, y + 5, 38);
  }
  for (const x of [d.x + 12, d.x + 29, d.x + 37]) for (const at of [0.3, 0.7]) drawNail(art, rng, x, d.y + Math.round(d.h * at), oak, 4);
  // Barra gasta e úmida junto ao piso.
  [-0.45, -0.32, -0.2, -0.1].forEach((delta, k) => art.shift(d.x, d.y + k, d.w, 1, delta, oak));
  drawRingPull(art, d.x + d.w - 8, d.y + Math.round(d.h * 0.6));
}

// ---------------------------------------------------------------------------
// Carga
// ---------------------------------------------------------------------------

/**
 * Lateral do barril: 12 aduelas em 100 px (a volta do cilindro tem 100,5 px), com o bojo
 * mais claro no meio e quatro aros de ferro rebitados.
 */
export function drawBarrelSide(art: PixelArt, rng: Rng, d: Rect): void {
  const { oak } = PALETTE;
  const field = woodField(rng, art.size);
  const widths = [8, 9, 8, 8, 9, 8, 8, 9, 8, 8, 9, 8, 4];
  let x = d.x;
  for (const w of widths) {
    drawBoard(art, rng, field, { x, y: d.y, w, h: d.h }, {
      material: oak,
      vertical: true,
      grain: 0.3,
      tone: 0.14,
      warmth: 0.05,
      // Cada aduela é levemente arredondada: luz à esquerda, sombra à direita e fresta.
      levels: (k, width) => (k === width - 1 ? -0.9 : 0.3 - (k / (width - 1)) * 0.45),
      heights: (k, width) => (k === width - 1 ? 0.2 : k === 0 || k === width - 2 ? 0.55 : 0.7),
    });
    x += w;
  }
  for (let y = 0; y < d.h; y++) {
    const bulge = Math.sin(((y + 0.5) / d.h) * Math.PI);
    art.shift(d.x, d.y + y, d.w, 1, quantize(bulge * 0.44 - 0.28), oak);
  }
  for (const hy of [d.y + 2, d.y + 12, d.y + d.h - 17, d.y + d.h - 7]) {
    art.shift(d.x, hy - 1, d.w, 1, -0.55, oak);
    art.shift(d.x, hy - 2, d.w, 1, -0.25, oak);
    drawIronBand(art, rng, { x: d.x, y: hy, w: d.w, h: 5 });
  }
  for (const [row, hy] of [d.y + 3, d.y + 13, d.y + d.h - 16, d.y + d.h - 6].entries()) {
    for (let rx = 6 + (row % 2) * 12; rx < 98; rx += 24) drawRivet(art, d.x + rx, hy);
  }
}

/** Tampa do barril: aro de ferro, pontas das aduelas, tampo rebaixado e batoque. */
export function drawBarrelTop(art: PixelArt, rng: Rng, d: Rect): void {
  const { oak, iron } = PALETTE;
  const field = woodField(rng, art.size);
  planks(art, rng, field, d, [6, 7, 6, 7, 6], false, oak, 0.5);
  const r = d.w / 2;
  for (let j = 0; j < d.h; j++) {
    for (let i = 0; i < d.w; i++) {
      const dx = i + 0.5 - r;
      const dy = j + 0.5 - r;
      const dist = Math.hypot(dx, dy);
      const light = (dy - dx) / (dist * Math.SQRT2 || 1);
      const [x, y] = [d.x + i, d.y + j];
      if (dist > 13) art.pixel(x, y, { color: shiftRGB(iron.base, quantize(light * 0.35 + (dist < 14 ? 0.35 : 0)), iron), height: 1 });
      else if (dist > 11) {
        const seam = Math.abs(((Math.atan2(dy, dx) / Math.PI) * 6 + 12) % 1) < 0.16;
        art.pixel(x, y, { color: shiftRGB(oak.base, seam ? -0.7 : 0.45, oak), height: seam ? 0.6 : 0.9 });
      } else if (dist > 9.4) art.shift(x, y, 1, 1, light > 0 ? -0.6 : -0.3, oak);
    }
  }
  art.cluster(rng, d.x + r + 4, d.y + r + 1, 2.4, 2.4, -0.8, oak);
  art.pixel(d.x + r + 3, d.y + r + 2, { color: shiftRGB(oak.base, 0.4, oak) });
}

/** Caixote reforçado: tábuas, travessa diagonal e moldura pregada nos cantos. */
export function drawCrate(art: PixelArt, rng: Rng, d: Rect): void {
  const { mast, darkWood, deck } = PALETTE;
  const field = woodField(rng, art.size);
  planks(art, rng, field, d, [10, 9, 10, 9, 10], false, mast, 0.45);
  const frame = 7;
  // Diagonal: faixa de ~7 px, com o veio ao longo dela, sombra embaixo e realce em cima.
  const inner = d.w - 2 * frame;
  for (let j = 0; j < inner; j++) {
    for (let i = 0; i < inner; i++) {
      const across = (j - i) * Math.SQRT1_2;
      const along = (i + j) * Math.SQRT1_2;
      const [x, y] = [d.x + frame + i, d.y + frame + j];
      if (Math.abs(across) <= 3.6) {
        const edge = across > 2.6 ? 0.45 : across < -2.6 ? -0.4 : 0;
        art.pixel(x, y, { color: shiftRGB(deck.base, quantize(-0.42 + edge + field(along, across * 1.6) * 0.3), deck), height: edge === 0 ? 0.8 : 0.65 });
      } else if (across < 0 && across > -6.2) art.shift(x, y, 1, 1, across > -5 ? -0.5 : -0.25, mast);
    }
  }
  art.ao(d.x + frame, d.y + frame, inner, inner, [-0.4, -0.2], mast, 'inside');
  woodFrame(art, rng, field, d, frame, frame, frame, { ...deck, base: shiftRGB(deck.base, -0.38, deck) });
  for (const x of [d.x + 2, d.x + d.w - 4]) {
    for (const y of [d.y + 3, d.y + d.h - 4]) drawNail(art, rng, x, y, darkWood);
    for (const y of [d.y + 10, d.y + d.h - 12]) drawNail(art, rng, x, y, darkWood);
  }
}

/** Bala de canhão: esfera de ferro iluminada do alto à esquerda, com sombra no contato. */
function drawBall(art: PixelArt, cx: number, cy: number, r: number, lift = 0): void {
  const { iron } = PALETTE;
  for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) {
    for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      const dx = (x + 0.5 - cx) / r;
      const dy = (y + 0.5 - cy) / r;
      const q = dx * dx + dy * dy;
      if (q > 1) {
        if (q < 1.5) art.shift(x, y, 1, 1, -0.6, iron);
        continue;
      }
      const dz = Math.sqrt(1 - q);
      const lit = dx * -0.45 + dy * 0.6 + dz * 0.66;
      const level = lit > 0.95 ? 1 : quantize(lit * 1.05 - 0.55);
      art.pixel(x, y, { color: shiftRGB(iron.base, level, iron), height: 0.3 + lift + dz * 0.6 });
    }
  }
}

/** Topo da caixa de munição: balas em camadas, dentro da moldura. */
export function drawAmmoTop(art: PixelArt, rng: Rng, d: Rect): void {
  const { darkWood } = PALETTE;
  const field = woodField(rng, art.size);
  art.rect(d.x, d.y, d.w, d.h, { color: VOID, height: 0 });
  const r = 5;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < (row % 2 ? 3 : 4); col++) drawBall(art, d.x + 9 + (row % 2 ? 5 : 0) + col * 10, d.y + 8 + row * 8, r);
  }
  // Segunda camada, apoiada nos vãos da primeira.
  for (const [x, y] of [[19, 19], [29, 19], [24, 27], [34, 27]]) drawBall(art, d.x + x, d.y + y, r, 0.25);
  const frame = 5;
  art.ao(d.x + frame, d.y + frame, d.w - 2 * frame, d.h - 2 * frame, [-0.6, -0.35, -0.15], darkWood, 'inside');
  woodFrame(art, rng, field, d, frame, frame, frame, darkWood);
  for (const x of [d.x + 1, d.x + d.w - 4]) for (const y of [d.y + 1, d.y + d.h - 4]) drawRivet(art, x, y);
}

/** Lateral da caixa de munição: duas tábuas, cantoneiras de ferro e alça de corda. */
export function drawAmmoSide(art: PixelArt, rng: Rng, d: Rect): void {
  const { darkWood, oak, paper, iron } = PALETTE;
  const field = woodField(rng, art.size);
  planks(art, rng, field, d, [9, 8, 9], false, oak);
  beam(art, rng, field, { x: d.x, y: d.y + d.h - 5, w: d.w, h: 5 }, darkWood);
  beam(art, rng, field, { x: d.x, y: d.y, w: d.w, h: 4 }, darkWood);
  for (const x of [d.x, d.x + d.w - 6]) {
    drawHammeredIron(art, rng, { x, y: d.y, w: 6, h: d.h }, 1, 0.2);
    art.bevel(x, d.y, 6, d.h, [0.85, 1], iron, 0.5);
    for (const y of [d.y + 3, d.y + 12, d.y + 20]) drawRivet(art, x + 1, y);
  }
  // Corda: dois tons alternados na diagonal sugerem a torção.
  const sag = (i: number) => d.y + 17 - Math.round(7 * Math.sin((i / 19) * Math.PI));
  for (let i = 0; i < 20; i++) {
    const x = d.x + 14 + i;
    art.shift(x, sag(i) - 2, 1, 2, -0.55, oak);
    for (let k = 0; k < 3; k++) {
      const twist = (i + k) % 3 === 0 ? -0.55 : k === 2 ? 0.2 : -0.15;
      art.pixel(x, sag(i) + k, { color: shiftRGB(paper.base, twist, paper), height: k === 1 ? 1.1 : 0.95 });
    }
  }
  for (const x of [d.x + 12, d.x + 32]) {
    art.rect(x, d.y + 16, 4, 5, { color: iron.base, height: 1.1 });
    art.bevel(x, d.y + 16, 4, 5, [1, 1.2], iron, 0.6);
  }
}

// ---------------------------------------------------------------------------
// Cozinha
// ---------------------------------------------------------------------------

/** Boca do fogão no recorte da frente dele, em pixels, com a altura do arco. O modelo é vazado aqui. */
export const STOVE_MOUTH = { x: 11, y: 8, w: 26, h: 21, arch: 9 } as const;

/** Fogão de ferro fundido: boca em arco com brasas e chamas, e o ferro em volta aquecido. */
export function drawStoveFront(art: PixelArt, rng: Rng, d: Rect): void {
  const { iron, ember } = PALETTE;
  drawHammeredIron(art, rng, d, 0.6, 0.26);
  const mouth = { x: d.x + STOVE_MOUTH.x, y: d.y + STOVE_MOUTH.y, w: STOVE_MOUTH.w, h: STOVE_MOUTH.h };
  const spring = mouth.h - STOVE_MOUTH.arch;
  const inMouth = (i: number, j: number, grow = 0) =>
    j + 0.5 >= -grow &&
    (j + 0.5 <= spring
      ? i + 0.5 >= -grow && i + 0.5 <= mouth.w + grow
      : Math.hypot((i + 0.5 - mouth.w / 2) / (mouth.w / 2 + grow), (j + 0.5 - spring) / (9 + grow)) <= 1);
  const tongues = organicField(rng, art.size, 4, 128);
  for (let j = -6; j < mouth.h + 6; j++) {
    for (let i = -6; i < mouth.w + 6; i++) {
      const [x, y] = [mouth.x + i, mouth.y + j];
      if (!inMouth(i, j)) {
        // Aro da boca, em relevo, e o calor que tinge a chapa em volta.
        if (inMouth(i, j, 3)) art.pixel(x, y, { color: shiftRGB(iron.base, inMouth(i, j, 1) ? -0.35 : inMouth(i, j, 2) ? 0.15 : 0.6, iron), height: inMouth(i, j, 1) ? 0.8 : 1 });
        else if (inMouth(i, j, 5)) art.pixel(x, y, { color: mixRGB(art.getColor(x, y), ember.shadow, 0.22) });
        continue;
      }
      const reach = 11 + tongues(x, 0) * 6 - Math.abs(i + 0.5 - mouth.w / 2) * 0.35;
      const heat = 1 - (j - 2) / reach;
      let color: RGB = mixRGB(VOID, ember.shadow, Math.max(0, 0.55 - j / 40));
      if (heat > 0) color = heat > 0.72 ? ember.light : heat > 0.4 ? shiftRGB(ember.base, 0.25, ember) : heat > 0.18 ? ember.base : shiftRGB(ember.base, -0.6, ember);
      art.pixel(x, y, { color, height: 0.05 });
    }
  }
  // Leito de brasas: carvões escuros com a quina acesa.
  for (let k = 0; k < 9; k++) {
    const x = mouth.x + 1 + k * 3 - (k % 2);
    const h = 2 + rng.int(3);
    art.rect(x, mouth.y, 3, h, { color: mixRGB(VOID, ember.shadow, 0.45), height: 0.2 });
    art.rect(x, mouth.y + h - 1, 2, 1, { color: rng.chance(0.5) ? ember.base : ember.light });
  }
  drawIronBand(art, rng, { x: d.x, y: d.y + d.h - 6, w: d.w, h: 6 });
  drawIronBand(art, rng, { x: d.x, y: d.y, w: d.w, h: 4 });
  art.shift(d.x, d.y + d.h - 7, d.w, 1, -0.5, iron);
  for (const x of [d.x + 2, d.x + d.w - 5]) for (const y of [d.y + 8, d.y + 17, d.y + 26]) drawRivet(art, x, y);
}

/** Base de tijolos envelhecidos: três fiadas com argamassa funda e fuligem no alto. */
export function drawBricks(art: PixelArt, rng: Rng, d: Rect): void {
  const { brick } = PALETTE;
  const pits = organicField(rng, art.size, 4, 3);
  art.rect(d.x, d.y, d.w, d.h, { color: mixRGB(brick.shadow, [122, 104, 88], 0.35), height: 0.15 });
  for (let row = 0; row * 7 < d.h; row++) {
    for (let x = d.x - (row % 2 ? 7 : 0); x < d.x + d.w; x += 13) {
      const x0 = Math.max(x, d.x);
      const x1 = Math.min(x + 12, d.x + d.w);
      const base = warm(brick.base, rng.range(-0.08, 0.06));
      const tone = rng.range(-0.3, 0.22);
      for (let j = 0; j < 6; j++) {
        for (let px = x0; px < x1; px++) {
          const edge = j === 5 ? 0.35 : j === 0 ? -0.4 : px === x1 - 1 ? -0.2 : 0;
          const y = d.y + row * 7 + j;
          art.pixel(px, y, { color: shiftRGB(base, quantize(tone + edge + pits(px, y) * 0.3), brick), height: edge === 0 ? 0.85 : 0.65 });
        }
      }
    }
  }
  [-0.5, -0.35, -0.25, -0.12].forEach((delta, k) => art.shift(d.x, d.y + d.h - 1 - k, d.w, 1, delta, brick));
}

// ---------------------------------------------------------------------------
// Sala do capitão
// ---------------------------------------------------------------------------

/** Frente de baú: tampa e corpo de carvalho, cintas e cantoneiras de ferro e fechadura de latão. */
export function drawChest(art: PixelArt, rng: Rng, d: Rect): void {
  const { oak, iron, gold } = PALETTE;
  const field = woodField(rng, art.size);
  const lid = d.y + 21;
  planks(art, rng, field, { x: d.x, y: d.y, w: d.w, h: 21 }, [7, 7, 7], false, oak);
  planks(art, rng, field, { x: d.x, y: lid, w: d.w, h: 11 }, [11], false, oak, 0.75);
  [-0.6, -0.3].forEach((delta, k) => art.shift(d.x, lid - 1 - k, d.w, 1, delta, oak));
  for (const x of [d.x + 8, d.x + d.w - 13]) {
    art.shift(x + 5, d.y, 1, d.h, -0.45, oak);
    drawHammeredIron(art, rng, { x, y: d.y, w: 5, h: d.h }, 1, 0.2);
    art.shift(x, d.y, 1, d.h, 0.45, iron);
    art.shift(x + 4, d.y, 1, d.h, -0.45, iron);
    for (const y of [d.y + 5, d.y + 14, d.y + 25]) drawRivet(art, x + 1, y);
    art.shift(x, lid - 1, 5, 1, -0.6, iron);
  }
  art.frame(d.x, d.y, d.w, d.h, 2, { color: iron.base, height: 1 });
  art.bevel(d.x, d.y, d.w, d.h, [0.85, 1], iron, 0.55);
  art.shift(d.x + 2, d.y + d.h - 2, d.w - 4, 1, 0.1, iron);
  // Espelho da fechadura, com a aba presa à tampa.
  const plate = { x: d.x + d.w / 2 - 5, y: lid - 8, w: 10, h: 11 };
  art.ao(plate.x, plate.y, plate.w, plate.h, [-0.55, -0.2], oak);
  art.rect(plate.x, plate.y, plate.w, plate.h, { color: gold.base, height: 1.1 });
  art.bevel(plate.x, plate.y, plate.w, plate.h, [0.9, 1.15], gold, 0.6);
  art.shift(plate.x + 1, plate.y + 7, plate.w - 2, 1, -0.5, gold);
  art.rect(plate.x + 4, plate.y + 4, 2, 2, { color: VOID, height: 0.5 });
  art.rect(plate.x + 4, plate.y + 2, 2, 2, { color: gold.shadow, height: 0.6 });
}

/** Rosa-dos-ventos de oito pontas, com o norte em carmim. */
function drawCompassRose(art: PixelArt, cx: number, cy: number, ink: RGB, red: RGB, paper: Material): void {
  const spike = (dx: number, dy: number, length: number, dark: RGB, light: RGB) => {
    const [px, py] = [-dy, dx];
    for (let j = -length; j <= length; j++) {
      for (let i = -length; i <= length; i++) {
        const along = i * dx + j * dy;
        const across = i * px + j * py;
        if (along >= 0 && along <= length && Math.abs(across) <= (1 - along / length) * 1.9) art.pixel(cx + i, cy + j, { color: across <= 0.1 ? dark : light });
      }
    }
  };
  const q = Math.SQRT1_2;
  for (const [dx, dy] of [[q, q], [-q, q], [-q, -q], [q, -q]]) spike(dx, dy, 5, mixRGB(ink, paper.base, 0.3), shiftRGB(paper.base, -0.5, paper));
  for (const [dx, dy] of [[1, 0], [0, -1], [-1, 0]]) spike(dx, dy, 8, ink, shiftRGB(paper.base, -0.75, paper));
  spike(0, 1, 9, red, mixRGB(red, paper.light, 0.3));
  art.pixel(cx, cy, { color: paper.light });
}

/**
 * Tampo da mesa com a carta náutica aberta: costa e ilhas aguadas em sépia, linhas de rumo
 * que saem da rosa-dos-ventos e a rota tracejada até o X.
 */
export function drawMapTop(art: PixelArt, rng: Rng, d: Rect): void {
  const { darkWood, paper } = PALETTE;
  const ink: RGB = [74, 50, 32];
  const red: RGB = [142, 40, 30];
  const field = woodField(rng, art.size);
  planks(art, rng, field, d, [12, 12, 12, 12], false, darkWood);
  const m = { x: d.x + 5, y: d.y + 4, w: d.w - 10, h: d.h - 8 };
  const age = organicField(rng, art.size, 12, 9);
  const tear = organicField(rng, art.size, 5, 5);
  const coast = organicField(rng, art.size, 9, 8);
  art.ao(m.x, m.y, m.w, m.h, [-0.6, -0.35], darkWood);

  /** Terra > 0: a costa a oeste e três ilhas, com o contorno recortado pelo ruído. */
  const land = (i: number, j: number) => {
    const west = 9 - i + 3 * Math.sin(j * 0.23);
    const isle = (cx: number, cy: number, r: number) => r - Math.hypot(i - cx, (j - cy) * 1.25);
    return Math.max(west, isle(21, 29, 5), isle(46, 31, 4.5), isle(26, 9, 3)) + coast(i, j) * 2.6;
  };
  const rose = { x: 37, y: 14 };
  for (let j = 0; j < m.h; j++) {
    for (let i = 0; i < m.w; i++) {
      const edge = Math.min(i, j, m.w - 1 - i, m.h - 1 - j);
      const [x, y] = [m.x + i, m.y + j];
      if (edge === 0 && tear(x, y) > 0.1) continue;
      const level = age(x, y) * 0.26 + (edge < 2 ? -0.42 : edge < 4 ? -0.16 : 0.08);
      let color = shiftRGB(paper.base, quantize(level), paper);
      if (edge > 2) {
        const here = land(i, j);
        const shore = here > 0 !== land(i + 1, j) > 0 || here > 0 !== land(i, j + 1) > 0;
        const dx = i - rose.x;
        const dy = j - rose.y;
        const rhumb = dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy) || Math.abs(dx) === 2 * Math.abs(dy) || Math.abs(dy) === 2 * Math.abs(dx);
        if (shore) color = ink;
        else if (here > 0) color = mixRGB(color, [142, 112, 62], here > 2.5 ? 0.6 : 0.38);
        else if (here > -1.6) color = mixRGB(color, [96, 122, 118], 0.42);
        else if (rhumb) color = mixRGB(color, ink, 0.24);
      } else if (edge === 2) color = mixRGB(color, ink, 0.6);
      art.pixel(x, y, { color, height: edge < 1 ? 0.7 : 0.85 });
    }
  }
  // Serras na costa.
  for (const [i, j] of [[4, 11], [6, 19], [4, 27]]) {
    art.pixel(m.x + i, m.y + j, { color: ink });
    art.pixel(m.x + i + 1, m.y + j + 1, { color: ink });
    art.pixel(m.x + i + 2, m.y + j, { color: mixRGB(ink, paper.base, 0.4) });
  }
  drawCompassRose(art, m.x + rose.x, m.y + rose.y, ink, red, paper);
  // Rota: do porto na costa até o X na ilha de leste.
  for (let i = 13; i < 43; i++) {
    if (i % 4 < 2) art.pixel(m.x + i, m.y + Math.round(20 + 4 * Math.sin((i - 13) / 8) + ((i - 13) ** 2) * 0.011), { color: red });
  }
  for (let k = -2; k <= 2; k++) {
    art.pixel(m.x + 46 + k, m.y + 31 + k, { color: red });
    art.pixel(m.x + 46 + k, m.y + 31 - k, { color: red });
  }
  // Cantos que enrolam: luz na dobra e sombra atrás dela.
  for (const [cx, cy, sx, sy] of [[m.x, m.y + m.h - 1, 1, -1], [m.x + m.w - 1, m.y, -1, 1]]) {
    for (let k = 0; k < 5; k++) {
      for (let i = 0; i <= 4 - k; i++) art.pixel(cx + sx * i, cy + sy * k, { color: shiftRGB(paper.base, i === 4 - k ? -0.5 : 0.75, paper), height: 1 });
    }
  }
}

/** Livro de pé, com lombada arredondada, nervuras e, às vezes, filetes dourados. */
function drawBook(art: PixelArt, rng: Rng, x: number, y: number, w: number, h: number): void {
  const { gold, paper, darkWood } = PALETTE;
  const base = warm(BOOKS[rng.int(BOOKS.length)], rng.range(-0.08, 0.08));
  const leather: Material = { shadow: mixRGB(base, darkWood.shadow, 0.8), base, light: mixRGB(base, paper.light, 0.55) };
  const tone = rng.range(-0.1, 0.2);
  for (let i = 0; i < w; i++) {
    const round = i === 0 ? 0.3 : i === w - 1 ? -0.6 : i === 1 ? 0.12 : -0.12;
    art.rect(x + i, y, 1, h, { color: shiftRGB(base, tone + round, leather), height: i === 0 || i === w - 1 ? 0.55 : 0.75 });
  }
  art.shift(x, y + h - 1, w, 1, 0.35, leather);
  const gilded = rng.chance(0.55);
  for (const band of [2, h - 4]) {
    if (gilded) art.rect(x, y + band, w - 1, 1, { color: shiftRGB(gold.base, rng.range(0, 0.4), gold), height: 0.85 });
    else art.shift(x, y + band, w, 1, -0.45, leather);
  }
  if (gilded && w > 4) art.rect(x + 1, y + Math.floor(h / 2), w - 3, 2, { color: gold.base, height: 0.8 });
}

/** Rolo de pergaminho visto de topo: borda clara, espiral e miolo escuro. */
function drawScroll(art: PixelArt, cx: number, cy: number): void {
  const { paper } = PALETTE;
  for (let j = -3; j <= 3; j++) {
    for (let i = -3; i <= 3; i++) {
      const dist = Math.hypot(i, j);
      if (dist > 3.3) continue;
      const level = dist > 2.4 ? (j - i > 0 ? 0.35 : -0.3) : dist > 1.5 ? -0.6 : dist > 0.6 ? 0.1 : -0.9;
      art.pixel(cx + i, cy + j, { color: shiftRGB(paper.base, level, paper), height: dist > 2.4 ? 0.8 : 0.6 });
    }
  }
}

/** Estante: quatro prateleiras com livros encadernados, rolos de carta e um globo. */
export function drawShelf(art: PixelArt, rng: Rng, d: Rect): void {
  const { darkWood, gold, paper } = PALETTE;
  const field = woodField(rng, art.size);
  const back: Material = { ...darkWood, base: shiftRGB(darkWood.base, -0.65, darkWood) };
  planks(art, rng, field, d, [12, 12, 12, 12], true, back, 0.2);
  const [x0, x1] = [d.x + 4, d.x + d.w - 4];
  const step = 19;
  for (let shelf = 0; shelf < 4; shelf++) {
    const y = d.y + 1 + shelf * step + 3;
    // Uma seção de cada prateleira guarda rolos (0 e 2) ou o globo (3); o resto são livros.
    const special = shelf === 1 ? 0 : 15;
    const left = shelf % 2 === 0;
    const books = left ? [x0 + special, x1] : [x0, x1 - special];
    for (let x = books[0] + 1; x + 3 <= books[1]; ) {
      const w = Math.min(3 + rng.int(4), books[1] - x);
      drawBook(art, rng, x, y, w, 9 + rng.int(5));
      x += w + (rng.chance(0.15) ? 2 : 0);
    }
    const sx = left ? x0 : x1 - special;
    if (shelf === 3) {
      const [cx, cy] = [sx + 7, y + 8];
      art.rect(cx - 3, y, 7, 1, { color: gold.base, height: 0.8 });
      art.rect(cx, y + 1, 1, 3, { color: shiftRGB(gold.base, -0.3, gold), height: 0.8 });
      for (let j = -5; j <= 5; j++) {
        for (let i = -5; i <= 5; i++) {
          const dist = Math.hypot(i, j);
          if (dist > 5.2) continue;
          const lit = (j - i) / 9 - (dist / 5.2) ** 2 * 0.35;
          const color = dist > 4.4 ? gold : { ...paper, base: field(i * 5, j) > 0.05 ? ([120, 98, 58] as RGB) : ([86, 112, 112] as RGB) };
          art.pixel(cx + i, cy + j, { color: shiftRGB(color.base, quantize(lit), color), height: 0.9 - dist * 0.06 });
        }
      }
    } else if (special) {
      for (const [i, j] of [[4, 3], [11, 3], [7, 9]]) drawScroll(art, sx + i, y + j);
    }
  }
  // Sombra da prateleira de cima sobre os livros, e então as prateleiras.
  for (let shelf = 0; shelf < 4; shelf++) {
    const y = d.y + 1 + shelf * step;
    [-0.65, -0.5, -0.3, -0.15].forEach((delta, k) => art.shift(x0, y + step - 1 - k, x1 - x0, 1, delta, back));
    beam(art, rng, field, { x: x0, y, w: x1 - x0, h: 3 }, darkWood);
  }
  [-0.5, -0.25].forEach((delta, k) => {
    art.shift(x0 + k, d.y + 4, 1, d.h - 8, delta, back);
    art.shift(x1 - 1 - k, d.y + 4, 1, d.h - 8, delta, back);
  });
  woodFrame(art, rng, field, d, 4, 4, 4, darkWood);
}

// ---------------------------------------------------------------------------
// Alojamento
// ---------------------------------------------------------------------------

/** Manta de lã do beliche: índigo desbotado. */
const BLANKET: Material = { shadow: BOOKS[1], base: BOOKS[1], light: PALETTE.glass.light };

/** Cama vista de cima: borda de madeira, colchão de lona, travesseiro e manta listrada com a dobra virada. */
export function drawBunkTop(art: PixelArt, rng: Rng, d: Rect): void {
  const { canvas, darkWood } = PALETTE;
  const field = woodField(rng, art.size);
  const folds = organicField(rng, art.size, 5, 14);
  const [edge, pillow] = [4, 20];
  const inner = { x: d.x + edge, y: d.y + edge, w: d.w - 2 * edge, h: d.h - 2 * edge };
  for (let j = 0; j < inner.h; j++) {
    for (let i = 0; i < inner.w; i++) {
      const [x, y] = [inner.x + i, inner.y + j];
      const wave = folds(x, y);
      art.pixel(x, y, { color: shiftRGB(canvas.base, quantize(-0.25 + wave * 0.3), canvas), height: 0.4 + wave * 0.08 });
    }
  }
  const cover = inner.h - pillow - 8;
  for (let j = 0; j < cover; j++) {
    for (let i = 0; i < inner.w; i++) {
      const [x, y] = [inner.x + i, inner.y + j];
      const wave = folds(x * 0.7, y);
      const turned = j >= cover - 6;
      const stripe = j % 24 < 3;
      const ramp = turned || stripe ? canvas : BLANKET;
      art.pixel(x, y, { color: shiftRGB(ramp.base, quantize(wave * 0.4 - (stripe ? 0.3 : 0)), ramp), height: 0.6 + wave * 0.12 + (turned ? 0.12 : 0) });
    }
  }
  art.shift(inner.x, inner.y + cover, inner.w, 1, -0.5, canvas);
  const head = { x: inner.x + 5, y: inner.y + inner.h - pillow + 2, w: inner.w - 10, h: pillow - 6 };
  art.ao(head.x, head.y, head.w, head.h, [-0.4, -0.2], canvas);
  art.rect(head.x, head.y, head.w, head.h, { color: canvas.base, height: 0.75 });
  art.bevel(head.x, head.y, head.w, head.h, [0.6, 0.72, 0.8], canvas, 0.35);
  art.cluster(rng, head.x + head.w / 2, head.y + head.h / 2, 8, 3, -0.2, canvas);
  art.ao(inner.x, inner.y, inner.w, inner.h, [-0.5, -0.25], canvas, 'inside');
  woodFrame(art, rng, field, d, edge, edge, edge, darkWood);
}

/** Tampo da escrivaninha: tábuas, diário aberto, tinteiro e uma vela apagada. */
export function drawDeskTop(art: PixelArt, rng: Rng, d: Rect): void {
  const { oak, paper, iron, darkWood } = PALETTE;
  const field = woodField(rng, art.size);
  planks(art, rng, field, d, [10, 10, 10, 10], true, oak);
  const book = { x: d.x + 8, y: d.y + 20, w: 24, h: 18 };
  art.ao(book.x, book.y, book.w, book.h, [-0.5, -0.25], oak);
  art.rect(book.x, book.y, book.w, book.h, { color: paper.base, height: 0.8 });
  art.bevel(book.x, book.y, book.w, book.h, [0.7, 0.8], paper, 0.4);
  art.shift(book.x + 11, book.y, 2, book.h, -0.45, paper);
  for (let y = book.y + 3; y < book.y + book.h - 3; y += 3) {
    art.shift(book.x + 2, y, 8, 1, -0.7, paper);
    art.shift(book.x + 14, y, 5 + ((y * 7) % 4), 1, -0.7, paper);
  }
  art.rect(d.x + 30, d.y + 48, 5, 5, { color: iron.base, height: 1 });
  art.bevel(d.x + 30, d.y + 48, 5, 5, [0.9, 1], iron, 0.6);
  art.rect(d.x + 31, d.y + 50, 2, 2, { color: VOID, height: 0.6 });
  art.rect(d.x + 8, d.y + 48, 6, 6, { color: PALETTE.gold.base, height: 0.9 });
  art.rect(d.x + 10, d.y + 50, 2, 2, { color: paper.light, height: 1.2 });
  woodFrame(art, rng, field, d, 3, 3, 3, darkWood);
}

// ---------------------------------------------------------------------------
// Aparelho: cordas e lampiões
// ---------------------------------------------------------------------------

/** Corda de três cordões torcidos: listras diagonais, claras no meio de cada cordão. */
export function drawRope(art: PixelArt, d: Rect): void {
  const { rope } = PALETTE;
  for (let y = 0; y < d.h; y++) {
    for (let x = 0; x < d.w; x++) {
      const k = (x + y) % 8;
      // Fibras gastas, para a torção não parecer impressa.
      const level = [-0.75, -0.25, 0.1, 0.4, 0.55, 0.3, 0, -0.35][k] - ((x * 5 + y * 3) % 16 === 0 ? 0.15 : 0);
      art.pixel(d.x + x, d.y + y, { color: shiftRGB(rope.base, level, rope), height: 0.4 + level * 0.4 });
    }
  }
}

/** Voltas de corda penduradas, com a amarra no alto. */
export function drawRopeCoil(art: PixelArt, d: Rect): void {
  const { rope } = PALETTE;
  for (let y = 0; y < d.h; y++) {
    for (let x = 0; x < d.w; x++) {
      const band = x % 4;
      const level = [-0.7, 0.1, 0.45, -0.1][band] + ((y + x * 3) % 6 < 2 ? -0.2 : 0) - (y < 3 || x === 0 || x === d.w - 1 ? 0.25 : 0);
      art.pixel(d.x + x, d.y + y, { color: shiftRGB(rope.base, level, rope), height: 0.5 + level * 0.3 });
    }
  }
  for (let x = 0; x < d.w; x++) {
    for (let y = 20; y < 25; y++) {
      const level = [-0.6, 0.2, 0.5, 0.1, -0.5][y - 20];
      art.pixel(d.x + x, d.y + y, { color: shiftRGB(rope.base, level, rope), height: 0.8 });
    }
  }
}

/** Madeira partida: feixes de fibras em pé, claras por dentro e escuras no vão entre um e outro. */
export function drawTornWood(art: PixelArt, rng: Rng, d: Rect): void {
  const { mast } = PALETTE;
  for (let x = 0; x < d.w; ) {
    const width = 3 + rng.int(3);
    const tone = rng.range(0.25, 0.75);
    for (let k = 0; k < width && x < d.w; k++, x++) {
      const edge = k === 0 ? 0.35 : k === width - 1 ? -1.35 : 0;
      for (let y = 0; y < d.h; y++) {
        // A fibra escurece no pé, onde sai da madeira velha.
        const level = tone + edge - 0.6 * Math.max(1 - y / 12, 0) - ((y + x * 5) % 13 === 0 ? 0.3 : 0);
        art.pixel(d.x + x, d.y + y, { color: shiftRGB(mast.base, level, mast), height: 0.5 + edge * 0.3 });
      }
    }
  }
}

/** Fundo de uma rachadura: preto no meio, com a borda de lascas claras que se abriu. */
export function drawCrack(art: PixelArt, rng: Rng, d: Rect): void {
  const { mast } = PALETTE;
  for (let y = 0; y < d.h; y++) {
    const shift = rng.chance(0.3) ? 1 : 0;
    for (let x = 0; x < d.w; x++) {
      const across = Math.abs(x + 0.5 + shift - d.w / 2);
      // As fibras claras da borda variam ao longo dela.
      const level = across > 2 ? 0.7 - 0.12 * ((x * 3 + y) % 5) : across > 1 ? -0.5 - 0.1 * (y % 3) : -1.1;
      art.pixel(d.x + x, d.y + y, { color: shiftRGB(mast.base, level, mast), height: across > 2 ? 0.8 : across > 1 ? 0.35 : 0 });
    }
  }
}

/** Vidraça de lampião: caixilho de ferro e, atrás do vidro, a chama sobre o pavio. */
export function drawLampPane(art: PixelArt, d: Rect): void {
  const { amber, ember, iron } = PALETTE;
  const [cx, cy] = [d.x + (d.w - 1) / 2, d.y + d.h * 0.4];
  const size = d.w / 12;
  for (let y = d.y; y < d.y + d.h; y++) {
    for (let x = d.x; x < d.x + d.w; x++) {
      const near = Math.hypot((x - cx) / (4 * size), (y - cy) / (7 * size));
      const smoke = y > d.y + d.h - 5 ? 0.15 * (y - d.y - d.h + 5) : 0;
      art.pixel(x, y, { color: shiftRGB(amber.base, (near < 0.4 ? 0.9 : near < 0.8 ? 0.45 : near < 1.2 ? 0 : -0.35) - smoke, amber), height: 0.4 });
      const flame = Math.hypot((x - cx) / (1.6 * size), (y - cy + 1) / (3.6 * size));
      if (flame < 1) art.pixel(x, y, { color: flame < 0.5 ? ember.light : ember.base, height: 0.45 });
    }
  }
  art.frame(d.x, d.y, d.w, d.h, 1, { color: iron.base, height: 0.9 });
  art.shift(d.x, d.y + d.h - 1, d.w, 1, 0.4, iron);
}

/** Tábuas do furo, de baixo para cima, em pixels: altura, e onde o escuro começa e acaba. */
const BROKEN = [
  { h: 7, from: 11, to: 22 },
  { h: 9, from: 5, to: 27 },
  { h: 9, from: 7, to: 25 },
  { h: 7, from: 12, to: 20 },
] as const;

/** Furo de bala no costado: tábuas partidas em farpas, de madeira viva, em volta de um miolo escuro. */
export function drawHole(art: PixelArt, rng: Rng, d: Rect): void {
  const { darkWood, oak } = PALETTE;
  planks(art, rng, woodField(rng, art.size), d, BROKEN.map(({ h }) => h), false, darkWood, 0.6);
  let y = d.y;
  for (const { h, from, to } of BROKEN) {
    // Cada ponta é uma lasca: comprida num fio do veio e curta no seguinte.
    const splinter = Array.from({ length: h }, (_, k) => [(k % 3 === 0 ? 3 : 0) - rng.int(4), rng.int(4) - (k % 3 === 1 ? 4 : 0)] as const);
    splinter.forEach(([a, b], k) => {
      const [x0, x1] = [d.x + from + a, d.x + to + b];
      for (let x = x0; x < x1; x++) art.pixel(x, y + k, { color: VOID, height: 0 });
      // A madeira aberta é clara, e escurece para dentro do furo.
      [0.55, 0.25, -0.05].forEach((delta, i) => {
        art.pixel(x0 - 1 - i, y + k, { color: shiftRGB(oak.base, delta, oak), height: 0.95 - 0.12 * i });
        art.pixel(x1 + i, y + k, { color: shiftRGB(oak.base, delta - 0.15, oak), height: 0.95 - 0.12 * i });
      });
    });
    y += h;
  }
  // Rachas que correm pelo veio até a beira.
  for (const [x, row, length] of [[1, 7, 7], [24, 16, 7], [2, 24, 9], [21, 6, 9]]) art.rect(d.x + x, d.y + row, length, 1, { color: VOID, height: 0.1 });
}

/** Remendo: três tábuas novas e claras, desencontradas, com cravos nas pontas, sobre o escuro do furo. */
export function drawPatch(art: PixelArt, rng: Rng, d: Rect): void {
  const { darkWood, deck } = PALETTE;
  const field = woodField(rng, art.size);
  planks(art, rng, field, d, [16, 16], false, darkWood, 0.3);
  art.rect(d.x + 8, d.y + 7, 16, 18, { color: VOID, height: 0 });
  for (const [x, y, w, h] of [[2, 1, 29, 10], [0, 12, 30, 9], [1, 22, 31, 9]]) {
    const board = { x: d.x + x, y: d.y + y, w, h };
    art.ao(board.x, board.y, w, h, [-0.6], darkWood);
    beam(art, rng, field, board, deck, 0.95);
    for (const nail of [3, w - 5]) for (const up of [2, h - 4]) drawNail(art, rng, board.x + nail, board.y + up, deck);
  }
}

/** Balde: aduelas com dois aros de ferro, a boca com a borda clara e o fundo na sombra, e a água dentro dele. */
export function drawBucket(art: PixelArt, rng: Rng, side: Rect, top: Rect, water: Rect): void {
  const { oak, iron, seaCoast } = PALETTE;
  planks(art, rng, woodField(rng, art.size), side, [7, 6, 7], true, oak, 0.6);
  art.shift(side.x, side.y + side.h - 1, side.w, 1, 0.5, oak);
  for (const y of [2, 12]) {
    art.shift(side.x, side.y + y - 1, side.w, 1, -0.5, oak);
    art.rect(side.x, side.y + y, side.w, 2, { color: iron.base, height: 0.85 });
    art.shift(side.x, side.y + y + 1, side.w, 1, 0.45, iron);
  }
  const middle = (top.w - 1) / 2;
  for (let y = 0; y < top.h; y++) {
    for (let x = 0; x < top.w; x++) {
      const r = Math.hypot(x - middle, y - middle);
      // Borda clara, parede em sombra e o fundo de três tábuas.
      const level = r > 7.2 ? 0.45 - 0.25 * ((x * 3 + y) % 3) : r > 5.6 ? -0.45 - 0.1 * (x % 3) : -0.95 - (x % 5 === 4 ? 0.2 : 0) + 0.04 * (y % 6);
      art.pixel(top.x + x, top.y + y, { color: shiftRGB(oak.base, level, oak), height: r > 7.2 ? 0.9 : r > 5.6 ? 0.5 : 0.2 });
      const wave = Math.sin(r * 1.7 + x * 0.35);
      const shine = (r > 7 ? -0.55 : wave > 0.75 ? 0.75 : wave > 0.2 ? 0.2 : -0.15) - 0.08 * ((x * 3 + y * 5) % 4);
      art.pixel(water.x + x, water.y + y, { color: shiftRGB(seaCoast.base, shine, seaCoast), height: 0.5 + 0.1 * wave });
    }
  }
}
