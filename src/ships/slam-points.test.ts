import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HullShape } from './hull-shape';
import { SHIPS, buildShip } from './index';
import { SLAM_ANCHORS } from './parts/slam-points';

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('pontos de impacto: $name', ({ config }) => {
  const shape = new HullShape(config);
  const ship = buildShip(config);
  const [bow, starboard, port] = SLAM_ANCHORS.map((name) => ship.getObjectByName(name)!);

  it('ficam no costado, na linha d’água, da proa para as amuras', () => {
    for (const anchor of [bow, starboard, port]) {
      expect(anchor.position.y).toBe(0);
      const width = shape.halfWidthAt(shape.sAtZ(anchor.position.z, 0), 0);
      expect(Math.abs(anchor.position.x)).toBeCloseTo(width, 1);
    }
    expect(bow.position.z).toBeLessThan(starboard.position.z);
    expect(starboard.position.x).toBeGreaterThan(0.5);
    expect(port.position.x).toBeCloseTo(-starboard.position.x, 9);
  });

  it('apontam para fora do casco, na horizontal', () => {
    const direction = (anchor: typeof bow) => anchor.userData.direction as Vector3;
    expect(direction(bow).z).toBeCloseTo(-1);
    for (const anchor of [starboard, port]) {
      const { x, y, z } = direction(anchor);
      expect(Math.sign(x)).toBe(Math.sign(anchor.position.x));
      expect(y).toBe(0);
      expect(z).toBeLessThan(0);
    }
  });
});
