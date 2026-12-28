import { describe, expect, it, vi } from 'vitest';
import { SHIPS, buildShip } from '../ships';
import { SLAM_ANCHORS } from '../ships/parts/slam-points';
import { steadySea } from '../sea/sea-state';
import { courseAt } from '../sea/ship-motion';
import { SLAM_TICK } from '../sea/slam';
import { GRAVITY, seaMoment, surfaceAt } from '../sea/waves';
import type { Vector3 } from 'three';
import { HullSpray, type SplashingShip } from './hull-spray';
import { Spray, type SprayBurst } from './spray';

const STORM = { coast: 0, open: 0, storm: 1 };

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('jatos do casco: $name', ({ config }) => {
  const model = buildShip(config);
  const anchors = SLAM_ANCHORS.map((name) => model.getObjectByName(name)!);
  const ship: SplashingShip = {
    key: config.id,
    hull: { length: config.hull.length, beam: config.hull.beam, lag: config.motion.lag },
    course: { x: 0, z: 0, heading: 0.4, fromSpeed: config.motion.speed, speed: config.motion.speed, startedAt: 0 },
    points: anchors.map((a) => a.position),
    outward: anchors.map((a) => a.userData.direction as Vector3),
  };
  const bursts: SprayBurst[] = [];
  const spray = new Spray(0);
  vi.spyOn(spray, 'burst').mockImplementation((burst) => void bursts.push(burst));
  const hull = new HullSpray(spray, 0);
  for (let t = 0; t < 120; t += SLAM_TICK) hull.update([ship], steadySea('storm'), t);

  it('saem da superfície da água, junto ao casco', () => {
    expect(bursts.length).toBeGreaterThan(3);
    for (const { origin, time } of bursts) {
      expect(origin.y).toBeCloseTo(surfaceAt(seaMoment(STORM, time), origin.x, origin.z).height, 6);
      const place = courseAt(ship.course, time);
      expect(Math.hypot(origin.x - place.x, origin.z - place.z)).toBeLessThan(config.hull.length * 0.6);
    }
  });

  it('o alto do jato passa da água que sobe pela proa', () => {
    for (const { origin, carry, strength, size, time } of bursts) {
      const t = 0.4;
      const up = carry.y + Math.sqrt(2 * GRAVITY * size * (1.5 + 4.5 * strength));
      const top = origin.y + up * t - 0.5 * GRAVITY * t * t;
      const water = surfaceAt(seaMoment(STORM, time + t), origin.x + carry.x * t, origin.z + carry.z * t).height;
      expect(top - water).toBeGreaterThan(0.6);
    }
  });
});
