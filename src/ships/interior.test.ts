import { describe, expect, it } from 'vitest';
import { SHIPS, buildShip } from './index';
import { HullShape } from './hull-shape';
import { boxesOverlap, PROP_SIZE, ShipLayout, type PropSpot } from './layout';

/** Pé-direito mínimo dos cômodos onde a tripulação anda em pé. */
const MIN_HEADROOM = 2.0;
const INTERIOR_ANCHORS = ['captain_cabin', 'map_table', 'hold', 'stove', 'ammo', 'supplies'];

const boxOf = (p: PropSpot) => {
  const size = PROP_SIZE[p.kind];
  return { x0: p.position.x - size.x / 2, x1: p.position.x + size.x / 2, z0: p.position.z - size.z / 2, z1: p.position.z + size.z / 2 };
};

describe.each(SHIPS.map((c) => [c.name, c] as const))('Interiores: %s', (_name, config) => {
  const shape = new HullShape(config);
  const layout = new ShipLayout(config, shape);
  const ship = buildShip(config);

  it(`a sala do capitão e o porão têm pé-direito de pelo menos ${MIN_HEADROOM} m`, () => {
    expect(layout.cabinHeadroom()).toBeGreaterThanOrEqual(MIN_HEADROOM);
    const { from, to } = config.interior.hold;
    for (let k = 0; k <= 10; k++) expect(layout.holdHeadroom(from + ((to - from) * k) / 10)).toBeGreaterThanOrEqual(MIN_HEADROOM);
  });

  it('o piso da sala e o do porão ficam acima da quilha e dentro do casco', () => {
    for (const s of [0.02, layout.cabinRange.to / 2, layout.cabinRange.to]) {
      const y = layout.cabinFloorY(s);
      expect(y).toBeGreaterThan(-shape.keelDepth(s));
      expect(shape.innerHalfWidth(s, y + 0.01)).toBeGreaterThan(0.8);
    }
    const { from, to } = config.interior.hold;
    for (const s of [from, (from + to) / 2, to]) expect(shape.innerHalfWidth(s, layout.holdFloorY(s) + 0.01)).toBeGreaterThan(0.8);
  });

  it('expõe os pontos de referência dos interiores, dentro do casco', () => {
    for (const name of INTERIOR_ANCHORS) {
      const anchor = ship.getObjectByName(name);
      expect(anchor, name).toBeDefined();
      const { x, y, z } = anchor!.position;
      const s = 0.5 - z / shape.length;
      expect(s, name).toBeGreaterThan(0);
      expect(s, name).toBeLessThan(1);
      expect(Math.abs(x), name).toBeLessThan(shape.innerHalfWidth(s, y + 0.01));
    }
  });

  it('põe fogão, munição, comida e suprimentos no porão, e mesa de mapas e baú na sala', () => {
    const hold = new Set(layout.holdProps.map((p) => p.kind));
    for (const kind of ['stove', 'ammo', 'barrel', 'crate', 'chest', 'planks'] as const) expect(hold, kind).toContain(kind);
    const cabin = new Set(layout.cabinProps.map((p) => p.kind));
    expect(cabin).toContain('mapTable');
    expect(cabin).toContain('captainChest');
  });

  it('os objetos não se sobrepõem, cabem no casco e ficam na faixa do cômodo', () => {
    for (const props of [layout.holdProps, layout.cabinProps]) {
      props.forEach((a, i) => props.slice(i + 1).forEach((b) => expect(boxesOverlap(boxOf(a), boxOf(b)), `${a.kind} × ${b.kind}`).toBe(false)));
      for (const p of props) {
        const box = boxOf(p);
        for (const z of [box.z0, box.z1]) {
          const s = 0.5 - z / shape.length;
          expect(Math.max(Math.abs(box.x0), Math.abs(box.x1)), p.kind).toBeLessThanOrEqual(shape.innerHalfWidth(s, p.position.y + 0.02) + 1e-6);
        }
      }
    }
    const { from, to } = config.interior.hold;
    for (const p of layout.holdProps) {
      const s = 0.5 - p.position.z / shape.length;
      expect(s).toBeGreaterThanOrEqual(from);
      expect(s).toBeLessThanOrEqual(to);
    }
  });

  it('os objetos do porão não ocupam o pé da escada nem os mastros', () => {
    const blockers = layout.footprints.filter((f) => f.level === -2 && f.kind !== 'prop');
    for (const p of layout.holdProps) for (const f of blockers) expect(boxesOverlap(boxOf(p), f), `${p.kind} × ${f.name}`).toBe(false);
  });
});
