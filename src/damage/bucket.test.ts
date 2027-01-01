import { describe, expect, it } from 'vitest';
import { toShip, type World } from '../combat/flight';
import { tossed } from '../combat/toss';
import { steadySea } from '../sea/sea-state';
import { shipPose } from '../sea/ship-motion';
import { waterHeight } from '../sea/waves';
import { SHIPS } from '../ships';
import { shipModel } from '../ships/ship-model';
import { hullOf } from '../ships/damage-model';
import { dip, pourBack, reaches, whereFalls } from './bucket';
import { bail, intact, strike, waterAt } from './damage';

const T = 31_400_000;

describe('encher o balde', () => {
  const hull = hullOf(SHIPS[0]);

  it('tira até um balde, e só o que há', () => {
    const wet = bail(intact(hull, T), hull, -2.4, T);
    const taken: number[] = [];
    let damage = wet;
    for (let i = 0; i < 4; i++) {
      const done = dip(damage, hull, T + i);
      ({ damage } = done);
      taken.push(Number(done.water.toFixed(6)));
    }
    expect(taken).toEqual([1, 1, 0.4, 0]);
    expect(waterAt(damage, hull, T + 9)).toBe(0);
    expect(dip(damage, hull, T + 9).damage).toBe(damage);
  });

  it('a água que entra enquanto se enche conta', () => {
    const holed = strike(intact(hull, T), { id: 'a', source: 'ball', t: T, holes: [0], masts: [], yards: [], helm: false, side: 1 }, hull);
    const at = waterAt(holed, hull, T + 20);
    const { damage, water } = dip(holed, hull, T + 20);
    expect(water).toBe(1);
    expect(waterAt(damage, hull, T + 20)).toBeCloseTo(at - 1, 9);
  });

  it('despejado a bordo, volta inteiro ao porão, até onde ele cabe', () => {
    const wet = bail(intact(hull, T), hull, -5, T);
    const { damage, water } = dip(wet, hull, T);
    expect(waterAt(pourBack(damage, hull, water, T + 1), hull, T + 1)).toBeCloseTo(5, 9);
    expect(pourBack(damage, hull, 0, T + 1)).toBe(damage);
    expect(waterAt(pourBack(bail(damage, hull, -999, T), hull, 1, T), hull, T)).toBe(hull.capacity);
  });

  it('enche-se com 10 cm nos pés ou, com pouca água, onde ela está mais funda', () => {
    expect([reaches(0.5, 0.09), reaches(0.5, 0.1), reaches(0.06, 0.02), reaches(0.06, 0.04), reaches(0, 0)]).toEqual([false, true, false, true, false]);
  });
});

describe.each(SHIPS)('despejar: $name', (config) => {
  const { shape, data: { touch, hit } } = shipModel(config);
  const sea = steadySea('coast');
  const poseAt = (t: number) => shipPose({ length: config.hull.length, beam: config.hull.beam, lag: config.motion.lag }, { x: 0, z: 0, heading: 0 }, sea, t);
  const world: World = {
    waterAt: (x, z, t) => waterHeight(sea, x, z, t),
    strikeAt: (_, to, t) => {
      const point = toShip(poseAt(t), to);
      return touch(point) ? { ship: 'casa', part: 'hull', index: 0, point, toward: 1 } : null;
    },
    groundAt: () => null,
  };
  const falls = (gaze: Parameters<typeof tossed>[1]) => whereFalls(tossed({ poseAt }, gaze, T), world, { id: 'casa', poseAt, holds: hit });
  const s = 0.5;
  const eye = (side: number) => ({ x: side * (shape.halfWidthAt(s, shape.gunwaleY(s)) - 0.5), y: shape.deckY(s) + 1.7, z: shape.z(s) });

  it.each([1, -1])('por cima da borda cai no mar, e para o convés cai no navio (bordo %i)', (side) => {
    const out = falls({ eye: eye(side), look: { x: side, y: 0, z: 0 } });
    expect([out.impact.kind, out.aboard]).toEqual(['water', false]);
    for (const look of [{ x: 0, y: -1, z: 0 }, { x: -side * 0.8, y: -0.6, z: 0 }]) {
      expect(falls({ eye: eye(side), look }).aboard, JSON.stringify(look)).toBe(true);
    }
  });

  it('de dentro do porão, nada sai', () => {
    const hold = shipModel(config).layout.room('hold')!;
    const z = shape.z((hold.from + hold.to) / 2);
    const from = { x: 0, y: hold.floor((hold.from + hold.to) / 2) + 1.7, z };
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      expect(falls({ eye: from, look: { x: Math.cos(a) * 0.95, y: -0.3, z: Math.sin(a) * 0.95 } }).aboard, `${k * 30} graus`).toBe(true);
    }
  });
});
