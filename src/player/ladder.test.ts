import { describe, expect, it } from 'vitest';
import { toShip, toWorld } from '../combat/flight';
import { landSpaceOf } from '../world/land-space';
import { stepBody, type BodyInput, type Host, type Surroundings } from './body';
import { WORLD, createBody, type Body, type Frame } from './frames';
import { CLIMB_SPEED, CARGO_CLIMB_SPEED, GRAB_REACH, ladderInReach, type Ladder } from './ladder';
import type { Vec3 } from './nav';
import { EYE_HEIGHT, STEP_TIME } from './player';
import { floor, wall } from './test-ship';

const STILL: BodyInput = { moveX: 0, moveY: 0 };
const UP: BodyInput = { moveX: 0, moveY: 1 };
const DOWN: BodyInput = { moveX: 0, moveY: -1 };

/** Escada de exemplo no costado de estibordo, reta: borda a 2,1 m e convés a 1,3 m da água. */
const ladderOn = (frame: string): Ladder => ({ id: `${frame}.starboard`, foot: { x: 2.1, y: -1.2, z: 0 }, top: { x: 2.1, y: 2.1, z: 0 }, out: { x: 1, y: 0, z: 0 }, landing: { x: 1.5, y: 1.3, z: 0 } });
const deck = { floors: [floor('main', -6, 6, 1.3, 2)], ramps: [], walls: [wall(2, -6, 2, 6, 0.8, 2.1)], blocks: [] };
const host = (frame: Frame): Host => ({ frame, solid: null, space: deck, holds: (x, _, z) => Math.abs(x) < 2 && Math.abs(z) < 6, brim: () => 2.1, ladders: [ladderOn(frame.id)] });
const around = (hosts: Host[], ladders: Ladder[] = []): Surroundings => ({
  land: landSpaceOf({ terrainAt: () => -30, slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) }),
  waterAt: () => 0,
  hosts,
  ladders,
});

/** Navio que anda para o norte a `speed` m/s, vira e balança. */
const moving = (speed: number): Frame => ({ id: 'ship', poseAt: (t) => ({ x: 3 * Math.sin(t / 20), z: -speed * t, heading: 0.05 * t, y: 0.4 * Math.sin(t), pitch: 0.05 * Math.sin(0.7 * t), roll: 0.15 * Math.sin(0.9 * t) }) });
const still: Frame = { id: 'ship', poseAt: () => ({ x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 }) };

const swimmer = (p: Vec3, yaw = Math.PI / 2): Body => ({ ...createBody('world', p.x, 0.25 - EYE_HEIGHT, p.z, yaw), mode: 'swim', grounded: false });

function run(body: Body, input: BodyInput, where: Surroundings, seconds: number, from = 0, visit?: (now: Body, before: Body, t: number) => void): Body {
  for (let i = 1; i <= Math.round(seconds / STEP_TIME); i++) {
    const t = from + i * STEP_TIME;
    const next = stepBody(body, input, where, t).body;
    visit?.(next, body, t);
    body = next;
  }
  return body;
}

/** Sobe até pisar em cima. */
function climbUp(body: Body, where: Surroundings, from = 0, visit?: Parameters<typeof run>[5]): Body {
  for (let t = from; t < from + 6 && body.mode !== 'walk'; t += STEP_TIME) body = run(body, UP, where, STEP_TIME, t, visit);
  return body;
}

describe('escada', () => {
  for (const speed of [0, 2.5, 7]) {
    it(`com o navio a ${speed} m/s, E seguro agarra quando ela passa, e W leva ao convés sem salto dos olhos`, () => {
      const frame = moving(speed);
      const where = around([host(frame)]);
      const at = toWorld(frame.poseAt(1), { x: 2.8, y: 0, z: 0 });
      const eyeAt = (b: Body, t: number) => (b.frame === 'world' ? { ...b, y: b.y + EYE_HEIGHT } : toWorld(frame.poseAt(t), { x: b.x, y: b.y + EYE_HEIGHT, z: b.z }));
      const smooth = (now: Body, before: Body, t: number) => {
        const [a, b] = [eyeAt(before, t - STEP_TIME), eyeAt(now, t)];
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(speed * STEP_TIME + 0.12);
      };
      const held = run(swimmer(at), { ...STILL, use: true }, where, 1, 0.6, smooth);
      expect(held).toMatchObject({ mode: 'ladder', frame: 'ship', ladder: 'ship.starboard' });
      const top = climbUp(held, where, 1.6, smooth);
      expect(top).toMatchObject({ mode: 'walk', frame: 'ship', ladder: null, x: expect.closeTo(1.5), y: expect.closeTo(1.3), z: expect.closeTo(0) });
    });
  }

  it('sobe a 1,2 m/s e, com carga, a 0,6 m/s', () => {
    const where = around([host(still)]);
    const held = run(swimmer({ x: 3, y: 0, z: 0 }), { ...STILL, use: true }, where, 0.5);
    expect(run(held, UP, where, 0.5).y - held.y).toBeCloseTo(CLIMB_SPEED / 2);
    expect(run(held, { ...UP, burden: 'item' }, where, 0.5).y - held.y).toBeCloseTo(CLIMB_SPEED / 2);
    expect(run(held, { ...UP, burden: 'cargo' }, where, 0.5).y - held.y).toBeCloseTo(CARGO_CLIMB_SPEED / 2);
    // No pé, para: não passa da última travessa.
    expect(run(held, DOWN, where, 5).mode).toBe('ladder');
  });

  it('desce do convés só com o olhar para o topo dela, e volta à água', () => {
    const where = around([host(still)]);
    const facing = (yaw: number, pitch: number): Body => ({ ...createBody('ship', 1.5, 1.3, 0, yaw), pitch });
    expect(run(facing(Math.PI / 2, 0), { ...STILL, use: true }, where, 0.5).mode).toBe('walk');
    const held = run(facing(-Math.PI / 2, -0.9), { ...STILL, use: true }, where, 0.6);
    expect(held.mode).toBe('ladder');
    expect(held.x).toBeGreaterThan(2.1);
    const down = run(held, DOWN, where, 3);
    expect(down.y + EYE_HEIGHT).toBeLessThan(0);
    const free = run(run(down, STILL, where, 0.1), { ...STILL, use: true }, where, 1.5);
    expect(free).toMatchObject({ frame: 'world', ladder: null });
    expect(free.mode).toMatch(/swim|dive/);
  });

  it('E solta só com um toque novo, e só agarra de novo depois de outro', () => {
    const where = around([host(still)]);
    const held = run(swimmer({ x: 3, y: 0, z: 0 }), { ...STILL, use: true }, where, 2);
    expect(held.mode).toBe('ladder');
    const off = run(run(held, STILL, where, 0.1), { ...STILL, use: true }, where, 1);
    expect(off.mode).not.toBe('ladder');
    expect(run(run(off, STILL, where, 0.05), { ...STILL, use: true }, where, 0.5).mode).toBe('ladder');
  });

  it('Espaço solta com impulso para fora, somado à velocidade do navio', () => {
    const frame: Frame = { id: 'ship', poseAt: (t) => ({ x: 0, y: 0, z: -5 * t, heading: 0, pitch: 0, roll: 0 }) };
    const where = around([host(frame)]);
    const held = run(run(swimmer({ x: 3, y: 0, z: 0 }), { ...STILL, use: true }, where, 0.4), UP, where, 1, 0.4);
    const off = run(held, { ...STILL, jump: true }, where, STEP_TIME * 2, 1.4);
    expect(off).toMatchObject({ frame: 'world', mode: 'air' });
    expect(off.vx).toBeGreaterThan(1.5);
    expect(off.vz).toBeCloseTo(-5, 0);
  });

  it('a mesma escada funciona num lugar fixo do mundo', () => {
    const quay = { ...ladderOn('world') };
    const land = around([], [quay]);
    const solidDeck: Surroundings = { ...land, land: { supportAt: (x, _z, feet, step) => (x < 2 && feet + step >= 1.3 ? { kind: 'floor', id: '', y: 1.3 } : { kind: 'terrain', id: '', y: -30 }), ceilingAt: () => Infinity, resolve: (x, z) => ({ x, z, clear: true }), crosses: () => false } };
    const held = run(swimmer({ x: 2.9, y: 0, z: 0.4 }), { ...STILL, use: true }, solidDeck, 0.5);
    expect(held).toMatchObject({ mode: 'ladder', frame: 'world' });
    expect(climbUp(held, solidDeck)).toMatchObject({ mode: 'walk', frame: 'world', x: expect.closeTo(1.5), y: expect.closeTo(1.3) });
  });

  it('as mãos seguem a curva das travessas', () => {
    const curved = { ...ladderOn('ship'), rungs: [0, 1, 2, 3].map((k) => ({ x: 2.1 + 0.2 * Math.sin(k), y: -1.2 + k * 0.9, z: 0 })) };
    const where = around([{ ...host(still), ladders: [curved] }]);
    const held = run(swimmer({ x: 3, y: 0, z: 0 }), { ...STILL, use: true }, where, 0.5);
    const xs: number[] = [];
    run(held, UP, where, 1.5, 0, (now) => void xs.push(now.x));
    expect(Math.max(...xs)).toBeCloseTo(2.1 + 0.2 * Math.sin(2) + 0.35, 1);
    expect(xs[xs.length - 1]).toBeLessThan(Math.max(...xs) - 0.03);
  });

  it('alcança a até 1,2 m, de 0,5 m abaixo do pé até o topo', () => {
    const where = around([host(still)]);
    const at = (x: number, eye: number, z = 0): Body => ({ ...swimmer({ x, y: 0, z }), y: eye - EYE_HEIGHT });
    const reaches = (b: Body) => ladderInReach(b, WORLD, where.hosts!, [], 0) !== null;
    expect(reaches(at(2.1 + GRAB_REACH - 0.01, 0))).toBe(true);
    expect(reaches(at(2.1 + GRAB_REACH + 0.01, 0))).toBe(false);
    expect(reaches(at(2.3, -1.2 - 0.45))).toBe(true);
    expect(reaches(at(2.3, -1.2 - 0.55))).toBe(false);
    expect(toShip(still.poseAt(0), at(2.3, 0)).x).toBeCloseTo(2.3);
  });
});
