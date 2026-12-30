import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import { cutBox, type CutVolume } from '../../core/cut';
import { isDegenerate, v3, type MeshBuilder, type Paint, type UV } from '../../core/mesh-builder';
import { paint } from '../../ships/paints';
import { propBox } from '../../ships/parts/props';
import { CRATE, GRAY_WOOD, HEAP, hullWidth, PLANKS_THICK, type HullGrid, type HullPose, type Point3, type Timber, type WreckPiece } from '../../world/pieces/wreck';
import { REGION_LOOKS } from '../soil-looks';
import { islandPaint, type IslandPiece, type PieceLevel } from './piece';
import { rockSkin, type GridPoint } from './rock';

const at = ([x, y, z]: Point3): Vector3 => v3(x, y, z);

/** Do espaço do navio ao da peça: a conta de `posed`, em matriz. */
const matrixOf = ({ roll, pitch, middle, lift }: HullPose): Matrix4 =>
  new Matrix4().makeTranslation(0, lift, 0).multiply(new Matrix4().makeRotationZ(-roll)).multiply(new Matrix4().makeRotationX(pitch)).multiply(new Matrix4().makeTranslation(0, 0, -middle));

/** O naufrágio desenhado. A madeira é a dos navios, com a tinta do sol e do sal. */
export function drawnWreck(piece: WreckPiece): IslandPiece {
  const { plan } = piece;
  const { hull, ribs, spars, planks, anchors, crates, heaps, shade, roofed, mouths, skyline } = plan;
  const region = REGION_LOOKS[plan.region];
  const soil = region.soils[plan.soil] ?? region.soils.sand!;
  // Convés e mastros são claros, a não ser num casco queimado.
  const pale = (color: string): Color => (plan.wood === GRAY_WOOD ? new Color(color) : new Color(plan.wood).lerp(new Color(color), 0.2));
  const wood = {
    planks: paint('hullPaint', plan.wood),
    // Do piche só sobrou a madeira escura.
    tar: paint('hullPaint', new Color(plan.wood).multiplyScalar(0.5)),
    deck: paint('deck', pale('#d8d2c8')), timber: paint('hullPaint', new Color(plan.wood).multiplyScalar(0.7)), mast: paint('mastWood', pale('#e0dad0')), iron: paint('iron', '#b08e78'),
  };

  const build = (b: MeshBuilder, level: PieceLevel): void => {
    if (hull) buildHull(b, hull, wood, level);
    for (const rib of ribs) buildTimber(b, rib, wood.timber);
    for (const { from, to, radius } of spars) b.cylinder(at(from), at(to), radius, 0.75 * radius, level > 0 ? 5 : 8, wood.mast, true);
    if (level > 1) return;
    for (const { at: [x, y, z], radius, height, color } of heaps) {
      for (let k = 1; k < HEAP.length; k++) b.cylinder(v3(x, y + HEAP[k - 1][1] * height, z), v3(x, y + HEAP[k][1] * height, z), HEAP[k - 1][0] * radius, HEAP[k][0] * radius, 9, islandPaint('islandRock', color), k === HEAP.length - 1 ? 'to' : false);
    }
    for (const { at: [x, y, z], turn, width, length } of planks) {
      b.with(new Matrix4().makeRotationY(-turn).setPosition(x, y, z), () => {
        // Três pranchas largas, de pontas desencontradas.
        for (let k = 0; k < 3; k++) {
          const [x0, x1] = [(k / 3 - 0.5) * width, ((k + 0.94) / 3 - 0.5) * width];
          const off = 0.12 * length * (k - 1) * (width > 1 ? 1 : 0.5);
          slab(b, x0, x1, off - length / 2, off + length / 2, PLANKS_THICK - 0.03 * k, wood.deck);
        }
      });
    }
    for (const { at: [x, y, z], turn } of crates) {
      b.with(new Matrix4().makeRotationY(-turn).setPosition(x, y, z), () => propBox(b, v3(0, 0, 0), v3(CRATE, CRATE, CRATE), { top: 'crate', front: 'crate', sides: 'crate' }, v3(0, 0, -1)));
    }
    for (const { at: [x, y, z], turn } of anchors) b.with(new Matrix4().makeRotationY(-turn).setPosition(x, y, z), () => buildAnchor(b, wood.iron, wood.timber));
    if (level === 0 && shade.length > 0) {
      const ground = islandPaint(soil.surface, soil.color);
      rockSkin(b, shade.map((row) => row.map((p): GridPoint => ({ p: at(p), uv: [p[0], p[2]] }))), ground);
    }
  };

  const inverse = hull ? matrixOf(hull.pose).invert() : null;
  const local = new Vector3();
  const sky = (p: Vector3): number => {
    if (!hull || !inverse) return 1;
    const { x, y, z } = local.copy(p).applyMatrix4(inverse);
    if (Math.abs(x) > hullWidth(hull, y, z)) return 1;
    const [port, starboard] = hull.deck[hull.deck.length >> 1] ?? [];
    const under = !port || p.y < port.p[1] + ((p.x - port.p[0]) / (starboard.p[0] - port.p[0])) * (starboard.p[1] - port.p[1]) + 0.05;
    if (!roofed || !under || p.z < roofed[0] || p.z > roofed[1]) return 0.75;
    // Debaixo do convés ou do casco emborcado, só entra luz pelas pontas abertas.
    const ends = port ? roofed : mouths;
    const open = Math.min(...ends.map((end) => Math.abs(p.z - end)));
    return 0.7 * (3 / (3 + open ** 2)) + 0.04;
  };
  return { ...piece, build, sky, skyline };
}

/** Prancha deitada no chão, sem o fundo. */
function slab(b: MeshBuilder, x0: number, x1: number, z0: number, z1: number, y: number, wood: Paint): void {
  const [a, c, d, e] = [v3(x0, y, z1), v3(x1, y, z1), v3(x1, y, z0), v3(x0, y, z0)];
  b.quad(a, c, d, e, wood);
  const foot = [a, c, d, e].map((p) => p.clone().setY(-0.3));
  [a, c, d, e].forEach((p, k, top) => b.quad(foot[k], foot[(k + 1) % 4], top[(k + 1) % 4], p, wood));
}

/** Âncora tombada, com uma pata enterrada. */
function buildAnchor(b: MeshBuilder, iron: Paint, wood: Paint): void {
  const [crown, ring] = [v3(0, 0.28, -0.75), v3(0, 0.34, 0.85)];
  b.cylinder(crown, ring, 0.075, 0.055, 6, iron, 'to');
  b.cylinder(v3(-0.62, 0.12, 0.62), v3(0.62, 0.55, 0.62), 0.07, 0.07, 5, wood, true);
  for (const side of [-1, 1]) {
    const [bend, tip] = [v3(side * 0.38, 0.28 + side * 0.15, -0.62), v3(side * 0.6, 0.28 + side * 0.26, -0.28)];
    b.cylinder(crown, bend, 0.075, 0.06, 5, iron);
    b.cylinder(bend, tip, 0.06, 0.03, 5, iron);
    // Pata em seta.
    b.tri(tip.clone().add(v3(0, 0.14, 0.12)), tip.clone().add(v3(side * 0.05, -0.14, 0.12)), bend, iron);
  }
}

/** Barra quadrada, sem as pontas. */
function buildTimber(b: MeshBuilder, { from, to, radius }: Timber, wood: Paint): void {
  b.with(new Matrix4().compose(at(from), new Quaternion().setFromUnitVectors(v3(0, 1, 0), at(to).sub(at(from)).normalize()), v3(1, 1, 1)), () => {
    const long = at(from).distanceTo(at(to)) + 0.04;
    const ring = (y: number): Vector3[] => [v3(-radius, y, radius), v3(radius, y, radius), v3(radius, y, -radius), v3(-radius, y, -radius)];
    const [low, high] = [ring(0), ring(long)];
    low.forEach((p, k) => b.quad(p, low[(k + 1) % 4], high[(k + 1) % 4], high[k], wood));
    b.quad(high[0], high[1], high[2], high[3], wood);
  });
}

function buildHull(b: MeshBuilder, hull: HullGrid, wood: { planks: Paint; tar: Paint; deck: Paint; timber: Paint }, level: PieceLevel): void {
  const { points, panels, rows, transom, deck, gaps, pose } = hull;
  const matrix = matrixOf(pose);
  const cuts: CutVolume[] =
    level > 0 ? [] : gaps.map(({ side, z0, z1, y0, y1 }) => cutBox(v3(side > 0 ? 0.02 : -9, y0, z0), v3(side > 0 ? 9 : -0.02, y1, z1)).map((plane) => plane.clone().applyMatrix4(matrix)));
  const paintOf = (row: number): Paint => (rows[row + 1] <= 0 ? wood.tar : wood.planks);

  const normals = points.map((bord, side) => {
    const sums = bord.map((row) => row.map(() => new Vector3()));
    for (let i = 0; i < bord.length - 1; i++) {
      for (let j = 0; j < rows.length - 1; j++) {
        const face = at(bord[i + 1][j + 1].p).sub(at(bord[i][j].p)).cross(at(bord[i][j + 1].p).sub(at(bord[i + 1][j].p)));
        // A bombordo a grade é espelhada.
        if (side === 1) face.negate();
        for (const [di, dj] of [[0, 0], [1, 0], [1, 1], [0, 1]]) sums[i + di][j + dj].add(face);
      }
    }
    return sums.map((row) => row.map((n) => (n.lengthSq() > 0 ? n.normalize() : n.set(0, 1, 0))));
  });

  b.cutting(cuts, () => {
    for (const [side, i, j] of panels) {
      let cells = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      if (side === 1) cells = [cells[0], cells[3], cells[2], cells[1]];
      const corners = cells.map(([ci, cj]) => ({ ...points[side][ci][cj], n: normals[side][ci][cj] }));
      face(b, overlapping([corners[0], corners[1], corners[2]]), paintOf(j));
      face(b, overlapping([corners[0], corners[2], corners[3]]), paintOf(j));
    }
  });

  if (transom) {
    const [right, left] = points.map((bord) => bord[0]);
    for (let j = 0; j < rows.length - 1; j++) {
      const row = [left[j], right[j], right[j + 1], left[j + 1]];
      const half = at(row[0].p).distanceTo(at(row[1].p)) / 2;
      const wide = at(row[2].p).distanceTo(at(row[3].p)) / 2;
      const uv = [[-half, left[j].uv[1]], [half, left[j].uv[1]], [wide, left[j + 1].uv[1]], [-wide, left[j + 1].uv[1]]] as const;
      face(b, row.map(({ p }, k) => ({ p, uv: uv[k] })), paintOf(j));
    }
  }

  // Alcatrate e convés.
  points.forEach((bord, side) => {
    const top = rows.length - 1;
    for (let i = 0; i < bord.length - 1; i++) {
      if (!panels.some(([s, station, row]) => s === side && station === i && row === top - 1)) continue;
      const [a, c] = [bord[i][top], bord[i + 1][top]];
      const [ia, ic] = [i, i + 1].map((k) => inboard(at(bord[k][top].p), at(points[1 - side][k][top].p)));
      const strip: { p: Point3; uv: UV }[] = [
        { p: a.p, uv: [a.uv[0], 0] }, { p: c.p, uv: [c.uv[0], 0] },
        { p: [ic.x, ic.y, ic.z], uv: [c.uv[0], ic.distanceTo(at(c.p))] }, { p: [ia.x, ia.y, ia.z], uv: [a.uv[0], ia.distanceTo(at(a.p))] },
      ];
      face(b, side === 1 ? strip.reverse() : strip, wood.timber);
    }
  });
  for (let i = 1; i < deck.length; i++) {
    const [[p0, s0], [p1, s1]] = [deck[i - 1], deck[i]];
    face(b, [p0, s0, s1, p1], wood.deck);
  }
}

/** Borda de dentro do alcatrate, para o outro bordo. */
const inboard = (edge: Vector3, other: Vector3): Vector3 => edge.lerp(other, Math.min(0.5, 0.16 / Math.max(0.01, edge.distanceTo(other))));

/** Quanto cada metade de um painel passa por cima do que há em volta, em metros. */
const LAP = 0.012;

/**
 * Triângulo um pouco maior, com a textura no mesmo lugar. Os rombos dividem as beiras de um painel e não as do
 * vizinho, e entre as duas metades a luz passaria por frestas de um pixel.
 */
function overlapping<T extends { readonly p: Point3; readonly uv: readonly [number, number] }>(corners: readonly T[]): T[] {
  const mean = (pick: (corner: T) => number): number => corners.reduce((sum, corner) => sum + pick(corner), 0) / corners.length;
  const middle = [0, 1, 2].map((axis) => mean(({ p }) => p[axis]));
  const [u, v] = [0, 1].map((axis) => mean(({ uv }) => uv[axis]));
  return corners.map((corner) => {
    const { p, uv } = corner;
    const grow = 1 + LAP / Math.max(0.05, Math.hypot(p[0] - middle[0], p[1] - middle[1], p[2] - middle[2]));
    const out = (from: number, to: number): number => from + (to - from) * grow;
    return { ...corner, p: [out(middle[0], p[0]), out(middle[1], p[1]), out(middle[2], p[2])], uv: [out(u, uv[0]), out(v, uv[1])] };
  });
}

/** Quad ou triângulo de uma grade, sem o que tem área zero. */
function face(b: MeshBuilder, corners: readonly { readonly p: Point3; readonly uv: readonly [number, number]; readonly n?: Vector3 }[], wood: Paint): void {
  const points = corners.map(({ p }) => at(p));
  for (const order of points.length > 3 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 2]]) {
    const [p, q, r] = order.map((k) => points[k]);
    if (isDegenerate(p, q, r)) continue;
    b.tri(p, q, r, wood, { uvs: order.map((k) => [...corners[k].uv] as UV), normals: corners[0].n && order.map((k) => corners[k].n!) });
  }
}
