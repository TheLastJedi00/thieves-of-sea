import { Vector3 } from 'three';
import { lerp } from '../../core/math';
import { v3, type UV } from '../../core/mesh-builder';
import type { HullShape } from '../hull-shape';
import { PAINTS, paint } from '../paints';
import type { PartContext } from './context';
import { KEEL_HEIGHT } from './hull';

/** Meia-espessura da roda de proa e do talhamar. */
const STEM_HALF = 0.1;
/** Quanto a roda entra no casco, para a costura dos dois bordos ficar escondida. */
const STEM_INSET = 0.12;
/** Quanto a roda passa acima do alcatrate. */
const STEM_HEAD = 0.15;
/** Segmentos da roda abaixo e acima da linha d'água. */
const FOREFOOT_SEGMENTS = 4;
const STEM_SEGMENTS = 5;
/** Segmentos do talhamar e das balaustradas do beque. */
const CUTWATER_SEGMENTS = 5;
const RAIL_SEGMENTS = 4;
/** Curva da frente do talhamar: quase rente à roda na água, abrindo para vante no topo. */
const CUTWATER_CURVE = 2.2;
/** Onde (s) as balaustradas do beque encostam no costado. */
const HEAD_RAIL_S = 0.955;

/** Espessura (para vante) da roda de proa acima d'água. */
const stemDepth = (ctx: PartContext) => 0.18 + 0.12 * ctx.detailScale;

/** Roda de proa curva, talhamar e beque, na linha de centro sob o gurupés. */
export function buildBow(ctx: PartContext): void {
  buildStem(ctx);
  buildCutwater(ctx);
}

/** Z do costado (malha, reta entre os níveis) na roda de proa, na altura `y`. */
function meshStemZ(shape: HullShape, y: number): number {
  const points = shape.section(1);
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    if (y <= b.y && b.y - a.y > 1e-6) return lerp(a.z, b.z, Math.max((y - a.y) / (b.y - a.y), 0));
  }
  return shape.zAt(1, y);
}

/**
 * Roda de proa: uma viga que continua a quilha, sobe pela curva do pé da roda e segue a
 * caverna `s = 1` até passar do alcatrate. A borda de trás fica dentro do casco.
 */
function buildStem(ctx: PartContext): void {
  const { shape } = ctx;
  const depth = stemDepth(ctx);
  const keelY = -shape.keelDepth(1);
  const headY = shape.gunwaleY(1) + STEM_HEAD;

  // Linha do casco (z, y), começando na quilha das últimas cavernas.
  const line: { y: number; z: number; inner: Vector3; depth: number }[] = [];
  for (const s of shape.stations().slice(-4, -1)) {
    const keel = shape.section(s)[0];
    line.push({ y: keel.y, z: keel.z, inner: v3(0, keel.y + STEM_INSET, keel.z), depth: KEEL_HEIGHT });
  }
  const heights = [
    ...Array.from({ length: FOREFOOT_SEGMENTS }, (_, k) => lerp(keelY, 0, k / FOREFOOT_SEGMENTS)),
    ...Array.from({ length: STEM_SEGMENTS + 1 }, (_, k) => lerp(0, headY, k / STEM_SEGMENTS)),
  ];
  for (const y of heights) {
    const t = Math.min((y - keelY) / -keelY, 1);
    line.push({ y, z: shape.zAt(1, y), inner: v3(0, y, meshStemZ(shape, y) + STEM_INSET), depth: lerp(KEEL_HEIGHT, depth, t) });
  }

  // A frente se afasta da linha do casco pela normal: para baixo na quilha, para vante na roda.
  const outer = line.map((p, k) => {
    const a = line[Math.max(k - 1, 0)];
    const b = line[Math.min(k + 1, line.length - 1)];
    const normal = v3(0, b.z - a.z, a.y - b.y).normalize();
    return v3(0, p.y, p.z).addScaledVector(normal, p.depth);
  });
  // O veio da madeira acompanha a curva: u pelo comprimento da roda, v pela espessura.
  const arcs = [0];
  for (let k = 1; k < line.length; k++) arcs.push(arcs[k - 1] + Math.hypot(line[k].y - line[k - 1].y, line[k].z - line[k - 1].z));
  strip(ctx, line.map((p) => p.inner), outer, STEM_HALF, arcs);
}

/**
 * Lâmina na linha de centro entre a borda de trás (`inner`) e a da frente (`outer`): os dois
 * lados, a face da frente e a tampa de cima. Com `arcs` (comprimento acumulado da curva), a
 * textura acompanha a curva; sem ele, é projetada no plano de cada face.
 */
function strip(ctx: PartContext, inner: Vector3[], outer: Vector3[], half: number, arcs?: number[]): void {
  const { solid } = ctx;
  const wood = PAINTS.darkWood;
  const at = (p: Vector3, x: number) => v3(x, p.y, p.z);
  for (let k = 0; k < inner.length - 1; k++) {
    const [i0, i1, o0, o1] = [inner[k], inner[k + 1], outer[k], outer[k + 1]];
    // UVs de uma face entre as bordas `v0` e `v1` (nos dois pontos da curva), na ordem dos vértices.
    const uvs = (v0: [number, number], v1: [number, number]): { uvs: UV[] } | undefined =>
      arcs && { uvs: [[arcs[k], v0[0]], [arcs[k], v1[0]], [arcs[k + 1], v1[1]], [arcs[k + 1], v0[1]]] };
    const widths: [number, number] = [i0.distanceTo(o0), i1.distanceTo(o1)];
    solid.quad(at(i0, half), at(o0, half), at(o1, half), at(i1, half), wood, uvs([0, 0], widths));
    solid.quad(at(o0, -half), at(i0, -half), at(i1, -half), at(o1, -half), wood, uvs(widths, [0, 0]));
    solid.quad(at(o0, half), at(o0, -half), at(o1, -half), at(o1, half), wood, uvs([0, 0], [2 * half, 2 * half]));
  }
  const [i, o] = [inner[inner.length - 1], outer[outer.length - 1]];
  solid.quad(at(i, half), at(o, half), at(o, -half), at(i, -half), wood);
}

/**
 * Talhamar: lâmina à frente da roda que nasce rente a ela na linha d'água e abre em curva
 * para vante até o beque, logo abaixo do gurupés, com uma voluta na ponta. Com balaustradas,
 * o beque ganha corrimãos curvos até as bochechas do casco e, com duas por bordo, um piso de
 * grade entre elas.
 */
function buildCutwater(ctx: PartContext): void {
  const { shape, solid, config } = ctx;
  const { beak, headRails } = config.hull.bow;
  const scale = ctx.detailScale;
  const lowY = -0.7 * shape.keelDepth(1);
  const topY = shape.mainDeckY(1) - 0.1;
  const rise = 0.5 * beak * Math.tan((config.bowsprit.angle * Math.PI) / 180);

  const inner: Vector3[] = [];
  const outer: Vector3[] = [];
  for (let k = 0; k <= CUTWATER_SEGMENTS; k++) {
    const t = k / CUTWATER_SEGMENTS;
    const y = lerp(lowY, topY, t);
    const z = shape.zAt(1, y) - 0.5 * stemDepth(ctx);
    inner.push(v3(0, y, z));
    outer.push(v3(0, y + rise * t * t, z - 0.5 * stemDepth(ctx) - beak * Math.pow(t, CUTWATER_CURVE)));
  }
  const half = STEM_HALF * 0.8;
  strip(ctx, inner, outer, half);

  const trim = paint('trim', config.colors.trim);
  const nose = outer[outer.length - 1];
  const scroll = 0.05 + 0.15 * scale;
  solid.cylinder(v3(-half - 0.06, nose.y, nose.z), v3(half + 0.06, nose.y, nose.z), scroll, scroll, 8, trim, true);

  for (const side of [1, -1]) {
    let floor: Vector3[] | null = null;
    for (let r = 0; r < headRails; r++) {
      const hullY = topY + 0.1 + 0.55 * r * scale;
      const from = v3(side * half, nose.y + 0.2 * r * scale, nose.z);
      const radius = 0.035 + 0.035 * scale;
      // A ponta entra no costado, para não sobrar fresta.
      const to = v3(side * (shape.halfWidthAt(HEAD_RAIL_S, hullY) - 1.5 * radius), hullY, shape.zAt(HEAD_RAIL_S, hullY));
      const points = Array.from({ length: RAIL_SEGMENTS + 1 }, (_, k) => {
        const t = k / RAIL_SEGMENTS;
        const p = from.clone().lerp(to, t);
        // Abre para fora em planta e faz uma barriga para baixo.
        p.x = lerp(from.x, to.x, Math.pow(t, 0.75));
        p.y -= 0.12 * scale * Math.sin(Math.PI * t);
        return p;
      });
      for (let k = 0; k < RAIL_SEGMENTS; k++) solid.cylinder(points[k], points[k + 1], radius, radius, 4, trim);
      floor ??= points;
    }
    if (headRails < 2 || !floor) continue;
    // Piso do beque: do topo do talhamar até a balaustrada de baixo.
    const center = floor.map((p) => v3(0, p.y, p.z));
    for (let k = 0; k < RAIL_SEGMENTS; k++) {
      const quad = [center[k], floor[k], floor[k + 1], center[k + 1]];
      if (side > 0) quad.reverse();
      solid.quad(quad[0], quad[1], quad[2], quad[3], PAINTS.grating);
    }
  }
}
