import { PALETTE } from './palette';
import { hex, mixRGB, organicField, shiftRGB, type Material, type PixelArt, type Rng } from './pixel-art';
import { quantize } from './structure-art';

/** Os materiais dos postos avançados: claros e neutro-quentes, porque a tinta dá a cor de cada região. */

const STRAW: Material = { shadow: hex('#4a3520'), base: hex('#cdb482'), light: hex('#f6e8bd') };
const LIME: Material = { shadow: hex('#6e665e'), base: hex('#e0d9cc'), light: hex('#fdfaf2') };
const TILE: Material = { shadow: hex('#4d443f'), base: hex('#d3cac0'), light: hex('#fbf6ec') };

/** Altura de uma camada de palha, em pixels: 0,5 m. */
const LAYER = 32;

/** Palha em camadas: fios em pé, com a ponta rasgada de cada camada por cima da de baixo. */
export function drawThatch(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const strands = organicField(rng, size, 2, 26);
  const bundles = organicField(rng, size, 9, 32);
  const rag = Array.from({ length: size }, () => rng.int(4));
  const rows = size / LAYER;
  const edge = (row: number, x: number): number => {
    const column = x + row * 37;
    return 3 + rag[column % size] + Math.round(2.4 * Math.sin((2 * Math.PI * 5 * column) / size) + 1.6 * bundles(column, row * LAYER));
  };
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      const row = Math.floor(y / LAYER);
      const tips = (y % LAYER) - edge(row, x);
      // Abaixo das pontas ainda se vê o alto da camada de baixo, na sombra delas.
      const [own, up] = tips >= 0 ? [row, tips] : [(row + rows - 1) % rows, tips + LAYER];
      const strand = strands(x + own * 53, y);
      let level = strand * 0.5 + bundles(x + own * 19, y) * 0.2;
      let height = 0.55 + strand * 0.2 + 0.35 * (1 - up / LAYER);
      if (tips < 0) {
        level -= tips > -4 ? 0.72 : 0.4;
        height -= 0.35;
      } else if (up < 3) level += 0.34;
      else if (up > LAYER - 12) level -= 0.16;
      art.pixel(x, y, { color: shiftRGB(STRAW.base, quantize(level), STRAW), height });
    }
  }
  // Feixes atados e fios soltos.
  for (let k = 0; k < 26; k++) art.vein(rng, { x: rng.int(size), y: rng.int(size), length: 9 + rng.int(14), vertical: true, sway: 0.8 }, rng.chance(0.5) ? 0.35 : -0.4, STRAW);
}

/** Fiadas da alvenaria, em pixels. */
const COURSES = [22, 18, 25, 19, 23, 21];

/** Pedras irregulares em fiadas, de quina arredondada, com a argamassa rasa: vale em lava, em pedra e caiada. */
export function drawOutpostWall(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const grain = organicField(rng, size, 3, 3);
  const stain = organicField(rng, size, 21, 17);
  const wobble = organicField(rng, size, 9, 9);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) art.pixel(x, y, { color: shiftRGB(LIME.base, quantize(-0.5 + grain(x, y) * 0.16), LIME), height: 0.22 });
  let y0 = 0;
  for (const course of COURSES) {
    let x0 = rng.int(24);
    const end = x0 + size;
    while (x0 < end) {
      const left = end - x0;
      const w = left < 42 ? left : Math.min(18 + rng.int(20), left - 16);
      const tone = rng.range(-0.2, 0.16);
      for (let j = 0; j < course; j++) {
        for (let i = 0; i < w; i++) {
          const [x, y] = [x0 + i, y0 + j];
          const [near, up] = [Math.min(i, w - 1 - i), Math.min(j, course - 1 - j)];
          // O contorno ondula, e a quina é redonda.
          const inside = Math.min(near, up) - (near + up < 4 ? 2 : 0) + wobble(x, y) * 0.9;
          if (inside < 0.8) continue;
          const rim = inside < 2;
          const level = tone + grain(x, y) * 0.22 + stain(x, y) * 0.12 + (rim ? (j > course / 2 || i < w / 4 ? 0.3 : -0.26) : 0);
          art.pixel(x, y, { color: shiftRGB(LIME.base, quantize(level), LIME), height: (rim ? 0.62 : 0.9) + grain(x, y) * 0.09 });
        }
      }
      x0 += w;
    }
    y0 += course;
  }
}

/** Lado da telha, em pixels: 0,25 m. */
const PLATE = 16;

/** Telhas em fiadas desencontradas, de beira arredondada: de barro ou de ardósia, conforme a tinta. */
export function drawRoofTile(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const grain = organicField(rng, size, 4, 4);
  const columns = size / PLATE;
  const tones = Array.from({ length: columns * columns }, () => rng.range(-0.24, 0.2));
  const chipped = Array.from({ length: columns * columns }, () => (rng.chance(0.12) ? 2 : 0));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const row = Math.floor(y / PLATE);
      const plateAt = (r: number): { across: number; up: number; key: number } => {
        const shifted = (x + (((r % 2) + 2) % 2) * (PLATE / 2)) % size;
        const key = (((r % columns) + columns) % columns) * columns + Math.floor(shifted / PLATE);
        const across = (shifted % PLATE) - 7.5;
        // A beira de baixo é curva: nos cantos, aparece a fiada de baixo.
        return { across, key, up: y - r * PLATE - Math.round((across * across) / 17) - chipped[key] };
      };
      let plate = plateAt(row);
      const under = plate.up < 0;
      if (under) plate = plateAt(row - 1);
      const { across, up, key } = plate;
      const seam = Math.abs(across) > 7;
      let level = tones[key] + grain(x, y) * 0.16 - across * 0.022;
      let height = 0.75 - 0.3 * (up / PLATE) - 0.006 * across * across;
      if (under) [level, height] = [level - 0.62, height - 0.25];
      else if (seam) [level, height] = [level - 0.5, height - 0.3];
      else if (up < 2) level += 0.34;
      art.pixel(x, y, { color: mixRGB(shiftRGB(TILE.base, quantize(level), TILE), PALETTE.lichen.base, grain(x + 40, y + 9) > 0.72 && !under ? 0.16 : 0), height });
    }
  }
}
