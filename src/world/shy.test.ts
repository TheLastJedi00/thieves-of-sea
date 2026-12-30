import { describe, expect, it } from 'vitest';
import type { AnimalPose } from './animals';
import { SHYNESS, scaredPose, seaward, stepScare, type Scare } from './shy';

const POSE: AnimalPose = { kind: 'lizard', id: 0, own: 0.5, x: 100, y: 2, z: 50, heading: 1, beat: 0, effort: 0, graze: 0, rest: 0, pitch: 0, roll: 0 };
const shyness = SHYNESS.lizard!;
const DT = 1 / 30;
const anywhere = () => true;
const person = (dx: number, dz: number, y = 3) => ({ x: POSE.x + dx, y, z: POSE.z + dz });

/** Roda a fuga por `seconds`, com alguém no mesmo lugar. */
function live(scare: Scare | null, who: ReturnType<typeof person>[], seconds: number, canStand: (x: number, z: number) => boolean = anywhere): Scare | null {
  for (let t = 0; t < seconds; t += DT) {
    const next = stepScare(scare, POSE, who, DT, shyness, canStand);
    if (scare && next) {
      expect(Math.hypot(next.x - scare.x, next.z - scare.z)).toBeLessThan(shyness.speed * DT + 1e-6);
      expect(canStand(next.x, next.z)).toBe(true);
    }
    scare = next;
  }
  return scare;
}

describe('fuga local', () => {
  it('ninguém por perto, ou alguém muito acima: fica onde o relógio diz', () => {
    expect(live(null, [], 1)).toBeNull();
    expect(live(null, [person(4.2, 0)], 1)).toBeNull();
    expect(live(null, [person(1, 0, 20)], 1)).toBeNull();
  });

  it('a 4 m, foge para o lado oposto, para fora do alcance, e espera', () => {
    const away = live(null, [person(3.8, 0)], 4)!;
    expect(away.x).toBeLessThan(POSE.x - 2);
    expect(away.fleeing).toBe(false);
    expect(away.effort).toBe(0);
    const pose = scaredPose(POSE, away, 0.4, shyness, (x) => x / 100);
    expect(pose.y).toBeCloseTo(away.x / 100);
    expect(Math.sin(pose.heading)).toBeLessThan(-0.99);
  });

  it('com todos longe, volta e retoma a pose do relógio', () => {
    const away = live(null, [person(2, 1)], 3);
    expect(away).not.toBeNull();
    expect(live(away, [person(40, 0)], 15)).toBeNull();
  });

  it('desvia do que não pode pisar e, encurralado, não sai do lugar', () => {
    // Parede a oeste: só há saída para os lados.
    const wall = (x: number) => x > POSE.x - 0.5;
    const beside = live(null, [person(2, 0)], 3, wall)!;
    expect(Math.abs(beside.z - POSE.z)).toBeGreaterThan(2);
    const stuck = live(null, [person(2, 0)], 2, (x, z) => Math.hypot(x - POSE.x, z - POSE.z) < 0.3)!;
    expect(Math.hypot(stuck.x - POSE.x, stuck.z - POSE.z)).toBeLessThan(0.3);
  });

  it('a foca foge para a água, mesmo com gente do lado do mar, e boia enquanto alguém está por perto', () => {
    // Praia que desce para o leste e chega ao mar em x = 108.
    const beach = (x: number): number => 0.8 - (x - POSE.x) / 10;
    const seal = { ...POSE, kind: 'seal' as const };
    const refuge = (x: number, z: number) => seaward(x, z, beach);
    const run = (scare: Scare | null, away: number): Scare | null => {
      for (let t = 0; t < 14; t += DT) scare = stepScare(scare, seal, [person(away, 7)], DT, SHYNESS.seal!, anywhere, refuge);
      return scare;
    };
    expect(run(null, -13)).toBeNull();
    const wet = run(null, 9)!;
    expect(beach(wet.x)).toBeLessThan(-1.1);
    expect(wet.fleeing).toBe(false);
    expect(scaredPose(seal, wet, 0.75, SHYNESS.seal!, beach).y).toBe(-0.4);
    // Sem ninguém, sai da água.
    expect(run(run(run(wet, 80), 80), 80)).toBeNull();
  });

  it('não vai além do alcance, por mais que o sigam', () => {
    let scare: Scare | null = null;
    for (let t = 0; t < 20; t += DT) scare = stepScare(scare, POSE, [{ x: (scare?.x ?? POSE.x) + 2, y: 2, z: scare?.z ?? POSE.z }], DT, shyness, anywhere);
    expect(Math.hypot(scare!.x - POSE.x, scare!.z - POSE.z)).toBeLessThanOrEqual(shyness.range);
  });
});
