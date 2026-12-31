import { describe, expect, it } from 'vitest';
import { shipPoint, type ShipPose } from '../sea/ship-motion';
import { bail, intact, sinksAt, strike, type ShipDamage } from './damage';
import { floodOf } from './flood';
import type { DamagedHull } from './hull';
import { STAGES, sunken, wreckOf } from './sinking';
import { HULLS, slotsOf } from './test-hulls';

const T = 31_400_000;
const LEVEL: ShipPose = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 };
const holed = (hull: DamagedHull, holes: readonly number[]): ShipDamage => strike(intact(hull, T), { id: 'x', source: 'ball', t: T, holes, masts: [], yards: [], helm: false, side: 1 }, hull);
const full = (hull: DamagedHull, damage = intact(hull, T)): ShipDamage => bail(damage, hull, -hull.capacity, T);

describe.each(HULLS)('Naufrágio: $name', ({ hull, config, shape }) => {
  const poseAt = (damage: ShipDamage, elapsed: number): ShipPose => {
    const at = sinksAt(damage, hull)!;
    return floodOf(damage, hull, 0).carry(LEVEL, at + elapsed);
  };

  it('navio que não enche não naufraga', () => {
    expect(wreckOf(intact(hull, T), hull)).toBeNull();
    const flood = floodOf(intact(hull, T), hull, 0);
    expect([flood.sinksAt, flood.awashAt, flood.goneAt]).toEqual([Infinity, Infinity, Infinity]);
    expect(flood.carry(LEVEL, T + 1e6)).toEqual(LEVEL);
  });

  it('o instante é o de `sinksAt`, e as etapas saem dele', () => {
    const damage = holed(hull, slotsOf(hull, true));
    const flood = floodOf(damage, hull, 0);
    expect(wreckOf(damage, hull)!.at).toBe(sinksAt(damage, hull));
    expect(flood.sinksAt).toBe(sinksAt(damage, hull));
    expect(flood.awashAt).toBe(flood.sinksAt + STAGES.awash);
    expect(flood.goneAt).toBe(flood.sinksAt + STAGES.gone);
  });

  it('desce pela ponta com mais furos e para o bordo com mais furos', () => {
    for (const side of [1, -1] as const) for (const end of [1, -1] as const) {
      const holes = slotsOf(hull, true, side).filter((i) => Math.sign(hull.slots[i].position.z) === -end);
      if (holes.length === 0) continue;
      const damage = holed(hull, holes);
      expect(wreckOf(damage, hull)).toMatchObject({ side, end });
      const pose = poseAt(damage, STAGES.tilted);
      // A proa fica em -Z, e estibordo em +X.
      expect(shipPoint(pose, 0, 0, -5 * end).y).toBeLessThan(shipPoint(pose, 0, 0, 5 * end).y);
      expect(shipPoint(pose, 3 * side, 0, 0).y).toBeLessThan(shipPoint(pose, -3 * side, 0, 0).y);
    }
  });

  it('começa sem salto, nunca volta a subir e tomba até 25°', () => {
    const damage = full(hull);
    expect(poseAt(damage, 0).y).toBeCloseTo(poseAt(damage, 1e-3).y, 3);
    expect(poseAt(damage, 0)).toMatchObject({ pitch: 0, roll: 0 });
    let last = poseAt(damage, 1);
    for (let s = 1 + 1 / 30; s <= STAGES.back; s += 1 / 30) {
      const pose = poseAt(damage, s);
      expect(pose.y).toBeLessThanOrEqual(last.y);
      expect(last.y - pose.y).toBeLessThan(0.25);
      const tilt = Math.acos(Math.cos(pose.pitch) * Math.cos(pose.roll));
      expect(tilt).toBeLessThanOrEqual((25 * Math.PI) / 180);
      expect(Math.abs(pose.pitch - last.pitch) + Math.abs(pose.roll - last.roll)).toBeLessThan(0.02);
      last = pose;
    }
    const { pitch, roll } = poseAt(damage, STAGES.tilted);
    expect(Math.acos(Math.cos(pitch) * Math.cos(roll))).toBeGreaterThan((22 * Math.PI) / 180);
  });

  it('o convés chega à água aos 8 s, e nada sobra aos 20 s', () => {
    const pose = poseAt(full(hull), STAGES.awash);
    expect(shipPoint(pose, 0, hull.deckAt(0), 0).y).toBeCloseTo(0, 0);
    const deep = poseAt(full(hull), STAGES.gone);
    for (const { s, height } of config.masts) expect(shipPoint(deep, 0, shape.mainDeckY(s) + height, shape.z(s)).y).toBeLessThan(0);
    for (const s of [0, 0.25, 0.5, 0.75, 1]) for (const x of [-1, 1]) expect(shipPoint(deep, (x * config.hull.beam) / 2, hull.deckAt(shape.z(s)) + 5, shape.z(s)).y).toBeLessThan(0);
  });

  it('sai só do instante: a mesma pose em qualquer ordem e com o relógio adiantado', () => {
    const wreck = { at: T, end: 1, side: -1 } as const;
    expect(sunken(wreck, hull, T + 7.5)).toEqual(sunken({ ...wreck, at: T + 1000 }, hull, T + 1007.5));
    expect(sunken(wreck, hull, T - 1)).toEqual({ down: 0, pitch: 0, roll: 0 });
    expect(JSON.parse(JSON.stringify(wreck))).toEqual(wreck);
  });
});
