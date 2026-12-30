import { describe, expect, it } from 'vitest';
import { stepBody, type BodyInput, type Host, type Surroundings } from '../player/body';
import { createBody, type Body, type Frame } from '../player/frames';
import type { HullSolid } from '../player/hull-body';
import type { Vec3 } from '../player/nav';
import { EYE_HEIGHT, STEP_TIME } from '../player/player';
import { toShip, toWorld } from '../combat/flight';
import { landSpaceOf } from '../world/land-space';
import { steadySea } from '../sea/sea-state';
import { courseAt, shipPose, type ShipCourse } from '../sea/ship-motion';
import { seaMoment, surfaceAt } from '../sea/waves';
import { insideHull as belowRail } from './hits';
import { hullSolid } from './hull-solid';
import { HullShape } from './hull-shape';
import { SHIPS } from './index';

/** `insideHull` prende o que está atrás da popa à primeira caverna: aqui, o espelho também conta. */
const insideHull = (shape: HullShape, p: Vec3): boolean => {
  const c = Math.min(1, Math.abs(p.x) / Math.max(shape.halfWidthAt(0, p.y), 1e-3));
  return belowRail(shape, p) && p.y > -shape.keelDepth(shape.sAtZ(p.z, p.y)) && p.z < (p.y >= shape.counterY ? shape.transomZ(c, p.y) : shape.sectionPointAt(0, p.y).z);
};
const random = (seed: number) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
/** Um navio de que só importa o casco. */
const outsideOf = (frame: Frame, solid: HullSolid): Host => ({ frame, solid, space: { floors: [], ramps: [], walls: [], blocks: [] }, holds: () => false, brim: () => Infinity });
const NOW = 31_400_000;
const sea = steadySea('open');
const deep = landSpaceOf({ terrainAt: () => -40, slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) });

describe.each(SHIPS.map((config) => [config.name, config] as const))('casco por fora: %s', (_, config) => {
  const shape = new HullShape(config);
  const solid = hullSolid(shape);
  const radius = 0.25;

  it('uma esfera em qualquer lugar em volta sai do casco, pelo caminho curto', () => {
    const next = random(3);
    let touched = 0;
    for (let i = 0; i < 4000; i++) {
      const p = { x: (next() - 0.5) * (config.hull.beam + 1), y: solid.bottom - 0.5 + next() * (solid.top - solid.bottom + 1), z: (next() - 0.5) * (config.hull.length + 3) };
      const push = solid.touch(p, radius);
      if (!push) {
        expect(insideHull(shape, p), JSON.stringify(p)).toBe(false);
        continue;
      }
      touched++;
      if (!insideHull(shape, p)) expect(Math.hypot(push.x, push.y, push.z)).toBeLessThanOrEqual(radius + 0.2);
    }
    expect(touched).toBeGreaterThan(200);
  });

  it('10.000 passos aleatórios em volta e por baixo, com o navio andando e balançando, sem entrar nele', () => {
    const course: ShipCourse = { x: 2000, z: -1500, heading: 0.4, fromSpeed: 1.6, speed: 1.6, startedAt: NOW, turn: 0.03, fromTurn: 0.03 };
    const { length, beam } = config.hull;
    let [at, pose] = [NaN, null as ReturnType<Frame['poseAt']> | null];
    const poseAt = (t: number) => {
      if (t !== at) [at, pose] = [t, shipPose({ length, beam, lag: config.motion.lag }, courseAt(course, t), sea, t)];
      return pose!;
    };
    const frame: Frame = { id: config.id, poseAt };
    const around: Surroundings = {
      land: deep,
      waterAt: (x, z, t) => surfaceAt(seaMoment(sea, t, { originX: x, originZ: z }), 0, 0).height,
      hosts: [outsideOf(frame, solid)],
    };
    const next = random(11);
    const start = toWorld(poseAt(NOW), { x: beam / 2 + 2, y: -1.4, z: 0 });
    let body: Body = { ...createBody('world', start.x, start.y, start.z), mode: 'swim', grounded: false };
    let input: BodyInput = { moveX: 0, moveY: 1 };
    let near = 0;
    for (let i = 1; i <= 10_000; i++) {
      const t = NOW + i * STEP_TIME;
      if (i % 45 === 0) {
        // Rumo a um ponto do casco, para bater nele de todo lado.
        const goal = toWorld(poseAt(t), { x: (next() - 0.5) * beam, y: next() * -config.hull.draft, z: (next() - 0.5) * length });
        body = { ...body, yaw: Math.atan2(body.x - goal.x, body.z - goal.z) + (next() - 0.5), pitch: Math.atan2(goal.y - body.y - EYE_HEIGHT, 3) };
        input = { moveX: next() * 0.6 - 0.3, moveY: 1, dive: next() < 0.45, jump: next() < 0.2, burden: next() < 0.1 ? 'cargo' : 'free' };
      }
      ({ body } = stepBody(body, input, around, t));
      // Um nadador não alcança o navio: se ficou para trás, recomeça junto dele.
      const local = toShip(poseAt(t), body);
      if (Math.hypot(local.x, local.z) > length) body = { ...body, ...toWorld(poseAt(t), { x: beam / 2 + 2, y: -1.4, z: -length / 3 }), mode: 'swim', surface: null };
      else {
        near++;
        const eye = toShip(poseAt(t), { ...body, y: body.y + EYE_HEIGHT });
        if (insideHull(shape, eye)) throw new Error(`olhos dentro do casco no passo ${i}: ${JSON.stringify({ eye, mode: body.mode })}`);
        if (body.mode === 'swim' && insideHull(shape, toShip(poseAt(t), { ...body, y: body.y + 0.3 }))) throw new Error(`pés dentro do casco no passo ${i}`);
      }
    }
    expect(near).toBeGreaterThan(5000);
  });
});

describe('entre o casco e uma pedra', () => {
  it('o corpo vai para a água livre mais próxima', () => {
    const shape = new HullShape(SHIPS[2]);
    const solid = hullSolid(shape);
    // Um paredão a prumo a estibordo, e o navio que chega de lado até encostar nele.
    const wall = landSpaceOf({ terrainAt: (x) => (x > 6 ? 12 : -20), slopeAt: () => 0, soilAt: () => ({ kind: 'rock', heat: 0 }) });
    const frame: Frame = { id: 'galleon', poseAt: (t) => ({ x: Math.min(t, 2), y: 0, z: 0, heading: 0, pitch: 0, roll: 0 }) };
    const around: Surroundings = { land: wall, waterAt: () => 0, hosts: [outsideOf(frame, solid)] };
    let body: Body = { ...createBody('world', 5.6, -1.45, 0), mode: 'swim', grounded: false };
    for (let i = 1; i < 240; i++) ({ body } = stepBody(body, { moveX: 0, moveY: 0 }, around, i * STEP_TIME));
    const local = { x: body.x - 2, y: body.y + EYE_HEIGHT, z: body.z };
    expect(insideHull(shape, local)).toBe(false);
    expect(body.x).toBeLessThan(6);
    expect(solid.touch(local, 0.2)).toBeNull();
  });
});
