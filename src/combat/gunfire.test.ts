import { describe, expect, it } from 'vitest';
import { damageFrom, LATE_HARM, type Blow, type Victim } from '../player/damage';
import type { Vec3 } from '../player/nav';
import { BULLET_SPEED } from './arms';
import { bladeReaches, Gunfire, type Bullet, type Scene, type Swing } from './gunfire';

const T = 31_400_000;
const SEA: Scene = { waterAt: () => 0, shipAt: () => null, groundAt: () => null };
const victim = (feet: Vec3, crew = 'mine'): Victim => ({ crew, feet, place: { ship: null, room: null } });
const bullet = (over: Partial<Bullet> = {}): Bullet => ({ id: '4-1', gun: 'rifle', t: T, position: { x: 0, y: 3, z: 0 }, direction: { x: 1, y: 0, z: 0 }, crew: 'other', by: 4, ...over });
/** Uma parede em `x`, sem fim. */
const wall = (x: number): Scene => ({ ...SEA, shipAt: (a, b) => (a.x < x && b.x >= x ? { ship: 'ship-1', along: (x - a.x) / (b.x - a.x) } : null) });

function run(shots: readonly Bullet[], body: Victim | null, fps = 60, scene = SEA, seconds = 2) {
  const fire = new Gunfire();
  for (const shot of shots) fire.fire(shot);
  const all = { harms: [] as Blow[], stops: [] as ReturnType<Gunfire['advance']>['stops'][number][] };
  for (let k = 1; k <= seconds * fps; k++) {
    const { harms, stops } = fire.advance(T + k / fps, scene, body);
    all.harms.push(...harms);
    all.stops.push(...stops);
  }
  return all;
}

describe('bala de mão', () => {
  it('acerta a 20, 100 e 250 m, uma vez, em qualquer taxa de quadros e fase', () => {
    for (const fps of [20, 60, 144]) for (const far of [20, 100, 250, 250.37]) {
      const { harms } = run([bullet()], victim({ x: far, y: 2, z: 0.2 }), fps);
      expect(harms).toHaveLength(1);
      expect(harms[0]).toMatchObject({ kind: 'bullet', gun: 'rifle', by: 4, shot: '4-1' });
      expect(damageFrom(harms[0])).toBe(70);
      expect(harms[0].t).toBeCloseTo(T + far / BULLET_SPEED, 1);
    }
  });

  it('passa a mais de 0,1 m do corpo sem ferir, e por cima da cabeça também', () => {
    const at = (feet: Vec3) => run([bullet()], victim(feet)).harms.length;
    expect([at({ x: 50, y: 2, z: 0.34 }), at({ x: 50, y: 2, z: 0.36 })]).toEqual([1, 0]);
    expect([at({ x: 50, y: 1.11, z: 0 }), at({ x: 50, y: 1.09, z: 0 })]).toEqual([1, 0]);
    expect(at({ x: -5, y: 2, z: 0 })).toBe(0);
  });

  it('não fere a própria tripulação, nem além do alcance, nem atrás de uma parede', () => {
    expect(run([bullet()], victim({ x: 50, y: 2, z: 0 }, 'other')).harms).toEqual([]);
    expect(run([bullet({ gun: 'revolver' })], victim({ x: 41, y: 2, z: 0 })).harms).toEqual([]);
    for (const fps of [20, 60]) {
      const { harms, stops } = run([bullet()], victim({ x: 50, y: 2, z: 0 }), fps, wall(49));
      expect(harms).toEqual([]);
      expect(stops).toHaveLength(1);
      expect(stops[0]).toMatchObject({ kind: 'hull' });
      expect(stops[0].position.x).toBeCloseTo(49, 5);
    }
    expect(run([bullet()], victim({ x: 48, y: 2, z: 0 }), 60, wall(49)).harms).toHaveLength(1);
  });

  it('para na água onde ela está, e no fim do alcance', () => {
    const [down] = run([bullet({ direction: { x: 0.8, y: -0.6, z: 0 } })], null).stops;
    expect(down.kind).toBe('water');
    expect(down.position.x).toBeCloseTo(4, 5);
    const [far] = run([bullet({ gun: 'revolver' })], null).stops;
    expect([far.kind, far.distance]).toEqual(['air', 40]);
  });

  it('a que chega tarde ainda fere, a não ser que já faça muito tempo', () => {
    const late = (delay: number) => {
      const fire = new Gunfire();
      fire.fire(bullet());
      return fire.advance(T + delay, SEA, victim({ x: 30, y: 2, z: 0 })).harms.length;
    };
    expect([late(0.5), late(LATE_HARM + 1)]).toEqual([1, 0]);
  });
});

describe('golpe de espada', () => {
  const look = { x: 0, y: 0, z: -1 };
  const eye = { x: 0, y: 1.6, z: 0 };
  const swing = (crew = 'other'): Swing => ({ id: '4-2', t: T, crew, by: 4, bladeAt: () => ({ eye, look }) });
  const strike = (feet: Vec3, scene = SEA, crew = 'mine') => {
    const fire = new Gunfire();
    fire.swing(swing());
    return Array.from({ length: 30 }, (_, k) => fire.advance(T + (k + 1) / 60, scene, victim(feet, crew)).harms).flat();
  };

  it('conta 0,15 s depois, uma vez, até 2 m e num arco de 70°', () => {
    const [blow, ...rest] = strike({ x: 0, y: 0, z: -1.5 });
    expect(rest).toEqual([]);
    expect(blow).toMatchObject({ kind: 'blade', by: 4 });
    expect(blow.t - T).toBeGreaterThanOrEqual(0.149);
    expect(damageFrom(blow)).toBe(35);
    expect(strike({ x: 0, y: 0, z: -2.3 })).toEqual([]);
    expect(strike({ x: 0, y: 0, z: 1 })).toEqual([]);
    expect(strike({ x: 1.5, y: 0, z: 0 })).toEqual([]);
    const at = (angle: number) => bladeReaches(eye, look, { x: 1.5 * Math.sin(angle), y: 0, z: -1.5 * Math.cos(angle) });
    expect([at(0.6), at(0.7), at(0.9)]).toEqual([true, true, false]);
  });

  it('não fere a própria tripulação nem atravessa parede', () => {
    expect(strike({ x: 0, y: 0, z: -1.5 }, SEA, 'other')).toEqual([]);
    expect(strike({ x: 0, y: 0, z: -1.5 }, { ...SEA, shipAt: (a, b) => (a.z > -1 && b.z <= -1 ? { ship: 'ship-0', along: 0.5 } : null) })).toEqual([]);
  });
});
