import { describe, expect, it } from 'vitest';
import { courseAt } from '../sea/ship-motion';
import { SHIPS } from '../ships';
import { braceYards, createControls, dropAnchor, haulSail, steer, type ShipControls } from './ship-controls';
import { advance, startVoyage, type Voyage } from './voyage';

const [sloop, , galleon] = SHIPS;

/** Navega por 60 s com a taxa de quadros dada, com ordens nos mesmos instantes. */
function sail(config: (typeof SHIPS)[number], frame: number): Voyage {
  const { handling } = config;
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
      voyage = advance(voyage, controls, config, 1000 + at);
      controls = order(controls, 1000 + at);
    }
    voyage = advance(voyage, controls, config, 1000 + t);
  }
  return advance(voyage, controls, config, 1060);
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
    expect(advance(start, controls, sloop, 5000).course).toBe(start.course);
  });

  /** Velas abertas e no ângulo `yard`, em linha reta com o rumo dado, depois de um minuto. */
  const cruising = (config: (typeof SHIPS)[number], heading: number, yard: number) => {
    const pulled = config.masts.reduce((c, _, i) => braceYards(haulSail(c, config.handling, i, 1, 9, 0), config.handling, i, Math.sign(yard) * 9, yard, 0), createControls(config, 0));
    // Solta na pausa da posição pedida.
    const at = (Math.abs(yard) * config.handling.brace.time) / 2 / config.handling.brace.slots + 0.2;
    const held = config.masts.reduce((c, _, i) => braceYards(c, config.handling, i, 0, 0, at), pulled);
    return advance(advance(startVoyage({ x: 0, z: 0, heading }, 0), pulled, config, at), held, config, 60).course.speed / config.motion.speed;
  };

  it('com a vela ideal ganha 10%, e contra o vento anda a 35%', () => {
    expect(cruising(sloop, Math.PI, (60 - (50 * 30) / 135) / 60)).toBeCloseTo(1.1);
    expect(cruising(sloop, (-150 * Math.PI) / 180 + Math.PI, 0)).toBeCloseTo(0.35);
    expect(cruising(sloop, Math.PI, 0)).toBeGreaterThan(0.35);
    expect(cruising(sloop, Math.PI, 0)).toBeLessThan(0.7);
  });

  it.each(SHIPS.map((config) => ({ name: config.name, config })))('$name: em círculos longos, os degraus do vento caem no mesmo instante em qualquer taxa de quadros', ({ config }) => {
    const { handling } = config;
    const controls = steer(config.masts.reduce((c, _, i) => haulSail(c, handling, i, 1, 9, 0), createControls(config, 0)), 1, 0);
    const run = (frame: number) => {
      let voyage = startVoyage({ x: 0, z: 0, heading: Math.PI }, 0);
      const speeds = new Set<number>();
      for (let t = 0; t < 180; t += frame) {
        voyage = advance(voyage, controls, config, t);
        speeds.add(voyage.course.speed);
      }
      return { voyage: advance(voyage, controls, config, 180), speeds };
    };
    const [smooth, jerky] = [run(1 / 60), run(1.7)];
    expect(jerky.voyage).toEqual(smooth.voyage);
    // Uma volta passa por vento bom e ruim.
    expect(Math.max(...smooth.speeds) - Math.min(...smooth.speeds)).toBeGreaterThan(0.4 * config.motion.speed);
  });
});
