import { PALETTE } from './palette';
import { PixelArt, Rng, organicField, shiftRGB } from './pixel-art';

/** Lado de cada sprite, em pixels: 1 m a 64 px/m, como o resto do jogo. */
export const SPRAY_SPRITE = 64;
/** Sprites por lado do atlas. */
export const SPRAY_GRID = 2;
const ATLAS = SPRAY_SPRITE * SPRAY_GRID;

/** Manchas de cada sprite: rajada cheia, rajada rasgada, gotas grandes e gotas pequenas. */
const SPRITES: readonly { blobs: number; radius: [number, number]; spread: number }[] = [
  { blobs: 9, radius: [9, 15], spread: 14 },
  { blobs: 12, radius: [5, 10], spread: 19 },
  { blobs: 9, radius: [2.5, 5], spread: 23 },
  { blobs: 12, radius: [1.2, 2.6], spread: 26 },
];

/**
 * Atlas RGBA da água que espirra. O alfa não é transparência: é a resistência de cada pixel. O
 * shader descarta os que ficam abaixo de um limiar que sobe com a idade, e a rajada se desfaz
 * pixel a pixel, das bordas para o miolo.
 */
export function generateSprayAtlas(): { size: number; data: Uint8Array } {
  const art = new PixelArt(ATLAS);
  const { spray } = PALETTE;
  art.fill({ color: spray.base, height: 0 });
  SPRITES.forEach(({ blobs, radius, spread }, sprite) => {
    const rng = new Rng(500 + sprite);
    const ragged = organicField(rng, ATLAS, 5, 5);
    const x0 = (sprite % SPRAY_GRID) * SPRAY_SPRITE;
    const y0 = Math.floor(sprite / SPRAY_GRID) * SPRAY_SPRITE;
    const list = Array.from({ length: blobs }, () => {
      const angle = rng.range(0, Math.PI * 2);
      const distance = spread * Math.sqrt(rng.next());
      return { x: SPRAY_SPRITE / 2 + Math.cos(angle) * distance, y: SPRAY_SPRITE / 2 + Math.sin(angle) * distance, r: rng.range(...radius) };
    });
    for (let y = 1; y < SPRAY_SPRITE - 1; y++) {
      for (let x = 1; x < SPRAY_SPRITE - 1; x++) {
        let solid = 0;
        let light = 0;
        for (const b of list) {
          const inside = 1 - Math.hypot(x - b.x, y - b.y) / b.r;
          if (inside <= solid) continue;
          solid = inside;
          light = (y - b.y - (x - b.x) * 0.5) / b.r;
        }
        const strength = solid + ragged(x0 + x, y0 + y) * 0.22;
        if (solid <= 0 || strength <= 0) continue;
        // Luz em cima e à esquerda, em degraus, como nas outras superfícies.
        const step = light > 0.25 ? 1 : light > -0.25 ? 0.35 : light > -0.6 ? -0.3 : -0.8;
        art.pixel(x0 + x, y0 + y, { color: shiftRGB(spray.base, step, spray), height: Math.min(0.15 + strength, 1) });
      }
    }
  });
  const data = new Uint8Array(art.color);
  art.height.forEach((h, i) => (data[i * 4 + 3] = Math.round(h * 255)));
  return { size: ATLAS, data };
}
