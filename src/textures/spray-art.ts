import { PALETTE } from './palette';
import { PixelArt, Rng, organicField, shiftRGB } from './pixel-art';

/** Lado de cada sprite, em pixels: 1 m a 64 px/m, como o resto do jogo. */
export const SPRAY_SPRITE = 64;
/** Sprites por lado do atlas. */
export const SPRAY_GRID = 2;
const ATLAS = SPRAY_SPRITE * SPRAY_GRID;

interface SpraySprite {
  /** Mancha rasgada: raio (px) e quanto o ruído a esburaca. */
  patch?: { radius: number; tear: number };
  /** Pingos soltos: quantidade e raio (px). */
  drops: { count: number; radius: [number, number] };
}

/** Lençol de água, lençol rasgado, respingos grossos e respingos finos. */
const SPRITES: readonly SpraySprite[] = [
  { patch: { radius: 24, tear: 1.3 }, drops: { count: 26, radius: [1, 2.2] } },
  { patch: { radius: 22, tear: 1.9 }, drops: { count: 40, radius: [0.9, 2.2] } },
  { drops: { count: 44, radius: [1, 2.8] } },
  { drops: { count: 46, radius: [0.7, 1.6] } },
];

/**
 * Atlas RGBA da água que espirra. O alfa não é transparência: é a resistência de cada pixel. O
 * shader descarta os que ficam abaixo de um limiar que sobe com a idade, e o jato se desfaz
 * pixel a pixel, das bordas para o miolo.
 */
export function generateSprayAtlas(): { size: number; data: Uint8Array } {
  const art = new PixelArt(ATLAS);
  const { spray } = PALETTE;
  const S = SPRAY_SPRITE;
  art.fill({ color: spray.base, height: 0 });
  SPRITES.forEach(({ patch, drops }, sprite) => {
    const rng = new Rng(500 + sprite);
    const x0 = (sprite % SPRAY_GRID) * S;
    const y0 = Math.floor(sprite / SPRAY_GRID) * S;
    const folds = organicField(rng, ATLAS, 11, 11);
    const tears = organicField(rng, ATLAS, 3, 5);
    // Pingos mais juntos do centro, para o sprite não parecer um quadrado.
    const dots = Array.from({ length: drops.count }, () => {
      const r = rng.range(...drops.radius);
      const angle = rng.range(0, Math.PI * 2);
      const distance = (S / 2 - r - 2) * Math.pow(rng.next(), 0.6);
      return { x: S / 2 + Math.cos(angle) * distance, y: S / 2 + Math.sin(angle) * distance, r };
    });
    for (let y = 1; y < S - 1; y++) {
      for (let x = 1; x < S - 1; x++) {
        const noise = 0.4 * folds(x0 + x, y0 + y) + 0.6 * tears(x0 + x, y0 + y);
        let strength = 0;
        if (patch) {
          const reach = Math.hypot(x - S / 2, y - S / 2) / patch.radius;
          strength = Math.min(1 - reach * reach, 0.8) + noise * patch.tear;
          if (reach > 1.2) strength = 0;
        }
        for (const d of dots) strength = Math.max(strength, (1 - Math.hypot(x - d.x, y - d.y) / d.r) * 1.1);
        if (strength <= 0) continue;
        // Dobras viradas para cima pegam a luz; as de baixo ficam azuladas. Em degraus.
        const slope = folds(x0 + x, y0 + y) - folds(x0 + x + 2, y0 + y + 4);
        const light = strength * 0.5 + slope * 0.9 + (y / S) * 0.35;
        const step = light > 0.75 ? 1 : light > 0.4 ? 0.4 : light > 0.1 ? -0.25 : -0.8;
        art.pixel(x0 + x, y0 + y, { color: shiftRGB(spray.base, step, spray), height: Math.min(0.15 + strength * 0.85, 1) });
      }
    }
  });
  const data = new Uint8Array(art.color);
  art.height.forEach((h, i) => (data[i * 4 + 3] = Math.round(h * 255)));
  return { size: ATLAS, data };
}
