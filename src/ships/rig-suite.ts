import { Box3, Vector3, type BufferAttribute, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { HullShape } from './hull-shape';
import { buildShip } from './index';
import { PART_ATTRIBUTE } from './part-poses';
import { FURLED_ATTRIBUTE, JIB_PART, splintPart, yardsPart } from './parts/context';
import type { ShipUserData } from './build-ship';
import { MAX_FILL, SAIL_BULGE_ATTRIBUTE, SAIL_FLAT_ATTRIBUTE, sailPoint, yardTurn } from './sail-shape';
import type { ShipConfig } from './types';

/**
 * Colisões do mastreamento: velas, vergas e retrancas de cada mastro, em todos os ângulos de 5 em
 * 5 graus, contra tudo o que é fixo e contra as dos outros mastros. Um arquivo de teste por navio,
 * para rodarem em paralelo.
 */

const STEP = (5 * Math.PI) / 180;
const OPENINGS = [1, 0.5, 0] as const;

/** Triângulos soltos, com a caixa de cada um: [x, y, z] × 3 e [mín, máx]. */
interface Soup {
  readonly points: Float64Array;
  readonly boxes: Float64Array;
  readonly count: number;
  readonly bounds: Box3;
}

function soup(vertices: readonly Vector3[]): Soup {
  const count = vertices.length / 3;
  const points = new Float64Array(count * 9);
  const boxes = new Float64Array(count * 6);
  vertices.forEach((p, i) => p.toArray(points, i * 3));
  for (let t = 0; t < count; t++) {
    for (let axis = 0; axis < 3; axis++) {
      const [a, b, c] = [points[t * 9 + axis], points[t * 9 + 3 + axis], points[t * 9 + 6 + axis]];
      boxes[t * 6 + axis] = Math.min(a, b, c);
      boxes[t * 6 + 3 + axis] = Math.max(a, b, c);
    }
  }
  return { points, boxes, count, bounds: new Box3().setFromPoints([...vertices]) };
}

/** Se o segmento (p + d·t, 0 ≤ t ≤ 1) fura o triângulo `o` de `m` (Möller-Trumbore). */
function pierces(px: number, py: number, pz: number, dx: number, dy: number, dz: number, m: Float64Array, o: number): boolean {
  const [ax, ay, az] = [m[o], m[o + 1], m[o + 2]];
  const [ex, ey, ez] = [m[o + 3] - ax, m[o + 4] - ay, m[o + 5] - az];
  const [fx, fy, fz] = [m[o + 6] - ax, m[o + 7] - ay, m[o + 8] - az];
  const [hx, hy, hz] = [dy * fz - dz * fy, dz * fx - dx * fz, dx * fy - dy * fx];
  const det = ex * hx + ey * hy + ez * hz;
  if (Math.abs(det) < 1e-12) return false;
  const [sx, sy, sz] = [px - ax, py - ay, pz - az];
  const u = (sx * hx + sy * hy + sz * hz) / det;
  if (u < 0 || u > 1) return false;
  const [qx, qy, qz] = [sy * ez - sz * ey, sz * ex - sx * ez, sx * ey - sy * ex];
  const v = (dx * qx + dy * qy + dz * qz) / det;
  if (v < 0 || u + v > 1) return false;
  const t = (fx * qx + fy * qy + fz * qz) / det;
  return t >= 0 && t <= 1;
}

const edgesPierce = (a: Float64Array, i: number, b: Float64Array, j: number): boolean => {
  for (let k = 0; k < 3; k++) {
    const [p, q] = [i + k * 3, i + ((k + 1) % 3) * 3];
    if (pierces(a[p], a[p + 1], a[p + 2], a[q] - a[p], a[q + 1] - a[p + 1], a[q + 2] - a[p + 2], b, j)) return true;
  }
  return false;
};

/** Primeiro ponto em que duas sopas se tocam. */
function touch(a: Soup, b: Soup): Vector3 | null {
  if (!a.bounds.intersectsBox(b.bounds)) return null;
  const [A, B] = [a.boxes, b.boxes];
  const { min, max } = b.bounds;
  for (let i = 0; i < a.count; i++) {
    const o = i * 6;
    if (A[o] > max.x || A[o + 3] < min.x || A[o + 1] > max.y || A[o + 4] < min.y || A[o + 2] > max.z || A[o + 5] < min.z) continue;
    for (let j = 0; j < b.count; j++) {
      const q = j * 6;
      if (A[o] > B[q + 3] || A[o + 3] < B[q] || A[o + 1] > B[q + 4] || A[o + 4] < B[q + 1] || A[o + 2] > B[q + 5] || A[o + 5] < B[q + 2]) continue;
      if (edgesPierce(a.points, i * 9, b.points, j * 9) || edgesPierce(b.points, j * 9, a.points, i * 9)) return new Vector3().fromArray(b.points, j * 9);
    }
  }
  return null;
}

/** O mastreamento de um navio, pronto para girar. */
export function rigOf(config: ShipConfig) {
  const shape = new HullShape(config);
  const ship = buildShip(config);
  const { poses } = (ship.userData as ShipUserData).parts;
  const attributesOf = (name: string) => (ship.getObjectByName(name) as Mesh).geometry.attributes as Record<string, BufferAttribute>;
  const partOf = (name: string, i: number) => poses.names[attributesOf(name)[PART_ATTRIBUTE].getX(i)];
  const at = (attribute: BufferAttribute, i: number) => new Vector3().fromBufferAttribute(attribute, i);

  /** Tudo o que o pano de uma peça pode ocupar com a abertura dada: inflado, murcho e tremulando para os dois lados. */
  const cloth = (part: string, open: number): Vector3[] => {
    const sails = attributesOf('sails');
    const square = config.masts.some((mast, i) => part === yardsPart(i) && mast.sails[0].type === 'square');
    const shapes = open === 0 ? [[0, 0]] : [[MAX_FILL, 0], [0, 1], [0, -1], ...(square ? [] : [[-MAX_FILL, 0]])];
    const own = Array.from({ length: sails.position.count }, (_, i) => i).filter((i) => partOf('sails', i) === part);
    return shapes.flatMap(([fill, wave]) =>
      own.map((i) => {
        const [bulge, flat] = [sails[SAIL_BULGE_ATTRIBUTE], sails[SAIL_FLAT_ATTRIBUTE]];
        const vertex = { bulge: at(bulge, i), flat: at(flat, i), flutter: bulge.getW(i), phase: flat.getW(i) };
        return at(sails[FURLED_ATTRIBUTE], i).lerp(sailPoint(at(sails.position, i), vertex, fill, wave), open);
      }),
    );
  };
  const spars = (part: string): Vector3[] => {
    const { position } = attributesOf('moving');
    return Array.from({ length: position.count }, (_, i) => i).filter((i) => partOf('moving', i) === part).map((i) => at(position, i));
  };

  const angles = config.masts.map(({ swing }) => {
    const n = Math.round(swing / STEP);
    return Array.from({ length: 2 * n + 1 }, (_, k) => (k - n) * STEP);
  });
  /** [mastro][abertura][ângulo]. */
  const masts = config.masts.map((mast, m) =>
    OPENINGS.map((open) => {
      const rest = [...cloth(yardsPart(m), open), ...spars(yardsPart(m)), ...spars(splintPart(m))];
      return angles[m].map((angle) => soup(rest.map((p) => p.clone().applyMatrix4(yardTurn(mast, shape.z(mast.s), angle)))));
    }),
  );
  const jib = config.jib ? OPENINGS.map((open) => soup(cloth(JIB_PART, open))) : [];

  /** Peças fixas acima do convés, sem o mastro `m`, em volta do qual as velas giram. */
  const solidsAround = (m: number): Soup => {
    const { z, radius } = { z: shape.z(config.masts[m].s), radius: config.masts[m].radius + 0.02 };
    const list: Vector3[] = [];
    const lowest = Math.min(...masts[m].flat().map((s) => s.bounds.min.y));
    for (const name of ['hull', 'moving']) {
      const { position } = attributesOf(name);
      for (let i = 0; i < position.count; i += 3) {
        // Giram com as velas, e entram com elas.
        if (name === 'moving' && /^(yards|splint)_/.test(partOf(name, i))) continue;
        const triangle = [at(position, i), at(position, i + 1), at(position, i + 2)];
        if (triangle.every((p) => p.y < lowest) || triangle.every((p) => Math.hypot(p.x, p.z - z) < radius)) continue;
        list.push(...triangle);
      }
    }
    return soup(list);
  };
  /** Cabos com as duas pontas no navio, como triângulos sem largura. */
  const ropes = (() => {
    const { position } = attributesOf('rigging');
    const list: Vector3[] = [];
    for (let i = 0; i < position.count; i += 2) {
      if (partOf('rigging', i) !== 'ship' || partOf('rigging', i + 1) !== 'ship') continue;
      list.push(at(position, i), at(position, i + 1), at(position, i + 1));
    }
    return soup(list);
  })();
  return { shape, masts, angles, jib, solidsAround, ropes };
}

const degrees = (angle: number): string => `${Math.round((angle * 180) / Math.PI)}°`;
const where = (p: Vector3): string => `(${p.toArray().map((c) => c.toFixed(1)).join(', ')})`;

export function rigSuite(config: ShipConfig): void {
  describe(`mastreamento: ${config.name}`, () => {
    const { shape, masts, angles, jib, solidsAround, ropes } = rigOf(config);
    const each = (m: number, check: (sail: Soup, label: string) => string | null): string[] =>
      masts[m].flatMap((byAngle, o) => byAngle.flatMap((sail, a) => check(sail, `mastro ${m} a ${degrees(angles[m][a])}, abertura ${OPENINGS[o]}`) ?? []));
    const hits = (sail: Soup, other: Soup, label: string) => {
      const p = touch(sail, other);
      return p && `${label}: ${where(p)}`;
    };

    it('girando, nenhuma vela nem verga toca peça ou cabo fixo', () => {
      config.masts.forEach((_, m) => {
        const solids = solidsAround(m);
        expect(each(m, (sail, label) => hits(sail, solids, `${label}, peça`))).toEqual([]);
        expect(each(m, (sail, label) => hits(sail, ropes, `${label}, cabo`))).toEqual([]);
      });
    });

    it('a bujarrona fica livre das velas e das peças', () => {
      jib.forEach((sail, o) => {
        config.masts.forEach((_, m) => expect(each(m, (yards, label) => hits(yards, sail, `${label}, bujarrona ${OPENINGS[o]}`))).toEqual([]));
        const foremast = config.masts.reduce((best, mast, i) => (mast.s > config.masts[best].s ? i : best), 0);
        expect(hits(sail, solidsAround(foremast), 'bujarrona, peça')).toBeNull();
      });
    });

    it('velas de mastros vizinhos nunca se tocam, em qualquer combinação de ângulos e aberturas', () => {
      const order = config.masts.map((_, i) => i).sort((a, b) => config.masts[a].s - config.masts[b].s);
      const found: string[] = [];
      for (let k = 0; k + 1 < order.length; k++) {
        const [a, b] = [order[k], order[k + 1]];
        masts[a].forEach((aftSails, oa) =>
          masts[b].forEach((foreSails, ob) =>
            aftSails.forEach((aft, i) =>
              foreSails.forEach((fore, j) => {
                const p = touch(aft, fore);
                if (p) found.push(`${a} a ${degrees(angles[a][i])} (${OPENINGS[oa]}) e ${b} a ${degrees(angles[b][j])} (${OPENINGS[ob]}): ${where(p)}`);
              }),
            ),
          ),
        );
      }
      expect(found).toEqual([]);
    });

    it('em todo o giro, as velas ficam a 0,30 m do convés e fora do volume do timoneiro', () => {
      const helm = { y: shape.deckY(config.helm.s), z: shape.z(config.helm.s) };
      const helmsman = new Box3(new Vector3(-0.85, helm.y, helm.z - 0.55), new Vector3(0.85, helm.y + 2.25, helm.z + 0.95));
      config.masts.forEach((_, m) => {
        const bad = each(m, (sail, label) => {
          const p = new Vector3();
          for (let i = 0; i < sail.count * 3; i++) {
            p.fromArray(sail.points, i * 3);
            const s = shape.sAtZ(p.z);
            if (s >= 0 && s <= 1 && Math.abs(p.x) < shape.halfWidthAt(s, shape.deckY(s)) && p.y - shape.deckY(s) < 0.3) return `${label}: convés em ${where(p)}`;
          }
          const box = soup(boxFaces(helmsman));
          return hits(sail, box, `${label}, timoneiro`);
        });
        expect(bad).toEqual([]);
      });
    });
  });
}

/** Faces de uma caixa, em triângulos. */
function boxFaces({ min, max }: Box3): Vector3[] {
  const p = (x: number, y: number, z: number) => new Vector3(x ? max.x : min.x, y ? max.y : min.y, z ? max.z : min.z);
  const quads = [[[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]]];
  return quads.flatMap((q) => [0, 1, 2, 0, 2, 3].map((i) => p(q[i][0], q[i][1], q[i][2])));
}
