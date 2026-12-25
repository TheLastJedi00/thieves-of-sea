import { v3 } from '../../core/mesh-builder';
import { PALETTE, paint } from '../palette';
import type { CastleConfig } from '../types';
import type { PartContext } from './context';
import { deckStrip } from './hull';

/** Conveses elevados (tolda e castelos) e suas anteparas com porta. */
export function buildCastles(ctx: PartContext): void {
  for (const castle of ctx.config.castles) {
    buildCastleDeck(ctx, castle);
    if (castle.from > 0) buildBulkhead(ctx, castle, castle.from, 1);
    if (castle.to < 1) buildBulkhead(ctx, castle, castle.to, -1);
  }
}

function buildCastleDeck(ctx: PartContext, castle: CastleConfig): void {
  const { shape } = ctx;
  const stations = shape.stations().filter((s) => s >= castle.from && s <= castle.to);
  const coveredByHigher = (s: number) =>
    ctx.config.castles.some((c) => c !== castle && c.height > castle.height && s >= c.from && s <= c.to);
  for (let i = 0; i < stations.length - 1; i++) {
    const s0 = stations[i];
    const s1 = stations[i + 1];
    if (coveredByHigher(s0) && coveredByHigher(s1)) continue;
    deckStrip(ctx.solid, shape, s0, s1, shape.mainDeckY(s0) + castle.height, shape.mainDeckY(s1) + castle.height, PALETTE.deck);
  }
}

/**
 * Antepara na borda `s` do castelo, do nível de baixo até um parapeito acima do convés elevado.
 * `openDir` é o sentido em Z do lado aberto (onde fica a porta).
 */
function buildBulkhead(ctx: PartContext, castle: CastleConfig, s: number, openDir: 1 | -1): void {
  const { shape, config } = ctx;
  const lower = Math.max(
    0,
    ...config.castles.filter((c) => c !== castle && c.height < castle.height && s >= c.from && s <= c.to).map((c) => c.height),
  );
  const main = shape.mainDeckY(s);
  const y0 = main + lower;
  const y1 = main + castle.height;
  const y2 = y1 + config.hull.bulwark * 0.55;
  const z = shape.z(s);
  const w = (y: number) => Math.max(shape.halfWidthAt(s, y) - 0.02, 0);

  ctx.solid.polygon(
    [v3(-w(y0), y0, z), v3(w(y0), y0, z), v3(w(y1), y1, z), v3(w(y2), y2, z), v3(-w(y2), y2, z), v3(-w(y1), y1, z)],
    PALETTE.hullWood,
  );
  // Friso no topo do parapeito, na cor de friso do navio.
  ctx.solid.box(v3(0, y2, z), v3(w(y2) * 2, 0.08, 0.2), paint('trim', config.colors.trim));

  const height = y1 - y0;
  if (height >= 1.4) {
    const doorH = Math.min(1.8, height - 0.2);
    const dz = z + openDir * 0.03;
    ctx.solid.quad(v3(-0.45, y0, dz), v3(0.45, y0, dz), v3(0.45, y0 + doorH, dz), v3(-0.45, y0 + doorH, dz), PALETTE.opening);
  }
}
