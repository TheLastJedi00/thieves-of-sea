import { describe, expect, it } from 'vitest';
import { add, carriedBy, depthOf, FLOAT_TIME, fulfil, goneAt, GROUND_TIME, isTaken, MAX_AFLOAT, MAX_CARGO, settle, type Cargo, type CargoOrder, type Resting } from './cargo';

const T = 30_000_000;
const crate = (id: string, at: Cargo['at']): Cargo => ({ id, kind: 'crate', at });
const ground = (since = T): Resting => ({ in: 'ground', frame: 'world', x: 0, y: 1, z: 0, since });
const water = (since = T, depth = 0): Resting => ({ in: 'water', x: 0, z: 0, depth, since });
const spot = (ship: string, n: number): Resting => ({ in: 'ship', ship, spot: n });
const held = (player: string): Cargo['at'] => ({ in: 'hands', player });

describe('pegar', () => {
  it('passa às mãos de quem pede, de um navio, do chão ou da água', () => {
    for (const at of [spot('ship-0', 2), ground(), water()]) {
      const list = fulfil([crate('a', at)], { kind: 'take', id: 'a', player: 'ana' }, T)!;
      expect(list).toEqual([crate('a', held('ana'))]);
      expect(carriedBy(list, 'ana')?.id).toBe('a');
    }
  });

  it('não tira das mãos de outro, nem dá um segundo volume a quem já leva um', () => {
    const list = [crate('a', held('ana')), crate('b', ground())];
    expect(fulfil(list, { kind: 'take', id: 'a', player: 'bia' }, T)).toBeNull();
    expect(fulfil(list, { kind: 'take', id: 'b', player: 'ana' }, T)).toBeNull();
    expect(fulfil(list, { kind: 'take', id: 'c', player: 'bia' }, T)).toBeNull();
  });

  it('dois pedindo o mesmo: só o primeiro leva', () => {
    const first = fulfil([crate('a', spot('ship-0', 0))], { kind: 'take', id: 'a', player: 'ana' }, T)!;
    expect(fulfil(first, { kind: 'take', id: 'a', player: 'bia' }, T)).toBeNull();
  });

  it('o que está no fundo se solta, sobe a 1 m/s e só então se pega', () => {
    const loose = fulfil([crate('a', ground())], { kind: 'raise', id: 'a', x: 3, z: 4, depth: 6 }, T + 1)!;
    expect(loose[0].at).toEqual({ in: 'water', x: 3, z: 4, depth: 6, since: T + 1 });
    expect(depthOf(loose[0].at, T + 3)).toBeCloseTo(4);
    expect(fulfil(loose, { kind: 'take', id: 'a', player: 'ana' }, T + 3)).toBeNull();
    expect(depthOf(loose[0].at, T + 8)).toBe(0);
    expect(fulfil(loose, { kind: 'take', id: 'a', player: 'ana' }, T + 8)).not.toBeNull();
    // Solto, não se solta de novo: a espera recomeçaria.
    expect(fulfil(loose, { kind: 'raise', id: 'a', x: 0, z: 0, depth: 9 }, T + 3)).toBeNull();
  });
});

describe('largar', () => {
  it('num lugar livre do navio, no chão ou na água', () => {
    for (const at of [spot('ship-1', 3), ground(), water()]) expect(fulfil([crate('a', held('ana'))], { kind: 'put', player: 'ana', at }, T)).toEqual([crate('a', at)]);
  });

  it('um volume por lugar', () => {
    const list = [crate('a', spot('ship-0', 1)), crate('b', held('ana'))];
    expect(isTaken(list, 'ship-0', 1)).toBe(true);
    expect(fulfil(list, { kind: 'put', player: 'ana', at: spot('ship-0', 1) }, T)).toBeNull();
    // O mesmo lugar noutro navio está livre.
    expect(fulfil(list, { kind: 'put', player: 'ana', at: spot('ship-1', 1) }, T)).not.toBeNull();
  });

  it('de mãos vazias, nada muda', () => {
    expect(fulfil([crate('a', ground())], { kind: 'put', player: 'ana', at: ground() }, T)).toBeNull();
  });
});

describe('sumir', () => {
  it('na água depois de 10 min à tona, no chão depois de 30, e nunca no navio nem nas mãos', () => {
    expect(goneAt(water(T, 5))).toBe(T + 5 + FLOAT_TIME);
    expect(goneAt(ground())).toBe(T + GROUND_TIME);
    const list = [crate('a', water()), crate('b', ground()), crate('c', spot('ship-0', 0)), crate('d', held('ana'))];
    expect(settle(list, T + FLOAT_TIME - 1)).toBe(list);
    expect(settle(list, T + FLOAT_TIME).map(({ id }) => id)).toEqual(['b', 'c', 'd']);
    expect(settle(list, T + 1e6).map(({ id }) => id)).toEqual(['c', 'd']);
  });

  it('o que já sumiu não se pega', () => {
    expect(fulfil([crate('a', water())], { kind: 'take', id: 'a', player: 'ana' }, T + FLOAT_TIME)).toBeNull();
  });

  it('na água cabem 32: o mais antigo dá lugar', () => {
    let list: readonly Cargo[] = [];
    for (let i = 0; i < MAX_AFLOAT; i++) list = add(list, crate(`w${i}`, water(T + 100 - i)), T + 200)!;
    list = add(list, crate('new', water(T + 150)), T + 200)!;
    expect(list).toHaveLength(MAX_AFLOAT);
    expect(list.some(({ id }) => id === `w${MAX_AFLOAT - 1}`)).toBe(false);
    expect(list.some(({ id }) => id === 'new')).toBe(true);
  });

  it('ao todo cabem 64, e o que está em navios e mãos nunca é tirado', () => {
    let list: readonly Cargo[] = [];
    for (let i = 0; i < 40; i++) list = add(list, crate(`s${i}`, spot(`ship-${i % 4}`, i)), T)!;
    for (let i = 0; i < 30; i++) list = add(list, crate(`g${i}`, ground(T + i)), T + 30)!;
    expect(list).toHaveLength(MAX_CARGO);
    expect(list.filter(({ at }) => at.in === 'ship')).toHaveLength(40);
    expect(list.filter(({ at }) => at.in === 'ground')[0].id).toBe('g6');
  });

  it('a mesma identidade não entra duas vezes', () => {
    expect(add([crate('a', ground())], crate('a', water()), T)).toBeNull();
  });
});

/** Sorteio de semente fixa. */
function dice(seed: number): (n: number) => number {
  let s = seed;
  return (n) => {
    s = (s * 48271) % 2147483647;
    return Math.floor((s / 2147483647) * n);
  };
}

describe('sequências aleatórias', () => {
  it('nenhum volume se duplica, muda de tipo ou some fora das regras', () => {
    const players = ['ana', 'bia', 'caio', 'davi'];
    for (let seed = 1; seed <= 40; seed++) {
      const roll = dice(seed * 7919);
      let t = T;
      let list: readonly Cargo[] = [];
      let born = 0;
      for (let step = 0; step < 600; step++) {
        t += roll(20);
        const before = settle(list, t);
        for (const { id, at } of list) {
          if (!before.some((c) => c.id === id)) expect(goneAt(at), `${id} sumiu antes da hora`).toBeLessThanOrEqual(t);
        }
        const player = players[roll(4)];
        const id = `c${roll(born + 1)}`;
        const places: Resting[] = [spot(`ship-${roll(3)}`, roll(6)), ground(t), water(t)];
        let after: readonly Cargo[] | null;
        let created = 0;
        if (roll(4) === 0) {
          after = add(before, crate(`c${born}`, places[roll(3)]), t);
          if (after) created = 1;
          born += created;
        } else {
          const orders: CargoOrder[] = [
            { kind: 'take', id, player },
            { kind: 'put', player, at: places[roll(3)] },
            { kind: 'raise', id, x: 1, z: 2, depth: roll(10) },
          ];
          after = fulfil(before, orders[roll(3)], t);
        }
        list = after ?? before;
        const where = `semente ${seed}, passo ${step}`;
        expect(new Set(list.map((c) => c.id)).size, where).toBe(list.length);
        const lost = before.length + created - list.length;
        expect(lost, where).toBeGreaterThanOrEqual(0);
        // Só o limite tira alguém, e só do que está solto.
        if (lost > 0) expect(before.length + created > MAX_CARGO || before.filter((c) => c.at.in === 'water').length >= MAX_AFLOAT, where).toBe(true);
        for (const c of before) if (c.at.in === 'ship' || c.at.in === 'hands') expect(list.some((d) => d.id === c.id), where).toBe(true);
        for (const p of players) expect(list.filter(({ at }) => at.in === 'hands' && at.player === p).length, where).toBeLessThanOrEqual(1);
        const spots = list.flatMap(({ at }) => (at.in === 'ship' ? [`${at.ship}:${at.spot}`] : []));
        expect(new Set(spots).size, where).toBe(spots.length);
        // Passa pela rede e volta igual.
        expect(JSON.parse(JSON.stringify(list))).toEqual(list);
      }
    }
  });
});
