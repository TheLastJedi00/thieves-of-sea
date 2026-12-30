import { Vector3 } from 'three';
import type { Paint } from '../../core/mesh-builder';
import { LADDER_DEPTH, ladderHull, PLUMB_BELOW, RUNG_REACH, type ShipLadder } from '../ladder';
import { RAIL_WIDTH } from '../layout';
import { paint } from '../paints';
import type { PartContext } from './context';

/** Altura da travessa junto ao costado: em cunha, com o piso em cima. */
const RUNG_HEIGHT = 0.15;
/** Quanto a travessa entra no costado, para não sobrar fresta nem aparecer por dentro da amurada. */
const BITE = 0.004;
/** O mesmo, dos montantes: o costado desenhado é reto entre as fiadas, um pouco para dentro da curva. */
const STILE_BITE = 0.03;
/** Lado dos balaústres e dos montantes, e a altura dos balaústres acima da borda. */
const POST = 0.07;
export const BALUSTER_HEIGHT = 0.5;
/** Os montantes começam atrás da última travessa pregada ao costado e passam da mais funda. */
const STILE_TOP = PLUMB_BELOW + 0.15;
const STILE_BOTTOM = -LADDER_DEPTH - RUNG_HEIGHT;

/**
 * Escadas do costado: travessas em cunha pregadas ao casco e dois balaústres na borda. Abaixo de
 * `PLUMB_BELOW` o bojo recua, e as travessas passam a dois montantes a prumo.
 */
export function buildLadders(ctx: PartContext): void {
  const wood = paint('trim', ctx.config.colors.trim);
  for (const ladder of ctx.layout.ladders) buildLadder(ctx, ladder, wood);
}

function buildLadder({ solid, shape }: PartContext, { rungs, top, width }: ShipLadder, wood: Paint): void {
  const side = Math.sign(top.x);
  const [aft, fore] = [top.z + width / 2, top.z - width / 2];
  /** Face vista de fora em sentido anti-horário a estibordo: a bombordo, a ordem inverte. */
  const face = (...corners: [x: number, y: number, z: number][]) => {
    const points = corners.map(([x, y, z]) => new Vector3(side * x, y, z));
    if (side < 0) points.reverse();
    if (points.length === 3) solid.tri(points[0], points[1], points[2], wood);
    else solid.quad(points[0], points[1], points[2], points[3], wood);
  };
  /** Peça quadrada de pé, sem a face que não se vê: a de baixo nos balaústres, a de cima nos montantes. */
  const post = (x: number, z: number, y0: number, y1: number, cap: 'top' | 'bottom') => {
    const [i, o, a, f] = [x - POST / 2, x + POST / 2, z + POST / 2, z - POST / 2];
    face([o, y0, a], [o, y0, f], [o, y1, f], [o, y1, a]);
    face([i, y0, f], [i, y0, a], [i, y1, a], [i, y1, f]);
    face([i, y0, a], [o, y0, a], [o, y1, a], [i, y1, a]);
    face([o, y0, f], [i, y0, f], [i, y1, f], [o, y1, f]);
    if (cap === 'top') face([i, y1, a], [o, y1, a], [o, y1, f], [i, y1, f]);
    else face([i, y0, f], [o, y0, f], [o, y0, a], [i, y0, a]);
  };

  for (const { y } of rungs) {
    const hung = y < PLUMB_BELOW - 1e-6;
    const hull = (z: number, h: number) => ladderHull(shape, shape.sAtZ(z, h), hung ? y : h) - BITE;
    const [ta, tf] = [hull(aft, y), hull(fore, y)];
    const low = y - RUNG_HEIGHT;
    const [ba, bf] = [hull(aft, low), hull(fore, low)];
    const [oa, of] = [ta + BITE + RUNG_REACH, tf + BITE + RUNG_REACH];
    face([oa, y, aft], [of, y, fore], [tf, y, fore], [ta, y, aft]);
    face([ba, low, aft], [bf, low, fore], [of, y, fore], [oa, y, aft]);
    // Entre os montantes, as pontas não aparecem, mas as costas sim.
    if (hung) face([bf, low, fore], [ba, low, aft], [ta, y, aft], [tf, y, fore]);
    else {
      face([ta, y, aft], [ba, low, aft], [oa, y, aft]);
      face([bf, low, fore], [tf, y, fore], [of, y, fore]);
    }
  }
  const stile = Math.abs(rungs[0].x) - RUNG_REACH + POST / 2 - STILE_BITE;
  const baluster = shape.halfWidthAt(shape.sAtZ(top.z, top.y), top.y) - RAIL_WIDTH / 2;
  for (const z of [aft + POST / 2, fore - POST / 2]) {
    post(stile, z, STILE_BOTTOM, STILE_TOP, 'bottom');
    post(baluster, z, top.y, top.y + BALUSTER_HEIGHT, 'top');
  }
}
