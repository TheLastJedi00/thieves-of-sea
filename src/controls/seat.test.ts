import { describe, expect, it } from 'vitest';
import { shipFrame, type Heading } from '../player/ship-frame';
import { steadySea } from '../sea/sea-state';
import { courseAt, shipPose, type ShipPose } from '../sea/ship-motion';
import { FLEET, underSail, underWay } from './arrival-suite';
import { seabedOf } from './grounding';
import { dropAnchor, raiseAnchor } from './ship-controls';
import { SEATED_LEAN, SEATED_SWAY, SEAT_TIME, seated, seatAt, settle } from './seat';
import { advance, postpone } from './voyage';

const NOW = 31_000_000;
const [sloop] = FLEET;
/** Praia ao norte. */
const BEACH = seabedOf({ terrainAt: (_, z) => -0.15 * z - 12, obstaclesNear: () => [], clearanceAt: () => 0 });

describe('o casco assentado', () => {
  it('em 2 s sobra um quarto do balanço, com 4° para o lado do mar', () => {
    const seat = settle(undefined, { seaward: Math.PI / 2 }, 0, NOW);
    expect(seatAt(seat, NOW)).toEqual({ held: 0, lean: 0 });
    const rest = seatAt(seat, NOW + SEAT_TIME);
    expect(rest).toEqual({ held: 1, lean: -SEATED_LEAN });
    const pose: ShipPose = { x: 1, z: 2, heading: 0, y: 0.8, pitch: 0.1, roll: -0.2 };
    expect(seated(pose, rest)).toEqual({ ...pose, y: 0.8 * SEATED_SWAY, pitch: 0.1 * SEATED_SWAY, roll: -0.2 * SEATED_SWAY - SEATED_LEAN });
    expect(seated(pose, seatAt(undefined, NOW))).toBe(pose);
  });

  it('soltar-se no meio do caminho parte de onde estava', () => {
    const seat = settle(undefined, { seaward: 1 }, 2, NOW);
    const free = settle(seat, null, 2, NOW + 0.7);
    expect(seatAt(free, NOW + 0.7)).toEqual(seatAt(seat, NOW + 0.7));
    expect(seatAt(free, NOW + 0.7 + SEAT_TIME)).toEqual({ held: 0, lean: 0 });
  });

  it('do encalhe à soltura, a pose do navio nunca salta, e termina a do mar', () => {
    let voyage = underWay({ x: 0, z: 0, heading: 0 }, sloop.motion.speed, NOW);
    let controls = underSail(sloop);
    const hull = { length: sloop.profile.radius * 2, beam: 4, lag: sloop.motion.lag };
    const sea = steadySea('open');
    const frame = shipFrame('a', hull, (): Heading => ({ course: voyage.course, sea, seat: voyage.seat }));
    let before: ShipPose | null = null;
    let [agroundAt, freeAt] = [0, 0];
    for (let i = 1; i < 400 * 20 && !(freeAt && i / 20 > freeAt + 4); i++) {
      const t = NOW + i / 20;
      voyage = advance(voyage, controls, sloop, t, BEACH).voyage;
      if (voyage.aground && !agroundAt) {
        agroundAt = i / 20;
        controls = dropAnchor(underSail(sloop, 0), t);
      }
      if (agroundAt && i / 20 === agroundAt + 5) {
        // Assentado: cabe num quarto do balanço, mais a inclinação.
        expect(Math.abs(Math.abs(frame.poseAt(t).roll) - SEATED_LEAN)).toBeLessThan(0.06);
        controls = raiseAnchor(controls, sloop.handling, 1, t);
      }
      if (agroundAt && !voyage.aground && !freeAt) freeAt = i / 20;
      const pose = frame.poseAt(t);
      if (before) {
        expect(Math.abs(pose.y - before.y)).toBeLessThan(0.12);
        expect(Math.abs(pose.roll - before.roll)).toBeLessThan(0.03);
      }
      before = pose;
    }
    expect(freeAt).toBeGreaterThan(agroundAt + 5);
    const t = NOW + freeAt + 4;
    expect(frame.poseAt(t).roll).toBeCloseTo(shipPose(hull, courseAt(voyage.course, t), sea, t).roll, 3);
    expect(postpone(voyage, 60).seat!.at).toBe(voyage.seat!.at + 60);
  });
});
