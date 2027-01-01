import { describe, expect, it } from 'vitest';
import { steadySea } from '../sea/sea-state';
import { changeSpeed, courseAt, haltAt, shipPose, type ShipCourse } from '../sea/ship-motion';
import { SHIPS } from '../ships';
import { pointVelocity } from './frames';
import type { Flood } from '../damage/flood';
import { shipFrame, type Heading } from './ship-frame';

const NOW = 31_400_000;
const course: ShipCourse = { x: 1500, z: 1500, heading: 0.7, fromSpeed: 7, speed: 7, turn: 0.1, fromTurn: 0.1, startedAt: NOW };

describe('espaço do navio', () => {
  it('a pose é a do mar, a menos de 0,1 mm e 0,01°, nos três navios e mares', () => {
    for (const { hull, motion } of SHIPS) {
      for (const id of ['coast', 'open', 'storm'] as const) {
        const floating = { length: hull.length, beam: hull.beam, lag: motion.lag };
        const state: Heading = { course, sea: steadySea(id) };
        const frame = shipFrame('a', floating, () => state);
        for (let i = 0; i < 300; i++) {
          const t = NOW + i * 0.0173;
          const [near, exact] = [frame.poseAt(t), shipPose(floating, courseAt(course, t), state.sea, t)];
          expect([near.x, near.z, near.heading]).toEqual([exact.x, exact.z, exact.heading]);
          expect(Math.abs(near.y - exact.y)).toBeLessThan(1e-4);
          expect(Math.max(Math.abs(near.pitch - exact.pitch), Math.abs(near.roll - exact.roll))).toBeLessThan(1.7e-4);
        }
      }
    }
  });

  it('a água a bordo desce o navio, sem mexer no balanço nem na rota', () => {
    const floating = { length: 12, beam: 4.4, lag: 0.3 };
    const dry: Heading = { course, sea: steadySea('storm') };
    let state = dry;
    const [frame, reference] = [shipFrame('a', floating, () => state), shipFrame('a', floating, () => dry)];
    for (const draught of [0.2, 0.7, 0]) {
      state = { ...dry, flood: { carry: (pose, t) => ({ ...pose, y: pose.y - draught - 0.01 * (t - NOW) }) } as Flood };
      for (let i = 0; i < 90; i++) {
        const t = NOW + i / 57;
        const [sunk, afloat] = [frame.poseAt(t), reference.poseAt(t)];
        expect(sunk.y).toBeCloseTo(afloat.y - draught - 0.01 * (t - NOW), 9);
        expect({ ...sunk, y: 0 }).toEqual({ ...afloat, y: 0 });
      }
    }
  });

  it('a rota nova vale na hora, sem salto de pose, também na parada de um encalhe', () => {
    const floating = { length: 12, beam: 4.4, lag: 0.3 };
    let state: Heading = { course, sea: steadySea('open') };
    const frame = shipFrame('a', floating, () => state);
    const t = NOW + 3.021;
    for (const next of [changeSpeed(course, 2, t), haltAt(course, t)]) {
      state = { ...state, course };
      const before = frame.poseAt(t);
      state = { ...state, course: next };
      const after = frame.poseAt(t);
      expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(1e-6);
      expect(Math.abs(after.y - before.y)).toBeLessThan(1e-3);
    }
    expect(Math.hypot(pointVelocity(frame, { x: 0, y: 0, z: 0 }, t + 0.5).x, pointVelocity(frame, { x: 0, y: 0, z: 0 }, t + 0.5).z)).toBeCloseTo(0, 6);
  });
});
