import { v3 } from '../../core/mesh-builder';
import { decalSize, DECALS } from '../../textures/surfaces';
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

  // Porta alta onde cabe uma pessoa em pé; porta baixa na tolda. Janelas pequenas ao lado
  // da porta alta, se a antepara for larga o bastante.
  const height = y1 - y0;
  const normal = v3(0, 0, openDir);
  const door = height >= decalSize(DECALS.tallDoor).height + 0.1 ? 'tallDoor' : height >= decalSize(DECALS.shortDoor).height + 0.1 ? 'shortDoor' : null;
  if (!door) return;
  ctx.decal(door, v3(0, y0 + decalSize(DECALS[door]).height / 2, z), normal);
  const windowY = y0 + 1.3;
  if (door === 'tallDoor' && w(windowY) > 1.8) {
    for (const side of [1, -1]) ctx.decal('smallWindow', v3(side * 1.1, windowY, z), normal);
  }
}
