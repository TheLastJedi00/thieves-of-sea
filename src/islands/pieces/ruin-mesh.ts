import { Color, Matrix4, type Vector3 } from 'three';
import { v3, type MeshBuilder, type Paint, type UV } from '../../core/mesh-builder';
import { jitterOf } from '../../world/pieces/jitter';
import { BELL, COLUMN_BASE, COLUMN_SHAFT, HEARTH, SOOT, type BronzeBell, type RuinPiece, type RuinSymbol, type StoneBox, type StoneColumn, type StoneKiln } from '../../world/pieces/ruin';
import { masonryPaint, type IslandPiece, type PieceLevel } from './piece';
import { watchMark } from './watch-mark';

/** Mudança de tom de uma pedra a outra. */
const SHADES = 0.07;

/** O símbolo da forja, em pedras de um metro: as duas encostas de um vulcão, a brasa entre elas e a chama em cima. */
const FORGE_MARK: readonly (readonly UV[])[] = [
  [[0.08, 0.14], [0.27, 0.14], [0.44, 0.52], [0.32, 0.52]],
  [[0.73, 0.14], [0.92, 0.14], [0.68, 0.52], [0.56, 0.52]],
  [[0.5, 0.14], [0.6, 0.27], [0.5, 0.4], [0.4, 0.27]],
  [[0.5, 0.56], [0.62, 0.72], [0.5, 0.94], [0.38, 0.72]],
];
/** Cor da pedra dele, e quanto sai da face. */
const FORGE_RED = '#c06a3e';
const RELIEF = 0.04;
/** Lados dos fornos, de perto e de longe. */
const KILN_SIDES = [9, 6] as const;

/** A ruína desenhada, das mesmas caixas e cilindros que a colisão lê. */
export function drawnRuin(piece: RuinPiece): IslandPiece {
  const { boxes, columns, drums, kilns, bells, rubble, stone, symbol, skyline } = piece.plan;
  const jitter = jitterOf(piece.id);
  const shade = (k: number, group: number, own = stone): Color => new Color(own).multiplyScalar(1 + SHADES * (2 * jitter(k, group, 40) - 1));

  const build = (b: MeshBuilder, level: PieceLevel): void => {
    boxes.forEach((box, k) => buildBox(b, box, shade(k, 0, box.stone), symbol));
    kilns.forEach((kiln, k) => buildKiln(b, kiln, shade(k, 4, kiln.stone), (i) => jitter(k, i, 41), level));
    for (const bell of bells) buildBell(b, bell, level);
    columns.forEach((column, k) => buildColumn(b, column, masonryPaint('column', shade(k, 1)), masonryPaint('slab', shade(k, 1)), level));
    drums.forEach(({ from, to, radius }, k) => b.cylinder(v3(...from), v3(...to), radius, radius, level > 0 ? 6 : 8, masonryPaint('column', shade(k, 2)), true));
    if (level > 0) return;
    rubble.forEach(({ x, y, z, size, turn }, k) => {
      const [paint, h] = [masonryPaint('blocks', shade(k, 3)), 0.36 * size];
      b.with(new Matrix4().makeRotationY(turn).setPosition(x, y, z), () => {
        const top = [v3(-size, h, size * 0.7), v3(size, h * 1.3, size * 0.6), v3(size, h * 1.1, -size * 0.7), v3(-size, h * 0.8, -size * 0.6)];
        const foot = top.map((p) => v3(1.12 * p.x, -0.12, 1.12 * p.z));
        b.quad(top[0], top[1], top[2], top[3], paint);
        for (let i = 0; i < 4; i++) b.quad(foot[i], foot[(i + 1) % 4], top[(i + 1) % 4], top[i], paint);
      });
    });
  };

  /** Mais escuro no pé das pedras e debaixo das vergas. */
  const sky = ({ x, y, z }: Vector3, n: Vector3): number => {
    if (n.y < -0.5) return 0.35;
    let seen = 1;
    for (const { x0, x1, z0, z1, y0, y1 } of boxes) {
      // O chão em volta não entra na conta: basta o pé, que fica enterrado.
      if (x > x0 - 0.2 && x < x1 + 0.2 && z > z0 - 0.2 && z < z1 + 0.2) {
        if (y < y1 - 0.05) seen = Math.min(seen, 0.62 + 0.38 * Math.min(1, Math.max(0, (y - y0 - 0.3) / 1.4)));
        else if (n.y < 0.5) seen = Math.min(seen, 0.95);
      }
    }
    for (const { x: cx, z: cz, foot, rings } of kilns) {
      const away = Math.hypot(x - cx, z - cz);
      if (away > rings[0][1] + 0.6 || y > rings[rings.length - 1][0] + 0.5) continue;
      seen = Math.min(seen, 0.6 + 0.4 * Math.min(1, Math.max(0, (y - foot) / 1.4)));
    }
    return seen;
  };
  return { ...piece, build, sky, skyline };
}

/** Caixa sem fundo, com os lados só acima do que os esconde. */
function buildBox(b: MeshBuilder, { x0, x1, y0, y1, z0, z1, top, hidden = [-Infinity, -Infinity, -Infinity, -Infinity], symbols = [], crown }: StoneBox, color: Color, mark: RuinSymbol): void {
  const [blocks, slab] = [masonryPaint('blocks', color), masonryPaint('slab', color)];
  if (crown) {
    const [foot, high] = [{ x0, x1, z0, z1 }, crown].map((r, k) => [v3(r.x0, k ? y1 : y0, r.z0), v3(r.x0, k ? y1 : y0, r.z1), v3(r.x1, k ? y1 : y0, r.z1), v3(r.x1, k ? y1 : y0, r.z0)]);
    for (let k = 0; k < 4; k++) b.quad(foot[k], foot[(k + 1) % 4], high[(k + 1) % 4], high[k], blocks);
    b.quad(high[1], high[2], high[3], high[0], top === 'slab' ? slab : blocks);
    if (y0 > 0.5) b.quad(foot[0], foot[3], foot[2], foot[1], slab);
    return;
  }
  const symbol = masonryPaint('tideSymbol', color);
  const faces: readonly (readonly [ax: number, az: number, bx: number, bz: number])[] = [[x0, z0, x0, z1], [x1, z1, x1, z0], [x1, z0, x0, z0], [x0, z1, x1, z1]];
  const low = y1 - y0 <= 0.3 ? slab : blocks;
  faces.forEach(([ax, az, bx, bz], side) => {
    const from = Math.max(y0, hidden[side]);
    if (from >= y1 - 1e-6) return;
    const width = Math.hypot(bx - ax, bz - az);
    // O símbolo ocupa um metro, com o alto dele no alto da pedra.
    const drawn = mark === 'tide' && symbols.includes(side);
    if (mark !== 'tide' && symbols.includes(side)) {
      const [dx, dz] = [(bx - ax) / width, (bz - az) / width];
      const at = ([u, v]: UV): Vector3 => v3((ax + bx) / 2 + (u - 0.5) * dx - RELIEF * dz, y1 - 1 + v, (az + bz) / 2 + (u - 0.5) * dz + RELIEF * dx);
      if (mark === 'watch') watchMark(b, at);
      else for (const [p, q, r, s] of FORGE_MARK) b.quad(at(p), at(q), at(r), at(s), masonryPaint('slab', FORGE_RED));
    }
    const lift = drawn ? 1 - y1 : 0;
    const u0 = drawn ? 0.5 - width / 2 : ax !== bx ? Math.min(ax, bx) : Math.min(az, bz);
    const uvs: UV[] = [[u0, from + lift], [u0 + width, from + lift], [u0 + width, y1 + lift], [u0, y1 + lift]];
    const corners = (bottom: number, high: number): [Vector3, Vector3, Vector3, Vector3] => [v3(ax, bottom, az), v3(bx, bottom, bz), v3(bx, high, bz), v3(ax, high, az)];
    if (drawn && from < y1 - 1) {
      // Abaixo do painel, a pedra segue lisa.
      const mid = y1 - 1;
      b.quad(...corners(mid, y1), symbol, { uvs: [[u0, 0], [u0 + width, 0], [u0 + width, 1], [u0, 1]] });
      b.quad(...corners(from, mid), blocks, { uvs: [[u0, from], [u0 + width, from], [u0 + width, mid], [u0, mid]] });
    } else b.quad(...corners(from, y1), drawn ? symbol : mark === 'watch' && symbols.includes(side) ? masonryPaint('slab', color.clone().multiplyScalar(0.55)) : low, { uvs });
  });
  const paint = top === 'slab' ? slab : blocks;
  b.quad(v3(x0, y1, z1), v3(x1, y1, z1), v3(x1, y1, z0), v3(x0, y1, z0), paint);
  // A verga se vê por baixo.
  if (hidden.every((up) => up === -Infinity) && y0 > 0.5) b.quad(v3(x0, y0, z0), v3(x1, y0, z0), v3(x1, y0, z1), v3(x0, y0, z1), slab);
}

/** Forno em voltas de alvenaria, com a chaminé escura por dentro. Quebrado, a última volta acaba em dentes. */
function buildKiln(b: MeshBuilder, { x, z, y0, foot, rings, broken, front }: StoneKiln, color: Color, jitter: (i: number) => number, level: PieceLevel): void {
  const [blocks, slab, soot] = [masonryPaint('blocks', color), masonryPaint('slab', color), masonryPaint('slab', SOOT)];
  const sides = KILN_SIDES[level > 0 ? 1 : 0];
  const at = (y: number): Vector3 => v3(x, y, z);
  for (let k = 1; k < rings.length; k++) b.cylinder(at(k === 1 ? y0 : rings[k - 1][0]), at(rings[k][0]), rings[k - 1][1], rings[k][1], sides, blocks);
  const [top, wide] = rings[rings.length - 1];
  const ring = (radius: number, up: (i: number) => number): Vector3[] =>
    Array.from({ length: sides + 1 }, (_, i) => v3(x + radius * Math.sin((2 * Math.PI * i) / sides), top + up(i % sides), z + radius * Math.cos((2 * Math.PI * i) / sides)));
  const tooth = (i: number): number => (0.55 * jitter(i) - 0.2);
  const [lip, inner] = [ring(wide, (i) => (broken ? tooth(i) + 0.3 : 0)), ring(wide - 0.28, (i) => (broken ? tooth(i) + 0.26 : -0.03))];
  const [low, deep] = [ring(wide, () => 0), ring(wide - 0.26, () => -1)];
  const middle = deep.slice(1).reduce((sum, p) => sum.add(p), v3(0, 0, 0)).divideScalar(sides);
  for (let i = 0; i < sides; i++) {
    b.quad(lip[i], lip[i + 1], inner[i + 1], inner[i], slab);
    if (broken) {
      b.quad(low[i], low[i + 1], lip[i + 1], lip[i], blocks);
      b.quad(inner[i], inner[i + 1], deep[i + 1], deep[i], blocks);
    }
    b.tri(broken ? deep[i] : inner[i], broken ? deep[i + 1] : inner[i + 1], broken ? middle : at(top - 0.2), soot);
  }
  if (level > 1) return;
  // O escuro da boca de fogo, entre as pedras dela.
  const [fx, fz] = front;
  const [out, half] = [rings[0][1] + 0.02, HEARTH.width / 2 + 0.05];
  const corner = (side: number, y: number): Vector3 => v3(x + fx * out - fz * side * half, y, z + fz * out + fx * side * half);
  b.quad(corner(1, foot - 0.3), corner(-1, foot - 0.3), corner(-1, foot + HEARTH.height), corner(1, foot + HEARTH.height), soot);
}

/** Bronze escurecido pelo sal. */
const BRONZE = '#a5803f';
/** Perfil do sino, do alto à boca: altura e raio, em partes dos dele. */
const BELL_RINGS = [[0.1, 0.3], [0.2, 0.52], [0.62, 0.64], [0.86, 0.82], [1, 1]] as const;

/** Sino que abre na boca, com o escuro por dentro e o badalo. */
function buildBell(b: MeshBuilder, { x, z, top }: BronzeBell, level: PieceLevel): void {
  const [bronze, dark] = [masonryPaint('slab', BRONZE), masonryPaint('slab', '#2e2820')];
  const sides = level > 0 ? 6 : 10;
  const at = (part: number): Vector3 => v3(x, top - part * BELL.height, z);
  b.cylinder(at(0), at(0.12), 0.09, 0.09, 4, dark);
  BELL_RINGS.slice(1).forEach(([to, wide], k) => {
    const [from, thin] = BELL_RINGS[k];
    b.cylinder(at(from), at(to), thin * BELL.radius, wide * BELL.radius, sides, bronze, k === 0 ? 'from' : false);
  });
  if (level > 0) return;
  b.cylinder(at(0.9), at(0.9).setY(at(0.9).y + 0.01), 0.86 * BELL.radius, 0.86 * BELL.radius, sides, dark, 'from');
  b.cylinder(at(0.8), at(1.06), 0.06, 0.1, 5, dark, 'to');
}

/** Coluna em forma de tronco: base redonda, fuste que afina e capitel que abre. */
function buildColumn(b: MeshBuilder, { x, z, y0, foot, y1, broken }: StoneColumn, shaft: Paint, slab: Paint, level: PieceLevel): void {
  const sides = level > 0 ? 6 : 8;
  const at = (y: number): Vector3 => v3(x, y, z);
  const base = foot + 0.25;
  const cap = broken ? y1 : y1 - 0.45;
  b.cylinder(at(y0), at(base), COLUMN_BASE, COLUMN_BASE - 0.03, sides, slab, 'to');
  b.cylinder(at(base), at(cap), COLUMN_SHAFT + 0.04, COLUMN_SHAFT - 0.05, sides, shaft, broken ? 'to' : false);
  if (!broken) b.cylinder(at(cap), at(y1), COLUMN_SHAFT - 0.05, COLUMN_BASE - 0.02, sides, shaft, 'to');
}
