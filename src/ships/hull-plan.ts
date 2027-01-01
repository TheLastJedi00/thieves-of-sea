/** Um ponto em planta. */
export interface PlanPoint {
  readonly x: number;
  readonly z: number;
}

/** O casco em planta: um polígono convexo e simétrico, no espaço do navio, no sentido horário visto de cima. */
export type HullPlan = readonly PlanPoint[];

/** O máximo de pontos de uma planta. */
export const PLAN_POINTS = 24;

const EPS = 1e-9;
/** De que lado da reta de `a` a `b` está `c`: positivo, à direita, visto de cima. */
const turn = (a: PlanPoint, b: PlanPoint, c: PlanPoint): number => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);

/**
 * A planta que contém todos os pontos dados do costado de estibordo e os do outro bordo. Os pontos a mais saem
 * esticando as arestas vizinhas até se encontrarem: a planta só cresce, e o menos possível.
 */
export function planOf(starboard: readonly PlanPoint[]): HullPlan {
  // Da proa à popa por estibordo; as pontas ficam no eixo.
  const ends = [Math.min(...starboard.map(({ z }) => z)), Math.max(...starboard.map(({ z }) => z))].map((z) => ({ x: 0, z }));
  const chain: PlanPoint[] = [];
  for (const p of [ends[0], ...[...starboard].filter(({ x }) => x > EPS).sort((a, b) => a.z - b.z || a.x - b.x), ends[1]]) {
    while (chain.length >= 2 && turn(chain[chain.length - 2], chain[chain.length - 1], p) <= EPS) chain.pop();
    chain.push(p);
  }
  while (chain.length * 2 - 2 > PLAN_POINTS) {
    let best = { cost: Infinity, i: 0, x: 0, z: 0 };
    for (let i = 1; i + 2 < chain.length; i++) {
      // A aresta de i a i + 1 some, e as duas vizinhas se encontram.
      const [a, b, c, d] = [chain[i - 1], chain[i], chain[i + 1], chain[i + 2]];
      const [ux, uz, vx, vz] = [b.x - a.x, b.z - a.z, c.x - d.x, c.z - d.z];
      const cross = ux * vz - uz * vx;
      if (Math.abs(cross) < EPS) continue;
      const k = ((d.x - a.x) * vz - (d.z - a.z) * vx) / cross;
      if (k < 1) continue;
      const at = { x: a.x + ux * k, z: a.z + uz * k };
      const cost = Math.abs(turn(b, c, at));
      if (cost < best.cost) best = { cost, i, ...at };
    }
    if (best.cost === Infinity) break;
    chain.splice(best.i, 2, { x: best.x, z: best.z });
  }
  return [...chain, ...chain.slice(1, -1).reverse().map(({ x, z }) => ({ x: -x, z }))];
}
