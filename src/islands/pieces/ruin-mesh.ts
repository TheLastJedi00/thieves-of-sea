import { Color, Matrix4, type Vector3 } from 'three';
import { v3, type MeshBuilder, type Paint, type UV } from '../../core/mesh-builder';
import { jitterOf } from '../../world/pieces/jitter';
import { COLUMN_BASE, COLUMN_SHAFT, type RuinPiece, type StoneBox, type StoneColumn } from '../../world/pieces/ruin';
import { masonryPaint, type IslandPiece, type PieceLevel } from './piece';

/** Mudança de tom de uma pedra a outra. */
const SHADES = 0.07;

/** A ruína desenhada, das mesmas caixas e cilindros que a colisão lê. */
export function drawnRuin(piece: RuinPiece): IslandPiece {
  const { boxes, columns, drums, rubble, stone, skyline } = piece.plan;
  const jitter = jitterOf(piece.id);
  const shade = (k: number, group: number): Color => new Color(stone).multiplyScalar(1 + SHADES * (2 * jitter(k, group, 40) - 1));

  const build = (b: MeshBuilder, level: PieceLevel): void => {
    boxes.forEach((box, k) => buildBox(b, box, shade(k, 0)));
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
    return seen;
  };
  return { ...piece, build, sky, skyline };
}

/** Caixa sem fundo, com os lados só acima do que os esconde. */
function buildBox(b: MeshBuilder, { x0, x1, y0, y1, z0, z1, top, hidden = [-Infinity, -Infinity, -Infinity, -Infinity], symbols = [] }: StoneBox, color: Color): void {
  const [blocks, slab] = [masonryPaint('blocks', color), masonryPaint('slab', color)];
  const symbol = masonryPaint('tideSymbol', color);
  const faces: readonly (readonly [ax: number, az: number, bx: number, bz: number])[] = [[x0, z0, x0, z1], [x1, z1, x1, z0], [x1, z0, x0, z0], [x0, z1, x1, z1]];
  const low = y1 - y0 <= 0.3 ? slab : blocks;
  faces.forEach(([ax, az, bx, bz], side) => {
    const from = Math.max(y0, hidden[side]);
    if (from >= y1 - 1e-6) return;
    const width = Math.hypot(bx - ax, bz - az);
    // O símbolo ocupa um metro, com o alto dele no alto da pedra.
    const drawn = symbols.includes(side);
    const lift = drawn ? 1 - y1 : 0;
    const u0 = drawn ? 0.5 - width / 2 : ax !== bx ? Math.min(ax, bx) : Math.min(az, bz);
    const uvs: UV[] = [[u0, from + lift], [u0 + width, from + lift], [u0 + width, y1 + lift], [u0, y1 + lift]];
    const corners = (bottom: number, high: number): [Vector3, Vector3, Vector3, Vector3] => [v3(ax, bottom, az), v3(bx, bottom, bz), v3(bx, high, bz), v3(ax, high, az)];
    if (drawn && from < y1 - 1) {
      // Abaixo do painel, a pedra segue lisa.
      const mid = y1 - 1;
      b.quad(...corners(mid, y1), symbol, { uvs: [[u0, 0], [u0 + width, 0], [u0 + width, 1], [u0, 1]] });
      b.quad(...corners(from, mid), blocks, { uvs: [[u0, from], [u0 + width, from], [u0 + width, mid], [u0, mid]] });
    } else b.quad(...corners(from, y1), drawn ? symbol : low, { uvs });
  });
  const paint = top === 'slab' ? slab : blocks;
  b.quad(v3(x0, y1, z1), v3(x1, y1, z1), v3(x1, y1, z0), v3(x0, y1, z0), paint);
  // A verga se vê por baixo.
  if (hidden.every((up) => up === -Infinity) && y0 > 0.5) b.quad(v3(x0, y0, z0), v3(x1, y0, z0), v3(x1, y0, z1), v3(x0, y0, z1), slab);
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
