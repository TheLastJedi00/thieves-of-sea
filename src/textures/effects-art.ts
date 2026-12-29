import { PALETTE } from './palette';
import { hex, mixRGB, organicField, PixelArt, Rng, shiftRGB, type RGB } from './pixel-art';

/** Atlas dos efeitos: clarão, fogo, fumaça, faíscas, lascas e palavras. Em pixels, com a origem embaixo. */
export const EFFECTS_ATLAS = 128;
export const EFFECT_SPRITES = {
  /** Clarão, dois quadros de fogo e fumaça, em sequência: a explosão inteira num quad. */
  flash: [0, 0, 32, 32],
  fire: [32, 0, 32, 32],
  smoke: [96, 0, 32, 32],
  smokeWide: [0, 32, 32, 32],
  smokeTorn: [64, 32, 32, 32],
  puff: [96, 32, 32, 32],
  spark: [32, 32, 16, 16],
  splinter: [48, 32, 16, 16],
  chip: [32, 48, 16, 16],
  shard: [48, 48, 16, 16],
  bam: [0, 64, 64, 32],
  bum: [64, 64, 64, 32],
  cabum: [0, 96, 128, 32],
} as const satisfies Record<string, readonly [x: number, y: number, w: number, h: number]>;
export type EffectSprite = keyof typeof EFFECT_SPRITES;
export const EFFECTS_BYTES = Math.ceil((EFFECTS_ATLAS * EFFECTS_ATLAS * 4 * 4) / 3);

/** Letras gordas de 7 linhas, de cima para baixo. */
const LETTERS: Readonly<Record<string, readonly string[]>> = {
  A: ['01110', '11111', '11011', '11111', '11111', '11011', '11011'],
  B: ['11110', '11111', '11011', '11110', '11011', '11111', '11110'],
  C: ['01111', '11111', '11000', '11000', '11000', '11111', '01111'],
  M: ['1100011', '1110111', '1111111', '1111111', '1101011', '1100011', '1100011'],
  U: ['11011', '11011', '11011', '11011', '11011', '11111', '01110'],
};
const INK = hex('#2a1210');
const WORD_TONES = { top: hex('#ffe27a'), middle: hex('#f7a833'), low: hex('#d8501f') };

/** O alfa é a resistência de cada pixel: o shader descarta os fracos conforme a partícula envelhece. */
export function generateEffectsAtlas(): { size: number; data: Uint8Array } {
  const art = new PixelArt(EFFECTS_ATLAS);
  const { ember, iron, oak } = PALETTE;
  art.fill({ color: ember.base, height: 0 });
  const put = (x: number, y: number, color: RGB, strength: number) => {
    if (strength > 0) art.pixel(x, y, { color, height: Math.min(strength, 1) });
  };

  const blob = ([x0, y0, w]: readonly number[], seed: number, tear: number, paint: (strength: number, up: number, noise: number) => RGB) => {
    const rng = new Rng(seed);
    const [large, small] = [organicField(rng, EFFECTS_ATLAS, 9, 9), organicField(rng, EFFECTS_ATLAS, 4, 4)];
    const c = w / 2 - 0.5;
    for (let y = 1; y < w - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const noise = 0.65 * large(x0 + x, y0 + y) + 0.35 * small(x0 + x, y0 + y);
        const r = Math.hypot(x - c, y - c) / (c - 1);
        const strength = r > 1 ? 0 : 1.05 - r * r * 1.1 + noise * tear;
        put(x0 + x, y0 + y, paint(strength, (y - c) / c, noise), strength);
      }
    }
  };

  // Clarão: miolo branco e pontas em estrela.
  {
    const [x0, y0, w] = EFFECT_SPRITES.flash;
    const c = w / 2 - 0.5;
    for (let y = 0; y < w; y++) {
      for (let x = 0; x < w; x++) {
        const a = Math.atan2(y - c, x - c);
        const reach = 7 + 8 * Math.abs(Math.cos(a * 4)) ** 3;
        const r = Math.hypot(x - c, y - c) / reach;
        put(x0 + x, y0 + y, r < 0.45 ? hex('#fffbe8') : r < 0.72 ? ember.light : ember.base, r > 1 ? 0 : 1.1 - r * 0.7);
      }
    }
  }
  const flames = (strength: number, up: number, noise: number): RGB => {
    const heat = strength + noise * 0.4 - up * 0.15;
    return heat > 0.95 ? hex('#fff0b0') : heat > 0.7 ? ember.light : heat > 0.42 ? ember.base : shiftRGB(ember.base, -0.6, ember);
  };
  const [fx, fy, fw] = EFFECT_SPRITES.fire;
  blob([fx, fy, fw], 700, 0.7, flames);
  blob([fx + 32, fy, fw], 701, 1.3, (strength, up, noise) => (strength > 0.75 ? flames(strength - 0.25, up, noise) : mixRGB(ember.shadow, iron.shadow, 0.5)));
  // A fumaça é clara e neutra: o tom vem da tinta de cada partícula. Luz por cima, em degraus.
  const smoke = (_: number, up: number, noise: number): RGB => {
    const light = up * 0.6 + noise * 0.9;
    return light > 0.45 ? hex('#f4efe4') : light > 0.1 ? hex('#d9d3c8') : light > -0.25 ? hex('#b3aca4') : hex('#8b8583');
  };
  blob(EFFECT_SPRITES.smoke, 702, 0.6, smoke);
  blob(EFFECT_SPRITES.smokeWide, 703, 0.9, smoke);
  blob(EFFECT_SPRITES.smokeTorn, 704, 1.4, smoke);
  blob(EFFECT_SPRITES.puff, 705, 1.8, smoke);

  const [sx, sy] = EFFECT_SPRITES.spark;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const [dx, dy] = [Math.abs(x - 7.5), Math.abs(y - 7.5)];
      const r = Math.min(dx, dy) * 2.4 + Math.max(dx, dy) * 0.8;
      put(sx + x, sy + y, r < 2.6 ? hex('#fff6d0') : r < 5 ? ember.light : ember.base, r > 7 ? 0 : 1);
    }
  }
  // Lascas: ripas de madeira de quina viva, e um estilhaço de ferro.
  const shard = ([x0, y0]: readonly number[], half: number, long: number, slope: number, ramp: typeof oak) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const along = (x - 7.5) * Math.cos(slope) + (y - 7.5) * Math.sin(slope);
        const across = (y - 7.5) * Math.cos(slope) - (x - 7.5) * Math.sin(slope);
        const width = half * (1 - Math.max(along / long, 0) * 0.8);
        if (Math.abs(along) > long || Math.abs(across) > width) continue;
        put(x0 + x, y0 + y, across > width - 1.2 ? ramp.light : across < -width + 1.2 ? ramp.shadow : ramp.base, 1);
      }
    }
  };
  shard(EFFECT_SPRITES.splinter, 2.4, 7.4, 0.5, oak);
  shard(EFFECT_SPRITES.chip, 3.4, 4.6, -0.7, oak);
  shard(EFFECT_SPRITES.shard, 3, 4.4, 1, iron);

  const word = ([x0, y0, w, h]: readonly number[], text: string, scale: number) => {
    const widths = [...text].map((letter) => LETTERS[letter][0].length * scale);
    const gap = 2;
    let x = x0 + Math.round((w - widths.reduce((a, b) => a + b, 0) - gap * (text.length - 1)) / 2);
    const cells = new Set<number>();
    [...text].forEach((letter, i) => {
      // Cada letra um pouco acima ou abaixo da vizinha.
      const lift = y0 + Math.round((h - 7 * scale) / 2) + (i % 2 ? 1 : -1);
      LETTERS[letter].forEach((row, j) => {
        for (let k = 0; k < row.length * scale; k++) {
          if (row[Math.floor(k / scale)] === '1') for (let q = 0; q < scale; q++) cells.add((lift + (6 - j) * scale + q) * EFFECTS_ATLAS + x + k);
        }
      });
      x += widths[i] + gap;
    });
    const has = (px: number, py: number) => cells.has(py * EFFECTS_ATLAS + px);
    for (let py = y0; py < y0 + h; py++) {
      for (let px = x0; px < x0 + w; px++) {
        if (has(px, py)) {
          const up = (py - y0) / h;
          put(px, py, !has(px, py + 1) ? hex('#fff8d8') : up > 0.58 ? WORD_TONES.top : up > 0.36 ? WORD_TONES.middle : WORD_TONES.low, 1);
        } else {
          let near = false;
          for (let dy = -1; dy <= 2; dy++) for (let dx = -2; dx <= 1; dx++) near ||= has(px + dx, py + dy);
          if (near) put(px, py, INK, 1);
        }
      }
    }
  };
  word(EFFECT_SPRITES.bam, 'BAM', 3);
  word(EFFECT_SPRITES.bum, 'BUM', 3);
  word(EFFECT_SPRITES.cabum, 'CABUM', 4);

  const data = new Uint8Array(art.color);
  art.height.forEach((height, i) => (data[i * 4 + 3] = Math.round(height * 255)));
  return { size: EFFECTS_ATLAS, data };
}
