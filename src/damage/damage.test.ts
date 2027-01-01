import { describe, expect, it } from 'vitest';
import { bail, intact, isSunk, levelAt, MEMORY, patch, sinksAt, strike, waterAt, type Blow, type ShipDamage } from './damage';
import type { DamagedHull } from './hull';
import { HULLS, slotsOf } from './test-hulls';

/** O relógio em uso passa de 30 milhões de segundos. */
const T = 31_000_000;
let count = 0;
const blow = (over: Partial<Blow> = {}): Blow => ({ id: `golpe-${count++}`, source: 'ball', t: T, holes: [], masts: [], yards: [], helm: false, side: 1, ...over });
const holed = (hull: DamagedHull, low: number, high: number): ShipDamage => strike(intact(hull, T), blow({ holes: [...slotsOf(hull, true).slice(0, low), ...slotsOf(hull, false).slice(0, high)] }), hull);

/** Segundos até afundar, da tabela da spec: baixos, altos e o tempo de cada navio. */
const TIMES: [string, number, number, number[]][] = [
  ['1 baixo', 1, 0, [160, 200, 244]],
  ['2 baixos', 2, 0, [80, 100, 122]],
  ['2 baixos e 1 alto', 2, 1, [62, 77, 94]],
  ['2 altos', 0, 2, [173, 217, 265]],
  ['todas as vagas', 99, 99, [25, 17, 16]],
];

describe.each(HULLS)('Água no porão: $name', ({ hull }) => {
  const ship = HULLS.findIndex((it) => it.hull === hull);

  it.each(TIMES)('com %s, afunda no tempo da tabela', (_, low, high, times) => {
    const damage = holed(hull, low, high);
    const at = sinksAt(damage, hull)!;
    expect(Math.abs(at - T - times[ship])).toBeLessThanOrEqual(1);
    expect(waterAt(damage, hull, at)).toBeCloseTo(hull.capacity, 4);
    expect(waterAt(damage, hull, at - 0.5)).toBeLessThan(hull.capacity);
    expect([isSunk(damage, hull, at - 0.01), isSunk(damage, hull, at)]).toEqual([false, true]);
    expect(waterAt(damage, hull, at + 1e6)).toBe(hull.capacity);
  });

  it('o furo alto passa a vazar inteiro na metade, sem salto', () => {
    const damage = holed(hull, 0, 1);
    const half = T + hull.capacity / 2 / (hull.flow * 0.3);
    expect(waterAt(damage, hull, half)).toBeCloseTo(hull.capacity / 2, 4);
    expect(waterAt(damage, hull, half) - waterAt(damage, hull, half - 1)).toBeCloseTo(hull.flow * 0.3, 4);
    expect(waterAt(damage, hull, half + 1) - waterAt(damage, hull, half)).toBeCloseTo(hull.flow, 4);
  });

  it('gravar a água em instantes quaisquer não muda o nível nem o naufrágio', () => {
    const damage = holed(hull, 1, 2);
    const end = sinksAt(damage, hull)!;
    let pieces = damage;
    for (let t = T; t < end; t += 0.37) pieces = bail(pieces, hull, 0, t);
    expect(sinksAt(pieces, hull)!).toBeCloseTo(end, 4);
    for (const t of [T + 30, T + 5, T + 60]) expect(waterAt(damage, hull, t)).toBe(waterAt(damage, hull, t));
    const jumped = bail(bail(damage, hull, 0, T + 11), hull, 0, T + 47);
    expect(jumped.water.amount).toBeCloseTo(waterAt(damage, hull, T + 47), 6);
  });

  it('sem furo aberto, a água fica onde está', () => {
    const [slot] = slotsOf(hull, true);
    const damage = patch(holed(hull, 1, 0), hull, slot, T + 40);
    expect(damage).toMatchObject({ holes: [], patched: [slot] });
    expect(sinksAt(damage, hull)).toBeNull();
    expect(waterAt(damage, hull, T + 9000)).toBeCloseTo(40 * hull.flow, 4);
    expect(bail(damage, hull, 1000, T + 50).water.amount).toBe(0);
    expect(levelAt(bail(damage, hull, -1000, T + 50), hull, T + 50)).toBe(1);
  });
});

describe('golpes', () => {
  const [{ hull: sloop }, , { hull: galleon }] = HULLS;

  it('o mesmo golpe vale uma vez, também depois de o furo fechar', () => {
    const [slot] = slotsOf(sloop, true);
    const hit = blow({ holes: [slot] });
    const once = strike(intact(sloop, T), hit, sloop);
    expect(once.holes).toHaveLength(1);
    expect(strike(once, hit, sloop)).toBe(once);
    const mended = patch(once, sloop, slot, T + 5);
    expect(strike(mended, hit, sloop, T + 6)).toBe(mended);
  });

  it('dois golpes ao mesmo tempo dão o mesmo navio em qualquer ordem', () => {
    const [a, b] = [blow({ holes: slotsOf(sloop, true).slice(0, 1), t: T + 3 }), blow({ holes: slotsOf(sloop, false).slice(0, 1), masts: [0], t: T + 3 })];
    const start = intact(sloop, T);
    const [ab, ba] = [strike(strike(start, a, sloop), b, sloop), strike(strike(start, b, sloop), a, sloop)];
    expect(sinksAt(ab, sloop)).toBe(sinksAt(ba, sloop));
    expect(ab.masts).toEqual(ba.masts);
  });

  it('o que chega atrasado não refaz a água de antes', () => {
    const [first, second] = slotsOf(sloop, true);
    const damage = strike(intact(sloop, T), blow({ holes: [first], t: T + 10 }), sloop);
    const late = strike(damage, blow({ holes: [second], t: T + 4 }), sloop);
    expect(late.water).toEqual({ amount: 0, since: T + 10 });
  });

  it('o remendo pode ser furado de novo', () => {
    const [slot] = slotsOf(sloop, true);
    const damage = strike(patch(holed(sloop, 1, 0), sloop, slot, T + 5), blow({ holes: [slot], t: T + 6 }), sloop);
    expect(damage).toMatchObject({ patched: [], holes: [{ slot }] });
  });

  it('só lascas não muda nada, nem o que não existe', () => {
    const damage = intact(sloop, T);
    expect(strike(damage, blow(), sloop)).toBe(damage);
    expect(strike(damage, blow({ holes: [99], masts: [7], yards: [7] }), sloop)).toBe(damage);
  });

  it('o mastro cai com 2 golpes, 3 no Galeão, e a bomba vale 2', () => {
    const hits = (hull: DamagedHull, source: Blow['source'], times: number) => Array.from({ length: times }).reduce<ShipDamage>((d) => strike(d, blow({ masts: [0], source, side: -1 }), hull), intact(hull, T)).masts[0];
    expect(hits(sloop, 'ball', 1)).toMatchObject({ hits: 1, fell: null });
    expect(hits(sloop, 'ball', 2).fell).toEqual({ at: T, side: -1 });
    expect(hits(sloop, 'bomb', 1).fell).not.toBeNull();
    expect(hits(galleon, 'ball', 2).fell).toBeNull();
    expect(hits(galleon, 'bomb', 1).fell).toBeNull();
    expect(hits(galleon, 'ball', 3).fell).not.toBeNull();
    expect(hits(galleon, 'bomb', 2).fell).not.toBeNull();
  });

  it('a verga se vai com o mastro, e o toco não quebra mais', () => {
    const yard = strike(intact(sloop, T), blow({ yards: [0], helm: true }), sloop);
    expect(yard).toMatchObject({ helm: { broken: true }, masts: [{ yard: true, fell: null }] });
    const fallen = strike(yard, blow({ masts: [0], source: 'bomb' }), sloop);
    expect(fallen.masts[0]).toMatchObject({ yard: false, fell: { at: T } });
    expect(strike(fallen, blow({ masts: [0], yards: [0], helm: true }), sloop)).toBe(fallen);
  });

  it('a trégua poupa de tiros e colisões, e não do mar', () => {
    const safe = intact(sloop, T, 1, T + 60);
    const [slot] = slotsOf(sloop, true);
    for (const source of ['ball', 'bomb', 'ram'] as const) expect(strike(safe, blow({ holes: [slot], source, t: T + 59 }), sloop)).toBe(safe);
    for (const source of ['ground', 'storm', 'black'] as const) expect(strike(safe, blow({ holes: [slot], source }), sloop).holes).toHaveLength(1);
    expect(strike(safe, blow({ holes: [slot], t: T + 60 }), sloop).holes).toHaveLength(1);
  });

  it('no fundo, nada mais o atinge, e a memória tem limite', () => {
    const sunk = holed(sloop, 9, 9);
    expect(strike(sunk, blow({ helm: true }), sloop, T + 30)).toBe(sunk);
    let damage = intact(sloop, T);
    const [slot] = slotsOf(sloop, true);
    for (let i = 0; i < 50; i++) damage = patch(strike(damage, blow({ holes: [slot] }), sloop), sloop, slot, T);
    expect(damage.recent).toHaveLength(MEMORY);
    expect(JSON.parse(JSON.stringify(damage))).toEqual(damage);
  });
});
