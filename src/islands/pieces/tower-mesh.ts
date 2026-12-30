import { Color, type Vector3 } from 'three';
import { clamp } from '../../core/math';
import { v3, type MeshBuilder, type Paint, type UV } from '../../core/mesh-builder';
import { paint } from '../../ships/paints';
import { CHAMBER, DOOR, FLIGHT_THICK, HEARTH_RISE, PYRE, type TowerBox, type TowerFlight, type TowerPiece } from '../../world/pieces/tower';
import { HEAT } from '../../world/heat';
import { masonryPaint, type IslandPiece, type PieceLevel } from './piece';
import { watchMark } from './watch-mark';

/** Quanto o símbolo sai da parede. */
const RELIEF = 0.04;
/** Até onde o fogo do farol clareia as pedras, em metros. */
const FIRE_REACH = 7;

/** A torre desenhada, das mesmas caixas e lances que a colisão lê. */
export function drawnTower(piece: TowerPiece): IslandPiece {
  const { boxes, flights, stone, inner, tall, fire } = piece.plan;
  const [blocks, slab, step] = [masonryPaint('blocks', stone), masonryPaint('slab', new Color(stone).multiplyScalar(1.08)), masonryPaint('slab', new Color(stone).multiplyScalar(0.92))];

  const build = (b: MeshBuilder, level: PieceLevel): void => {
    const drawn = level === 2 ? boxes.filter(({ shell }) => shell) : boxes;
    for (const box of drawn) buildBox(b, box, drawn, blocks, slab);
    if (level === 2) return;
    for (const flight of flights) buildFlight(b, flight, level, step, blocks);
    const front = -inner - 0.5 - RELIEF;
    watchMark(b, ([u, v]) => v3(0.6 - 1.2 * u, DOOR.height + 0.35 + 1.2 * v, front));
    if (fire && level === 0) buildPyre(b);
  };

  /** Por dentro, o céu só entra pelo alto ou, no farol, pela porta, pelas seteiras e pelas janelas da câmara. */
  const sky = ({ x, y, z }: Vector3, n: Vector3): number => {
    const inside = Math.abs(x) < inner + 0.2 && Math.abs(z) < inner + 0.2 && y < tall;
    if (!inside) return n.y < -0.5 ? 0.45 : 0.72 + 0.28 * clamp((y + 0.2) / 1.6, 0, 1);
    if (!fire) return 0.42 + 0.5 * clamp(y / tall, 0, 1) - (n.y < -0.5 ? 0.2 : 0);
    if (y > CHAMBER - 0.05) return n.y < -0.5 ? 0.42 : 0.6;
    // Claro junto da porta, e na penumbra dali para cima.
    return 0.2 + 0.25 * clamp(1 - Math.hypot(x, z + inner) / 5, 0, 1) * clamp(1 - y / 4, 0, 1);
  };
  if (!fire) return { ...piece, build, sky, skyline: true };

  /** O clarão nas pedras da câmara, que o pulso do farol acende e apaga. */
  const heat = ({ x, y, z }: Vector3): number => {
    if (y < CHAMBER - 0.2 || y > tall + 0.05 || Math.max(Math.abs(x), Math.abs(z)) > inner + 0.05) return 0;
    const away = Math.hypot(x - fire[0], y - fire[1], z - fire[2]);
    return HEAT.warm - (HEAT.warm - HEAT.steam) * clamp((away - 0.9) / FIRE_REACH, 0, 1);
  };
  return { ...piece, build, sky, heat, skyline: true };
}

/** Caixa de pedra, sem as faces que outra caixa encobre por inteiro nem a parte de baixo das encobertas até certa altura. */
function buildBox(b: MeshBuilder, box: TowerBox, all: readonly TowerBox[], blocks: Paint, slab: Paint): void {
  const { x0, x1, z0, z1, y0, y1, top } = box;
  const near = (p: number, q: number): boolean => Math.abs(p - q) < 1e-6;
  const covers = (o: TowerBox, axis: 'x' | 'z'): boolean => (axis === 'x' ? o.x0 <= x0 + 1e-6 && o.x1 >= x1 - 1e-6 : o.z0 <= z0 + 1e-6 && o.z1 >= z1 - 1e-6);
  const thin = y1 - y0 <= 0.5 ? slab : blocks;
  const faces = [
    { a: [x0, z0], b: [x0, z1], axis: 'z', at: (o: TowerBox) => near(o.x1, x0) },
    { a: [x1, z1], b: [x1, z0], axis: 'z', at: (o: TowerBox) => near(o.x0, x1) },
    { a: [x1, z0], b: [x0, z0], axis: 'x', at: (o: TowerBox) => near(o.z1, z0) },
    { a: [x0, z1], b: [x1, z1], axis: 'x', at: (o: TowerBox) => near(o.z0, z1) },
  ] as const;
  for (const { a, b: c, axis, at } of faces) {
    let from = y0;
    for (const other of all) if (other !== box && at(other) && covers(other, axis) && other.y0 <= from + 1e-6) from = Math.max(from, other.y1);
    if (from >= y1 - 1e-6) continue;
    const u = axis === 'x' ? 0 : 1;
    // A textura segue de uma pedra à outra: a largura conta da origem da torre.
    const uvs: UV[] = [[a[u], from], [c[u], from], [c[u], y1], [a[u], y1]];
    b.quad(v3(a[0], from, a[1]), v3(c[0], from, c[1]), v3(c[0], y1, c[1]), v3(a[0], y1, a[1]), thin, { uvs });
  }
  const hidden = (y: number, over: boolean): boolean => all.some((o) => o !== box && near(over ? o.y0 : o.y1, y) && covers(o, 'x') && covers(o, 'z'));
  if (!hidden(y1, true)) b.quad(v3(x0, y1, z1), v3(x1, y1, z1), v3(x1, y1, z0), v3(x0, y1, z0), top === 'slab' ? slab : blocks);
  if (y0 > 0.5 && !hidden(y0, false)) b.quad(v3(x0, y0, z0), v3(x1, y0, z0), v3(x1, y0, z1), v3(x0, y0, z1), slab);
}

/** Lance de escada: piso, espelho e o lado do vão de cada degrau, com a pedra inclinada por baixo. De médio, uma rampa só. */
function buildFlight(b: MeshBuilder, { axis, from, to, wall, well, y0, y1, steps, solid }: TowerFlight, level: PieceLevel, tread: Paint, side: Paint): void {
  const count = level === 0 ? steps : 1;
  const at = (along: number, across: number, y: number): Vector3 => (axis === 'x' ? v3(along, y, across) : v3(across, y, along));
  // Visto de cima, o vão fica à direita de quem sobe: a ordem dos vértices é sempre a mesma.
  const under = (t: number): number => (solid ? 0 : y0 + (y1 - y0) * t - FLIGHT_THICK);
  for (let k = 0; k < count; k++) {
    const [s, t] = [k / count, (k + 1) / count];
    const [a, c] = [from + (to - from) * s, from + (to - from) * t];
    // Cada degrau fica a meia altura da rampa em que se pisa.
    const [low, high] = level === 0 ? [y0 + (y1 - y0) * t, y0 + (y1 - y0) * t] : [y0, y1];
    b.quad(at(a, wall, low), at(a, well, low), at(c, well, high), at(c, wall, high), tread);
    if (level === 0) b.quad(at(a, wall, low - (y1 - y0) / count), at(a, well, low - (y1 - y0) / count), at(a, well, low), at(a, wall, low), tread);
    const uvs: UV[] = [[a, under(s)], [c, under(t)], [c, high], [a, low]];
    b.quad(at(a, well, under(s)), at(c, well, under(t)), at(c, well, high), at(a, well, low), side, { uvs });
  }
  if (!solid) b.quad(at(to, wall, under(1)), at(to, well, under(1)), at(from, well, under(0)), at(from, wall, under(0)), tread);
}

/** Lenha empilhada em cruz no fogareiro, queimada por cima. */
function buildPyre(b: MeshBuilder): void {
  const [wood, burnt] = [paint('hullPaint', '#8a6a4a'), paint('hullPaint', '#4a4039')];
  const base = CHAMBER + HEARTH_RISE;
  for (let row = 0; row < 3; row++) {
    const y = base + 0.1 + 0.2 * row;
    const long = PYRE - 0.1 * row;
    for (const off of [-1, 0, 1]) {
      const across = off * (0.42 - 0.08 * row);
      const [p, q] = row % 2 ? [v3(-long, y, across), v3(long, y, across + 0.05 * off)] : [v3(across, y, -long), v3(across + 0.05 * off, y, long)];
      b.cylinder(p, q, 0.11, 0.1, 5, row === 2 ? burnt : wood, true);
    }
  }
}
