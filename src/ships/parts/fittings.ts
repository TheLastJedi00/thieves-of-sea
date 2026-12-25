import { Color } from 'three';
import { lerp } from '../../core/math';
import { v3 } from '../../core/mesh-builder';
import { PALETTE } from '../palette';
import type { PartContext } from './context';

/** Canhões com portinholas. Estibordo = +X (à direita de quem olha para a proa, em -Z). */
export function buildCannons(ctx: PartContext): void {
  const { shape, config, solid } = ctx;
  const { perSide, from, to, style } = config.cannons;
  const scale = 0.75 + 0.25 * ctx.detailScale;
  const radius = 0.15 * scale;

  for (let i = 0; i < perSide; i++) {
    const s = perSide === 1 ? (from + to) / 2 : lerp(from, to, i / (perSide - 1));
    const z = shape.z(s);
    const y = style === 'deck' ? shape.mainDeckY(s) + 0.45 : shape.mainDeckY(s) - 1.0;
    const hullX = shape.halfWidthAt(s, y);
    const port = style === 'deck' ? { w: 0.5, h: 0.45 } : { w: 0.7, h: 0.6 };

    for (const side of [1, -1]) {
      const inner = style === 'deck' ? hullX - 1.2 * scale : hullX - 0.5;
      const muzzle = v3(side * (hullX + 0.45 * scale), y, z);
      solid.cylinder(v3(side * inner, y, z), muzzle, radius * 1.2, radius, 6, PALETTE.iron);
      if (style === 'deck') {
        const deckY = shape.mainDeckY(s);
        solid.box(v3(side * (hullX - 0.8 * scale), deckY + 0.18, z), v3(0.9 * scale, 0.36, 0.7 * scale), PALETTE.hullDark);
      }
      const px = side * (hullX + 0.03);
      solid.quad(
        v3(px, y - port.h / 2, z + port.w / 2),
        v3(px, y - port.h / 2, z - port.w / 2),
        v3(px, y + port.h / 2, z - port.w / 2),
        v3(px, y + port.h / 2, z + port.w / 2),
        PALETTE.opening,
      );
      ctx.anchor(`cannon_${side > 0 ? 'starboard' : 'port'}_${i}`, muzzle, v3(side, 0, 0));
    }
  }
}

/** Timão no convés (ou castelo) e porta-leme na popa. */
export function buildHelmAndRudder(ctx: PartContext): void {
  const { shape, config, solid } = ctx;
  const s = config.helm.s;
  const y = shape.deckY(s);
  const z = shape.z(s);
  const hub = y + 1.15;

  solid.box(v3(0, y + 0.55, z), v3(0.25, 1.1, 0.3), PALETTE.hullDark);
  solid.cylinder(v3(0, hub, z - 0.06), v3(0, hub, z + 0.06), 0.55, 0.55, 8, PALETTE.hullLight, true);
  solid.box(v3(0, hub, z - 0.1), v3(1.5, 0.07, 0.07), PALETTE.mast);
  solid.box(v3(0, hub, z - 0.1), v3(0.07, 1.5, 0.07), PALETTE.mast);
  ctx.anchor('helm', v3(0, y, z + 0.6), v3(0, 0, -1));

  const bottom = -shape.keelDepth(0) * 0.95;
  const top = shape.mainDeckY(0) * 0.6;
  const depth = 0.5 + 0.3 * ctx.detailScale;
  solid.box(v3(0, (bottom + top) / 2, shape.z(0) + depth / 2 + 0.05), v3(0.22, top - bottom, depth), PALETTE.hullDark);
}

/** Escotilha no convés principal, num trecho livre de mastros. */
export function buildHatch(ctx: PartContext): void {
  const { shape, config, solid } = ctx;
  const candidates = [0.45, 0.55, 0.36, 0.62, 0.3];
  const s = candidates.find((c) => config.masts.every((m) => Math.abs(m.s - c) > 0.07) && !shape.underCastle(c)) ?? 0.45;
  const size = shape.beam * 0.28;
  const y = shape.mainDeckY(s);
  solid.box(v3(0, y + 0.12, shape.z(s)), v3(size, 0.24, size), PALETTE.deckDark);
  solid.quad(
    v3(-size * 0.35, y + 0.25, shape.z(s) + size * 0.35),
    v3(size * 0.35, y + 0.25, shape.z(s) + size * 0.35),
    v3(size * 0.35, y + 0.25, shape.z(s) - size * 0.35),
    v3(-size * 0.35, y + 0.25, shape.z(s) - size * 0.35),
    PALETTE.opening,
  );
  ctx.anchor('deck', v3(0, shape.mainDeckY(0.5), shape.z(0.5)));
}

/** Janelas e lanterna no espelho de popa. */
export function buildStern(ctx: PartContext): void {
  const { shape, config, solid } = ctx;
  const z = shape.z(0) + 0.03;
  const count = config.sternWindows ?? 0;
  const y = shape.deckY(0) - 1.3;
  const half = shape.halfWidthAt(0, y);
  for (let i = 0; i < count; i++) {
    const x = count === 1 ? 0 : lerp(-half * 0.6, half * 0.6, i / (count - 1));
    solid.quad(v3(x - 0.35, y - 0.45, z), v3(x + 0.35, y - 0.45, z), v3(x + 0.35, y + 0.45, z), v3(x - 0.35, y + 0.45, z), PALETTE.opening);
  }
  const lantern = new Color(config.colors.trim);
  const scale = ctx.detailScale;
  solid.box(v3(0, shape.gunwaleY(0) + 0.35 * scale, shape.z(0) - 0.1), v3(0.35 * scale, 0.7 * scale, 0.35 * scale), lantern);
}
