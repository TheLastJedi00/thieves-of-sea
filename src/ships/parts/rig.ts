import { MathUtils, Vector3 } from 'three';
import { v3, type CylinderOptions, type MeshBuilder } from '../../core/mesh-builder';
import type { HullShape } from '../hull-shape';
import { BOWSPRIT_HEEL_S, type ShipLayout } from '../layout';
import { PAINTS, paint, SAILCLOTH } from '../paints';
import type { ShipLevel } from '../ship-level';
import type { GaffSailConfig, LateenSailConfig, MastConfig, SailConfig, ShipConfig, SquareSailConfig } from '../types';
import { stumpTop } from '../mast-fall';
import { leadBraces } from './tackle';
import { buildCrack, buildSpikes, buildSplint } from './breakage';
import { crackPart, JIB_PART, mastPart, splintPart, yardsPart, type PartContext } from './context';

/** Lados dos cilindros de mastros, gurupés e vergas principais, com normais suaves. */
const MAIN_SPAR_SEGMENTS = 12;
/** Lados das vergas menores (joanetes e gáveas). */
const SPAR_SEGMENTS = 8;
/** Topes a que ninguém chega: meia tampa. */
const ALOFT = { capStep: 2 } as const;
/** Afinamento do mastro até o tope. */
const MAST_TAPER = 0.55;
/** Velas redondas a partir desta largura usam a grade mais fina. */
const LARGE_SAIL = 8;
/** Cesto da gávea: lados, espessura do piso e altura do parapeito. */
const TOP_SIDES = 8;
const TOP_FLOOR = 0.12;
const TOP_RAIL = 0.85;
/** Folga entre o cesto e a vela que passa à frente dele. */
const TOP_SAIL_GAP = 0.4;
/** Entre os pés das enxárcias de um bordo, em metros. */
const SHROUD_STEP = 0.45;
/** Quanto (em s) as escotas das velas baixas descem para ré até o alcatrate. */
const SHEET_RUN = 0.1;

/** Altura do estai de proa no mastro, em fração dele. */
const FORESTAY = 0.97;

interface MastFrame {
  index: number;
  /** Peças móveis: as velas do mastro, e a parte dele que cai. */
  part: string;
  shaft: string;
  mast: MastConfig;
  /** Altura do convés principal no mastro, de onde se medem as alturas dele. */
  base: number;
  z: number;
}

/** Raio do mastro na altura `height` acima do convés principal. */
const mastRadius = (mast: MastConfig, height: number) =>
  mast.radius * MathUtils.lerp(1, MAST_TAPER, MathUtils.clamp(height / mast.height, 0, 1));

/** Z das vergas redondas e das velas presas a elas, à vante do mastro. */
const yardZ = (mast: MastConfig, z: number) => z - mast.radius - 0.15;
const squareSailZ = (mast: MastConfig, z: number) => yardZ(mast, z) - 0.1;

/**
 * Cesto da gávea em volta do mastro: fica mais para ré, para a vela de cima passar à frente dele
 * sem atravessar o parapeito. `radius` é o do círculo que passa pelos cantos do piso.
 */
export function mastTop(mast: MastConfig, detailScale: number): { height: number; radius: number; offset: number; rail: number } | null {
  if (mast.top === undefined) return null;
  const radius = 0.45 + 0.4 * detailScale;
  const front = squareSailZ(mast, 0) + TOP_SAIL_GAP;
  return { height: mast.top, radius, offset: front + radius * Math.cos(Math.PI / TOP_SIDES), rail: TOP_FLOOR + TOP_RAIL };
}

const mastFrame = (ctx: PartContext, mast: MastConfig, index: number): MastFrame => ({
  part: yardsPart(index),
  shaft: mastPart(index),
  index,
  mast,
  base: ctx.shape.mainDeckY(mast.s),
  z: ctx.shape.z(mast.s),
});

/** Mastros, cestos, vergas, velas, gurupés, bujarrona e cordame. */
export function buildRig(ctx: PartContext): void {
  const frames = ctx.config.masts.map((mast, i) => mastFrame(ctx, mast, i));
  frames.forEach((frame, index) => buildMast(ctx, frame, index));

  const bowspritTip = buildBowsprit(ctx);
  const fore = frames.reduce<MastFrame | undefined>((best, f) => (!best || f.mast.s > best.mast.s ? f : best), undefined);
  if (fore) {
    ctx.line(stayPoint(fore, FORESTAY, -1), bowspritTip);
    if (ctx.config.jib) buildJib(ctx, fore, bowspritTip);
  }

  // Estais entre mastros: do tope de cada mastro ao mastro seguinte, para vante.
  const sorted = [...frames].sort((a, b) => a.mast.s - b.mast.s);
  for (let i = 0; i < sorted.length - 1; i++) {
    const aft = sorted[i];
    const next = sorted[i + 1];
    ctx.line(stayPoint(aft, 0.95, -1), stayPoint(next, 0.55, 1));
  }
}

/** Ponto de amarração de um estai na face de vante (`dirZ` = -1) ou de ré (1) do mastro, a uma fração da altura. */
function stayPoint({ mast, base, z, shaft }: MastFrame, fraction: number, dirZ: 1 | -1): { at: Vector3; part: string } {
  const height = mast.height * fraction;
  return { at: v3(0, base + height, z + dirZ * mastRadius(mast, height)), part: shaft };
}

/** Enxárcias de um bordo, da de vante à de ré, cada uma do mastro ao alcatrate. */
export function shroudLines(mast: MastConfig, shape: HullShape, layout: ShipLayout, detailScale: number, side: number): [Vector3, Vector3][] {
  // Amarradas logo abaixo do cesto, na superfície do mastro.
  const height = mast.top !== undefined ? mast.top - 0.1 : mast.height * 0.8;
  const z = shape.z(mast.s);
  let foot = z + mast.shrouds;
  return [0, 1, 2].map((k) => {
    foot = layout.railSpot(side, foot + (k > 0 ? SHROUD_STEP * detailScale : 0));
    const s = shape.sAtZ(foot);
    const y = shape.gunwaleY(s);
    return [v3(side * mastRadius(mast, height), shape.mainDeckY(mast.s) + height, z), v3(side * shape.halfWidthAt(s, y), y, shape.z(s))];
  });
}

function buildMast(ctx: PartContext, frame: MastFrame, index: number): void {
  const { mast, base, z } = frame;
  const { shape } = ctx;
  // O mastro atravessa o porão até o piso; fora dele, entra 30 cm no convés.
  const { hold } = ctx.config.interior;
  const foot = mast.s >= hold.from && mast.s <= hold.to ? ctx.layout.holdFloorY(mast.s) : base - 0.3;
  const head = base + mast.height;
  // Dividido nos conveses: cada trecho recebe a luz do cômodo em que está.
  const decks = [base, ...ctx.config.castles.filter((c) => mast.s > c.from && mast.s < c.to).map((c) => base + c.height)].filter((y) => y > foot + 0.5);
  // E no topo do toco, onde ele se parte. No vulto, o toco não se vê: o mastro cai inteiro.
  const split = stumpTop(shape, mast);
  const levels = ctx.level === 'full' ? [foot, ...decks.sort((a, b) => a - b), split, head] : ctx.level === 'mid' ? [base - 0.3, split, head] : [base - 0.3, head];
  const radiusAt = (y: number) => mast.radius * MathUtils.lerp(1, MAST_TAPER, (y - foot) / (head - foot));
  const shaft = (b: MeshBuilder, from: number, to: number, caps: 'to' | boolean, options?: CylinderOptions) =>
    b.cylinder(v3(0, from, z), v3(0, to, z), radiusAt(from), radiusAt(to), MAIN_SPAR_SEGMENTS, PAINTS.mastWood, caps, options);
  const last = levels.length - 2;
  // O toco e a parte que cai levam a mesma textura, sem emenda.
  const stump = levels[Math.max(last - 1, 0)];
  const wood = { around: Math.PI * (radiusAt(stump) + radiusAt(head)) };
  for (let k = 0; k < last; k++) shaft(ctx.solid, levels[k], levels[k + 1], k === last - 1 && 'to', k === last - 1 ? { ...ALOFT, ...wood } : {});
  if (ctx.level === 'full') {
    buildSpikes(ctx, v3(0, split, z), radiusAt(split));
    buildCrack(ctx, crackPart(index), index, mast, radiusAt);
  }
  ctx.part(frame.shaft, (b) => shaft(b, levels[last], head, ctx.level === 'full' || 'to', { ...ALOFT, ...wood, along: levels[last] - stump }));

  buildTop(ctx, frame);

  // Enxárcias: do mastro ao alcatrate, três por bordo, abrindo para ré.
  for (const side of [1, -1]) for (const [top, foot] of shroudLines(mast, shape, ctx.layout, ctx.detailScale, side)) ctx.line({ at: top, part: frame.shaft }, foot);

  let below: SquareSailConfig | null = null;
  for (const sail of mast.sails) {
    if (sail.type === 'square') {
      buildSquareSail(ctx, frame, sail, below);
      below = sail;
    }
    else if (sail.type === 'gaff') buildGaffSail(ctx, frame, sail);
    else buildLateenSail(ctx, frame, sail);
  }

  ctx.anchor(`mast_top_${index}`, v3(0, head, z));
}

/**
 * Cesto da gávea: piso de tábuas com parapeito vazado (balaústres, corrimão e uma régua a meia
 * altura), as arreigadas que o prendem ao mastro por baixo e as enxárcias do mastaréu.
 */
function buildTop(ctx: PartContext, { mast, base, z, shaft }: MastFrame): void {
  const top = mastTop(mast, ctx.detailScale);
  if (!top) return;
  const trim = paint('trim', ctx.config.colors.trim, 'trim');
  const y0 = base + top.height;
  const y1 = y0 + TOP_FLOOR;
  if (ctx.level !== 'full') return ctx.part(shaft, (b) => buildFarTop(b, ctx.level, v3(0, y0, z + top.offset), top.radius));
  const center = v3(0, y1, z + top.offset);
  const corner = (k: number, radius: number, y: number) => {
    const angle = ((k + 0.5) / TOP_SIDES) * Math.PI * 2;
    return v3(Math.sin(angle) * radius, y, center.z + Math.cos(angle) * radius);
  };
  const corners = Array.from({ length: TOP_SIDES }, (_, k) => k);
  ctx.part(shaft, (solid) => {
    solid.polygon(corners.map((k) => corner(k, top.radius, y1)), PAINTS.deck);
    solid.polygon(corners.map((k) => corner(k, top.radius, y0)).reverse(), PAINTS.darkWood);
    const railRadius = top.radius - 0.05;
    for (const k of corners) {
      solid.quad(corner(k, top.radius, y0), corner(k + 1, top.radius, y0), corner(k + 1, top.radius, y1), corner(k, top.radius, y1), PAINTS.darkWood);
      solid.cylinder(corner(k, railRadius, y1), corner(k, railRadius, y1 + TOP_RAIL), 0.035, 0.035, 4, PAINTS.mastWood);
      // Régua a meia altura: uma tira só, vista dos dois lados.
      const [a, b] = [y1 + 0.38, y1 + 0.48];
      solid.quad(corner(k, railRadius, a), corner(k + 1, railRadius, a), corner(k + 1, railRadius, b), corner(k, railRadius, b), PAINTS.darkWood);
    }
    solid.ring(center.clone().setY(y1 + TOP_RAIL), railRadius, 0.1, 0.07, TOP_SIDES, trim);
  });
  const rim = top.radius * Math.cos(Math.PI / TOP_SIDES);
  const under = Math.max(top.height - 0.9, 0);
  const headHeight = mast.height - 0.4;
  for (const side of [1, -1]) {
    for (const dz of [0.25, 0.65]) {
      // Na borda do octógono, que se fecha depois do meio da face.
      const across = Math.min(rim, rim * Math.SQRT2 - Math.abs(dz) * top.radius);
      const edge = v3(side * across, y0, center.z + dz * top.radius);
      // As duas pontas caem com o mastro.
      const tie = (from: Vector3, to: Vector3) => ctx.line({ at: from, part: shaft }, { at: to, part: shaft });
      tie(v3(side * mastRadius(mast, under), base + under, z), edge);
      tie(edge.clone().setY(y1), v3(side * mastRadius(mast, headHeight), base + headHeight, z));
    }
  }
}

/** O cesto visto de longe: o piso e, no nível médio, o corrimão. */
function buildFarTop(solid: MeshBuilder, level: ShipLevel, { x, y, z }: Vector3, radius: number): void {
  const sides = level === 'mid' ? 6 : 4;
  solid.cylinder(v3(x, y, z), v3(x, y + TOP_FLOOR, z), radius, radius, sides, PAINTS.darkWood, level === 'mid' && 'to');
  if (level === 'mid') solid.cylinder(v3(x, y + TOP_RAIL, z), v3(x, y + TOP_RAIL + 0.12, z), radius, radius, sides, PAINTS.darkWood);
}

const areaOf = (sail: SailConfig): number => (sail.type === 'square' ? sail.width * (sail.top - sail.bottom) : sail.length * (sail.type === 'gaff' ? sail.top - sail.bottom + sail.peakRise / 2 : (sail.top - sail.bottom) / 2));
/**
 * As velas do emblema. É a maior, se ela corre ao longo do navio. Se é redonda, são as gáveas (a segunda vela de cada mastro
 * redondo): a de baixo some atrás do outro mastro, de proa, e do castelo, de popa.
 */
export function emblemSails({ masts }: Pick<ShipConfig, 'masts'>): SailConfig[] {
  const largest = masts.flatMap(({ sails }) => sails).reduce((best, sail) => (areaOf(sail) > areaOf(best) ? sail : best));
  if (largest.type !== 'square') return [largest];
  return masts.flatMap(({ sails }) => sails.filter(({ type }) => type === 'square').slice(1, 2));
}

/** Raio do rolo de uma vela recolhida. */
const rollRadius = (ctx: PartContext): number => 0.1 + 0.07 * ctx.detailScale;

function sparRadius(ctx: PartContext): number {
  return 0.07 + 0.04 * ctx.detailScale;
}

function buildSquareSail(ctx: PartContext, { index, part, mast, base, z }: MastFrame, sail: SquareSailConfig, below: SquareSailConfig | null): void {
  const y0 = base + sail.bottom;
  const y1 = base + sail.top;
  const half = sail.width / 2;
  const zYard = yardZ(mast, z);
  const r = sparRadius(ctx);
  ctx.part(part, (b) => b.cylinder(v3(-half - 0.3, y1, zYard), v3(half + 0.3, y1, zYard), r, r, below ? SPAR_SEGMENTS : MAIN_SPAR_SEGMENTS, PAINTS.mastWood, true));
  // Braços: do lais da verga mais baixa à amurada.
  if (!below) {
    leadBraces(ctx, index, (side) => ({ at: v3(side * (half + 0.2), y1, zYard + r), part }));
    if (ctx.level === 'full') buildSplint(ctx, splintPart(index), v3(half * 0.4, y1, zYard), v3(1, 0, 0), r);
  }
  const zSail = squareSailZ(mast, z);
  const clews = ctx.sail({
    part,
    corners: [v3(-half * 1.1, y0, zSail), v3(half * 1.1, y0, zSail), v3(-half, y1 - 0.15, zSail), v3(half, y1 - 0.15, zSail)],
    grid: [sail.width >= LARGE_SAIL ? 5 : 4, 4],
    bulge: v3(0, 0, -sail.width * 0.12),
    paint: SAILCLOTH,
    furl: 'head',
    roll: rollRadius(ctx),
    edges: 'square',
    emblem: emblemSails(ctx.config).includes(sail),
  });
  // Escotas: dos punhos da vela ao lais da verga de baixo ou, na vela mais baixa, ao alcatrate, para ré.
  const { shape } = ctx;
  const sheetS = Math.max(mast.s - SHEET_RUN, 0);
  const railY = shape.gunwaleY(sheetS);
  for (const side of [1, -1]) {
    const end = below
      ? v3(side * Math.min(half * 1.1, below.width / 2 + 0.2), base + below.top + r, zYard)
      : v3(side * shape.halfWidthAt(sheetS, railY), railY, shape.zAt(sheetS, railY));
    ctx.line(clews[side > 0 ? 1 : 0], below ? { at: end, part } : end);
  }
}

function buildGaffSail(ctx: PartContext, { index, part, mast, base, z }: MastFrame, sail: GaffSailConfig): void {
  const zLuff = z + mast.radius + 0.1;
  const tack = v3(0, base + sail.bottom, zLuff);
  const clew = v3(0, base + sail.bottom, z + sail.length);
  const throat = v3(0, base + sail.top, zLuff);
  const peak = v3(0, base + sail.top + sail.peakRise, z + sail.length * 0.85);
  const r = sparRadius(ctx);
  ctx.part(part, (b) => {
    b.cylinder(v3(0, tack.y, z), clew.clone().add(v3(0, 0, 0.3)), r, r * 0.8, MAIN_SPAR_SEGMENTS, PAINTS.mastWood, 'to');
    b.cylinder(v3(0, throat.y, z), peak.clone().lerp(throat, -0.05), r, r * 0.7, MAIN_SPAR_SEGMENTS, PAINTS.mastWood, 'to', ALOFT);
  });
  ctx.sail({ part, corners: [tack, clew, throat, peak], grid: [5, 4], bulge: v3(sail.length * 0.1, 0, 0), paint: SAILCLOTH, furl: 'head', roll: rollRadius(ctx), edges: 'boomed', emblem: emblemSails(ctx.config).includes(sail) });
  if (ctx.level === 'full') buildSplint(ctx, splintPart(index), tack.clone().lerp(clew, 0.35), v3(0, 0, 1), r);
  // Escotas: da amurada à retranca, junto ao mastro. Mais para ré, cruzariam a visão do timoneiro.
  const strap = v3(0, tack.y - r, z + sail.length * 0.16);
  leadBraces(ctx, index, () => ({ at: strap, part }));
}

/** Parte da verga latina à vante do mastro. */
const LATEEN_LEAD = 0.3;

function buildLateenSail(ctx: PartContext, { index, part, base, z }: MastFrame, sail: LateenSailConfig): void {
  const fore = v3(0, base + sail.bottom, z - sail.length * LATEEN_LEAD);
  const aft = v3(0, base + sail.top, z + sail.length * (1 - LATEEN_LEAD));
  const clew = v3(0, base + sail.bottom, z + sail.length * 0.55);
  const r = sparRadius(ctx);
  ctx.part(part, (b) => b.cylinder(fore.clone().lerp(aft, -0.04), aft.clone().lerp(fore, -0.04), r, r * 0.7, MAIN_SPAR_SEGMENTS, PAINTS.mastWood, true));
  ctx.sail({ part, corners: [fore, clew, aft, aft], grid: [4, 4], bulge: v3(sail.length * 0.08, 0, 0), paint: SAILCLOTH, furl: 'luff', roll: rollRadius(ctx), edges: 'loose', emblem: emblemSails(ctx.config).includes(sail) });
  if (ctx.level === 'full') buildSplint(ctx, splintPart(index), fore.clone().lerp(aft, 0.2), aft.clone().sub(fore), r);
  // Ostais: ao alto da verga. O punho fica baixo demais sobre a popa para levar uma corda.
  const strap = fore.clone().lerp(aft, 0.75).add(v3(0, -r, 0));
  leadBraces(ctx, index, () => ({ at: strap, part }));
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
  ctx.solid.cylinder(root, tip, radius, radius * 0.5, MAIN_SPAR_SEGMENTS, PAINTS.mastWood, 'to', ALOFT);
  // Sob um castelo de proa, o pé do gurupés não aparece.
  if (!shape.underCastle(BOWSPRIT_HEEL_S)) {
    const deck = shape.mainDeckY(BOWSPRIT_HEEL_S);
    const top = root.y + radius * 1.4;
    ctx.solid.box(v3(0, (deck + top) / 2, root.z), v3(radius * 3.4, top - deck, radius * 1.8), PAINTS.darkWood);
  }
  return tip;
}

function buildJib(ctx: PartContext, fore: MastFrame, bowspritTip: Vector3): void {
  // No estai de proa, à vante do arco das velas redondas.
  const { at: top } = stayPoint(fore, FORESTAY, -1);
  const head = top.clone().lerp(bowspritTip, (top.y - fore.base - ctx.config.jib!.head) / (top.y - bowspritTip.y));
  const tack = bowspritTip.clone().lerp(top, 0.05);
  // Punho acima do convés mais alto da proa: no Galeão, o do castelo.
  const clew = v3(0, ctx.shape.deckY(0.95) + 1.6 * ctx.detailScale, tack.z + (fore.z - tack.z) * 0.55);
  ctx.sail({ part: JIB_PART, corners: [tack, clew, head, head], grid: [4, 4], bulge: v3(head.distanceTo(tack) * 0.065, 0, 0), paint: SAILCLOTH, furl: 'luff', roll: rollRadius(ctx) * 0.7, edges: 'loose', emblem: false });
}
