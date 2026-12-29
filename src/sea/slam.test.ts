import { describe, expect, it } from 'vitest';
import { SHIPS, buildShip } from '../ships';
import { SLAM_ANCHORS } from '../ships/parts/slam-points';
import { MAX_CATCH_UP, SLAM_TICK, slamsAt, ticksSince, type Slam, type SlamShip } from './slam';
import { steadySea } from './sea-state';
import type { SeaStateId } from './waves';

const ships = SHIPS.map((config): SlamShip & { name: string } => {
  const model = buildShip(config);
  return {
    name: config.name,
    key: config.id,
    hull: { length: config.hull.length, beam: config.hull.beam, lag: config.motion.lag },
    // Além da borda do mapa: água funda por toda a rota.
    course: { x: 9000, z: 9000, heading: 0, fromSpeed: config.motion.speed, speed: config.motion.speed, startedAt: 0 },
    points: SLAM_ANCHORS.map((name) => model.getObjectByName(name)!.position),
  };
});

/** Impactos em 5 minutos navegando. */
const sail = (ship: SlamShip, id: SeaStateId): Slam[] => {
  const slams: Slam[] = [];
  for (let tick = 0; tick < 300 / SLAM_TICK; tick++) slams.push(...slamsAt(ship, steadySea(id), tick));
  return slams;
};

describe.each(ships)('impacto na proa: $name', (ship) => {
  const storm = sail(ship, 'storm');

  it('nenhum no Litoral', () => {
    expect(sail(ship, 'coast')).toEqual([]);
  });

  it('pelo menos 5 na Tempestade, com força entre 0 e 1', () => {
    expect(storm.filter((s) => s.point === 0).length).toBeGreaterThanOrEqual(5);
    for (const { strength } of storm) {
      expect(strength).toBeGreaterThanOrEqual(0);
      expect(strength).toBeLessThanOrEqual(1);
    }
    // A força mede a batida inteira, não o instante em que ela começa.
    expect(Math.max(...storm.map((s) => s.strength))).toBeGreaterThan(0.4);
    expect(new Set(storm.map((s) => s.seed)).size).toBe(storm.length);
  });

  it('na Tempestade bate mais do que no Alto mar', () => {
    const force = (slams: readonly Slam[]) => slams.reduce((sum, { strength }) => sum + strength, 0);
    expect(force(storm)).toBeGreaterThan(force(sail(ship, 'open')));
  });

  it('é uma função pura do passo: outro cliente vê os mesmos impactos, em qualquer ordem', () => {
    for (const slam of [...storm].reverse()) expect(slamsAt(ship, steadySea('storm'), slam.tick)).toContainEqual(slam);
  });
});

describe('passos do relógio', () => {
  it('cobre cada passo uma única vez, em qualquer taxa de quadros', () => {
    for (const fps of [24, 60, 144]) {
      const seen: number[] = [];
      let last = Math.floor(1000 / SLAM_TICK);
      for (let frame = 1; frame <= fps * 3; frame++) {
        const ticks = ticksSince(last, 1000 + frame / fps);
        seen.push(...ticks);
        last = ticks.at(-1) ?? last;
      }
      expect(seen.length).toBeGreaterThanOrEqual(59);
      seen.forEach((tick, i) => i > 0 && expect(tick).toBe(seen[i - 1] + 1));
    }
  });

  it('descarta os passos perdidos depois de uma pausa', () => {
    const ticks = ticksSince(0, 5000);
    expect(ticks).toHaveLength(MAX_CATCH_UP);
    expect(ticks.at(-1)).toBe(Math.floor(5000 / SLAM_TICK));
  });
});
