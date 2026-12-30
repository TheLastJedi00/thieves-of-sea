import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { isOver, JUT, massifsOf } from '../../world/cliffs';
import { landWith } from '../../world/land';
import { cliffPieces, type CliffPiece } from '../../world/pieces/cliff';
import { CRAG_ISLE } from '../../world/sample-crags';
import { settled } from '../retreat';
import { finish } from '../../world/work-queue';
import { packPiece } from './packed-mesh';
import { drawnPiece } from './drawn-piece';
import { PIECE_LEVELS, type PieceLevel } from './piece';
import { expectSound, meshOf, rayOn, trianglesOf } from './piece-suite';

const land = landWith([CRAG_ISLE]);
/** A mesma ilha com os nós a cada 4 m. */
const WIDE = { ...CRAG_ISLE, id: 'paredoes-largos', radius: 230 };
const walls = cliffPieces(CRAG_ISLE, land);
const wide = cliffPieces(WIDE, landWith([WIDE]));
const masses = massifsOf(CRAG_ISLE).flatMap((massif) => massif.masses);

const pointsOf = (geometry: BufferGeometry): Vector3[] => {
  const position = geometry.getAttribute('position');
  return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i));
};
/** Do espaço da peça para o da ilha. */
const toIsle = ({ x, y, z, heading }: CliffPiece, p: Vector3): Vector3 =>
  new Vector3(x + p.x * Math.cos(heading) - p.z * Math.sin(heading) - CRAG_ISLE.x, y + p.y, z + p.x * Math.sin(heading) + p.z * Math.cos(heading) - CRAG_ISLE.z);

describe('paredões desenhados', () => {
  it.each(PIECE_LEVELS)('nível %i: malha sã, textura a 64 px/m e nada além da saliência máxima', (level) => {
    for (const wall of [...walls, ...wide]) {
      const geometry = meshOf(wall, level);
      expectSound(geometry);
      expect(Math.min(...pointsOf(geometry).map(({ x }) => x)), wall.id).toBeGreaterThan(-JUT - 1e-4);
    }
  });

  it.each(PIECE_LEVELS)('nível %i: nenhuma fresta em volta dos maciços, nem nas quinas', (level) => {
    const whole = new BufferGeometry();
    whole.setAttribute('position', new Float32BufferAttribute(walls.flatMap((wall) => pointsOf(meshOf(wall, level)).flatMap((p) => toIsle(wall, p).toArray())), 3));
    const ray = rayOn(whole);
    const open: string[] = [];
    for (const mass of masses) {
      mass.sides.forEach((side, i) => {
        if (!side.wall) return;
        const before = mass.sides[(i + mass.sides.length - 1) % mass.sides.length];
        const length = Math.hypot(side.bx - side.ax, side.bz - side.az);
        const out = [(side.bz - side.az) / length, -(side.bx - side.ax) / length];
        const last = Math.hypot(before.bx - before.ax, before.bz - before.az);
        const corner = [out[0] + (before.bz - before.az) / last, out[1] - (before.bx - before.ax) / last];
        for (const [t, [nx, nz]] of [[0, corner], [0.02, out], [0.33, out], [0.5, out], [0.8, out], [0.98, out]] as const) {
          const size = Math.hypot(nx, nz);
          const [x, z] = [side.ax + (side.bx - side.ax) * t, side.az + (side.bz - side.az) * t];
          // Onde outro maciço cobre a parede, não há o que ver.
          if (masses.some((other) => other !== mass && isOver(other, x + (nx / size) * 0.5, z + (nz / size) * 0.5))) continue;
          for (let y = Math.max(0, land.terrainAt(CRAG_ISLE.x + x + 3 * (nx / size), CRAG_ISLE.z + z + 3 * (nz / size))) + 0.3; y < mass.height - 0.05; y += 2.3) {
            // Bem na aresta comum a duas peças, o raio pode errar as duas: um centímetro para cada lado.
            const at = (away: number, side: number): Vector3 => new Vector3(x + (nx * away - nz * side) / size, y, z + (nz * away + nx * side) / size);
            const hit = Math.max(ray(at(5, 0.01), at(-1, 0.01)), ray(at(5, -0.01), at(-1, -0.01)));
            if (hit > 5.6) open.push(`(${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) a ${hit.toFixed(1)} m`);
          }
        }
      });
    }
    expect(open).toEqual([]);
  });

  it('o contorno do topo é o mesmo nos três níveis, a menos de meio metro', () => {
    for (const wall of walls) {
      const { length, top } = wall.rock;
      const rims = PIECE_LEVELS.map((level) => {
        const ray = rayOn(meshOf(wall, level));
        return Array.from({ length: 12 }, (_, i) => ray(new Vector3(-6, top - 0.5 - wall.y, length / 2 - (length * (i + 0.5)) / 12), new Vector3(0, top - 0.5 - wall.y, length / 2 - (length * (i + 0.5)) / 12)));
      });
      for (const rim of rims.slice(1)) rim.forEach((far, i) => expect(Math.abs(far - rims[0][i]), wall.id).toBeLessThan(0.5));
    }
  });

  it.each(PIECE_LEVELS)('nível %i: nas quinas, as duas faces têm o mesmo perfil', (level) => {
    /** Vértices de uma ponta da face, de baixo para cima, no espaço da ilha. */
    const rim = (wall: CliffPiece, end: 0 | 1): Vector3[] => {
      const { length, line } = wall.rock;
      const slant = line.face[end] / JUT;
      const found = pointsOf(meshOf(wall, level)).filter((p) => p.x < -0.1 && Math.abs(p.z - (end === 0 ? length / 2 - slant * p.x : -length / 2 + slant * p.x)) < 1e-3);
      return found.map((p) => toIsle(wall, p)).sort((p, q) => p.y - q.y);
    };
    const at = (line: readonly Vector3[], y: number): Vector3 => {
      const i = Math.max(1, line.findIndex((p) => p.y > y));
      const [p, q] = [line[i - 1], line[i]];
      return p.clone().lerp(q, q.y - p.y < 1e-6 ? 0 : (y - p.y) / (q.y - p.y));
    };
    let corners = 0;
    for (const wall of walls) {
      const next = walls.find((other) => other !== wall && other.rock.line.mass === wall.rock.line.mass && Math.hypot(other.rock.line.a[0] - wall.rock.line.b[0], other.rock.line.a[1] - wall.rock.line.b[1]) < 0.05);
      if (!next || wall.rock.line.face[1] <= 0) continue;
      const [one, two] = [rim(wall, 1), rim(next, 0)];
      for (let y = Math.max(wall.rock.bottom, next.rock.bottom) + 0.1; y < wall.rock.top - 0.05; y += 0.31) expect(at(one, y).distanceTo(at(two, y)), `${wall.id} a ${y.toFixed(1)} m`).toBeLessThan(0.08);
      corners++;
    }
    expect(corners).toBeGreaterThan(8);
  });

  it('junto do pé, longe das quinas, a rocha está onde o corpo para', () => {
    for (const wall of walls) {
      const { length, foot } = wall.rock;
      const ray = rayOn(meshOf(wall, 0));
      for (let along = 9; along < length - 9; along += 1.7) {
        const y = foot + 1 - wall.y;
        expect(ray(new Vector3(-6, y, length / 2 - along), new Vector3(0, y, length / 2 - along)), wall.id).toBeLessThan(6 - JUT + 0.45);
      }
    }
  });

  it('a beirada acaba na face do trecho vizinho, sem sobrar aba nas quinas', () => {
    for (const wall of walls) {
      const { top, line } = wall.rock;
      for (const p of pointsOf(meshOf(wall, 0)).filter((p) => Math.abs(p.y + wall.y - top) < 1e-3)) {
        const { x, z } = toIsle(wall, p);
        if (isOver(line.mass, x, z)) continue;
        const away = Math.min(...line.mass.sides.map(({ ax, az, bx, bz }) => Math.abs(((x - ax) * (bz - az) - (z - az) * (bx - ax)) / Math.hypot(bx - ax, bz - az))));
        expect(away, wall.id).toBeLessThan(JUT + 1e-3);
      }
    }
  });

  it('o forro do topo não sai do maciço nem aparece por cima do platô', () => {
    for (const wall of walls) {
      for (const level of PIECE_LEVELS) {
        const lining = pointsOf(meshOf(wall, level)).filter((p) => p.x > 0.1 && p.y + wall.y < wall.rock.top - 0.1);
        for (const p of lining) {
          const { x, z } = toIsle(wall, p);
          const away = Math.min(...wall.rock.line.mass.sides.map(({ ax, az, bx, bz }) => {
            const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
            return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t);
          }));
          expect(isOver(wall.rock.line.mass, x, z) || away < 0.2, `${wall.id}: ${x}, ${z}`).toBe(true);
          // Sempre debaixo do platô, com a ondulação toda para baixo.
          expect(p.y + wall.y, wall.id).toBeLessThan(land.terrainAt(CRAG_ISLE.x + x, CRAG_ISLE.z + z) + (away < 6.5 || !isOver(wall.rock.line.mass, x, z) ? 100 : 0));
        }
      }
    }
  });

  it('cabe no buffer, e o preço por volta de parede segue a distância', () => {
    const metres = walls.reduce((sum, wall) => sum + wall.rock.length, 0);
    const cost = PIECE_LEVELS.map((level: PieceLevel) => walls.reduce((sum, wall) => sum + trianglesOf(meshOf(wall, level)), 0));
    console.info(`Paredes de ${metres.toFixed(0)} m, de 14 a 56 m de altura: ${cost.join(' / ')} triângulos nos três níveis`);
    expect(cost[0] / metres).toBeLessThan(5);
    expect(cost[1] / metres).toBeLessThan(2);
    expect(cost[2] / metres).toBeLessThan(1);
    const packed = finish(packPiece(drawnPiece(walls[0])!));
    expect(packed.levels.every((level) => level.length > 0)).toBe(true);
  });
});

describe('terreno recuado', () => {
  /** Altura da malha com um vértice a cada `reach` nós, num ponto a partir do centro da ilha. */
  const coarse = (x: number, z: number, reach: number): number => {
    const step = 2;
    const node = (i: number, j: number): number => land.terrainAt(i * step, j * step);
    const [u, v] = [(CRAG_ISLE.x + x) / step / reach, (CRAG_ISLE.z + z) / step / reach];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const at = (di: number, dj: number): number => settled(node, (i + di) * reach, (j + dj) * reach, reach, step);
    const [s, t] = [u - i, v - j];
    const [corner, far, other] = [at(0, 0), at(1, 1), s > t ? at(1, 0) : at(0, 1)];
    return s > t ? corner + (other - corner) * s + (far - other) * t : corner + (far - other) * s + (other - corner) * t;
  };

  it.each([2, 4, 8, 16])('com um vértice a cada %i nós, a rampa fica atrás das paredes altas', (reach) => {
    const ahead: string[] = [];
    for (const wall of walls) {
      const { length, top, foot } = wall.rock;
      if (top - Math.max(0, foot) < (reach < 16 ? 1.4 : 0.5) * reach + 2) continue;
      for (let along = 1; along < length; along += 1.5) {
        const p = toIsle(wall, new Vector3(-JUT, 0, length / 2 - along));
        const height = coarse(p.x, p.z, reach);
        // Uma encosta que sobe até a parede continua onde estava.
        const real = Math.max(land.terrainAt(CRAG_ISLE.x + p.x, CRAG_ISLE.z + p.z), foot);
        if (height > real + 1.4 * reach + 1) ahead.push(`${wall.id}, a ${along} m: ${height.toFixed(1)} m, com o chão a ${real.toFixed(1)} m`);
      }
    }
    expect(ahead).toEqual([]);
  });
});
