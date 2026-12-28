import { MathUtils, Vector3 } from 'three';
import { v3 } from '../../core/mesh-builder';
import { FLAG_COLOR, PAINTS, paint } from '../paints';
import type { GaffSailConfig, LateenSailConfig, MastConfig, SquareSailConfig } from '../types';
import type { PartContext } from './context';

/** Lados dos cilindros de mastros e vergas: poucos, com normais suaves para parecerem redondos. */
const SPAR_SEGMENTS = 8;
/** Onde (s) o pé do gurupés se apoia no convés. */
const BOWSPRIT_HEEL_S = 0.92;

interface MastFrame {
  mast: MastConfig;
  /** Altura do pé do mastro (convés principal). */
  base: number;
  z: number;
}

const mastFrame = (ctx: PartContext, mast: MastConfig): MastFrame => ({
  mast,
  base: ctx.shape.mainDeckY(mast.s),
  z: ctx.shape.z(mast.s),
});

/** Mastros, cestos, vergas, velas, gurupés, bujarrona, bandeira e cordame. */
export function buildRig(ctx: PartContext): void {
  const frames = ctx.config.masts.map((mast) => mastFrame(ctx, mast));
  frames.forEach((frame, index) => buildMast(ctx, frame, index));

  const bowspritTip = buildBowsprit(ctx);
  const fore = frames.reduce<MastFrame | undefined>((best, f) => (!best || f.mast.s > best.mast.s ? f : best), undefined);
  if (fore) {
    ctx.line(v3(0, fore.base + fore.mast.height * 0.97, fore.z), bowspritTip);
    if (ctx.config.jib) buildJib(ctx, fore, bowspritTip);
  }

  // Estais entre mastros: do tope de cada mastro ao mastro seguinte, para vante.
  const sorted = [...frames].sort((a, b) => a.mast.s - b.mast.s);
  for (let i = 0; i < sorted.length - 1; i++) {
    const aft = sorted[i];
    const next = sorted[i + 1];
    ctx.line(v3(0, aft.base + aft.mast.height * 0.95, aft.z), v3(0, next.base + next.mast.height * 0.55, next.z));
  }

  const tallest = frames.reduce<MastFrame | undefined>(
    (best, f) => (!best || f.base + f.mast.height > best.base + best.mast.height ? f : best),
    undefined,
  );
  if (tallest) buildFlag(ctx, tallest);
}

function buildMast(ctx: PartContext, frame: MastFrame, index: number): void {
  const { mast, base, z } = frame;
  const { shape } = ctx;
  // O mastro atravessa o porão até o piso; fora dele, entra 30 cm no convés.
  const { hold } = ctx.config.interior;
  const foot = mast.s >= hold.from && mast.s <= hold.to ? ctx.layout.holdFloorY(mast.s) : base - 0.3;
  const head = base + mast.height;
  ctx.solid.cylinder(v3(0, foot, z), v3(0, head, z), mast.radius, mast.radius * 0.55, SPAR_SEGMENTS, PAINTS.mastWood);

  const shroudTop = base + (mast.top ?? mast.height * 0.8);
  if (mast.top !== undefined) {
    const size = 1.2 + ctx.detailScale * 0.6;
    ctx.solid.box(v3(0, base + mast.top, z), v3(size, 0.25, size * 0.85), PAINTS.deck);
    // Enxárcias do mastaréu: da borda do cesto ao tope.
    for (const side of [1, -1]) ctx.line(v3(side * size * 0.45, base + mast.top, z), v3(side * 0.1, head - 0.4, z));
  }

  // Enxárcias: do mastro ao alcatrate, três por bordo, abrindo para ré.
  for (const side of [1, -1]) {
    for (let k = 0; k < 3; k++) {
      const s = MathUtils.clamp(mast.s - k * 0.025, 0, 1);
      const y = shape.gunwaleY(s);
      ctx.line(v3(side * mast.radius, shroudTop, z), v3(side * shape.halfWidthAt(s, y), y, shape.z(s)));
    }
  }

  for (const sail of mast.sails) {
    if (sail.type === 'square') buildSquareSail(ctx, frame, sail);
    else if (sail.type === 'gaff') buildGaffSail(ctx, frame, sail);
    else buildLateenSail(ctx, frame, sail);
  }

  ctx.anchor(`mast_top_${index}`, v3(0, head, z));
}

function sparRadius(ctx: PartContext): number {
  return 0.07 + 0.04 * ctx.detailScale;
}

function buildSquareSail(ctx: PartContext, { mast, base, z }: MastFrame, sail: SquareSailConfig): void {
  const y0 = base + sail.bottom;
  const y1 = base + sail.top;
  const half = sail.width / 2;
  const zYard = z - mast.radius - 0.15;
  ctx.solid.cylinder(v3(-half - 0.3, y1, zYard), v3(half + 0.3, y1, zYard), sparRadius(ctx), sparRadius(ctx), SPAR_SEGMENTS, PAINTS.mastWood);
  const zSail = zYard - 0.1;
  ctx.sails.surface(
    v3(-half * 1.1, y0, zSail),
    v3(half * 1.1, y0, zSail),
    v3(-half, y1 - 0.15, zSail),
    v3(half, y1 - 0.15, zSail),
    3,
    2,
    v3(0, 0, -sail.width * 0.12),
    PAINTS.canvas,
  );
  // Escotas: dos punhos da vela ao lais da verga de baixo (ou ao costado na vela mais baixa).
  ctx.line(v3(-half * 1.1, y0, zSail), v3(-half * 0.9, y0 - 0.6, zSail + 0.8));
  ctx.line(v3(half * 1.1, y0, zSail), v3(half * 0.9, y0 - 0.6, zSail + 0.8));
}

function buildGaffSail(ctx: PartContext, { mast, base, z }: MastFrame, sail: GaffSailConfig): void {
  const zLuff = z + mast.radius + 0.1;
  const tack = v3(0, base + sail.bottom, zLuff);
  const clew = v3(0, base + sail.bottom, z + sail.length);
  const throat = v3(0, base + sail.top, zLuff);
  const peak = v3(0, base + sail.top + sail.peakRise, z + sail.length * 0.85);
  const r = sparRadius(ctx);
  ctx.solid.cylinder(v3(0, tack.y, z), clew.clone().add(v3(0, 0, 0.3)), r, r * 0.8, SPAR_SEGMENTS, PAINTS.mastWood);
  ctx.solid.cylinder(v3(0, throat.y, z), peak.clone().lerp(throat, -0.05), r, r * 0.7, SPAR_SEGMENTS, PAINTS.mastWood);
  ctx.sails.surface(tack, clew, throat, peak, 3, 3, v3(sail.length * 0.06, 0, 0), PAINTS.canvas);
  // Escota da retranca: do punho ao coroamento, atrás do timoneiro, em duas pernas que passam
  // pelos lados da lanterna de popa.
  const { shape } = ctx;
  const railY = shape.gunwaleY(0);
  for (const c of [-0.5, 0.5]) {
    const y = railY + shape.archHeight * (1 - c * c);
    ctx.line(clew, v3(c * shape.transomHalfWidth(railY), y, shape.transomZ(c, y)));
  }
}

function buildLateenSail(ctx: PartContext, { base, z }: MastFrame, sail: LateenSailConfig): void {
  const fore = v3(0, base + sail.bottom, z - sail.length * 0.3);
  const aft = v3(0, base + sail.top, z + sail.length * 0.7);
  const clew = v3(0, base + sail.bottom, z + sail.length * 0.55);
  const r = sparRadius(ctx);
  ctx.solid.cylinder(fore.clone().lerp(aft, -0.04), aft.clone().lerp(fore, -0.04), r, r * 0.7, SPAR_SEGMENTS, PAINTS.mastWood);
  ctx.sails.surface(fore, clew, aft, aft, 3, 3, v3(sail.length * 0.05, 0, 0), PAINTS.canvas);
}

/**
 * Gurupés: sai pela roda de proa logo acima do convés principal, no ângulo da configuração, e
 * apoia o pé num cepo no convés. Retorna a ponta, onde o estai de proa e a bujarrona se prendem.
 */
function buildBowsprit(ctx: PartContext): Vector3 {
  const { shape } = ctx;
  const { length, angle } = ctx.config.bowsprit;
  const rad = MathUtils.degToRad(angle);
  const stemY = shape.mainDeckY(1) + 0.4;
  const stem = v3(0, stemY, shape.zAt(1, stemY));
  const axis = v3(0, Math.sin(rad), -Math.cos(rad));
  const tip = stem.clone().addScaledVector(axis, length);
  const root = stem.clone().addScaledVector(axis, (stem.z - shape.z(BOWSPRIT_HEEL_S)) / Math.cos(rad));
  const radius = 0.12 + 0.08 * ctx.detailScale;
  ctx.solid.cylinder(root, tip, radius, radius * 0.5, SPAR_SEGMENTS, PAINTS.mastWood);
  // Sob um castelo de proa, o pé do gurupés não aparece.
  if (!shape.underCastle(BOWSPRIT_HEEL_S)) {
    const deck = shape.mainDeckY(BOWSPRIT_HEEL_S);
    const top = root.y + radius * 1.4;
    ctx.solid.box(v3(0, (deck + top) / 2, root.z), v3(radius * 3.4, top - deck, radius * 1.8), PAINTS.darkWood);
  }
  return tip;
}

function buildJib(ctx: PartContext, fore: MastFrame, bowspritTip: Vector3): void {
  const head = v3(0, fore.base + ctx.config.jib!.head, fore.z - fore.mast.radius - 0.1);
  const tack = bowspritTip.clone().lerp(v3(0, ctx.shape.mainDeckY(1), ctx.shape.z(1)), 0.08);
  // Punho acima do convés mais alto da proa: no Galeão, o do castelo.
  const clew = v3(0, ctx.shape.deckY(0.95) + 1.6 * ctx.detailScale, tack.z + (fore.z - tack.z) * 0.55);
  ctx.sails.surface(tack, clew, head, head, 3, 3, v3(head.distanceTo(tack) * 0.05, 0, 0), PAINTS.canvas);
}

function buildFlag(ctx: PartContext, { mast, base, z }: MastFrame): void {
  const top = base + mast.height + 0.1;
  const size = ctx.detailScale;
  ctx.sails.tri(v3(0, top, z), v3(0, top - 1.2 * size, z), v3(0.05, top - 0.6 * size, z + 2.6 * size), paint('cloth', FLAG_COLOR));
}
