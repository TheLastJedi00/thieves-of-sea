import { describe, expect, it } from 'vitest';
import { changeDrift, changeSpeed, changeTurn, courseAt, type ShipCourse } from './ship-motion';
import { armAt, crestHeading, crestLength, startWake, stepWake, wakeForce, wakeInSea, wakePath, WAKE_POINTS, WAKE_STEP, WAKE_TIME, type WakeShip, type WakeTrail } from './wake';

const T = 30_000_000;
const course = (speed: number, turn = 0): ShipCourse => ({ x: 100, z: -200, heading: 0, fromSpeed: speed, speed, fromTurn: turn, turn, startedAt: T });
const ship = (route: ShipCourse, extra: Partial<WakeShip> = {}): WakeShip => ({ course: route, length: 18, beam: 9, still: false, ...extra });
const sail = (one: WakeShip, seconds: number, trail: WakeTrail = [], from = T): WakeTrail => {
  for (let t = from; t <= from + seconds; t += 1 / 30) trail = stepWake(trail, one, t);
  return trail;
};

describe('esteira do navio', () => {
  it('abre 19,5° para cada lado, em qualquer velocidade', () => {
    for (const speed of [2, 5, 8]) {
      const path = wakePath(sail(ship(course(speed)), 25), ship(course(speed)), T + 25);
      const { away } = path.at(-1)!;
      expect(away).toBeGreaterThan(15 * speed);
      expect((Math.atan2(armAt(away).middle, away) * 180) / Math.PI).toBeCloseTo(19.47, 1);
    }
  });

  it('segue o caminho, e não a proa: numa curva, cada ponto está onde o navio passou', () => {
    const turning = ship(course(6, 0.08));
    for (const { x, z, age, aheadX, aheadZ } of wakePath(sail(turning, 20), turning, T + 20).slice(2)) {
      const then = courseAt(turning.course, T + 20 - age);
      expect(Math.hypot(x - then.x, z - then.z)).toBeLessThan(1e-3);
      expect(aheadX * Math.sin(then.heading) - aheadZ * Math.cos(then.heading)).toBeGreaterThan(0.99);
    }
  });

  it('a força vai de zero a 1 m/s à plena a 4 m/s, e cresce com a boca', () => {
    expect([0.5, 1, 4, 8].map((v) => wakeForce(v, 9))).toEqual([0, 0, 1, 1]);
    expect(wakeForce(5, 4)).toBeLessThan(0.5 * wakeForce(5, 9));
    expect(wakeInSea({ coast: 1, open: 0, storm: 0 })).toBe(1);
    expect(wakeInSea({ coast: 0, open: 1, storm: 0 })).toBe(0.7);
    expect(wakeInSea({ coast: 0, open: 0, storm: 1 })).toBe(0.35);
  });

  it('as cristas ficam de 4 a 16 m, uns 11 m a 5 m/s, paradas em relação ao navio', () => {
    expect(crestLength(5)).toBeCloseTo(10.7, 1);
    expect([crestLength(0), crestLength(20)]).toEqual([4, 16]);
    const one = ship(course(5));
    const phases = (t: number) => wakePath(startWake(one, t), one, t).map(({ away, phase }) => phase / away).slice(1);
    // A fase por metro é a mesma em todo o caminho: só depende de quanto se está atrás da proa.
    const all = [...phases(T + 20), ...phases(T + 23.3)];
    for (const value of all) expect(value).toBeCloseTo(all[0], 6);
    for (const side of [-1, 1] as const) expect(Math.hypot(...crestHeading({ aheadX: 0, aheadZ: -1 }, side))).toBeCloseTo(1);
    expect(crestHeading({ aheadX: 0, aheadZ: -1 }, 1)[0]).toBeGreaterThan(0);
  });

  it('quem para deixa a esteira se desfazer onde estava', () => {
    const going = ship(course(6));
    const stopped = ship(changeSpeed(going.course, 0, T + 20));
    let trail = sail(going, 20);
    const far = trail[10];
    trail = sail(stopped, 8, trail, T + 20);
    expect(trail).toContain(trail.find(({ t }) => t === trail[0].t));
    expect(wakePath(trail, stopped, T + 28)[0].force).toBe(0);
    expect(wakePath(trail, stopped, T + 28).some(({ force }) => force > 0.1)).toBe(true);
    expect(far.x).toBe(100);
    trail = sail(stopped, 20, trail, T + 28);
    expect(trail).toHaveLength(0);
  });

  it('ancorado, encalhado ou à deriva, não abre esteira', () => {
    expect(sail(ship(course(6), { still: true }), 20)).toHaveLength(0);
    expect(sail(ship(changeDrift(course(0), 3, 2, T)), 20)).toHaveLength(0);
  });

  it('quem acaba de aparecer começa com o trecho da rota atual', () => {
    const one = ship(changeTurn(course(6), 0.05, T + 2));
    expect(startWake(one, T + 10).length).toBeGreaterThan(14);
    expect(startWake(one, T + 10)[0].t).toBeGreaterThanOrEqual(T);
    const late = startWake(one, T + 500);
    expect(late[0].t).toBeGreaterThanOrEqual(T + 500 - WAKE_TIME);
  });

  it('a lista não cresce, e um salto no mapa a recomeça', () => {
    const most = WAKE_TIME / WAKE_STEP + 2;
    for (let t = T + 30; t < T + 33; t += 0.07) {
      const one = ship(course(6));
      expect(wakePath(startWake(one, t), one, t).length).toBeLessThanOrEqual(WAKE_POINTS);
    }
    const trail = sail(ship(course(6)), 90);
    expect(trail.length).toBeLessThanOrEqual(most);
    const gone = ship({ ...course(6), x: 4000, startedAt: T + 90.5 });
    expect(stepWake(trail, gone, T + 91)).toHaveLength(1);
  });
});
