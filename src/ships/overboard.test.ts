import { describe, expect, it } from 'vitest';
import { toShip, toWorld } from '../combat/flight';
import { BodySim, stepBody, type BodyInput, type Contact, type Surroundings } from '../player/body';
import { createBody, type Body, type Frame } from '../player/frames';
import { overlaps, supportAt, type Vec3 } from '../player/nav';
import { EYE_HEIGHT, STEP_TIME } from '../player/player';
import { landSpaceOf } from '../world/land-space';
import type { ShipPose } from '../sea/ship-motion';
import type { ShipUserData } from './build-ship';
import { SHIPS, buildShip } from './index';
import { shipHost } from './ship-host';

const land = landSpaceOf({ terrainAt: () => -40, slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) });
const DEGREE = Math.PI / 180;
const ships = SHIPS.map((config) => ({ config, data: buildShip(config).userData as ShipUserData }));
const steady = (id: string, pose: Partial<ShipPose>, speed = 0): Frame => ({ id, poseAt: (t) => ({ x: 0, y: 0, heading: 0, pitch: 0, roll: 0, ...pose, z: (pose.z ?? 0) - speed * t }) });

/** Lugares no convés rente à borda, a cada 0,7 m, com o rumo para fora. */
function railSpots({ nav, length, beam }: ShipUserData): { at: Vec3; yaw: number }[] {
  const { holds } = nav.rail!;
  const spots: { at: Vec3; yaw: number }[] = [];
  const add = (x: number, z: number, yaw: number) => {
    const y = supportAt(nav, x, z, 20, 0)?.y;
    if (y !== undefined && holds(x, 20, z) && !overlaps(nav, x, z, y)) spots.push({ at: { x, y, z }, yaw });
  };
  for (let z = -length / 2 - 2; z < length / 2 + 2; z += 0.7) {
    let half = 0;
    while (half < beam && holds(half + 0.02, 20, z)) half += 0.02;
    if (half < 0.4) continue;
    for (const side of [1, -1]) add(side * (half - 0.3), z, (-side * Math.PI) / 2);
  }
  for (let x = -beam / 2 + 0.5; x < beam / 2 - 0.4; x += 0.7) {
    let z = length / 2 - 2;
    while (holds(x, 20, z + 0.02)) z += 0.02;
    add(x, z - 0.35, Math.PI);
  }
  return spots;
}

describe.each(ships.map((ship) => [ship.config.name, ship] as const))('pela borda: %s', (_, { data }) => {
  const spots = railSpots(data);

  it('de toda a borda, com o navio rolado até 12°, o salto termina na água ou no convés, e nunca no casco', () => {
    expect(spots.length).toBeGreaterThan(data.length);
    let [wet, leaps] = [0, 0];
    for (const [roll, pitch] of [[0, 0], [12, 0], [-12, 0], [8, 6], [-8, -6]]) {
      const frame = steady(data.id, { roll: roll * DEGREE, pitch: pitch * DEGREE });
      const around: Surroundings = { land, waterAt: () => 0, hosts: [shipHost(data, frame)] };
      for (const { at, yaw } of spots) {
        for (const [push, run] of [[0.15, false], [1, false], [1, true]] as const) {
          let body: Body = { ...createBody(data.id, at.x, at.y, at.z, yaw) };
          const input: BodyInput = { moveX: 0, moveY: push, run, jump: true };
          const where = () => `de (${at.x.toFixed(2)}, ${at.y.toFixed(2)}, ${at.z.toFixed(2)}), rolado ${roll}°, a ${push}: ${JSON.stringify(body)}`;
          let done = false;
          for (let i = 1; i < 600 && !done; i++) {
            ({ body } = stepBody(body, input, around, i * STEP_TIME));
            done = body.grounded || body.mode === 'swim' || body.mode === 'dive';
            if (body.frame === 'world' && data.solid.touch(toShip(frame.poseAt(0), { ...body, y: body.y + EYE_HEIGHT }), 0.05)) throw new Error(`olhos no casco, ${where()}`);
          }
          if (!done) throw new Error(`não chega a lugar nenhum, ${where()}`);
          if (push < 1) continue;
          leaps++;
          if (body.frame === 'world') wet++;
        }
      }
    }
    expect(wet / leaps, 'saltos decididos que passam da borda').toBeGreaterThan(0.75);
  }, 60_000);

  it('andando ou correndo contra a borda, com o navio em marcha, ninguém sai', () => {
    const around: Surroundings = { land, waterAt: () => 0, hosts: [shipHost(data, steady(data.id, { roll: 0.2 }, 7))] };
    for (const { at, yaw } of spots) {
      let body = createBody(data.id, at.x, at.y, at.z, yaw + 0.3);
      for (let i = 1; i < 60; i++) ({ body } = stepBody(body, { moveX: 0, moveY: 1, run: true }, around, i * STEP_TIME));
      expect(body.frame, JSON.stringify([at, yaw, body])).toBe(data.id);
    }
  });

  it('caindo de um penhasco no convés, passa ao navio e diz a velocidade da queda em relação a ele', () => {
    const frame = steady(data.id, { roll: 0.1 });
    const around: Surroundings = { land, waterAt: () => 0, hosts: [shipHost(data, frame)] };
    // Na vertical de um ponto do convés, a meio caminho do eixo à borda.
    const { at } = spots.find((spot) => Math.abs(spot.at.z) < 3)!;
    const { x, z } = toWorld(frame.poseAt(0), { ...at, x: at.x / 2 });
    let body: Body = { ...createBody('world', x, 14, z), mode: 'air', grounded: false };
    let landed: Contact | null = null;
    for (let i = 1; i < 300 && !landed; i++) {
      const step = stepBody(body, { moveX: 0, moveY: 0 }, around, i * STEP_TIME);
      ({ body } = step);
      landed = step.contact;
    }
    expect(body.frame).toBe(data.id);
    expect(landed!.kind).toBe('land');
    expect(landed!.speed ** 2 / 19.62).toBeCloseTo(14 - body.y, 0);
  });
});

describe('de um navio a outro, com os cascos encostados', () => {
  const [sloop, , galleon] = ships.map(({ data }) => data);
  const frames = [steady('sloop', {}, 3), steady('galleon', { x: -(sloop.beam + galleon.beam) / 2 + 0.1, z: 0 }, 3)];
  const around: Surroundings = { land, waterAt: () => 0, hosts: [shipHost(sloop, frames[0]), shipHost(galleon, frames[1])] };
  const go = (body: Body) => {
    const seen = new Set<string>();
    for (let i = 1; i < 240; i++) {
      ({ body } = stepBody(body, { moveX: 0, moveY: 1, run: true, jump: i > 1 && i < 20 }, around, i * STEP_TIME));
      seen.add(body.frame);
      if (body.mode === 'swim' || body.mode === 'dive' || (seen.size > 1 && body.grounded)) break;
    }
    return body;
  };

  it('do Galeão se desce à Chalupa', () => {
    const y = supportAt(galleon.nav, galleon.beam / 2 - 1.6, -1, 20, 0)!.y;
    expect(go(createBody('galleon', galleon.beam / 2 - 1.6, y, -1, -Math.PI / 2))).toMatchObject({ frame: 'sloop', grounded: true });
  });

  it('do convés da Chalupa não se alcança a borda do Galeão', () => {
    const y = supportAt(sloop.nav, -0.6, -1.2, 20, 0)!.y;
    expect(go(createBody('sloop', -0.6, y, -1.2, Math.PI / 2)).frame).not.toBe('galleon');
  });
});

describe('BodySim, do convés à água', () => {
  const [{ data }] = ships;
  const frame: Frame = { id: 'sloop', poseAt: (t) => ({ x: 0, z: -6 * t, heading: 0.1 * t, y: 0.4 * Math.sin(t), pitch: 0.05 * Math.sin(t), roll: 0.15 * Math.sin(0.8 * t) }) };
  const around: Surroundings = { land, waterAt: (x, _, t) => 0.2 * Math.sin(x / 4 + t), hosts: [shipHost(data, frame)] };
  const spot = railSpots(data).find(({ at }) => at.x > 0 && Math.abs(at.z) < 3)!;
  const start = () => createBody('sloop', spot.at.x, spot.at.y, spot.at.z, spot.yaw);
  const inputs: BodyInput[] = [{ moveX: 0, moveY: 0 }, { moveX: 0, moveY: 1, run: true, jump: true }, { moveX: 0, moveY: 1 }, { moveX: 0.5, moveY: 1, jump: true }];

  it('dá o mesmo corpo a 20, 60 e 144 quadros por segundo', () => {
    const trip = (fps: number) => {
      const sim = new BodySim(start(), 100);
      const contacts: Contact[] = [];
      inputs.forEach((input, half) => {
        for (let i = 1; i <= fps / 2; i++) contacts.push(...sim.update(100 + half / 2 + i / fps, input, around));
      });
      return { body: sim.body, contacts };
    };
    const reference = trip(60);
    expect(reference.body.frame).toBe('world');
    expect(reference.contacts).toHaveLength(1);
    for (const fps of [20, 144]) expect(trip(fps), `${fps} fps`).toEqual(reference);
  });

  it('os olhos mostrados não saltam ao passar da borda', () => {
    const sim = new BodySim(start(), 100);
    let before: Vec3 | null = null;
    let left = false;
    for (let i = 1; i < 400; i++) {
      const t = 100 + i / 250;
      sim.update(t, inputs[1], around);
      const eye = sim.eyeInWorld(t, around);
      if (before) expect(Math.hypot(eye.x - before.x, eye.y - before.y, eye.z - before.z), `quadro ${i}`).toBeLessThan(15 / 250);
      before = eye;
      left ||= sim.body.frame === 'world';
      if (sim.body.mode === 'dive') break;
    }
    expect(left).toBe(true);
  });
});
