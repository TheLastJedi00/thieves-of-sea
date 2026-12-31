import { describe, expect, it } from 'vitest';
import { PLAN_POINTS, type HullPlan } from '../ships/hull-plan';
import { hullProfile } from '../ships/hull-profile';
import { apart, outlineOf, touchPoint } from './ramming';
import { HULLS } from './test-hulls';

const SHIPS = HULLS.map((ship) => ({ ...ship, profile: hullProfile(ship.shape, ship.config) }));
const inside = (plan: HullPlan, x: number, z: number, slack: number): boolean =>
  plan.every((p, i) => {
    const q = plan[(i + 1) % plan.length];
    return ((x - p.x) * (q.z - p.z) - (z - p.z) * (q.x - p.x)) / Math.hypot(q.x - p.x, q.z - p.z) <= slack;
  });

describe.each(SHIPS)('planta do casco: $name', ({ name, shape, profile: { plan, radius, bulk }, config: { hull } }) => {
  it('é convexa, simétrica, de até 24 pontos', () => {
    console.info(`${plan.length} pontos: ${plan.slice(0, plan.length / 2 + 1).map(({ x, z }) => `${x.toFixed(2)};${z.toFixed(2)}`).join(' ')}`);
    expect(plan.length).toBeLessThanOrEqual(PLAN_POINTS);
    for (const { x, z } of plan) {
      expect(plan.some((p) => Math.abs(p.x + x) < 1e-9 && Math.abs(p.z - z) < 1e-9)).toBe(true);
      expect(inside(plan, x, z, 1e-6)).toBe(true);
      expect(Math.hypot(x, z)).toBeLessThan(radius + 0.5);
    }
  });

  it('contém o casco entre a linha d\'água e o convés, com pouca sobra a meia-nau', () => {
    for (let s = 0; s <= 1; s += 0.01) {
      for (let k = 0; k <= 10; k++) {
        const { x, z } = shape.sectionPointAt(s, (k * shape.mainDeckY(s)) / 10);
        expect(inside(plan, x, z, 0.03), `s ${s.toFixed(2)}`).toBe(true);
        expect(inside(plan, -x, z, 0.03)).toBe(true);
      }
    }
    expect(Math.max(...plan.map(({ x }) => x))).toBeLessThan(hull.beam / 2 + 0.35);
  });

  it('a massa segue o tamanho', () => {
    expect(bulk / SHIPS[0].profile.bulk).toBeCloseTo({ Chalupa: 1, Bergantim: 4.3, Galeão: 14.6 }[name]!, 1);
  });
});

it('entre dois cascos, a distância, a normal e o ponto do contato', () => {
  for (const { profile: a } of SHIPS) for (const { profile: b } of SHIPS) {
    const [wideA, wideB] = [a, b].map(({ plan }) => Math.max(...plan.map(({ x }) => x)));
    const [bowB] = [Math.min(...b.plan.map(({ z }) => z))];
    const at = { plan: a.plan, place: { x: 1000, z: -2000, heading: 0 } };
    // Lado a lado.
    const beside = (away: number) => ({ plan: b.plan, place: { x: 1000 + wideA + wideB + away, z: -2000, heading: 0 } });
    const clear = apart(at, beside(0.7));
    expect(clear.gap).toBeCloseTo(0.7, 2);
    expect(clear.x).toBeCloseTo(-1, 6);
    expect(clear.z).toBeCloseTo(0, 3);
    const over = apart(at, beside(-0.2));
    expect(over.gap).toBeCloseTo(-0.2, 2);
    expect(touchPoint(at, beside(-0.2)).x).toBeCloseTo(1000 + wideA - 0.1, 1);
    // De proa contra o costado de estibordo: rumo de bombordo.
    const bow = { plan: b.plan, place: { x: 1000 + wideA - bowB - 0.3, z: -2000, heading: -Math.PI / 2 } };
    const ram = apart(at, bow);
    expect(ram.gap).toBeCloseTo(-0.3, 2);
    expect(ram.x).toBeCloseTo(-1, 3);
    const point = touchPoint(at, bow);
    expect(point.x).toBeCloseTo(1000 + wideA - 0.15, 0);
    expect(point.z).toBeCloseTo(-2000, 0);
    // Trocar a ordem só troca o sinal.
    const back = apart(bow, at);
    expect(back.gap).toBeCloseTo(ram.gap, 9);
    expect(back.x).toBeCloseTo(-ram.x, 9);
  }
});

it('a distância nunca passa da verdadeira, e só é negativa com sobreposição', () => {
  const cross = (a: readonly { x: number; z: number }[], b: typeof a): number => {
    let least = Infinity;
    const toEdge = (p: { x: number; z: number }, q: typeof p, r: typeof p): number => {
      const [ex, ez] = [r.x - q.x, r.z - q.z];
      const k = Math.min(1, Math.max(0, ((p.x - q.x) * ex + (p.z - q.z) * ez) / (ex * ex + ez * ez)));
      return Math.hypot(p.x - q.x - k * ex, p.z - q.z - k * ez);
    };
    for (const [one, two] of [[a, b], [b, a]]) for (const p of one) two.forEach((q, i) => (least = Math.min(least, toEdge(p, q, two[(i + 1) % two.length]))));
    return least;
  };
  for (let n = 0; n < 400; n++) {
    const [a, b] = [SHIPS[n % 3].profile, SHIPS[Math.floor(n / 3) % 3].profile];
    const one = { plan: a.plan, place: { x: 0, z: 0, heading: n } };
    const two = { plan: b.plan, place: { x: Math.sin(n * 7) * 24, z: Math.cos(n * 7) * 24, heading: n * 3 } };
    const { gap, x, z } = apart(one, two);
    expect(Math.hypot(x, z)).toBeCloseTo(1, 9);
    if (gap > 0) expect(gap).toBeLessThanOrEqual(cross(outlineOf(one), outlineOf(two)) + 1e-9);
    else {
      // Afastado disso pela normal, já não toca.
      expect(apart({ ...one, place: { ...one.place, x: x * (0.001 - gap), z: z * (0.001 - gap) } }, two).gap).toBeGreaterThan(0);
    }
  }
});
