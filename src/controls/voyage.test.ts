import { describe, expect, it } from 'vitest';
import { windAt } from '../climate/climate';
import { trimOf, yieldOf } from '../sea/sail-trim';
import { courseAt } from '../sea/ship-motion';
import { relativeWind, windHeading } from '../sea/wind';
import { SHIPS } from '../ships';
import { braceYards, createControls, driveAt, dropAnchor, haulSail, raiseAnchor, steer, type ShipControls } from './ship-controls';
import { advance, postpone, startVoyage, type Voyage } from './voyage';
import { atRest } from './work';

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

  it('adiar a viagem adianta o relógio sem mover o navio, nem no meio de uma rampa', () => {
    const config = sloop;
    const controls = haulSail(createControls(config, 0), config.handling, 0, 1, 1, 1000);
    for (const t of [1000.5, 1003.21, 1040]) {
      const voyage = advance(startVoyage({ x: 5, z: 6, heading: 1 }, 1000), controls, config, t);
      const later = postpone(voyage, 600);
      for (const dt of [0, 0.7, 5]) {
        const [a, b] = [courseAt(voyage.course, t + dt), courseAt(later.course, t + 600 + dt)];
        for (const key of ['x', 'z', 'heading'] as const) expect(b[key]).toBeCloseTo(a[key], 6);
      }
      expect(advance(later, controls, config, t + 600)).toEqual(later);
    }
  });

  it('sem ordem nova, a rota não muda', () => {
    const controls = createControls(sloop, 0);
    const start = startVoyage({ x: 1, z: 2, heading: 3 }, 0);
    expect(advance(start, controls, sloop, 5000).course).toBe(start.course);
  });

  /** Velas abertas e no ângulo `yard`, em linha reta, com o vento indo para `wind` graus da proa depois de um minuto. */
  const cruising = (config: (typeof SHIPS)[number], wind: number, yard: number) => {
    const heading = windHeading(windAt(0, 0, 60)) - (wind * Math.PI) / 180;
    const pulled = config.masts.reduce((c, _, i) => braceYards(haulSail(c, config.handling, i, 1, 9, 0), config.handling, i, Math.sign(yard) * 9, yard, 0), createControls(config, 0));
    // Solta na pausa da posição pedida.
    const at = (Math.abs(yard) * config.handling.brace.time) / 2 / config.handling.brace.slots + 0.2;
    const held = config.masts.reduce((c, _, i) => braceYards(c, config.handling, i, 0, 0, at), pulled);
    return advance(advance(startVoyage({ x: 0, z: 0, heading }, 0), pulled, config, at), held, config, 60).course.speed / config.motion.speed;
  };

  it('com a vela ideal ganha 10%, e contra o vento anda a 35%', () => {
    expect(cruising(sloop, 30, (60 - (50 * 30) / 135) / 60)).toBeCloseTo(1.1);
    expect(cruising(sloop, 180, 0)).toBeCloseTo(0.35);
    expect(cruising(sloop, 30, 0)).toBeGreaterThan(0.35);
    expect(cruising(sloop, 30, 0)).toBeLessThan(0.7);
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

describe('viagem com o vento girando', () => {
  /** Dezenas de milhões de segundos, como o relógio em uso. */
  const NOW = 31_000_000.4;
  const HOUR = 3600;

  /** Uma hora de viagem com a taxa de quadros dada. As ordens caem nos mesmos instantes, entre um quadro e outro. */
  const hour = (config: (typeof SHIPS)[number], fps: number, orders: [number, (c: ShipControls, t: number) => ShipControls][]) => {
    let controls = config.masts.reduce((c, _, i) => haulSail(c, config.handling, i, 1, 9, NOW - 100), createControls(config, 0));
    let voyage = startVoyage({ x: -2000, z: 3500, heading: 0.6 }, NOW);
    const speeds = new Set<number>();
    let next = 0;
    for (let frame = 1; frame <= HOUR * fps; frame++) {
      const t = NOW + frame / fps;
      for (; next < orders.length && NOW + orders[next][0] <= t; next++) {
        const at = NOW + orders[next][0];
        voyage = advance(voyage, controls, config, at);
        controls = orders[next][1](controls, at);
      }
      voyage = advance(voyage, controls, config, t);
      speeds.add(voyage.course.speed);
    }
    return { voyage: advance(voyage, controls, config, NOW + HOUR), speeds };
  };

  const { handling } = galleon;
  const ORDERS: [number, (c: ShipControls, t: number) => ShipControls][] = [
    [12.34, (c, t) => steer(c, 1, t)],
    [13.01, (c, t) => steer(c, 0, t)],
    [95.77, (c, t) => steer(c, -1, t)],
    [96.41, (c, t) => steer(c, 0, t)],
    [600.013, (c, t) => braceYards(c, handling, 0, 1, 0.5, t)],
    [600.034, (c, t) => braceYards(c, handling, 0, 0, 0.5, t)], // solta antes do passo seguinte
    [1200.5, (c, t) => braceYards(c, handling, 1, -2, -0.4, t)],
    [1203.27, (c, t) => braceYards(c, handling, 1, 0, -0.4, t)],
    [1800.9, (c, t) => haulSail(c, handling, 2, -1, 1, t)],
    [1806.6, (c, t) => haulSail(c, handling, 2, 0, 0, t)],
    [2400.1, (c, t) => dropAnchor(c, t)],
    [2500.3, (c, t) => raiseAnchor(c, handling, 3, t)],
  ];

  it.each([['sem ordens', []], ['com ordens', ORDERS]] as const)('%s, a rota de uma hora é a mesma a 10, 30 e 144 quadros por segundo', (_, orders) => {
    const [slow, middle, fast] = [10, 30, 144].map((fps) => hour(galleon, fps, [...orders]));
    expect(slow.voyage).toEqual(fast.voyage);
    expect(middle.voyage).toEqual(fast.voyage);
    // O vento mudou o rendimento das velas no caminho.
    expect(fast.speeds.size).toBeGreaterThan(4);
  });

  it('com a aba parada por uma hora, a rota retomada é a de quem não parou', () => {
    const controls = haulSail(createControls(sloop, 0), sloop.handling, 0, 1, 9, NOW);
    const start = startVoyage({ x: -2000, z: 3500, heading: 0.6 }, NOW);
    let steady = start;
    for (let t = NOW; t < NOW + HOUR; t += 0.4) steady = advance(steady, controls, sloop, t);
    expect(advance(start, controls, sloop, NOW + HOUR)).toEqual(advance(steady, controls, sloop, NOW + HOUR));
  });

  it.each([28, 44, 61].map((limit, i) => ({ name: SHIPS[i].name, config: SHIPS[i], limit })))('$name: os 9,8 km contra o vento antigo levam em média até $limit min, no melhor ângulo das velas', ({ config, limit }) => {
    const heading = Math.PI / 6;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    const open: ShipControls = { ...createControls(config, 0), sails: config.masts.map(() => atRest(1)) };
    const STEP = 5;
    const minutes = Array.from({ length: 60 }, (_, start) => {
      let t = NOW + start * 420;
      const departure = t;
      for (let d = -4900; d < 4900; t += STEP) {
        const wind = relativeWind({ x: d * sin, z: -d * cos, heading }, t);
        const yields = config.masts.map(({ sails, swing }) => yieldOf(trimOf(sails[0].type, swing, trimOf(sails[0].type, swing, 0, wind).ideal, wind).deviation));
        d += driveAt(open, config.handling, yields, t).speed * config.motion.speed * STEP;
      }
      return (t - departure) / 60;
    });
    const mean = minutes.reduce((a, b) => a + b) / minutes.length;
    console.info(`Subida contra o vento, ${config.name}: ${mean.toFixed(1)} min em média, de ${Math.min(...minutes).toFixed(0)} a ${Math.max(...minutes).toFixed(0)}`);
    expect(mean).toBeLessThanOrEqual(limit);
  });
});
