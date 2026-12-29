import { Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HOURS, astroAt, shownDay, steadyHour } from '../atmosphere/day';
import { measure } from '../core/measure';
import { SHIPS, buildShip } from '.';
import { SHAFT_REACH, shaftEntry, shaftLength } from './parts/shafts';

const lights = HOURS.map(({ id }) => {
  const { x, y, z } = astroAt(shownDay(steadyHour(id), 0)).direction;
  return new Vector3(-x, -y, -z);
});

describe.each(SHIPS.map((c) => [c.name, buildShip(c)] as const))('feixes de luz: %s', (_, ship) => {
  const shafts = ship.getObjectByName('shafts') as Mesh;
  const { position, floorY, along } = shafts.geometry.attributes;

  it('é um só mesh, com 8 triângulos por janela, e começa invisível', () => {
    const windows = measure(ship.getObjectByName('glass')!).triangles / 2;
    expect(windows).toBeGreaterThan(0);
    expect(shafts.visible).toBe(false);
    expect(measure(ship).drawCalls).toBeLessThanOrEqual(5);
    shafts.visible = true;
    expect(measure(shafts)).toEqual({ triangles: 8 * windows, drawCalls: 1 });
    expect(measure(ship).drawCalls).toBeLessThanOrEqual(6);
    shafts.visible = false;
  });

  it('todo feixe nasce acima do piso do cômodo e nunca passa dele', () => {
    for (let i = 0; i < position.count; i++) {
      const start = new Vector3().fromBufferAttribute(position, i);
      expect(start.y).toBeGreaterThan(floorY.getX(i));
      for (const light of lights) {
        const end = start.addScaledVector(light, shaftLength(start.y, floorY.getX(i), light) * along.getX(i));
        expect(end.y).toBeGreaterThanOrEqual(floorY.getX(i) - 1e-6);
      }
    }
  });
});

describe('entrada da luz', () => {
  it('some quando a luz bate por dentro ou de raspão', () => {
    const outward = { x: 0, y: 0, z: 1 };
    expect(shaftEntry(outward, { x: 0, y: -0.6, z: -0.8 })).toBe(1);
    expect(shaftEntry(outward, { x: 0, y: -0.6, z: 0.8 })).toBe(0);
    expect(shaftEntry(outward, { x: 1, y: 0, z: 0 })).toBe(0);
    expect(shaftLength(3, 0, { x: 1, y: 0, z: 0 })).toBe(SHAFT_REACH);
  });
});
