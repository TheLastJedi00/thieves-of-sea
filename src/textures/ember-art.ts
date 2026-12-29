import { scatter } from './ground-art';
import { PALETTE } from './palette';
import { organicField, shiftRGB, type PixelArt, type Rng } from './pixel-art';
import { quantize } from './structure-art';

/** Desenhos do Mar das Brasas: os solos vulcânicos, aqui, e os recortes de `scorched`, abaixo. */

/** Colunas de basalto na camada: 0,5 m cada, em média. */
const COLUMNS = 4;

/**
 * Basalto: colunas de 0,5 m a prumo, de três faces, partidas em tambores de alturas irregulares, com frestas
 * fundas, poros e quinas lascadas.
 */
export function drawBasalt(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const { basalt } = PALETTE;
  const rough = organicField(rng, size, 5, 8);
  const grain = organicField(rng, size, 3, 3);
  const worn = organicField(rng, size, 10, 14);
  const pitch = size / COLUMNS;
  // A divisa entre duas colunas é uma linha só, em trechos retos: não sobra vão entre elas.
  const seams = Array.from({ length: COLUMNS }, (_, c) => {
    const knots = Array.from({ length: 6 }, () => rng.range(-4.5, 4.5));
    return (y: number): number => {
      const at = (y / size) * knots.length;
      const k = Math.floor(at);
      return c * pitch + knots[k] + (knots[(k + 1) % knots.length] - knots[k]) * (at - k);
    };
  });
  const columns = Array.from({ length: COLUMNS }, () => {
    // Quinas entre as três faces, e as quebras, que sobem e descem em cada face.
    const corners = [rng.range(0.22, 0.38), rng.range(0.62, 0.78)];
    const count = 3 + rng.int(2);
    const turn = rng.range(0, size);
    const drums = Array.from({ length: count }, (_, n) => ({
      y: turn + ((n + rng.range(-0.28, 0.28)) * size) / count,
      bends: [rng.range(-6, 6), 0, 0, rng.range(-6, 6)],
      tone: rng.range(-0.13, 0.13),
      lift: rng.range(-0.08, 0.12),
    }));
    return { corners, drums };
  });
  const wrap = (v: number): number => ((v % size) + size) % size;

  for (let y = 0; y < size; y++) {
    for (let c = 0; c < COLUMNS; c++) {
      const { corners, drums } = columns[c];
      const from = Math.round(seams[c](y));
      const to = Math.round(seams[(c + 1) % COLUMNS](y)) + (c === COLUMNS - 1 ? size : 0);
      for (let x = from; x < to; x++) {
        const width = to - from;
        const t = (x - from + 0.5) / width;
        const face = t < corners[0] ? 0 : t < corners[1] ? 1 : 2;
        const [f0, f1] = [[0, ...corners][face], [...corners, 1][face]];
        const along = (t - f0) / (f1 - f0);
        // Tambor em que o ponto está e distância à quebra de baixo e à de cima.
        let [below, above, drum] = [Infinity, Infinity, drums[0]];
        for (const one of drums) {
          const edge = one.y + one.bends[face] * (1 - along) + one.bends[face + 1] * along;
          const up = wrap(y - Math.round(edge));
          if (up < below) [below, drum] = [up, one];
          above = Math.min(above, size - up);
        }
        const chipped = worn(x, y);
        let level = [0.3, 0.04, -0.32][face] + drum.tone + rough(x, y) * 0.2 + grain(x, y) * 0.16;
        let height = [0.35 + 0.35 * along, 0.72, 0.7 - 0.35 * along][face] + drum.lift + rough(x, y) * 0.08 + grain(x, y) * 0.05;
        const corner = Math.min(Math.abs(t - corners[0]), Math.abs(t - corners[1])) * width;
        const side = Math.min(x - from, to - 1 - x);
        if (corner < 0.6 && chipped > -0.3) level += 0.38;
        // Quina quebrada: uma lasca clara onde a quebra encontra a quina ou a beira da coluna.
        const chip = Math.min(corner, side) * 0.8 + Math.min(above, below);
        if (chip < 4.5 && chipped > 0.05) [level, height] = [level + 0.42, height - 0.12];
        if (x === from) [level, height] = [-0.92, 0];
        else if (below === 0) [level, height] = [-0.85, 0.08];
        else if (side === 0 || x === from + 1) [level, height] = [level - 0.45, 0.25];
        else if (above === 1) [level, height] = [level + (chipped > -0.4 ? 0.42 : 0.1), height + 0.08];
        else if (below === 1) level -= 0.28;
        art.pixel(x, y, { color: shiftRGB(basalt.base, quantize(level), basalt), height });
      }
    }
  }
  // Poros de gás, de 1 a 2 px, com a beira de baixo clara.
  scatter(rng, size, 10, (x, y) => {
    if (worn(y, x) < 0) return;
    const [px, py, w] = [Math.floor(x), Math.floor(y), 1 + rng.int(2)];
    art.shift(px, py - 1, w, 1, 0.2, basalt);
    art.shift(px, py, w, 1, -0.7, basalt);
    art.raise(px, py, w, 1, -0.3);
  });
}

/** Grão solto, claro e neutro: a tinta faz cinza, escória, enxofre e pedra-pomes. */
export function drawCinder(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const { cinder } = PALETTE;
  const bend = organicField(rng, size, 30, 24);
  const patch = organicField(rng, size, 18, 14);
  const lumps = organicField(rng, size, 5, 4);
  const grain = organicField(rng, size, 2.5, 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Ondulação larga e fraca, de encosta que escorre.
      const slide = Math.sin(((6 * y - x) / size) * Math.PI * 2 + bend(x, y) * 3) * (0.5 + 0.5 * patch(x, y));
      const level = slide * 0.08 + lumps(x, y) * 0.16 + grain(x, y) * 0.3 - 0.04;
      art.pixel(x, y, { color: shiftRGB(cinder.base, quantize(level), cinder), height: 0.45 + slide * 0.12 + lumps(x, y) * 0.16 + grain(x, y) * 0.16 });
    }
  }
  // Pedriscos de 2 a 4 px: alto claro, sombra embaixo e à direita.
  scatter(rng, size, 9, (px, py) => {
    const [x, y] = [Math.floor(px), Math.floor(py)];
    const [w, h] = [2 + rng.int(3), 2 + rng.int(2)];
    const own = rng.range(-0.5, 0.2);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        // Quinas cortadas nas pedras maiores.
        if (w > 2 && h > 2 && (i === 0 || i === w - 1) && (j === 0 || j === h - 1)) continue;
        const light = (j === h - 1 ? 0.45 : 0) - (i === w - 1 ? 0.2 : 0) - (j === 0 ? 0.25 : 0);
        art.pixel(x + i, y + j, { color: shiftRGB(cinder.base, quantize(own + light), cinder), height: 0.85 + (j / h) * 0.12 });
      }
    }
    art.shift(x + 1, y - 1, w, 1, -0.5, cinder);
  });
}
