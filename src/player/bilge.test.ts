import { describe, expect, it } from 'vitest';
import { buildShip, SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { shipHost } from '../ships/ship-host';
import { stepBody, type BodyInput, type Surroundings } from './body';
import { createBody, steadyFrame, type Body } from './frames';
import { MOVE_SPEED, STEP_TIME } from './player';
import { WADE_FROM, WADE_SPEED } from './water';

/** O vau no porão: a mesma regra de quem anda na beira da praia, mas sem nunca nadar. */
describe.each(SHIPS.map((c) => [c.name, c] as const))('Porão alagado: %s', (_name, config) => {
  const ship = buildShip(config);
  const data = ship.userData as ShipUserData;
  const { position } = ship.getObjectByName('hold')!;
  const frame = steadyFrame('ship-0', {});
  const land = { supportAt: () => null } as unknown as Surroundings['land'];
  const inWater = (depth: number): Surroundings => ({ land, waterAt: () => 0, hosts: [{ ...shipHost(data, frame), bilgeAt: () => position.y + depth }] });
  const start = createBody(frame.id, position.x, position.y, position.z);
  /** Anda para o lado livre mais comprido e devolve o corpo com a velocidade cheia. */
  const walk = (depth: number, input: Partial<BodyInput> = {}, yaw = 0): Body => {
    let body: Body = { ...start, yaw };
    for (let i = 1; i <= 14; i++) body = stepBody(body, { moveX: 0, moveY: 1, ...input }, inWater(depth), i * STEP_TIME).body;
    return body;
  };
  const yaw = [0, 1, 2, 3].map((k) => (k * Math.PI) / 2).find((angle) => Math.hypot(walk(0, {}, angle).vx, walk(0, {}, angle).vz) > MOVE_SPEED - 0.01)!;
  const speed = (depth: number) => Math.hypot(walk(depth, {}, yaw).vx, walk(depth, {}, yaw).vz);

  it('anda-se cada vez mais devagar a partir de 0,50 m, até 55%, e nunca se nada', () => {
    expect(speed(-Infinity)).toBeCloseTo(MOVE_SPEED, 6);
    expect(speed(WADE_FROM - 0.15)).toBeCloseTo(MOVE_SPEED, 6);
    expect(speed(1.2)).toBeCloseTo(MOVE_SPEED * WADE_SPEED, 1);
    expect(speed(1.5)).toBeCloseTo(MOVE_SPEED * WADE_SPEED, 1);
    expect(speed(0.85)).toBeGreaterThan(speed(1.2));
    for (const depth of [0.3, 1, 1.5, 1.75]) expect(walk(depth, {}, yaw).mode).toBe('walk');
  });

  it('com água pela cintura não se salta', () => {
    const jumps = (depth: number) => !walk(depth, { jump: true, moveY: 0 }).grounded;
    expect(jumps(0.4)).toBe(true);
    expect(jumps(0.6)).toBe(false);
  });

  it('no convés, a água do porão não muda nada', () => {
    const deck = ship.getObjectByName('helm')!.position;
    let body = createBody(frame.id, deck.x, deck.y, deck.z);
    for (let i = 1; i <= 5; i++) body = stepBody(body, { moveX: 0, moveY: 0, jump: true }, inWater(1.5), i * STEP_TIME).body;
    expect(body.grounded).toBe(false);
  });
});
