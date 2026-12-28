import { lerp } from '../../core/math';
import { v3 } from '../../core/mesh-builder';
import { PAINTS, paint } from '../paints';
import type { PartContext } from './context';

/** Canhões com portinholas emolduradas. Estibordo = +X (à direita de quem olha para a proa, em -Z). */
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

    for (const side of [1, -1]) {
      const inner = style === 'deck' ? hullX - 1.2 * scale : hullX - 0.5;
      const muzzle = v3(side * (hullX + 0.45 * scale), y, z);
      solid.cylinder(v3(side * inner, y, z), muzzle, radius * 1.2, radius, 8, PAINTS.iron);
      if (style === 'deck') {
        const deckY = shape.mainDeckY(s);
        solid.box(v3(side * (hullX - 0.8 * scale), deckY + 0.18, z), v3(0.9 * scale, 0.36, 0.7 * scale), PAINTS.darkWood);
      }
      ctx.decal(style === 'deck' ? 'smallGunport' : 'largeGunport', v3(side * hullX, y, z), v3(side, 0, 0));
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
  const hub = y + 1.05;
  const rim = 0.5;

  solid.box(v3(0, y + 0.5, z), v3(0.25, 1.0, 0.3), PAINTS.darkWood);
  // Roda vazada: aro de 8 segmentos e quatro raios que passam do aro como manetes. O topo
  // fica abaixo dos olhos do capitão, que olha para a proa por cima dela.
  const zWheel = z - 0.1;
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2;
    const a1 = ((i + 1) / 8) * Math.PI * 2;
    solid.cylinder(
      v3(Math.cos(a0) * rim, hub + Math.sin(a0) * rim, zWheel),
      v3(Math.cos(a1) * rim, hub + Math.sin(a1) * rim, zWheel),
      0.035,
      0.035,
      4,
      PAINTS.mastWood,
    );
  }
  solid.cylinder(v3(0, hub, z - 0.18), v3(0, hub, z + 0.08), 0.09, 0.09, 8, PAINTS.iron, true);
  solid.box(v3(0, hub, zWheel), v3(1.4, 0.06, 0.06), PAINTS.mastWood);
  solid.box(v3(0, hub, zWheel), v3(0.06, 1.4, 0.06), PAINTS.mastWood);
  ctx.anchor('helm', v3(0, y, z + 0.6), v3(0, 0, -1));

  const bottom = -shape.keelDepth(0) * 0.95;
  const top = shape.mainDeckY(0) * 0.6;
  const depth = 0.5 + 0.3 * ctx.detailScale;
  solid.box(v3(0, (bottom + top) / 2, shape.z(0) + depth / 2 + 0.05), v3(0.22, top - bottom, depth), PAINTS.darkWood);
}

/** Escotilha no convés principal, num trecho livre de mastros: braçola de madeira e grade. */
export function buildHatch(ctx: PartContext): void {
  const { shape, config, solid } = ctx;
  const candidates = [0.45, 0.55, 0.36, 0.62, 0.3];
  const s = candidates.find((c) => config.masts.every((m) => Math.abs(m.s - c) > 0.07) && !shape.underCastle(c)) ?? 0.45;
  const size = shape.beam * 0.28;
  const y = shape.mainDeckY(s);
  const z = shape.z(s);
  solid.box(v3(0, y + 0.12, z), v3(size, 0.24, size), PAINTS.darkWood);
  const g = size * 0.42;
  solid.quad(v3(-g, y + 0.25, z + g), v3(g, y + 0.25, z + g), v3(g, y + 0.25, z - g), v3(-g, y + 0.25, z - g), PAINTS.grating);
  ctx.anchor('deck', v3(0, shape.mainDeckY(0.5), shape.z(0.5)));
}

/** Janelas e lanterna no espelho de popa. */
export function buildStern(ctx: PartContext): void {
  const { shape, config, solid } = ctx;
  const windows = config.sternWindows;
  if (windows && windows.count > 0) {
    const name = windows.size === 'gallery' ? 'galleryWindow' : 'smallWindow';
    // Logo abaixo do convés mais alto da popa, acima do porta-leme.
    const y = shape.deckY(0) - (windows.size === 'gallery' ? 1.2 : 0.4);
    const half = shape.halfWidthAt(0, y);
    for (let i = 0; i < windows.count; i++) {
      const x = windows.count === 1 ? 0 : lerp(-half * 0.6, half * 0.6, i / (windows.count - 1));
      ctx.decal(name, v3(x, y, shape.z(0)), v3(0, 0, 1));
    }
  }
  const lantern = paint('iron', config.colors.trim);
  const scale = ctx.detailScale;
  solid.box(v3(0, shape.gunwaleY(0) + 0.35 * scale, shape.z(0) - 0.1), v3(0.35 * scale, 0.7 * scale, 0.35 * scale), lantern);
}
