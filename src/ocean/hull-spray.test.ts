import { HARBORS } from '../world/harbors';
import { describe, expect, it, vi } from 'vitest';
import { SHIPS, buildShip } from '../ships';
import { SLAM_ANCHORS } from '../ships/parts/slam-points';
import { stormsAt } from '../climate/storms';
import { LIVE_SEA, steadySea } from '../sea/sea-state';
import { courseAt } from '../sea/ship-motion';
import { SLAM_TICK } from '../sea/slam';
import { GRAVITY, waterHeight } from '../sea/waves';
import type { Vector3 } from 'three';
import { HullSpray, type SplashingShip } from './hull-spray';
import { Spray, type SprayBurst } from './spray';

const STORM = steadySea('storm');

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('jatos do casco: $name', ({ config }) => {
  const model = buildShip(config);
  const anchors = SLAM_ANCHORS.map((name) => model.getObjectByName(name)!);
  const ship: SplashingShip = {
    key: config.id,
    hull: { length: config.hull.length, beam: config.hull.beam, lag: config.motion.lag },
    // Além da borda do mapa: água funda por toda a rota.
    course: { x: 9000, z: 9000, heading: 0.4, fromSpeed: config.motion.speed, speed: config.motion.speed, startedAt: 0 },
    points: anchors.map((a) => a.position),
    outward: anchors.map((a) => a.userData.direction as Vector3),
  };
  const bursts: SprayBurst[] = [];
  const spray = new Spray(0);
  vi.spyOn(spray, 'burst').mockImplementation((burst) => void bursts.push(burst));
  const hull = new HullSpray(spray, 0);
  for (let t = 0; t < 120; t += SLAM_TICK) hull.update([ship], STORM, t);

  it('saem da superfície da água, junto ao casco', () => {
    expect(bursts.length).toBeGreaterThan(3);
    for (const { origin, time } of bursts) {
      expect(origin.y).toBeCloseTo(waterHeight(STORM, origin.x, origin.z, time), 6);
      const place = courseAt(ship.course, time);
      expect(Math.hypot(origin.x - place.x, origin.z - place.z)).toBeLessThan(config.hull.length * 0.6);
    }
  });

  it('o alto do jato passa da água que sobe pela proa', () => {
    for (const { origin, carry, strength, size, time } of bursts) {
      const t = 0.4;
      const up = carry.y + Math.sqrt(2 * GRAVITY * size * (1.5 + 4.5 * strength));
      const top = origin.y + up * t - 0.5 * GRAVITY * t * t;
      const water = waterHeight(STORM, origin.x + carry.x * t, origin.z + carry.z * t, time + t);
      expect(top - water).toBeGreaterThan(0.6);
    }
  });
});

describe('jatos no mar do lugar', () => {
  const [config] = SHIPS;
  const model = buildShip(config);
  const anchors = SLAM_ANCHORS.map((name) => model.getObjectByName(name)!);
  const NOW = 31_000_000;
  const sailing = (key: string, x: number, z: number): SplashingShip => ({
    key,
    hull: { length: config.hull.length, beam: config.hull.beam, lag: config.motion.lag },
    course: { x, z, heading: 0, fromSpeed: config.motion.speed, speed: config.motion.speed, startedAt: NOW },
    points: anchors.map((a) => a.position),
    outward: anchors.map((a) => a.userData.direction as Vector3),
  });
  const storm = stormsAt(NOW).find(({ strength }) => strength === 1)!;
  // Atracado num porto, ele está no abrigo da ilha, onde o casco não bate.
  const { place } = HARBORS[0];
  const moored = { ...sailing('no porto', place.x, place.z), course: { x: place.x, z: place.z, heading: 0, fromSpeed: 0, speed: 0, startedAt: NOW } };
  const ships = [sailing('na tempestade', storm.x, storm.z), moored];
  const burstsAt = (fps: number): SprayBurst[] => {
    const bursts: SprayBurst[] = [];
    const spray = new Spray(NOW);
    vi.spyOn(spray, 'burst').mockImplementation((burst) => void bursts.push(burst));
    const hull = new HullSpray(spray, NOW);
    for (let frame = 0; frame <= 60 * fps; frame++) hull.update(ships, LIVE_SEA, NOW + frame / fps);
    return bursts;
  };

  it('são os mesmos em qualquer taxa de quadros, e só de quem está fora do abrigo', () => {
    const smooth = burstsAt(144);
    expect(smooth.length).toBeGreaterThan(2);
    expect(burstsAt(13)).toEqual(smooth);
    for (const { origin, time } of smooth) {
      expect(Math.hypot(origin.x - storm.x, origin.z - storm.z)).toBeLessThan(1000);
      expect(origin.y).toBeCloseTo(waterHeight(LIVE_SEA, origin.x, origin.z, time), 6);
    }
  });
});
