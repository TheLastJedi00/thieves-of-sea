import { describe, expect, it } from 'vitest';
import type { ShipSlot } from '../net/position';
import { clearLine, namesFor, type Named, type Reader } from './names';

/** Alguém de pé a tantos metros à frente de quem lê, que olha para -Z. */
const person = (seat: number, ship: ShipSlot, ahead: number, more: Partial<Named> = {}, aside = 0): Named => ({
  mate: { seat, nickname: `P${seat}`, ship, place: { t: 0, ship, posture: 'walk', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0 } },
  top: { x: aside, y: 1.8, z: -ahead },
  feet: { x: aside, y: 0, z: -ahead },
  room: null,
  distance: ahead,
  sight: 1,
  ...more,
});
const reader: Reader = { crew: 0, eye: { x: 0, y: 1.7, z: 0 }, look: { x: 0, y: 0, z: -1 }, ship: 0, room: null };
const read = (people: Named[], more: Partial<Reader> = {}, clear = () => true) => namesFor(people, { ...reader, ...more }, clear).map(({ name }) => name);

describe('nomes', () => {
  it('o da própria tripulação aparece até 150 m, sem mira nem linha de visão', () => {
    expect(read([person(1, 0, 149, {}, 60), person(2, 0, 151)], {}, () => false)).toEqual(['P1']);
  });

  it('o dos outros, só na mira e até 40 m', () => {
    expect(read([person(5, 1, 39)])).toEqual(['P5']);
    expect(read([person(5, 1, 41)])).toEqual([]);
    expect(read([person(5, 1, 10, {}, 1.5)])).toEqual([]);
    expect(read([person(5, 1, 10)], { look: { x: 0, y: 0, z: 1 } })).toEqual([]);
    expect(read([person(5, 1, 10)], { look: { x: 0, y: 0.8, z: -0.6 } })).toEqual([]);
  });

  it('não denuncia quem se esconde: noutro cômodo, atrás de algo, no escuro ou atrás de alguém', () => {
    expect(read([person(5, 1, 5, { room: 'hold' })])).toEqual([]);
    expect(read([person(5, 1, 5)], { room: 'cabin' })).toEqual([]);
    // O mesmo cômodo de outro navio também não serve.
    expect(read([person(5, 1, 5, { room: 'cabin' })], { room: 'cabin' })).toEqual([]);
    expect(read([person(5, 1, 5, { room: 'cabin' })], { room: 'cabin', ship: 1 })).toEqual(['P5']);
    expect(read([person(5, 1, 5)], {}, () => false)).toEqual([]);
    expect(read([person(5, 1, 30, { sight: 0.2 })])).toEqual([]);
    expect(read([person(5, 1, 30), person(1, 0, 10)])).toEqual(['P1']);
  });

  it('acha quem está deitado pela mira', () => {
    const fallen = person(5, 1, 6, { top: { x: 0.9, y: 0.2, z: -6 }, feet: { x: -0.9, y: 0.1, z: -6 } });
    expect(read([fallen], { look: { x: 0, y: -0.24, z: -0.97 } })).toEqual(['P5']);
  });

  it('a linha de visão para no que há no caminho, e não nas pontas', () => {
    const wall = (z: number) => (a: { z: number }, b: { z: number }) => a.z >= z && b.z <= z;
    const [from, to] = [{ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: -10 }];
    expect(clearLine(from, to, wall(-5))).toBe(false);
    expect(clearLine(from, to, wall(-0.3))).toBe(true);
    expect(clearLine(from, to, wall(-9.8))).toBe(true);
    expect(clearLine(from, from, () => true)).toBe(true);
  });
});
