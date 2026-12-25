import type { Vector3 } from 'three';
import { v3, type Paint } from '../../core/mesh-builder';
import { decalSize, DECALS } from '../../textures/surfaces';
import { PAINTS, paint } from '../paints';
import type { CastleConfig } from '../types';
import type { PartContext } from './context';
import { deckStrip } from './hull';

/** Conveses elevados (tolda e castelos) e suas anteparas com porta. */
export function buildCastles(ctx: PartContext): void {
  ctx.config.castles.forEach((castle, index) => {
    buildCastleDeck(ctx, castle);
    if (castle.from > 0) buildBulkhead(ctx, index, castle, castle.from, 1);
    if (castle.to < 1) buildBulkhead(ctx, index, castle, castle.to, -1);
  });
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
    deckStrip(ctx.solid, shape, s0, s1, shape.mainDeckY(s0) + castle.height, shape.mainDeckY(s1) + castle.height, PAINTS.deck);
  }
}

/**
 * Antepara na borda `s` do castelo, do nível de baixo até um parapeito acima do convés elevado.
 * `openDir` é o sentido em Z do lado aberto (onde ficam a porta e as escadas). O parapeito tem
 * vãos onde as escadas chegam ao convés de cima. Diante da sala do capitão de piso rebaixado,
 * a porta desce até o fundo do poço.
 */
function buildBulkhead(ctx: PartContext, index: number, castle: CastleConfig, s: number, openDir: 1 | -1): void {
  const { shape, config, layout } = ctx;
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
  const face = (points: Vector3[], p: Paint) => ctx.solid.polygon(openDir > 0 ? points : [...points].reverse(), p);

  face([v3(-w(y0), y0, z), v3(w(y0), y0, z), v3(w(y1), y1, z), v3(-w(y1), y1, z)], PAINTS.hullPlanks);

  const well = layout.well && Math.abs(layout.well.s - s) < 1e-9 && index === config.interior.cabin.castle ? layout.well : null;
  const bottom = well ? well.floorY : y0;
  if (well) {
    const half = well.flight.width / 2;
    face([v3(-half, bottom, z), v3(half, bottom, z), v3(half, y0, z), v3(-half, y0, z)], PAINTS.hullPlanks);
  }

  // Parapeito com vãos nas chegadas das escadas, e friso no topo de cada trecho.
  const gaps = layout.gaps.filter((g) => g.castle === index && Math.abs(g.s - s) < 1e-9).sort((a, b) => a.x0 - b.x0);
  const cuts = [-w(y1), ...gaps.flatMap((g) => [g.x0, g.x1]), w(y1)];
  const trim = paint('trim', config.colors.trim);
  for (let k = 0; k < cuts.length; k += 2) {
    const xa = cuts[k];
    const xb = cuts[k + 1];
    if (xb - xa < 0.05) continue;
    const ta = Math.max(xa, -w(y2));
    const tb = Math.min(xb, w(y2));
    face([v3(xa, y1, z), v3(xb, y1, z), v3(tb, y2, z), v3(ta, y2, z)], PAINTS.hullPlanks);
    ctx.solid.box(v3((ta + tb) / 2, y2, z), v3(tb - ta, 0.08, 0.2), trim);
  }

  // Porta alta onde cabe uma pessoa em pé; porta baixa na tolda. Janelas pequenas ao lado
  // da porta alta, se a antepara for larga e alta o bastante.
  const height = y1 - bottom;
  const normal = v3(0, 0, openDir);
  const door = height >= decalSize(DECALS.tallDoor).height + 0.1 ? 'tallDoor' : height >= decalSize(DECALS.shortDoor).height + 0.1 ? 'shortDoor' : null;
  if (!door) return;
  ctx.decal(door, v3(0, bottom + decalSize(DECALS[door]).height / 2, z), normal);
  const windowY = y0 + 1.3;
  if (door === 'tallDoor' && w(windowY) > 1.8 && windowY + 0.3 < y1) {
    for (const side of [1, -1]) {
      const x = side * 1.1;
      // Sem janela atrás de uma escada.
      if (layout.flights.some((f) => Math.abs(f.foot.x - x) < f.width && Math.abs(f.dir.x) < 0.5)) continue;
      ctx.decal('smallWindow', v3(x, windowY, z), normal);
    }
  }
}
