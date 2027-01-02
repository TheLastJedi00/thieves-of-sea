import { Rng } from './pixel-art';

/**
 * O que se vê pela luneta do rifle, em pixel art: a borda de latão, o escuro em volta e o vidro rachado. Não há marca de
 * mira, mas o ponto de onde saem as rachaduras é o pixel do meio, e a bala vai para ele. O jogo não explica isso.
 */

/** Ímpar: há um pixel bem no meio. */
export const SCOPE_SIZE = 241;
export const SCOPE_MIDDLE = (SCOPE_SIZE - 1) / 2;
/** Raio do vidro, e o de fora da borda, em pixels. */
export const GLASS_RADIUS = 104;
export const RIM_RADIUS = 118;

const DARK = [11, 8, 6] as const;
const BRASS = ['#3b2710', '#6d4a1c', '#a67a30', '#d3a84e', '#8c6325', '#4a3113'].map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
const SHINE = [232, 244, 242] as const;
const EDGE = [24, 30, 32] as const;

/** Os riscos: rumo em graus, comprimento e um galho, todos do mesmo ponto. */
const CRACKS = [[14, 78, 40], [63, 40, 0], [118, 96, 52], [171, 34, 0], [214, 70, 30], [262, 101, 61], [318, 52, 0]] as const;

/** Os pixels, em RGBA, sempre os mesmos. */
export function scopePixels(): Uint8ClampedArray {
  const data = new Uint8ClampedArray(SCOPE_SIZE * SCOPE_SIZE * 4);
  const rng = new Rng(2207);
  const put = (x: number, y: number, [r, g, b]: readonly number[], alpha: number): void => {
    if (x < 0 || y < 0 || x >= SCOPE_SIZE || y >= SCOPE_SIZE) return;
    data.set([r, g, b, alpha], (y * SCOPE_SIZE + x) * 4);
  };
  // Mossas do latão, mais escuras, em alguns lugares da volta.
  const dents = Array.from({ length: 9 }, () => ({ at: rng.range(0, Math.PI * 2), wide: rng.range(0.03, 0.09) }));
  for (let y = 0; y < SCOPE_SIZE; y++) {
    for (let x = 0; x < SCOPE_SIZE; x++) {
      const [dx, dy] = [x - SCOPE_MIDDLE, y - SCOPE_MIDDLE];
      // A fração evita um pixel solto em cada ponta do círculo, que pareceria uma marca de mira.
      const r = Math.hypot(dx, dy) + 0.3;
      if (r > RIM_RADIUS) put(x, y, DARK, 255);
      else if (r > GLASS_RADIUS) {
        const ring = Math.floor(((r - GLASS_RADIUS) / (RIM_RADIUS - GLASS_RADIUS)) * BRASS.length);
        const angle = Math.atan2(dy, dx) + Math.PI;
        // A luz vem do alto, à esquerda.
        const lit = -(dx + dy) / r > 0.7 ? 1 : 0;
        const dent = dents.some(({ at, wide }) => Math.abs(angle - at) < wide) ? 1 : 0;
        put(x, y, BRASS[Math.min(BRASS.length - 1, Math.max(0, ring + (ring < 3 ? lit : 0) - (ring > 0 ? dent : 0)))], 255);
      } else if (r > GLASS_RADIUS - 16) {
        // O vidro escurece para a borda, em degraus.
        const step = Math.ceil((r - GLASS_RADIUS + 16) / 4);
        put(x, y, DARK, step * 34);
      } else if (r > GLASS_RADIUS - 46 && dx < -18 && dy < -18 && Math.abs(dx - dy) < 40 && (x + y) % 2 === 0) put(x, y, SHINE, 16);
    }
  }
  const line = (x: number, y: number, degrees: number, from: number, to: number): { x: number; y: number }[] => {
    const points: { x: number; y: number }[] = [];
    let angle = (degrees * Math.PI) / 180;
    for (let d = from; d < to; d++) {
      if (d % 9 === 0) angle += rng.range(-0.2, 0.2);
      x += Math.cos(angle);
      y += Math.sin(angle);
      points.push({ x, y });
      const fade = 1 - (0.75 * d) / to;
      put(Math.round(x), Math.round(y) + 1, EDGE, 90 * fade);
      put(Math.round(x), Math.round(y), SHINE, 190 * fade);
    }
    return points;
  };
  for (const [degrees, length, branch] of CRACKS) {
    const path = line(SCOPE_MIDDLE, SCOPE_MIDDLE, degrees, 1, length);
    const fork = path[branch];
    if (branch) line(fork.x, fork.y, degrees + (branch % 2 ? 34 : -38), 1, length * 0.35);
  }
  // O ponto do impacto: um pixel limpo, com lascas em cruz em volta.
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(SCOPE_MIDDLE + dx, SCOPE_MIDDLE + dy, EDGE, 130);
  put(SCOPE_MIDDLE, SCOPE_MIDDLE, SHINE, 235);
  return data;
}
