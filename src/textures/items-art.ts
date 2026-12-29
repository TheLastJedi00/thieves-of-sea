import type { MeatKind } from '../items/items';
import { PALETTE, VOID } from './palette';
import { hex, mixRGB, organicField, PixelArt, Rng, shiftRGB, type Material, type Rect, type RGB } from './pixel-art';

/** Passos da cor da carne, do cru ao queimado, empilhados em v: a peça corre a textura ao assar. */
export const MEAT_STAGES = 8;
export const MEAT_STAGE_HEIGHT = 16;
/** Quadros da animação do fogo do fogão, empilhados em v. */
export const FIRE_FRAMES = 3;

const tone = (shadow: string, base: string, light: string): Material => ({ shadow: hex(shadow), base: hex(base), light: hex(light) });
const mix = (a: Material, b: Material, t: number): Material => ({ shadow: mixRGB(a.shadow, b.shadow, t), base: mixRGB(a.base, b.base, t), light: mixRGB(a.light, b.light, t) });

/** Crua, mal passada (dourada), ao ponto (marrom) e torrada. */
const COOKING_TONES: Record<MeatKind, readonly [Material, Material, Material, Material]> = {
  pork: [tone('#8c3a3e', '#d98079', '#f6cbb8'), tone('#7a3420', '#c9824c', '#efc083'), tone('#3b1a10', '#8a4a24', '#c98a4c'), tone('#0d0a0a', '#211815', '#40322b')],
  chicken: [tone('#a86a58', '#ecc3a2', '#fdeccf'), tone('#94521f', '#d99c4a', '#f6d68c'), tone('#542a10', '#a5622a', '#dfa355'), tone('#0e0b0a', '#251b16', '#46372e')],
  fish: [tone('#2d4a5c', '#7797a5', '#dbe6e2'), tone('#6a5230', '#b99a62', '#ead6a0'), tone('#43260f', '#91602c', '#cf9c56'), tone('#0c0b0c', '#201a19', '#3e3431')],
  snake: [tone('#22361d', '#5c7f38', '#b4bd62'), tone('#4b3a14', '#93803a', '#d3bd6c'), tone('#331b0c', '#77491f', '#b98448'), tone('#0b0a09', '#1e1714', '#3b3029')],
};

/** Pele de uma carne: u vai do dorso (0) ao ventre, e v, da ponta à outra. */
export function drawMeat(art: PixelArt, rng: Rng, d: Rect, kind: MeatKind): void {
  const field = organicField(rng, art.size, 5, 5);
  const streaks = organicField(rng, art.size, 3, 12);
  for (let stage = 0; stage < MEAT_STAGES; stage++) {
    const progress = (stage / (MEAT_STAGES - 1)) * 3;
    const k = Math.min(Math.floor(progress), 2);
    const skin = mix(COOKING_TONES[kind][k], COOKING_TONES[kind][k + 1], progress - k);
    // O desenho da pele some sob a crosta.
    const raw = Math.max(1 - progress / 2.2, 0);
    for (let j = 0; j < MEAT_STAGE_HEIGHT; j++) {
      for (let i = 0; i < d.w; i++) {
        const belly = i / d.w;
        let shade = field(i, j) * 0.22 + (0.5 - belly) * 0.12;
        let height = 0.55 + field(i, j) * 0.12;
        let color: RGB = skin.base;
        if (kind === 'fish') {
          // Dorso escuro, ventre claro e escamas em fiadas alternadas.
          shade = (belly - 0.35) * 1.1 * Math.max(raw, 0.35);
          const scale = (i + (Math.floor(j / 3) % 2) * 2) % 4 === 0 || j % 3 === 0;
          if (scale && belly > 0.15 && belly < 0.8) [shade, height] = [shade - 0.22, 0.4];
        } else if (kind === 'snake') {
          const diamond = Math.abs(((j + 4) % 8) - 4) + Math.abs(i - 5) < 4.5 || belly < 0.06;
          if (belly > 0.72) shade += 0.5;
          else if (diamond) [shade, height] = [shade - 0.55 * Math.max(raw, 0.3), 0.7];
          if ((i + j) % 3 === 0) height -= 0.15;
        } else if (kind === 'pork') {
          // Capa de gordura no dorso e fibras ao longo da peça.
          if (belly < 0.2) shade += 0.55 * Math.max(raw, 0.25);
          if (streaks(i, j) > 0.55) [shade, height] = [shade + 0.35 * raw, height + 0.1];
          if (belly > 0.2 && belly < 0.27) shade -= 0.35;
        } else if ((i * 5 + j * 3) % 11 === 0) {
          // Poros da pele do frango.
          [shade, height] = [shade - 0.28, 0.35];
        }
        // Marcas da panela, na carne já dourada.
        if (progress > 1 && progress < 2.6 && (i + j) % 8 < 2 && belly > 0.25) shade -= 0.3;
        color = shiftRGB(color, Math.max(Math.min(shade, 0.9), -0.9), skin);
        art.pixel(d.x + i, d.y + stage * MEAT_STAGE_HEIGHT + j, { color, height });
      }
    }
  }
}

/** Ferro fundido de bala, em blocos chanfrados de 4 px. A bomba tem uma faixa de cor. */
export function drawShot(art: PixelArt, rng: Rng, d: Rect, band: Material | null): void {
  const { iron } = PALETTE;
  const field = organicField(rng, art.size, 4, 4);
  for (let y = 0; y < d.h; y++) {
    for (let x = 0; x < d.w; x++) art.pixel(d.x + x, d.y + y, { color: shiftRGB(iron.base, field(x, y) * 0.35 - 0.12, iron), height: 0.7 + field(x, y) * 0.1 });
  }
  for (let y = 0; y < d.h; y += 4) for (let x = 0; x < d.w; x += 4) art.bevel(d.x + x, d.y + y, 4, 4, [0.55, 0.85], iron, 0.22);
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) art.raise(d.x + x, d.y + y, 1, 1, field(x + 9, y) * 0.08);
  if (!band) return;
  for (let x = 0; x < d.w; x++) {
    for (let y = 0; y < 4; y++) art.pixel(d.x + x, d.y + d.h - 4 + y, { color: shiftRGB(band.base, y === 3 ? 0.4 : y === 0 ? -0.5 : field(x, y) * 0.25, band), height: 1 });
  }
}

/** Panela de ferro: bordo gasto pelo uso e gordura no fundo. */
export function drawPan(art: PixelArt, rng: Rng, d: Rect): void {
  const { iron, oak } = PALETTE;
  const field = organicField(rng, art.size, 6, 4);
  for (let y = 0; y < d.h; y++) {
    for (let x = 0; x < d.w; x++) {
      const grease = field(x + 40, y) > 0.35;
      art.pixel(d.x + x, d.y + y, { color: grease ? mixRGB(iron.shadow, oak.base, 0.3) : shiftRGB(iron.base, -0.35 + field(x, y) * 0.25, iron), height: 0.5 + field(x, y) * 0.2 });
    }
  }
  art.bevel(d.x, d.y, d.w, d.h, [0.9, 0.7, 0.5], iron, 0.6);
}

/** Osso, para o cabo do pernil e das coxas. */
export function drawBone(art: PixelArt, rng: Rng, d: Rect): void {
  const { paper } = PALETTE;
  const field = organicField(rng, art.size, 8, 3);
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) art.pixel(d.x + x, d.y + y, { color: shiftRGB(paper.light, -0.25 + field(x, y) * 0.25, paper), height: 0.6 + field(x, y) * 0.2 });
}

/** Do miolo à borda. Mais escuras que `ember`: a peça brilha, e o brilho as clareia. */
const SPARK = hex('#f0c25e');
const FLAME = ['#d09a34', '#b8641c', '#8e3410', '#541809'].map(hex);

/** Fogo visto pela boca do fogão: línguas sobre um leito de brasas, um quadro por faixa. */
export function drawFire(art: PixelArt, rng: Rng, d: Rect): void {
  const { ember } = PALETTE;
  const tall = d.h / FIRE_FRAMES;
  for (let frame = 0; frame < FIRE_FRAMES; frame++) {
    const tongues = organicField(rng, art.size, 5, 128);
    const y0 = d.y + frame * tall;
    for (let x = 0; x < d.w; x++) {
      const reach = tall * (0.85 + 0.35 * tongues(x, 0)) - Math.abs(x + 0.5 - d.w / 2) * 0.3;
      for (let y = 0; y < tall; y++) {
        const heat = 1 - y / reach;
        const color = heat > 0.75 ? FLAME[0] : heat > 0.48 ? FLAME[1] : heat > 0.2 ? FLAME[2] : heat > 0 ? FLAME[3] : VOID;
        art.pixel(d.x + x, y0 + y, { color, height: heat > 0 ? 0.3 + heat * 0.3 : 0.1 });
      }
    }
    for (let x = 0; x < d.w; x += 4) {
      const h = 2 + rng.int(3);
      art.rect(d.x + x, y0, 4, h, { color: mixRGB(VOID, ember.shadow, 0.6), height: 0.5 });
      art.rect(d.x + x, y0 + h - 1, 3, 1, { color: rng.chance(0.5) ? ember.base : ember.light, height: 0.6 });
      art.rect(d.x + x + rng.int(4), y0 + h + rng.int(8), 1, 1, { color: SPARK, height: 0.7 });
    }
  }
}

/** Mantimentos vistos de cima, sob a tampa do baú: carnes sobre um pano, na penumbra. */
export function drawFoodTop(art: PixelArt, rng: Rng, d: Rect): void {
  const { canvas, darkWood } = PALETTE;
  const field = organicField(rng, art.size, 6, 6);
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) art.pixel(d.x + x, d.y + y, { color: shiftRGB(canvas.base, -0.35 + field(x, y) * 0.3, canvas), height: 0.35 + field(x, y) * 0.15 });
  const piece = (cx: number, cy: number, rx: number, ry: number, kind: MeatKind) => {
    const skin = COOKING_TONES[kind][0];
    for (let y = -ry; y <= ry; y++) {
      for (let x = -rx; x <= rx; x++) {
        const r = Math.hypot(x / (rx + 0.4), y / (ry + 0.4));
        if (r > 1) continue;
        art.pixel(d.x + cx + x, d.y + cy + y, { color: shiftRGB(skin.base, (y - x) / (rx + ry) + field(x + cx, y + cy) * 0.2 - (r > 0.82 ? 0.45 : 0), skin), height: 0.6 + (1 - r) * 0.4 });
      }
    }
  };
  piece(9, 39, 6, 5, 'pork');
  piece(22, 38, 6, 6, 'chicken');
  piece(8, 25, 4, 8, 'fish');
  piece(16, 23, 3, 8, 'fish');
  piece(24, 24, 5, 5, 'snake');
  piece(24, 24, 2, 2, 'snake');
  piece(10, 9, 7, 5, 'pork');
  piece(23, 9, 5, 6, 'chicken');
  art.ao(d.x, d.y, d.w, d.h, [-0.8, -0.6, -0.35, -0.15], darkWood, 'inside');
}
