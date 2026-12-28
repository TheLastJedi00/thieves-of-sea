import { Rng, organicField } from './pixel-art';

/** Lado do atlas da chuva, em pixels. */
export const RAIN_ATLAS = 128;
/** Riscos: 1 m de comprimento por 4 px, a 64 px/m, em duas colunas na base do atlas. */
export const STREAK = { width: 64, height: 4, columns: 2, rows: 8 } as const;
/** Tufos de maresia: 2 m × 0,75 m, um por linha, acima dos riscos. */
export const TUFT = { width: 128, height: 48, count: 2 } as const;
/** Onde começam os tufos, em pixels. */
export const TUFT_BASE = STREAK.height * STREAK.rows;
/** Dois canais por pixel, sem mipmaps: tudo é visto de perto. */
export const RAIN_TEXTURE_BYTES = RAIN_ATLAS * RAIN_ATLAS * 2;

/**
 * Atlas da chuva e da maresia. Canal R: tom, da sombra ao realce da rampa `PALETTE.spray`. Canal
 * G: resistência do pixel, como nos jatos: o shader descarta os que ficam abaixo de um limiar.
 */
export function generateRainAtlas(): Uint8Array {
  const data = new Uint8Array(RAIN_TEXTURE_BYTES);
  const put = (x: number, y: number, tone: number, strength: number): void => {
    const i = (y * RAIN_ATLAS + x) * 2;
    data[i] = Math.round(Math.min(Math.max(tone, 0), 1) * 255);
    data[i + 1] = Math.round(Math.min(Math.max(strength, 0), 1) * 255);
  };

  for (let n = 0; n < STREAK.columns * STREAK.rows; n++) {
    const rng = new Rng(700 + n);
    const x0 = (n % STREAK.columns) * STREAK.width;
    const y0 = Math.floor(n / STREAK.columns) * STREAK.height;
    // A ponta de baixo (u = 0) é a gota, mais grossa e clara; o rastro afina, falha e escurece.
    const length = STREAK.width - 2 - rng.int(22);
    const thick = 4 + rng.int(8);
    let gap = 0;
    for (let k = 0; k < length; k++) {
      const along = k / length;
      if (gap === 0 && along > 0.45 && rng.chance(0.12)) gap = 2 + rng.int(3);
      if (gap > 0) {
        gap--;
        continue;
      }
      const tone = along < 0.15 ? 1 : along < 0.5 ? 0.6 : 0.35;
      put(x0 + 1 + k, y0 + 1, tone, 1);
      if (k > 0 && k < thick) put(x0 + 1 + k, y0 + 2, tone - 0.25, 1);
    }
  }

  for (let n = 0; n < TUFT.count; n++) {
    const rng = new Rng(740 + n);
    const y0 = TUFT_BASE + n * TUFT.height;
    // Células compridas: a maresia se estica com o vento.
    const wisps = organicField(rng, RAIN_ATLAS, 26, 6);
    const tears = organicField(rng, RAIN_ATLAS, 6, 3);
    for (let y = 1; y < TUFT.height - 1; y++) {
      for (let x = 1; x < TUFT.width - 1; x++) {
        const dx = (x - TUFT.width / 2) / (TUFT.width / 2 - 2);
        // Mais cheia embaixo, desfiando para cima.
        const dy = (y - TUFT.height * 0.4) / (TUFT.height * (y > TUFT.height * 0.4 ? 0.58 : 0.38));
        const reach = dx * dx + dy * dy;
        if (reach >= 1) continue;
        const strength = (1 - reach) * 0.75 + 0.55 * wisps(x, y0 + y) + 0.4 * tears(x, y0 + y);
        if (strength <= 0) continue;
        const light = 0.5 + 0.5 * (wisps(x, y0 + y) - wisps(x + 2, y0 + y + 3)) + (0.4 * y) / TUFT.height;
        put(x, y0 + y, light > 0.8 ? 1 : light > 0.55 ? 0.7 : 0.45, strength);
      }
    }
  }
  return data;
}
