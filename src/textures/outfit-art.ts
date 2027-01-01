import { both, drawBase } from './folk-brush';
import { PALETTE } from './palette';
import { hex, type Material, type PixelArt, type Rect, type Rng } from './pixel-art';
import type { DecalDef } from './surfaces';

/** Células das roupas à venda, na parte de baixo da camada `folk`: seis troncos, já na cor, e duas calças, que a tinta colore. */
const cell = (n: number): DecalDef => ({ surface: 'folk', x: 32 * (n % 4), y: 64 + 32 * Math.floor(n / 4), w: 32, h: 32 });
export const OUTFIT_CELLS = {
  jersey: cell(0),
  vest: cell(1),
  coat: cell(2),
  oilskin: cell(3),
  doublet: cell(4),
  tunic: cell(5),
  breeches: cell(6),
  slops: cell(7),
} as const;

const ramp = (shadow: string, base: string, light: string): Material => ({ shadow: hex(shadow), base: hex(base), light: hex(light) });
const TEAL = ramp('#0f2b34', '#1f5563', '#4f93a0');
const TAN = ramp('#35190f', '#85512b', '#c8935a');
const PLUM = ramp('#1d1226', '#54305f', '#9a6ea2');
const WAX = ramp('#1c2822', '#56705f', '#9db59a');
const SOOT = ramp('#120f16', '#3b3742', '#7d7888');
const JADE = ramp('#0e3a34', '#2c8c7a', '#7fceb0');

export function drawOutfits(art: PixelArt, rng: Rng): void {
  drawJersey(art, rng, OUTFIT_CELLS.jersey);
  drawVest(art, rng, OUTFIT_CELLS.vest);
  drawCoat(art, rng, OUTFIT_CELLS.coat);
  drawOilskin(art, rng, OUTFIT_CELLS.oilskin);
  drawDoublet(art, rng, OUTFIT_CELLS.doublet);
  drawTunic(art, rng, OUTFIT_CELLS.tunic);
  drawBreeches(art, rng, OUTFIT_CELLS.breeches);
  drawSlops(art, rng, OUTFIT_CELLS.slops);
}

/** Dobras que caem dos ombros até a cintura. */
function folds(art: PixelArt, d: Rect, cloth: Material, delta: number): void {
  for (const [from, sway] of [[5, 1.5], [12, -1]]) for (let y = 0; y < 28; y++) both(art, d, from + Math.round(sway * Math.sin(y / 5)), y, 1, 1, delta, cloth);
}
/** Um ponto de metal ou osso, com a sombra embaixo. */
function stud(art: PixelArt, x: number, y: number, metal: Material, w = 2): void {
  art.rect(x, y, w, 2, { color: metal.base, height: 1 });
  art.shift(x, y + 1, w, 1, 0.8, metal);
}

/** Malha de marujo: listras largas, atravessadas. */
function drawJersey(art: PixelArt, rng: Rng, d: Rect): void {
  const { linen } = PALETTE;
  drawBase(art, rng, d, linen, 0.14);
  for (let y = 1; y < d.h; y += 6) {
    for (let x = 0; x < d.w; x++) for (let k = 0; k < 3; k++) art.pixel(d.x + x, d.y + y + k, { color: TEAL.base, height: 0.62 });
    art.shift(d.x, d.y + y + 2, d.w, 1, 0.35, TEAL);
    art.shift(d.x, d.y + y, d.w, 1, -0.3, TEAL);
  }
  for (let x = 0; x < d.w; x += 2) art.raise(d.x + x, d.y, 1, d.h, 0.12);
}

/** Colete de couro aberto sobre a camisa, com o cadarço cruzado e um bolso de cada lado. */
function drawVest(art: PixelArt, rng: Rng, d: Rect): void {
  const { linen, rope } = PALETTE;
  drawBase(art, rng, d, TAN, 0.3);
  for (let y = 0; y < d.h; y++) {
    const half = 2 + Math.floor(y / 7);
    art.rect(d.x + 16 - half, d.y + y, 2 * half, 1, { color: linen.base, height: 0.4 });
    both(art, d, half - 1, y, 1, 1, -0.45, linen);
    both(art, d, half, y, 1, 1, 0.7, TAN);
    both(art, d, half + 1, y, 1, 1, -0.5, TAN);
    if (y % 5 === 2 && y < 20) art.rect(d.x + 16 - half, d.y + y, 2 * half, 1, { color: rope.shadow, height: 0.7 });
  }
  both(art, d, 7, 4, 6, 1, 0.5, TAN);
  both(art, d, 7, 9, 6, 1, -0.7, TAN);
  both(art, d, 7, 8, 6, 1, 0.5, TAN);
  art.shift(d.x, d.y, 11, 2, -0.5, TAN);
  art.shift(d.x + 21, d.y, 11, 2, -0.5, TAN);
}

/** Casaco comprido: lapelas largas e claras, debrum dourado e duas fileiras de botões. */
function drawCoat(art: PixelArt, rng: Rng, d: Rect): void {
  const { gold, linen } = PALETTE;
  drawBase(art, rng, d, PLUM, 0.2);
  folds(art, d, PLUM, -0.35);
  both(art, d, 0, 0, 1, 15, -0.8, PLUM);
  for (let y = 12; y < d.h; y++) {
    const half = Math.floor((y - 12) / 2);
    if (half > 0) art.rect(d.x + 16 - half, d.y + y, 2 * half, 1, { color: linen.base, height: 0.4 });
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) art.pixel(d.x + (side > 0 ? 16 + half + k : 15 - half - k), d.y + y, { color: k === 3 ? gold.base : PLUM.light, height: 0.9 });
    }
  }
  for (const y of [1, 6]) for (const x of [11, 19]) stud(art, d.x + x, d.y + y, gold);
}

/** Capa encerada: a aba que cruza o peito, presa por três alamares de corda. */
function drawOilskin(art: PixelArt, rng: Rng, d: Rect): void {
  const { rope } = PALETTE;
  drawBase(art, rng, d, WAX, 0.35);
  // Brilho da cera, em faixas que escorrem.
  for (const x of [5, 9]) for (let y = 2; y < 24; y++) if (y % 9 < 5) both(art, d, x, y, 1, 1, 0.65, WAX);
  for (let y = 0; y < d.h; y++) {
    const at = 11 + Math.floor(y / 6);
    art.shift(d.x + at, d.y + y, 1, 1, -0.9, WAX);
    art.shift(d.x + at + 1, d.y + y, 1, 1, 0.6, WAX);
  }
  for (const y of [3, 10, 17]) {
    const at = d.x + 8 + Math.floor(y / 6);
    art.rect(at, d.y + y, 8, 2, { color: rope.base, height: 1 });
    art.shift(at, d.y + y, 8, 1, -0.6, rope);
    art.rect(at + 3, d.y + y, 2, 2, { color: rope.light, height: 1 });
  }
}

/** Gibão acolchoado: losangos costurados, com uma tacha clara em cada cruzamento. */
function drawDoublet(art: PixelArt, rng: Rng, d: Rect): void {
  const { paper } = PALETTE;
  drawBase(art, rng, d, SOOT, 0.2);
  for (let y = 0; y < d.h; y++) {
    for (let x = 0; x < d.w; x++) {
      const [a, b] = [(x + y) % 8, (x - y + 32) % 8];
      const seam = a === 0 || b === 0;
      art.shift(d.x + x, d.y + y, 1, 1, seam ? -0.75 : a < 4 && b > 3 ? 0.4 : 0.05, SOOT);
      if (!seam) art.raise(d.x + x, d.y + y, 1, 1, 0.3);
      if (a === 0 && b === 0) art.pixel(d.x + x, d.y + y, { color: paper.base, height: 1 });
    }
  }
}

/** Túnica bordada: barra e peito com ondas de linha clara entre dois fios de ouro. */
function drawTunic(art: PixelArt, rng: Rng, d: Rect): void {
  const { gold, linen } = PALETTE;
  drawBase(art, rng, d, JADE, 0.2);
  folds(art, d, JADE, -0.3);
  for (const y of [1, 14]) {
    art.rect(d.x, d.y + y, d.w, 8, { color: JADE.shadow, height: 0.65 });
    for (const row of [0, 7]) art.rect(d.x, d.y + y + row, d.w, 1, { color: gold.base, height: 0.9 });
    for (let x = 0; x < d.w; x++) {
      const wave = [2, 3, 4, 5, 5, 4, 3, 2][x % 8];
      art.pixel(d.x + x, d.y + y + wave, { color: linen.light, height: 0.9 });
      if (x % 8 === 0) art.pixel(d.x + x, d.y + y + 5, { color: gold.light, height: 0.9 });
    }
  }
}

/** Calção de pano grosso: costura do lado com botões, e a fita que o prende no joelho. */
function drawBreeches(art: PixelArt, rng: Rng, d: Rect): void {
  const { linen } = PALETTE;
  drawBase(art, rng, d, linen, 0.18);
  both(art, d, 6, 0, 1, 32, -0.55, linen);
  both(art, d, 7, 0, 1, 32, 0.35, linen);
  for (let y = 8; y < 32; y += 6) both(art, d, 8, y, 2, 2, -0.9, linen);
  art.shift(d.x, d.y + 1, d.w, 3, -0.7, linen);
  art.shift(d.x, d.y + 4, d.w, 1, 0.5, linen);
  both(art, d, 0, 0, 1, 32, -0.45, linen);
}

/** Calça larga de riscas ao comprido. */
function drawSlops(art: PixelArt, rng: Rng, d: Rect): void {
  const { linen } = PALETTE;
  drawBase(art, rng, d, linen, 0.15);
  for (let x = 1; x < d.w; x += 5) {
    art.shift(d.x + x, d.y, 2, d.h, -0.7, linen);
    art.shift(d.x + x + 2, d.y, 1, d.h, 0.3, linen);
  }
}
