import { Box3, LineSegments, Mesh, Vector3, type Group } from 'three';
import { describe, expect, it } from 'vitest';
import { measure } from '../core/measure';
import { SHIPS, buildShip } from './index';

/** Orçamento de triângulos por navio (spec 001). */
const TRIANGLE_BUDGET: Record<string, number> = {
  sloop: 1500,
  brigantine: 3000,
  galleon: 5000,
};
const MAX_DRAW_CALLS = 3;

const anchorNames = (ship: Group) => ship.getObjectByName('anchors')!.children.map((a) => a.name);

describe.each(SHIPS.map((config) => [config.name, config] as const))('%s', (_name, config) => {
  const ship = buildShip(config);
  const cost = measure(ship);

  it('respeita o orçamento de triângulos', () => {
    expect(TRIANGLE_BUDGET[config.id]).toBeDefined();
    expect(cost.triangles).toBeGreaterThan(0);
    expect(cost.triangles).toBeLessThanOrEqual(TRIANGLE_BUDGET[config.id]);
  });

  it(`usa no máximo ${MAX_DRAW_CALLS} draw calls`, () => {
    expect(cost.drawCalls).toBeLessThanOrEqual(MAX_DRAW_CALLS);
    expect(ship.getObjectByName('hull')).toBeInstanceOf(Mesh);
    expect(ship.getObjectByName('sails')).toBeInstanceOf(Mesh);
    expect(ship.getObjectByName('rigging')).toBeInstanceOf(LineSegments);
  });

  it('expõe os pontos de referência', () => {
    const names = anchorNames(ship);
    expect(names).toContain('helm');
    expect(names).toContain('deck');
    config.masts.forEach((_, i) => expect(names).toContain(`mast_top_${i}`));
    const cannons = names.filter((n) => n.startsWith('cannon_'));
    expect(cannons).toHaveLength(config.cannons.perSide * 2);
    expect(new Set(names).size).toBe(names.length);
  });

  it('canhões apontam para fora do casco', () => {
    const anchors = ship.getObjectByName('anchors')!;
    for (const anchor of anchors.children.filter((a) => a.name.startsWith('cannon_'))) {
      const facing = new Vector3(0, 0, 1).applyQuaternion(anchor.quaternion);
      expect(Math.sign(facing.x)).toBe(Math.sign(anchor.position.x));
      expect(Math.abs(facing.x)).toBeCloseTo(1);
    }
  });

  it('tem o tamanho previsto, com proa em -Z e geometria válida', () => {
    const hull = ship.getObjectByName('hull') as Mesh;
    const box = new Box3().setFromBufferAttribute(hull.geometry.getAttribute('position') as never);
    const { length, beam } = config.hull;
    // O gurupés passa da proa e o leme, da popa.
    expect(box.max.z).toBeGreaterThanOrEqual(length / 2);
    expect(box.max.z).toBeLessThan(length / 2 + 2);
    expect(box.min.z).toBeLessThan(-length / 2);
    expect(box.max.x).toBeGreaterThanOrEqual(beam / 2 - 0.01);
    // As vergas das velas redondas passam do costado.
    const widestYard = Math.max(0, ...config.masts.flatMap((m) => m.sails.map((sail) => (sail.type === 'square' ? sail.width : 0))));
    expect(box.max.x).toBeLessThan(Math.max(beam / 2 + 1.5, widestYard / 2 + 0.5));
    for (const name of ['hull', 'sails', 'rigging']) {
      const positions = (ship.getObjectByName(name) as Mesh).geometry.getAttribute('position').array;
      expect(Array.from(positions).every(Number.isFinite)).toBe(true);
    }
  });
});

describe('navios', () => {
  it('são distinguíveis pelo porte e número de mastros', () => {
    const lengths = SHIPS.map((s) => s.hull.length);
    const masts = SHIPS.map((s) => s.masts.length);
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
    expect(new Set(masts).size).toBe(SHIPS.length);
  });

  it('informam triângulos de cada navio', () => {
    const report = Object.fromEntries(SHIPS.map((c) => [c.id, measure(buildShip(c)).triangles]));
    console.info('Triângulos por navio:', report);
    expect(Object.keys(report)).toHaveLength(SHIPS.length);
  });
});
