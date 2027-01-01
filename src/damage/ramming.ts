import type { ShipPlace } from '../sea/ship-motion';
import type { HullPlan, PlanPoint } from '../ships/hull-plan';

/**
 * O contato entre dois cascos: polígonos convexos em planta, a prumo e no nível médio do mar. Puro: os dois
 * responsáveis fazem a mesma conta com as mesmas rotas e chegam ao mesmo choque.
 */

/** Um casco num lugar. */
export interface Placed {
  readonly plan: HullPlan;
  readonly place: ShipPlace;
}

/** Como dois cascos estão um para o outro, no mundo. */
export interface Meeting {
  /** Metros entre eles, um limite inferior; negativo, quanto um entra no outro. */
  readonly gap: number;
  /** Do segundo para o primeiro, unitária. */
  readonly x: number;
  readonly z: number;
}

/** Os pontos da planta no mundo, contados de `origin`. */
export function outlineOf({ plan, place: { x, z, heading } }: Placed, origin: PlanPoint = { x: 0, z: 0 }): PlanPoint[] {
  const [sin, cos, dx, dz] = [Math.sin(heading), Math.cos(heading), x - origin.x, z - origin.z];
  return plan.map((p) => ({ x: dx + p.x * cos - p.z * sin, z: dz + p.x * sin + p.z * cos }));
}

/** A aresta de `a` que mais afasta `b`, e a normal dela, para fora de `a`. */
function widest(a: readonly PlanPoint[], b: readonly PlanPoint[]): Meeting {
  let best: Meeting = { gap: -Infinity, x: 0, z: 0 };
  for (let i = 0; i < a.length; i++) {
    const [p, q] = [a[i], a[(i + 1) % a.length]];
    const [ex, ez] = [q.x - p.x, q.z - p.z];
    const length = Math.sqrt(ex * ex + ez * ez);
    const [nx, nz] = [ez / length, -ex / length];
    let gap = Infinity;
    for (const v of b) gap = Math.min(gap, (v.x - p.x) * nx + (v.z - p.z) * nz);
    if (gap > best.gap) best = { gap, x: nx, z: nz };
  }
  return best;
}

/** Como dois cascos estão. A ordem dos dois só troca o sinal da normal, se quem chama a mantiver a mesma. */
export function apart(a: Placed, b: Placed): Meeting {
  const [first, second] = [outlineOf(a, a.place), outlineOf(b, a.place)];
  const [ofA, ofB] = [widest(first, second), widest(second, first)];
  return ofA.gap > ofB.gap ? { gap: ofA.gap, x: -ofA.x, z: -ofA.z } : ofB;
}

/** Se um trecho reto passa por cima de um casco. */
export function reaches(hull: Placed, a: PlanPoint, b: PlanPoint): boolean {
  const outline = outlineOf(hull);
  let [from, to] = [0, 1];
  for (let i = 0; i < outline.length; i++) {
    const [p, q] = [outline[i], outline[(i + 1) % outline.length]];
    const side = ({ x, z }: PlanPoint): number => (q.x - p.x) * (z - p.z) - (q.z - p.z) * (x - p.x);
    const [here, there] = [side(a), side(b)];
    if (here < 0 && there < 0) return false;
    const cut = here / (here - there);
    if (here < 0) from = Math.max(from, cut);
    else if (there < 0) to = Math.min(to, cut);
  }
  return from <= to;
}

/** O meio da parte comum a dois cascos que se sobrepõem, no mundo. */
export function touchPoint(a: Placed, b: Placed): PlanPoint {
  let shared = outlineOf(a, a.place);
  const clip = outlineOf(b, a.place);
  for (let i = 0; i < clip.length && shared.length > 0; i++) {
    const [p, q] = [clip[i], clip[(i + 1) % clip.length]];
    const side = ({ x, z }: PlanPoint): number => (q.x - p.x) * (z - p.z) - (q.z - p.z) * (x - p.x);
    shared = shared.flatMap((at, k) => {
      const next = shared[(k + 1) % shared.length];
      const [here, there] = [side(at), side(next)];
      const cut = here / (here - there);
      const crossing = here * there < 0 ? [{ x: at.x + (next.x - at.x) * cut, z: at.z + (next.z - at.z) * cut }] : [];
      return here >= 0 ? [at, ...crossing] : crossing;
    });
  }
  const { x, z } = a.place;
  if (shared.length === 0) return { x: (x + b.place.x) / 2, z: (z + b.place.z) / 2 };
  return { x: x + shared.reduce((sum, p) => sum + p.x, 0) / shared.length, z: z + shared.reduce((sum, p) => sum + p.z, 0) / shared.length };
}
