import { describe, expect, it } from 'vitest';
import { EYE_HEIGHT } from '../player/player';
import { reachable } from '../player/reach';
import { HOLE_HEIGHT, HOLE_SIZE, HOLE_SPACING } from './hole-slots';
import { HullShape } from './hull-shape';
import { SHIPS } from './index';
import { HOLD, PROP_SIZE, ShipLayout } from './layout';
import { shipNav } from './nav';

/** Vagas baixas e altas por bordo. */
const COUNTS: Record<string, [number, number]> = { sloop: [2, 2], brigantine: [4, 3], galleon: [5, 5] };
const HALF = HOLE_SIZE / 2;

describe.each(SHIPS.map((c) => [c.name, c] as const))('Vagas de furo: %s', (_name, config) => {
  const shape = new HullShape(config);
  const layout = new ShipLayout(config, shape);
  const { holeSlots: slots } = layout;
  const hold = layout.room('hold')!;
  const crosses = (z: number, z0: number, z1: number) => z + HALF > z0 && z - HALF < z1;

  it('tem a quantidade da spec em cada bordo e altura, numa ordem fixa', () => {
    const [low, high] = COUNTS[config.id];
    for (const side of [1, -1]) {
      const own = slots.filter((slot) => slot.side === side);
      expect([own.filter((slot) => slot.low).length, own.filter((slot) => !slot.low).length]).toEqual([low, high]);
    }
    expect(new ShipLayout(config, new HullShape(config)).holeSlots).toEqual(slots);
  });

  it('ficam no costado do porão, na altura certa, a 0,80 m umas das outras', () => {
    for (const { side, low, position, outside, normal } of slots) {
      const s = shape.sAtZ(outside.z, outside.y);
      expect(outside.x * side).toBeCloseTo(shape.halfWidthAt(s, outside.y), 2);
      expect(Math.hypot(outside.x - position.x, outside.z - position.z)).toBeLessThan(0.45);
      expect(position.y - hold.floor(shape.sAtZ(position.z))).toBeCloseTo(low ? HOLE_HEIGHT.low : HOLE_HEIGHT.high, 1);
      expect(normal.x * side).toBeGreaterThan(0.5);
      expect(outside.z + HALF).toBeLessThan(shape.z(hold.from));
      expect(outside.z - HALF).toBeGreaterThan(shape.z(hold.to));
    }
    slots.forEach((a, i) => {
      for (const b of slots.slice(i + 1)) expect(Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z)).toBeGreaterThanOrEqual(HOLE_SPACING);
    });
  });

  it('nenhum móvel, canhoneira, tampa de portinhola, canhão ou escada do costado as cobre', () => {
    for (const { side, low, position: { y }, outside: { z } } of slots) {
      for (const { kind, position, side: wall } of layout.holdProps) {
        const top = kind === 'stove' ? Infinity : position.y + PROP_SIZE[kind].y;
        const covers = wall === side && top > y - HALF && crosses(z, position.z - PROP_SIZE[kind].z / 2, position.z + PROP_SIZE[kind].z / 2);
        expect(covers, `${kind} na vaga em z = ${z.toFixed(2)}`).toBe(false);
      }
      for (const { name, center, width, height, openTop } of layout.wallOpenings.filter((o) => o.kind === 'gunport' && o.center.x * side > 0)) {
        expect(crosses(z, center.z - width / 2, center.z + width / 2) && y > center.y - height / 2 - HALF && y < center.y + height * (openTop ? 0.5 : 1.5) + HALF, name).toBe(false);
      }
      if (low) for (const { name, x0, z0, z1 } of layout.footprints.filter((f) => f.kind === 'cannon' && f.level === HOLD)) expect(x0 * side > 0 && crosses(z, z0, z1), name).toBe(false);
      for (const { id, foot, width } of layout.ladders) expect(crosses(z, foot.z - width / 2, foot.z + width / 2), id).toBe(false);
    }
  });

  it('todas ficam a até 2 m dos olhos de quem está em pé no porão', () => {
    const { foot } = layout.companionway.flight;
    const standing = reachable(shipNav(config, shape, layout), { x: foot.x, y: foot.y, z: foot.z + 0.35 }).positions.filter(({ y, z }) => Math.abs(y - hold.floor(shape.sAtZ(z))) < 0.05);
    expect(standing.length).toBeGreaterThan(50);
    for (const { position: p } of slots) {
      const nearest = Math.min(...standing.map(({ x, y, z }) => Math.hypot(x - p.x, y + EYE_HEIGHT - p.y, z - p.z)));
      expect(nearest, `vaga em z = ${p.z.toFixed(2)}`).toBeLessThanOrEqual(2);
    }
  });
});
