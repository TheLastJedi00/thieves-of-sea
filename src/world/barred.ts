import type { Vec3 } from '../player/nav';
import { JUT, massifsOf } from './cliffs';
import type { Island } from './islands';
import { needleAt } from './needles';

/**
 * Topos a que ninguém chega: as agulhas e os maciços `barred`. A parede sobe `rise` metros acima de todo piso
 * encostado nela, e nenhum piso mais alto que o topo fica a menos de `away` metros da beira: correndo, a maior queda a
 * que se sobrevive cobre 9,2 m.
 */
export const BARRED = { rise: 2, away: 10 } as const;
/** Até onde um piso ainda é encostado na parede: o corpo e um passo. */
const BESIDE = 1;

interface Top {
  readonly name: string;
  readonly height: number;
  /** Distância à beira da rocha, no plano; zero ou menos em cima dela. */
  away(x: number, z: number, y: number): number;
}

function topsOf(island: Island): Top[] {
  const needles = (island.needles ?? []).map((needle, i): Top => ({
    name: `agulha ${i + 1}`,
    height: needle.height,
    away(x, z, y) {
      const at = needleAt(needle, Math.min(y, needle.height));
      return Math.hypot(x - at.x, z - at.z) - at.radius;
    },
  }));
  const masses = massifsOf(island)
    .flatMap((massif) => massif.masses.filter(({ barred }) => barred))
    .map(({ sides, height }, i): Top => ({
      name: `rochedo sem acesso ${i + 1}`,
      height,
      away(x, z) {
        let [nearest, inside] = [Infinity, false];
        for (const { ax, az, bx, bz } of sides) {
          const [ex, ez, px, pz] = [bx - ax, bz - az, x - ax, z - az];
          if (az > z !== bz > z && px < (ex * pz) / ez) inside = !inside;
          const t = Math.min(1, Math.max(0, (px * ex + pz * ez) / (ex * ex + ez * ez)));
          nearest = Math.min(nearest, Math.hypot(px - ex * t, pz - ez * t));
        }
        return (inside ? -nearest : nearest) - JUT;
      },
    }));
  return [...needles, ...masses];
}

/** O que dá acesso a um topo que não devia ter, dados todos os lugares a que se chega, no mundo. Um aviso de cada tipo por topo. */
export function barredProblems(island: Island, reached: Iterable<Vec3>): string[] {
  const tops = topsOf(island);
  if (tops.length === 0) return [];
  const problems = new Map<string, string>();
  for (const { x, y, z } of reached) {
    const [px, pz] = [x - island.x, z - island.z];
    for (const { name, height, away } of tops) {
      if (y <= height - BARRED.rise) continue;
      const distance = away(px, pz, y);
      const kind = distance <= 0 ? 'chega-se ao topo' : y > height && distance < BARRED.away ? `piso mais alto a ${distance.toFixed(1)} m` : distance < BESIDE ? `parede de só ${(height - y).toFixed(1)} m` : null;
      const key = `${name}${kind?.slice(0, 6)}`;
      if (kind && !problems.has(key)) problems.set(key, `${name}: ${kind}, em (${px.toFixed(1)}, ${y.toFixed(1)}, ${pz.toFixed(1)})`);
    }
  }
  return [...problems.values()];
}
