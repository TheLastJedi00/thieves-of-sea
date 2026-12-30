import { describe, expect, it } from 'vitest';
import { toWorld } from '../combat/flight';
import { stepBody, type BodyInput, type Surroundings } from '../player/body';
import { createBody, type Body, type Frame } from '../player/frames';
import { EYE_HEIGHT, STEP_TIME } from '../player/player';
import { steadySea } from '../sea/sea-state';
import { courseAt, shipPose, type ShipPose } from '../sea/ship-motion';
import { waterHeight, type SeaStateId } from '../sea/waves';
import { landSpaceOf } from '../world/land-space';
import type { ShipUserData } from './build-ship';
import { SHIPS, buildShip } from './index';
import type { ShipLadder } from './ladder';
import { shipHost } from './ship-host';
import type { ShipConfig } from './types';

/** Embarque e desembarque pela escada, com os navios e o mar de verdade. */

const land = landSpaceOf({ terrainAt: () => -40, slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) });
const NOW = 31_400_000;
const SEAS: SeaStateId[] = ['coast', 'open', 'storm'];
const ships = SHIPS.map((config) => ({ config, data: buildShip(config).userData as ShipUserData }));

/** Navio em rota reta, longe de qualquer ilha, com a pose guardada por instante. */
function sailing({ id, hull, motion }: ShipConfig, sea: SeaStateId, speed: number): Frame {
  const poses = new Map<number, ShipPose>();
  const course = { x: 9000, z: 9000, heading: 0.7, fromSpeed: speed, speed, startedAt: NOW };
  return {
    id,
    poseAt(t) {
      const pose = poses.get(t) ?? shipPose({ length: hull.length, beam: hull.beam, lag: motion.lag }, courseAt(course, t), steadySea(sea), t);
      poses.set(t, pose);
      return pose;
    },
  };
}

/** Nadador no caminho da escada, a 0,7 m do costado, `lead` segundos antes de ela passar. */
function inTheWay({ foot, out }: ShipLadder, frame: Frame, lead: number): Body {
  const p = toWorld({ ...frame.poseAt(NOW + lead), y: 0, pitch: 0, roll: 0 }, { x: foot.x + out.x * 0.7, y: 0, z: foot.z });
  return { ...createBody('world', p.x, 0.25 - EYE_HEIGHT, p.z), mode: 'swim', grounded: false };
}

describe.each(ships.map(({ config, data }) => [config.name, config, data] as const))('embarque: %s', (_, config, data) => {
  for (const sea of SEAS) {
    for (const speed of [0, config.motion.speed]) {
      it(`mar ${sea}, a ${speed} m/s: da água ao convés, pelos dois bordos, e de volta à água`, () => {
        const frame = sailing(config, sea, speed);
        const around: Surroundings = { land, waterAt: (x, z, t) => waterHeight(steadySea(sea), x, z, t), hosts: [shipHost(data, frame)] };
        for (const ladder of data.ladders) {
          let step = 0;
          let body = inTheWay(ladder, frame, speed > 0 ? 1 : 0);
          /** Repete a entrada até `done`, por no máximo `seconds`. */
          const until = (what: string, input: BodyInput, seconds: number, done: (now: Body) => boolean) => {
            for (const end = step + seconds / STEP_TIME; !done(body); ) {
              if (step++ >= end) throw new Error(`${ladder.id}: não ${what}: ${JSON.stringify(body)}`);
              ({ body } = stepBody(body, input, around, NOW + step * STEP_TIME));
            }
          };
          const still = { moveX: 0, moveY: 0 };
          until('agarra', { ...still, use: true }, speed > 0 ? 3 : 20, (b) => b.mode === 'ladder');
          until('sobe', { ...still, moveY: 1 }, 6, (b) => b.mode === 'walk');
          expect(body).toMatchObject({ frame: config.id, grounded: true, ladder: null });
          expect(Math.hypot(body.x - ladder.landing.x, body.z - ladder.landing.z)).toBeLessThan(0.1);

          // De volta: olhando para o topo da escada.
          const [dx, dy, dz] = [ladder.top.x - body.x, ladder.top.y - body.y - EYE_HEIGHT, ladder.top.z - body.z];
          body = { ...body, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
          until('solta a tecla', still, 1, (b) => b.grip === 'up' && b.grounded);
          until('volta à escada', { ...still, use: true }, 1, (b) => b.mode === 'ladder');
          until('chega ao pé', { ...still, moveY: -1 }, 8, (b) => b.rung === 0);
          until('solta', { ...still, use: true }, 1, (b) => b.mode !== 'ladder');
          until('fica na água', still, 3, (b) => b.mode === 'swim' || b.mode === 'dive');
          expect(body.frame).toBe('world');
          // Subir e descer leva o tempo da escada.
          expect(step * STEP_TIME).toBeGreaterThan(3);
        }
      });
    }
  }
});
