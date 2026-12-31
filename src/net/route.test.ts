import { describe, expect, it } from 'vitest';
import { createControls, haulSail, steer, type ShipControls } from '../controls/ship-controls';
import { seabedOf } from '../controls/grounding';
import { advance, startVoyage, type SailingShip, type Voyage } from '../controls/voyage';
import { changeSpeed, courseAt, type ShipCourse } from '../sea/ship-motion';
import { buildShip, SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { CourseView, resume, takeOver } from './route';
import { mapNodes, settled } from './schema';

const NOW = 31_536_000;
const FRAME = 1 / 30;
const nodes = mapNodes('aB3dE9');
const [config] = SHIPS;
const ship: SailingShip = buildShip(config).userData as ShipUserData;
const away = (a: ShipCourse, b: ShipCourse, t: number): number => {
  const [p, q] = [courseAt(a, t), courseAt(b, t)];
  return Math.hypot(p.x - q.x, p.z - q.z);
};

describe('retomada da rota', () => {
  it('quem assume no meio de uma viagem cheia de ordens chega ao mesmo lugar que quem caiu', () => {
    let controls: ShipControls = createControls(config, 0);
    let voyage = startVoyage({ x: 0, z: 400, heading: Math.PI }, NOW);
    /** O que está no banco: só muda quando a rota muda. */
    let published: Voyage = voyage;
    const orders: Record<number, (c: ShipControls, t: number) => ShipControls> = {
      1: (c, t) => haulSail(c, config.handling, 0, 1, 2, t),
      6: (c, t) => steer(haulSail(c, config.handling, 0, 0, 0, t), 1, t),
      9: (c, t) => steer(c, 0, t),
      30: (c, t) => steer(c, -1, t),
      33: (c, t) => steer(c, 0, t),
    };
    let worst = 0;
    for (let k = 1; k <= 60 / FRAME; k++) {
      const t = NOW + k * FRAME;
      const next = advance(voyage, controls, ship, t).voyage;
      if (next.course !== voyage.course) voyage = published = settled(nodes.voyage(0), next);
      else voyage = next;
      if (k * FRAME === Math.floor(k * FRAME)) {
        const order = orders[k * FRAME];
        if (order) controls = order(controls, t);
        // Outro assume agora, com 5 s sem responsável.
        const theirs = advance(resume(published, controls, t + 5), controls, ship, t + 5).voyage;
        const same = advance(voyage, controls, ship, t + 5).voyage;
        worst = Math.max(worst, away(theirs.course, same.course, t + 5));
      }
    }
    expect(Math.hypot(courseAt(voyage.course, NOW + 60).x, courseAt(voyage.course, NOW + 60).z - 400)).toBeGreaterThan(50);
    expect(worst).toBeLessThan(0.05);
  });

  it('sem ninguém a levá-lo, segue de onde se via; se tocou o fundo nesse tempo, a rota se refaz com o toque', () => {
    const start = startVoyage({ x: 0, z: 0, heading: 0 }, NOW);
    const voyage = { ...start, course: { ...start.course, fromSpeed: 5, speed: 5 } };
    const open = createControls(config, 0);
    const controls: ShipControls = { ...open, sails: open.sails.map(() => ({ value: 1, rate: 0, since: NOW })), helm: { value: 0, rate: 0.4, since: NOW }, anchor: { value: 0, rate: 0, since: NOW } };
    const sea = (depth: (z: number) => number) => seabedOf({ terrainAt: (_, z) => -depth(z), obstaclesNear: () => [], clearanceAt: () => 0 });
    const deep = takeOver(voyage, controls, ship, NOW + 10, sea(() => 50));
    expect(away(deep.course, voyage.course, NOW + 10)).toBe(0);
    expect(advance(deep, controls, ship, NOW + 10, sea(() => 50)).voyage).toEqual(deep);
    const bar = sea((z) => (z < -20 ? 0 : 50));
    expect(advance(takeOver(voyage, controls, ship, NOW + 10, bar), controls, ship, NOW + 10, bar).voyage.aground).not.toBeNull();
  });
});

describe('rota recebida', () => {
  const course: ShipCourse = { x: 0, z: 0, heading: 0.4, fromSpeed: 6, speed: 6, startedAt: NOW - 500 };
  const voyage = (next: ShipCourse): Voyage => ({ course: next, tick: 0, aground: null });

  it('a rota nova chega 0,4 s atrasada e entra sem salto', () => {
    const view = new CourseView();
    const next = changeSpeed(course, 2, NOW);
    let last = courseAt(course, NOW);
    for (let dt = 0; dt < 3; dt += FRAME) {
      const t = NOW + dt;
      const place = courseAt(view.show(voyage(dt < 0.4 ? course : next), t).course, t);
      expect(Math.hypot(place.x - last.x, place.z - last.z)).toBeLessThan(6 * FRAME + 0.02);
      last = place;
    }
    const settledVoyage = voyage(next);
    view.show(settledVoyage, NOW + 4);
    expect(view.show(settledVoyage, NOW + 5)).toBe(settledVoyage);
  });

  it('o navio que mudou de lugar aparece lá de uma vez', () => {
    const view = new CourseView();
    view.show(voyage(course), NOW);
    const far = voyage({ ...course, x: 3000 });
    expect(view.show(far, NOW + 0.1)).toBe(far);
  });
});
