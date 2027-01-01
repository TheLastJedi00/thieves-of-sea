import type { Vector3 } from 'three';
import { clamp } from '../../core/math';
import type { NavBlock } from '../../player/nav';

/** Rumos espalhados por igual em toda a volta. */
const RAYS = Array.from({ length: 40 }, (_, k): readonly [number, number, number] => {
  const y = 1 - (2 * k + 1) / 40;
  const r = Math.sqrt(1 - y * y);
  const turn = 0.3 + k * Math.PI * (3 - Math.sqrt(5));
  return [r * Math.cos(turn), y, r * Math.sin(turn)];
});
/** Luz que o chão devolve, para o que olha para baixo. */
const BOUNCE = 0.5;
/** Até onde uma parede tapa o céu, e a que distância da face se mede. */
const REACH = 9;
const AWAY = 0.12;

/** Se o raio entra na caixa antes de `REACH`. Quem já está dentro dela não conta. Sem listas: roda um milhão de vezes por posto. */
function hits({ x0, x1, y0, y1, z0, z1 }: NavBlock, x: number, y: number, z: number, dx: number, dy: number, dz: number): boolean {
  // Nenhum rumo é paralelo a um eixo.
  const ax = (x0 - x) / dx, bx = (x1 - x) / dx, ay = (y0 - y) / dy, by = (y1 - y) / dy, az = (z0 - z) / dz, bz = (z1 - z) / dz;
  const near = Math.max(ax < bx ? ax : bx, ay < by ? ay : by, az < bz ? az : bz);
  return near > 0 && near < Math.min(REACH, ax < bx ? bx : ax, ay < by ? by : ay, az < bz ? bz : az);
}

/** Quanto céu se vê de um ponto da construção, de 0 a 1, na direção `n`, com as caixas dela no caminho. */
export function skyUnder(blocks: readonly NavBlock[], p: Readonly<Vector3>, n: Readonly<Vector3>): number {
  const [x, y, z] = [p.x + n.x * AWAY, p.y + n.y * AWAY, p.z + n.z * AWAY];
  const close = blocks.filter((b) => b.x0 < x + REACH && b.x1 > x - REACH && b.y0 < y + REACH && b.y1 > y - REACH && b.z0 < z + REACH && b.z1 > z - REACH);
  if (close.length === 0) return n.y < 0 ? 1 + n.y * (1 - BOUNCE) : 1;
  let [open, whole] = [0, 0];
  for (const ray of RAYS) {
    const facing = ray[0] * n.x + ray[1] * n.y + ray[2] * n.z;
    if (facing <= 0.05) continue;
    const light = facing * (ray[1] < 0 ? BOUNCE : 1);
    whole += light;
    if (!close.some((block) => hits(block, x, y, z, ray[0], ray[1], ray[2]))) open += light;
  }
  return clamp(open / whole, 0, 1) * (n.y < 0 ? 1 + n.y * (1 - BOUNCE) : 1);
}
