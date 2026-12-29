import type { Vector3 } from 'three';
import { lerp } from '../../core/math';
import { v3, type MeshBuilder, type UV } from '../../core/mesh-builder';
import { REGION_LOOKS } from '../soil-looks';
import { HEAT } from '../../world/heat';
import { ISLANDS, type LavaRun, type Point } from '../../world/islands';
import { LAND, type Land } from '../../world/land';
import { liveHeat, type LavaPiece } from '../../world/lava';
import { LAVA_TILE } from './piece-material';
import { islandPaint, type IslandPiece, type PieceLevel } from './piece';

/** Quanto a lava fica acima do terreno, em metros: a malha pende para ela na profundidade (`piece-material.ts`). */
const LIFT = 0.05;
/** Quanto a beira reta de um arco se afasta dele, e quanto uma face se afasta do chão, de perto e ao longe. */
const ROUNDNESS = 0.04;
const FLATNESS = [0.1, 0.3] as const;
/** Passo com que se procuram as dobras do chão ao longo de uma faixa, em metros, e a menor aresta que se divide. */
const STEP = 0.5;
const SHORTEST = 1;
/** Largura das faixas em que ela se divide, em metros. */
const BAND = 1.6;
/** Cada peça conta a textura a partir de um múltiplo disto, em metros: as placas do shader se repetem nesse passo. */
const TILE = LAVA_TILE;

type Triangle = readonly [Point, Point, Point];

/** Um trecho, em metros a partir do centro da ilha: uma faixa de cada lado do eixo, com as quebras onde o chão dobra, e as pontas redondas. */
function outline([from, to]: LavaPiece['ends'], width: number, heightAt: (x: number, z: number) => number, flatness: number): Triangle[] {
  const half = width / 2;
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dz);
  const start = length === 0 ? 0 : Math.atan2(dz, dx) + Math.PI / 2;
  const slices = Math.max(4, Math.ceil(Math.PI / (2 * Math.acos(1 - ROUNDNESS / half))));
  const rim = ([x, z]: Point, turn: number): Point => [x + Math.cos(turn) * half, z + Math.sin(turn) * half];
  const triangles: Triangle[] = [];
  // Meia volta em cada ponta: juntas, são o círculo de um lago.
  for (const [end, first] of [[from, start], [to, start + Math.PI]] as const) {
    for (let i = 0; i < slices; i++) triangles.push([end, rim(end, first + (Math.PI * (i + 1)) / slices), rim(end, first + (Math.PI * i) / slices)]);
  }
  if (length === 0) return triangles;

  // Linhas ao longo dela, de uma beira à outra.
  const across = 2 * Math.ceil(half / BAND);
  const lines = Array.from({ length: across + 1 }, (_, i): readonly [Point, Point] => {
    const off = half * (1 - (2 * i) / across);
    return [[from[0] + Math.cos(start) * off, from[1] + Math.sin(start) * off], [to[0] + Math.cos(start) * off, to[1] + Math.sin(start) * off]];
  });
  const at = (line: number, t: number): Point => [lerp(lines[line][0][0], lines[line][1][0], t), lerp(lines[line][0][1], lines[line][1][1], t)];
  const steps = Math.ceil(length / STEP);
  const heights = lines.map((_, line) => Array.from({ length: steps + 1 }, (_, k) => heightAt(...at(line, k / steps))));
  const straight = (a: number, b: number): boolean =>
    heights.every((line) => line.slice(a + 1, b).every((height, k) => Math.abs(height - lerp(line[a], line[b], (k + 1) / (b - a))) <= flatness));
  for (let a = 0; a < steps; ) {
    let b = a + 1;
    while (b < steps && straight(a, b + 1)) b++;
    for (let side = 0; side < across; side++) {
      const [p, q, r, s] = [at(side, a / steps), at(side, b / steps), at(side + 1, b / steps), at(side + 1, a / steps)];
      triangles.push([p, q, r], [p, r, s]);
    }
    a = b;
  }
  return triangles;
}

const sizeOf = (p: Point, q: Point, r: Point): number => Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));

/** O que sobra de um polígono do lado de `nx, nz` da reta que passa em `at`. */
function clip(polygon: readonly Point[], at: Point, nx: number, nz: number): Point[] {
  const side = ([x, z]: Point): number => (x - at[0]) * nx + (z - at[1]) * nz;
  return polygon.flatMap((p, i): Point[] => {
    const q = polygon[(i + 1) % polygon.length];
    const [a, b] = [side(p), side(q)];
    const cross: Point[] = a * b < 0 ? [[lerp(p[0], q[0], a / (a - b)), lerp(p[1], q[1], a / (a - b))]] : [];
    return a >= 0 ? [p, ...cross] : cross;
  });
}

/** Direções unitárias do trecho anterior e do seguinte de uma linha; `null` nas pontas dela. */
function neighbours({ points }: LavaRun, [from, to]: LavaPiece['ends']): readonly [before: Point | null, own: Point, after: Point | null] {
  const toward = (a: Point | undefined, b: Point | undefined): Point | null => {
    if (!a || !b || a === b) return null;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  };
  const i = points.findIndex((point, k) => point === from && (points.length === 1 || points[k + 1] === to));
  return [toward(points[i - 1], from), toward(from, to) ?? [0, 0], toward(to, points[i + 2])];
}

/** Um trecho de lava viva desenhado: o mesmo contorno do que fere, colado ao terreno. */
export function drawnLava(piece: LavaPiece, { terrainAt }: Pick<Land, 'terrainAt'> = LAND): IslandPiece {
  const { run, ends, heading, x: px, y: py, z: pz } = piece;
  // O centro da ilha, de onde partem as linhas.
  const center = { x: px - (ends[0][0] + ends[1][0]) / 2, z: pz - (ends[0][1] + ends[1][1]) / 2 };
  const own: LavaRun = { points: ends[0] === ends[1] ? [ends[0]] : ends, width: run.width };
  // Onde dois trechos se cobrem, o calor é o do mais quente nos dois: nenhum pisca sobre o outro.
  const all = [own, ...(ISLANDS.find(({ id }) => id === piece.island)?.lava ?? [])];
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const heightAt = (x: number, z: number): number => terrainAt(center.x + x, center.z + z);

  const build = (b: MeshBuilder, level: PieceLevel): void => {
    const paint = islandPaint('lavaFlow', REGION_LOOKS.embers.soils.lava!.color);
    const [u0, v0] = [px - center.x, pz - center.z].map((at) => TILE * Math.round(at / TILE));
    const flatness = FLATNESS[level === 0 ? 0 : 1];
    const [before, along, after] = neighbours(run, ends);
    // Nas faixas, as dobras já caem entre as faces; nas pontas e nos lagos, a face se divide. A decisão é só da aresta: as duas faces que a dividem fazem o mesmo, e não há fresta.
    const folds = new Map<string, boolean>();
    const folded = (a: Point, c: Point): boolean => {
      const key = a[0] < c[0] || (a[0] === c[0] && a[1] < c[1]) ? `${a}|${c}` : `${c}|${a}`;
      let fold = folds.get(key);
      if (fold === undefined) {
        const length = Math.hypot(c[0] - a[0], c[1] - a[1]);
        const [from, to, steps] = [heightAt(...a), heightAt(...c), Math.ceil(length)];
        fold = false;
        for (let i = 1; i < steps && length > SHORTEST && !fold; i++) {
          const t = i / steps;
          fold = Math.abs(heightAt(lerp(a[0], c[0], t), lerp(a[1], c[1], t)) - lerp(from, to, t)) > flatness;
        }
        folds.set(key, fold);
      }
      return fold;
    };
    const place = ([x, z]: Point): Vector3 => {
      const [ex, ez] = [center.x + x - px, center.z + z - pz];
      return v3(ex * cos + ez * sin, heightAt(x, z) + LIFT - py, ez * cos - ex * sin);
    };
    const uv = ([x, z]: Point): UV => [x - u0, z - v0];
    const middle = (a: Point, c: Point): Point => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    const lay = ([p, q, r]: Triangle): void => {
      if (sizeOf(p, q, r) < 1e-3) return;
      const sides = [[p, q, r], [q, r, p], [r, p, q]] as const;
      const split = sides.filter(([a, c]) => folded(a, c));
      if (split.length === 0) {
        b.tri(place(p), place(q), place(r), paint, { uvs: [uv(p), uv(q), uv(r)] });
      } else if (split.length === 3) {
        const [pq, qr, rp] = [middle(p, q), middle(q, r), middle(r, p)];
        for (const next of [[p, pq, rp], [pq, q, qr], [rp, qr, r], [pq, qr, rp]] as const) lay(next);
      } else {
        // Uma por vez, a mais comprida: a outra continua marcada.
        const [a, c, d] = split.reduce((one, two) => (Math.hypot(two[1][0] - two[0][0], two[1][1] - two[0][1]) > Math.hypot(one[1][0] - one[0][0], one[1][1] - one[0][1]) ? two : one));
        const half = middle(a, c);
        lay([a, half, d]);
        lay([half, c, d]);
      }
    };
    for (const triangle of outline(ends, run.width, heightAt, flatness)) {
      let polygon: Point[] = [...triangle];
      // Numa quina, cada trecho vai até a reta entre os dois.
      if (before) polygon = clip(polygon, ends[0], before[0] + along[0], before[1] + along[1]);
      if (after) polygon = clip(polygon, ends[1], -after[0] - along[0], -after[1] - along[1]);
      for (let i = 2; i < polygon.length; i++) lay([polygon[0], polygon[i - 1], polygon[i]]);
    }
  };

  /** Na beira, o arredondamento não pode apagar as pregas. */
  const heat = ({ x, z }: Vector3): number => Math.max(HEAT.live, liveHeat(all, px - center.x + x * cos - z * sin, pz - center.z + x * sin + z * cos));
  return { ...piece, build, heat };
}
