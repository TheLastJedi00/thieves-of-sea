import { describe, expect, it } from 'vitest';
import { toWorld } from '../combat/flight';
import { shipPose, type ShipPose } from '../sea/ship-motion';
import { steadySea } from '../sea/sea-state';
import { WORLD, changeFrame, createBody, pointVelocity, settleTilt, steadyFrame, TILT_TIME, type Body, type Frame } from './frames';
import { EYE_HEIGHT, STEP_TIME } from './player';
import { lookDirection } from './targeting';

/** Navio que anda, vira e balança em curvas lisas. */
const smooth: Frame = {
  id: 'smooth',
  poseAt: (t) => ({ x: 4000 + 60 * Math.sin(t / 9), z: -3000 + 7 * t, heading: 0.3 * t, y: 1.4 * Math.sin(0.8 * t), pitch: 0.2 * Math.sin(0.7 * t), roll: 0.24 * Math.sin(0.9 * t + 1) }),
};
const storm = steadySea('storm');
/** O Galeão na Tempestade, com o relógio de hoje. */
const NOW = 31_400_000;
const galleon: Frame = { id: 'galleon', poseAt: (t) => shipPose({ length: 40, beam: 10, lag: 0.6 }, { x: 900 + 5 * (t - NOW), z: 400, heading: 1.1 + 0.05 * (t - NOW) }, storm, t) };

const POSES: [string, Frame, number][] = [0, 1.3, 4, 7.7, 12.1].flatMap((t): [string, Frame, number][] => [['liso', smooth, t], ['galeão', galleon, NOW + t]]);

const bodyAt = (frame: string, yaw: number, pitch: number): Body => ({ ...createBody(frame, 2.5, 3.1, -6), vx: 1.4, vy: 2.1, vz: -4.5, yaw, pitch, mode: 'air', grounded: false });
const eyeOf = ({ x, y, z }: { x: number; y: number; z: number }) => ({ x, y: y + EYE_HEIGHT, z });
const away = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('troca de espaço', () => {
  it.each(POSES)('%s: os olhos e o olhar são os mesmos, antes e depois', (_, frame, t) => {
    for (const [yaw, pitch] of [[0, 0], [2, 0.7], [-1.2, -1.3], [3, 1.35]]) {
      const before = bodyAt(frame.id, yaw, pitch);
      const after = changeFrame(before, frame, WORLD, t);
      expect(after.frame).toBe('world');
      expect(away(toWorld(frame.poseAt(t), eyeOf(before)), eyeOf(after))).toBeLessThan(1e-6);
      const [tip, eye] = [lookDirection(yaw, pitch), toWorld(frame.poseAt(t), eyeOf(before))];
      const seen = toWorld(frame.poseAt(t), { x: before.x + tip.x, y: before.y + EYE_HEIGHT + tip.y, z: before.z + tip.z });
      const look = lookDirection(after.yaw, after.pitch);
      expect(away({ x: eye.x + look.x, y: eye.y + look.y, z: eye.z + look.z }, seen)).toBeLessThan(1e-6);
    }
  });

  it('a velocidade dos olhos no mundo é a mesma, com marcha, giro e balanço', () => {
    for (let t = 0; t < 20; t += 0.7) {
      const before = bodyAt('smooth', 1, 0);
      const h = 1e-4;
      const eyeAt = (at: number) => toWorld(smooth.poseAt(at), { x: before.x + before.vx * (at - t), y: before.y + EYE_HEIGHT + before.vy * (at - t), z: before.z + before.vz * (at - t) });
      const [a, b] = [eyeAt(t - h), eyeAt(t + h)];
      const after = changeFrame(before, smooth, WORLD, t);
      expect(away({ x: after.vx, y: after.vy, z: after.vz }, { x: (b.x - a.x) / (2 * h), y: (b.y - a.y) / (2 * h), z: (b.z - a.z) / (2 * h) })).toBeLessThan(1e-3);
    }
  });

  it.each(POSES)('%s: a ida e volta devolve o mesmo estado', (_, frame, t) => {
    for (const [from, to] of [[frame, WORLD], [WORLD, frame], [frame, steadyFrame('dock', { x: 3900, y: 1, z: -2900, heading: 2 })]]) {
      const before = bodyAt(from.id, 2, 0.4);
      const back = changeFrame(changeFrame(before, from, to, t), to, from, t);
      for (const [key, value] of Object.entries(before)) {
        const got = back[key as keyof Body];
        if (typeof value === 'number') expect(got, key).toBeCloseTo(value, 6);
        else if (key !== 'firm') expect(got, key).toEqual(value);
      }
      expect(away(back.firm, before.firm)).toBeLessThan(1e-6);
    }
  });

  it('num navio a 7 m/s, quem está parado sai a 7 m/s', () => {
    const steady: Frame = { id: 'ship', poseAt: (t): ShipPose => ({ x: 7 * t, y: 0, z: 0, heading: Math.PI / 2, pitch: 0, roll: 0 }) };
    expect(changeFrame(createBody('ship', 0, 2, 0), steady, WORLD, 5)).toMatchObject({ vx: expect.closeTo(7, 6), vz: expect.closeTo(0, 6) });
    expect(pointVelocity(steady, { x: 1, y: 2, z: 3 }, 5).x).toBeCloseTo(7, 6);
  });

  it('a inclinação que sobra se desfaz em 0,3 s, sem mexer no olhar', () => {
    let body = changeFrame(bodyAt('smooth', 0.5, 0.2), smooth, WORLD, 2);
    const { yaw, pitch, tilt } = body;
    expect(Math.abs(tilt)).toBeGreaterThan(0.02);
    for (let i = 0; i < Math.round(TILT_TIME / STEP_TIME); i++) {
      const next = settleTilt(body);
      expect(Math.abs(next.tilt)).toBeLessThan(Math.abs(body.tilt));
      body = next;
    }
    expect(body).toMatchObject({ yaw, pitch, tilt: 0 });
    expect(settleTilt(body)).toBe(body);
    expect(JSON.parse(JSON.stringify(body))).toEqual(body);
  });
});
