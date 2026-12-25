import { lerp } from '../../core/math';
import { Vector3 } from 'three';
import { v3 } from '../../core/mesh-builder';
import type { DecalName } from '../../textures/surfaces';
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

  buildRudder(ctx);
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

/**
 * Porta-leme preso ao codaste: acompanha a linha do codaste, do pé da quilha (mais à vante,
 * porque o painel fica em balanço) até o painel de popa.
 */
function buildRudder(ctx: PartContext): void {
  const { shape, solid } = ctx;
  const section = shape.section(0);
  const keel = section[0];
  const counter = section[shape.counterLevel];
  const depth = 0.5 + 0.3 * ctx.detailScale;
  const h = 0.11;
  const bottom = v3(0, keel.y + 0.1, keel.z + 0.02);
  const top = v3(0, counter.y, counter.z + 0.02);
  const p = (base: Vector3, x: number, dz: number) => v3(x, base.y, base.z + dz);
  // Dois lados, a borda de ré e o fundo; o topo fica sob o painel e a frente, no codaste.
  solid.quad(p(top, h, 0), p(top, h, depth), p(bottom, h, depth), p(bottom, h, 0), PAINTS.darkWood);
  solid.quad(p(top, -h, depth), p(top, -h, 0), p(bottom, -h, 0), p(bottom, -h, depth), PAINTS.darkWood);
  solid.quad(p(top, h, depth), p(top, -h, depth), p(bottom, -h, depth), p(bottom, h, depth), PAINTS.darkWood);
  solid.quad(p(bottom, -h, 0), p(bottom, h, 0), p(bottom, h, depth), p(bottom, -h, depth), PAINTS.darkWood);
}

/** Janelas, friso entalhado e lanterna no espelho de popa curvo, e varandas de alheta. */
export function buildStern(ctx: PartContext): void {
  const { shape, config, solid } = ctx;
  const windows = config.sternWindows;
  if (windows && windows.count > 0) {
    const name = windows.size === 'gallery' ? 'galleryWindow' : 'smallWindow';
    // Logo abaixo do convés mais alto da popa, acima do porta-leme.
    const y = shape.deckY(0) - (windows.size === 'gallery' ? 1.2 : 0.4);
    for (let i = 0; i < windows.count; i++) {
      const c = windows.count === 1 ? 0 : lerp(-0.6, 0.6, i / (windows.count - 1));
      transomDecal(ctx, name, c, y);
    }
  }

  // Friso entalhado logo abaixo do alcatrate de popa, repetido pela largura do espelho.
  const top = shape.section(0)[shape.levels.length - 1];
  const carvingY = top.y - 0.3;
  const half = shape.transomHalfWidth(carvingY);
  const spacing = 0.6;
  const count = Math.max(1, Math.floor((2 * half * 0.85) / spacing));
  for (let k = 0; k < count; k++) {
    const x = (k - (count - 1) / 2) * spacing;
    transomDecal(ctx, 'shortCarving', x / half, carvingY, config.colors.trim);
  }

  const lantern = paint('iron', config.colors.trim);
  const scale = ctx.detailScale;
  const lanternY = top.y + shape.archHeight + 0.35 * scale;
  solid.box(v3(0, lanternY, shape.transomZ(0, top.y) - 0.25), v3(0.35 * scale, 0.7 * scale, 0.35 * scale), lantern);

  if (config.quarterGalleries) buildQuarterGalleries(ctx);
}

/** Decalque no espelho curvo, na coluna `c` ∈ [-1, 1] e altura `y`, voltado para fora da faceta. */
function transomDecal(ctx: PartContext, name: DecalName, c: number, y: number, tint?: string): void {
  const { shape } = ctx;
  const x = c * shape.transomHalfWidth(y);
  ctx.decal(name, v3(x, y, shape.transomZ(c, y)), shape.transomNormal(c, y), tint);
}

/**
 * Varandas de alheta (Galeão): um volume simples por bordo na altura da sala do capitão,
 * saindo do costado logo à vante da alheta, com janelas em decalque. Sem a face encostada
 * no casco.
 */
function buildQuarterGalleries(ctx: PartContext): void {
  const { shape, solid, config } = ctx;
  const sAft = shape.quarterRadius / shape.length;
  const sFore = sAft + 2.4 / shape.length;
  const y0 = shape.mainDeckY(0) + 0.3;
  const y1 = y0 + 2.0;
  const zAft = shape.z(sAft);
  const zFore = shape.z(sFore);
  const inner = Math.min(shape.halfWidthAt(sAft, y1), shape.halfWidthAt(sFore, y1)) - 0.1;
  const outer = Math.max(shape.halfWidthAt(sAft, y0), shape.halfWidthAt(sFore, y0)) + 0.5;
  const wall = paint('hullPaint', config.colors.paint);
  const roof = PAINTS.darkWood;
  for (const side of [1, -1]) {
    const x0 = side * inner;
    const x1 = side * outer;
    const quad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, p: typeof wall) =>
      side > 0 ? solid.quad(a, b, c, d, p) : solid.quad(d, c, b, a, p);
    quad(v3(x1, y0, zAft), v3(x1, y0, zFore), v3(x1, y1, zFore), v3(x1, y1, zAft), wall);
    quad(v3(x0, y0, zAft), v3(x1, y0, zAft), v3(x1, y1, zAft), v3(x0, y1, zAft), wall);
    quad(v3(x1, y0, zFore), v3(x0, y0, zFore), v3(x0, y1, zFore), v3(x1, y1, zFore), wall);
    quad(v3(x0, y1, zAft), v3(x1, y1, zAft), v3(x1, y1 + 0.25, zFore), v3(x0, y1 + 0.25, zFore), roof);
    quad(v3(x0, y0, zFore), v3(x1, y0, zFore), v3(x1, y0, zAft), v3(x0, y0, zAft), roof);
    const windowY = (y0 + y1) / 2 + 0.1;
    for (const t of [0.3, 0.7]) ctx.decal('smallWindow', v3(x1, windowY, lerp(zAft, zFore, t)), v3(side, 0, 0));
    ctx.decal('shortCarving', v3(x1, y1 - 0.2, (zAft + zFore) / 2), v3(side, 0, 0), config.colors.trim);
  }
}
