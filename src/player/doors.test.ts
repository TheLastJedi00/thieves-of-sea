import { describe, expect, it } from 'vitest';
import { CLOSED_DOOR, CLOSE_DISTANCE, OPEN_ANGLE, OPEN_DISTANCE, SWING_TIME, doorAngle, stepDoor, type DoorState } from './doors';
import { RUN_SPEED } from './player';

const sill = { x: 0, y: 1, z: 0 };
const at = (z: number, y = 1, x = 0) => [{ x, y, z }];
const OPEN: DoorState = { opening: true, swing: 1 };

describe('portas automáticas', () => {
  it('abrem perto e só fecham além da distância maior', () => {
    expect(stepDoor(CLOSED_DOOR, sill, at(OPEN_DISTANCE + 0.01), 1).swing).toBe(0);
    expect(stepDoor(CLOSED_DOOR, sill, at(OPEN_DISTANCE - 0.01), 1).swing).toBe(1);
    expect(stepDoor(OPEN, sill, at(CLOSE_DISTANCE - 0.01), 1).swing).toBe(1);
    expect(stepDoor(OPEN, sill, at(CLOSE_DISTANCE + 0.01), 1).swing).toBe(0);
  });

  it('giram em SWING_TIME, do mesmo jeito em qualquer taxa de quadros', () => {
    for (const fps of [30, 60, 144]) {
      let door = CLOSED_DOOR;
      let time = 0;
      while (door.swing < 1) {
        door = stepDoor(door, sill, at(0.5), 1 / fps);
        time += 1 / fps;
      }
      expect(Math.abs(time - SWING_TIME)).toBeLessThanOrEqual(1 / fps + 1e-9);
    }
    expect(doorAngle(CLOSED_DOOR)).toBe(0);
    expect(doorAngle(OPEN)).toBeCloseTo(OPEN_ANGLE);
  });

  it('nunca fecham com alguém no vão ou no arco da folha, mesmo que outros se afastem', () => {
    for (let x = -0.4; x <= 0.4; x += 0.1) {
      for (let z = -0.85; z <= 0.85; z += 0.05) {
        expect(stepDoor(OPEN, sill, [...at(z, 1, x), ...at(9)], 10).swing).toBe(1);
      }
    }
    expect(stepDoor(OPEN, sill, [], 10).swing).toBe(0);
  });

  it('abrem a 2 m de quem corre, e já saíram do caminho quando ele chega', () => {
    const runner = (z: number) => [{ x: 0, y: 1, z, running: true }];
    expect(stepDoor(CLOSED_DOOR, sill, runner(2.01), 1).swing).toBe(0);
    let door = CLOSED_DOOR;
    for (let z = 2.2; z > 0.25; z -= RUN_SPEED / 60) door = stepDoor(door, sill, runner(z), 1 / 60);
    expect(door.swing).toBeCloseTo(1);
    expect(stepDoor(OPEN, sill, runner(2.3), 1).swing).toBe(1);
  });

  it('contam quem está na escada ao lado, mas não em outro convés', () => {
    expect(stepDoor(CLOSED_DOOR, sill, at(1, 1.8), 1).opening).toBe(true);
    expect(stepDoor(CLOSED_DOOR, sill, at(0, 3.2), 1).opening).toBe(false);
  });
});
