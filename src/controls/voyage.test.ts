import { describe, expect, it } from 'vitest';
import { courseAt } from '../sea/ship-motion';
import { SHIPS } from '../ships';
import { createControls, dropAnchor, haulSail, steer, type ShipControls } from './ship-controls';
import { advance, startVoyage, type Voyage } from './voyage';

const [sloop, , galleon] = SHIPS;

/** Navega por 60 s com a taxa de quadros dada, com ordens nos mesmos instantes. */
function sail(config: (typeof SHIPS)[number], frame: number): Voyage {
  const { handling, motion } = config;
  const orders: [number, (c: ShipControls, t: number) => ShipControls][] = [
    [1.23, (c, t) => haulSail(c, handling, 0, 1, 1, t)],
    [3, (c, t) => steer(c, 1, t)],
    [4.1, (c, t) => steer(c, 0, t)],
    [30, (c, t) => steer(c, -1, t)],
    [30.7, (c, t) => steer(c, 0, t)],
    [50, (c, t) => dropAnchor(c, t)],
  ];
  let controls = createControls(config, 0);
  let voyage = startVoyage({ x: 0, z: 0, heading: 0 }, 1000);
  let next = 0;
  for (let t = 0; t <= 60; t += frame) {
    while (next < orders.length && orders[next][0] <= t) {
      const [at, order] = orders[next++];
      voyage = advance(voyage, controls, handling, motion.speed, 1000 + at);
      controls = order(controls, 1000 + at);
    }
    voyage = advance(voyage, controls, handling, motion.speed, 1000 + t);
  }
  return advance(voyage, controls, handling, motion.speed, 1060);
}

describe('viagem', () => {
  it.each([sloop, galleon].map((config) => ({ name: config.name, config })))('$name: a rota não depende da taxa de quadros', ({ config }) => {
    const [a, b] = [sail(config, 1 / 60), sail(config, 1 / 7)];
    expect(b).toEqual(a);
    expect(Math.hypot(courseAt(a.course, 1060).x, courseAt(a.course, 1060).z)).toBeGreaterThan(5);
  });

  it('ancorado, o navio para de andar e de girar', () => {
    const { course } = sail(sloop, 1 / 30);
    expect(courseAt(course, 2000)).toEqual(courseAt(course, 1070));
  });

  it('sem ordem nova, a rota não muda', () => {
    const controls = createControls(sloop, 0);
    const start = startVoyage({ x: 1, z: 2, heading: 3 }, 0);
    expect(advance(start, controls, sloop.handling, 7, 5000).course).toBe(start.course);
  });
});
