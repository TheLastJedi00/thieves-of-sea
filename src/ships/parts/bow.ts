import { Vector3 } from 'three';
import { lerp } from '../../core/math';
import { v3, type UV } from '../../core/mesh-builder';
import type { HullShape } from '../hull-shape';
import { PAINTS, paint } from '../paints';
import type { PartContext } from './context';
import { KEEL_HEIGHT } from './hull';

/** Meia-espessura da roda de proa e do talhamar. */
const STEM_HALF = 0.1;
/** Quanto a roda entra no casco além da superfície dele, para não sobrar fresta. */
const STEM_INSET = 0.02;
/** Quanto a emenda com a quilha entra no fundo do casco. */
const KEEL_INSET = 0.12;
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
export const HEAD_RAIL_S = 0.955;

/** Espessura (para vante) da roda de proa acima d'água. */
const stemDepth = (ctx: PartContext) => 0.18 + 0.12 * ctx.detailScale;

/** Roda de proa curva, talhamar e beque, na linha de centro sob o gurupés. */
export function buildBow(ctx: PartContext): void {
  if (ctx.level === 'far') return buildBeakShadow(ctx);
  buildStem(ctx);
  buildCutwater(ctx);
}

/** O vulto do beque: um triângulo da roda, na água, ao bico do talhamar. */
function buildBeakShadow({ shape, solid, config }: PartContext): void {
  const { beak } = config.hull.bow;
  const topY = shape.mainDeckY(1) - 0.1;
  solid.tri(v3(0, 0, shape.zAt(1, 0)), v3(0, topY + 0.3, shape.zAt(1, topY) - beak), v3(0, topY + 0.6, shape.zAt(1, topY)), PAINTS.darkWood);
}

/**
 * Z da borda de trás da roda na altura `y`: onde o costado facetado, entre a última caverna e a
 * ponta, tem a largura da roda. Assim ela fecha a costura dos bordos sem aparecer por dentro.
 */
function stemBackZ(shape: HullShape, s: number, y: number): number {
  const side = shape.sectionPointAt(s, y);
  const tip = shape.sectionPointAt(1, y);
  return lerp(tip.z, side.z, Math.min(STEM_HALF / Math.max(side.x, STEM_HALF), 1)) + STEM_INSET;
}

/**
 * Roda de proa: uma viga que continua a quilha, sobe pela curva do pé da roda e segue a
 * caverna `s = 1` até passar do alcatrate. A borda de trás fica dentro do casco.
 */
function buildStem(ctx: PartContext): void {
  const { shape } = ctx;
  const depth = stemDepth(ctx);
  const keelY = -shape.keelDepth(1);
  const topY = shape.gunwaleY(1);
  const { stations } = ctx.hull;
  const last = stations[stations.length - 2];

  // Linha do casco (z, y), começando na quilha das últimas cavernas.
  const line: { y: number; z: number; inner: Vector3; depth: number }[] = [];
  for (const s of stations.slice(-4, -1)) {
    const keel = shape.section(s)[0];
    line.push({ y: keel.y, z: keel.z, inner: v3(0, keel.y + KEEL_INSET, keel.z), depth: KEEL_HEIGHT });
  }
  // De longe, o pé da roda está sempre dentro d'água.
  const forefoot = ctx.level === 'full' ? FOREFOOT_SEGMENTS : 1;
  const heights = [
    ...Array.from({ length: forefoot }, (_, k) => lerp(keelY, 0, k / forefoot)),
    ...Array.from({ length: STEM_SEGMENTS + 1 }, (_, k) => lerp(0, topY, k / STEM_SEGMENTS)),
    topY + STEM_HEAD,
  ];
  for (const y of heights) {
    const t = Math.min((y - keelY) / -keelY, 1);
    line.push({ y, z: shape.zAt(1, y), inner: v3(0, y, stemBackZ(shape, last, y)), depth: lerp(KEEL_HEIGHT, depth, t) });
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
  const inner = line.map((p) => p.inner);
  strip(ctx, inner, outer, STEM_HALF, arcs);
  // Atrás da cabeça da roda, acima do alcatrate, não há casco: fecha essa face.
  const [a, b] = inner.slice(-2);
  ctx.solid.quad(v3(-STEM_HALF, a.y, a.z), v3(STEM_HALF, a.y, a.z), v3(STEM_HALF, b.y, b.z), v3(-STEM_HALF, b.y, b.z), PAINTS.darkWood);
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
  const { beak } = config.hull.bow;
  const headRails = ctx.level === 'full' ? config.hull.bow.headRails : 1;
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

  const trim = paint('trim', config.colors.trim, 'trim');
  const nose = outer[outer.length - 1];
  const scroll = 0.05 + 0.15 * scale;
  solid.cylinder(v3(-half - 0.06, nose.y, nose.z), v3(half + 0.06, nose.y, nose.z), scroll, scroll, 8, trim, true);

  for (const side of [1, -1]) {
    let floor: Vector3[] | null = null;
    for (let r = 0; r < headRails; r++) {
      const hullY = topY + 0.1 + 0.55 * r * scale;
      const from = v3(side * half, nose.y + 0.2 * r * scale, nose.z);
      const radius = 0.035 + 0.035 * scale;
      const to = v3(side * shape.halfWidthAt(HEAD_RAIL_S, hullY), hullY, shape.zAt(HEAD_RAIL_S, hullY));
      const points = Array.from({ length: RAIL_SEGMENTS + 1 }, (_, k) => {
        const t = k / RAIL_SEGMENTS;
        const p = from.clone().lerp(to, t);
        // Abre para fora em planta e faz uma barriga para baixo.
        p.x = lerp(from.x, to.x, Math.pow(t, 0.75));
        p.y -= 0.12 * scale * Math.sin(Math.PI * t);
        return p;
      });
      // O último trecho afina até morrer no costado, sem aparecer por dentro da amurada.
      for (let k = 0; k < RAIL_SEGMENTS; k++) {
        solid.cylinder(points[k], points[k + 1], radius, k === RAIL_SEGMENTS - 1 ? 0.01 : radius, 4, trim);
      }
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
