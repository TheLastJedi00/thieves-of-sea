import { describe, expect, it } from 'vitest';
import type { StationKind } from '../player/targeting';
import { browning, COOKING, cook, donenessOf, EMPTY_STOVE, meatLabel, PAN_TIME, roasting, takeOut, type Stove } from './galley';
import { freshItem, fullStock, isMeat, STOCK_KINDS, MEATS, store, takeCooked, takeFresh, type Item, type Meat, type Stock } from './items';
import { mainDeed, sideDeed, type TargetState } from './rules';

/** Sorteio com semente, para a sequência ser sempre a mesma. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) % 4294967296;
    return a / 4294967296;
  };
}

const count = (stock: Stock, stove: Stove, hand: Item | null, kind: string) =>
  stock.fresh[kind as never] + [...stock.cooked, stove.meat, hand].filter((item) => item?.kind === kind).length;

describe('estoque', () => {
  it('em qualquer sequência, nada se duplica nem some', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const next = random(seed);
      const pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)];
      let stock = fullStock({ meat: 2, ball: 5, bomb: 3, plank: 4 });
      let stove = EMPTY_STOVE;
      let hand: Item | null = null;
      let t = 0;
      for (let i = 0; i < 400; i++) {
        t += next() * 3;
        const act = Math.floor(next() * 5);
        if (act === 0 && !hand) {
          const taken = takeFresh(stock, pick(STOCK_KINDS));
          if (taken) ({ stock, item: hand } = taken);
        } else if (act === 1 && !hand) {
          const taken = takeCooked(stock, Math.floor(next() * 3));
          if (taken) ({ stock, item: hand } = taken);
        } else if (act === 2 && hand) {
          const kept = store(stock, hand);
          if (kept) [stock, hand] = [kept, null];
        } else if (act === 3 && hand && isMeat(hand)) {
          const next = cook(stove, hand, t);
          if (next) [stove, hand] = [next, null];
        } else if (act === 4 && !hand) {
          const out = takeOut(stove, t);
          if (out) [stove, hand] = [out.stove, out.meat];
        }
        for (const kind of STOCK_KINDS) expect(count(stock, stove, hand, kind)).toBe(kind === 'ball' ? 5 : kind === 'bomb' ? 3 : kind === 'plank' ? 4 : 2);
        for (const kind of STOCK_KINDS) expect(stock.fresh[kind]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('acaba, e a carne assada volta com o mesmo ponto', () => {
    let stock = fullStock({ meat: 1, ball: 1, bomb: 0, plank: 1 });
    expect(takeFresh(stock, 'bomb')).toBeNull();
    stock = takeFresh(stock, 'pork')!.stock;
    expect(takeFresh(stock, 'pork')).toBeNull();
    stock = store(stock, { kind: 'pork', cooked: 12 })!;
    expect(stock.fresh.pork).toBe(0);
    expect(takeCooked(stock, 0)!.item).toEqual({ kind: 'pork', cooked: 12 });
  });

  it('bomba acesa não se guarda', () => {
    expect(store(fullStock({ meat: 1, ball: 1, bomb: 1, plank: 1 }), { kind: 'bomb', litAt: 3 })).toBeNull();
  });
});

describe('cozinha', () => {
  it.each(MEATS)('%s passa por todos os pontos nos tempos da tabela', (kind) => {
    const [rare, done, burnt] = COOKING[kind];
    const stove = cook(EMPTY_STOVE, { kind, cooked: 0 }, 100)!;
    const at = (seconds: number) => donenessOf(roasting(stove, 100 + PAN_TIME + seconds)!);
    const e = 0.01;
    expect([at(0), at(rare - e), at(rare + e), at(done - e), at(done + e), at(burnt - e), at(burnt + e), at(900)]).toEqual(['raw', 'raw', 'rare', 'rare', 'done', 'done', 'burnt', 'burnt']);
  });

  it('fora do fogão para, e de volta continua de onde parou', () => {
    const first = takeOut(cook(EMPTY_STOVE, { kind: 'pork', cooked: 0 }, 0)!, PAN_TIME + 6)!;
    expect(first.stove.meat).toBeNull();
    expect(first.meat.cooked).toBeCloseTo(6);
    const second = takeOut(cook(first.stove, first.meat, 500)!, 500 + PAN_TIME + 5)!;
    expect(second.meat.cooked).toBeCloseTo(11);
    expect(meatLabel(second.meat)).toBe('Porco ao ponto');
  });

  it('só cabe uma carne', () => {
    const stove = cook(EMPTY_STOVE, { kind: 'fish', cooked: 0 }, 0)!;
    expect(cook(stove, { kind: 'pork', cooked: 0 }, 1)).toBeNull();
    expect(takeOut(EMPTY_STOVE, 3)).toBeNull();
  });

  it('a cor muda sem saltos, sempre para mais escura', () => {
    for (const kind of MEATS) {
      let last = 0;
      for (let cooked = 0; cooked < 25; cooked += 0.05) {
        const now = browning({ kind, cooked });
        expect(now).toBeGreaterThanOrEqual(last - 1e-9);
        expect(now - last).toBeLessThan(0.03);
        last = now;
      }
      expect(last).toBe(3);
      COOKING[kind].forEach((mark, i) => expect(browning({ kind, cooked: mark })).toBeCloseTo(i + 1));
    }
  });

  it('o nome concorda com a carne', () => {
    expect(meatLabel({ kind: 'snake', cooked: 20 })).toBe('Cobra torrada');
    expect(meatLabel({ kind: 'snake', cooked: 0 })).toBe('Cobra crua');
    expect(meatLabel({ kind: 'chicken', cooked: 5 })).toBe('Frango mal passado');
  });
});

describe('regras das mãos', () => {
  const raw = freshItem('pork');
  const ball = freshItem('ball');
  const bomb = freshItem('bomb');
  const lit: Item = { kind: 'bomb', litAt: 0 };
  const at = (kind: StationKind, filled = false, busy = false): TargetState => ({ kind, filled, busy });
  const both = (hand: Item | null, target: TargetState | null) => [mainDeed(hand, target), sideDeed(hand, target)];

  it('com as mãos vazias, opera o navio, abre baús, tira a carne e assume canhões', () => {
    expect(both(null, null)).toEqual([null, null]);
    for (const kind of ['sail', 'capstan', 'helm', 'mapTable'] as const) expect(both(null, at(kind))).toEqual(['operate', 'operate']);
    expect(both(null, at('lamp'))).toEqual(['operate', null]);
    expect(both(null, at('foodChest'))).toEqual(['open', null]);
    expect(both(null, at('stove'))).toEqual([null, null]);
    expect(both(null, at('stove', true))).toEqual(['takeOut', null]);
    expect(both(null, at('cannon'))).toEqual(['man', null]);
    expect(both(null, at('cannon', true))).toEqual(['man', 'lightFuse']);
    expect(both(null, at('cannon', true, true))).toEqual(['man', null]);
  });

  it('com a bala nas duas mãos, só as luminárias entre os trabalhos do navio; a carne se guarda sozinha', () => {
    for (const hand of [raw, ball]) {
      for (const kind of ['sail', 'capstan', 'helm', 'mapTable'] as const) expect(both(hand, at(kind))).toEqual(hand === raw ? ['operate', 'operate'] : [null, 'throw']);
      expect(both(hand, at('lamp'))).toEqual(['operate', 'throw']);
      expect(both(hand, null)).toEqual([null, 'throw']);
    }
  });

  it('cada item vai para o seu baú, e a carne, para o fogão livre', () => {
    expect(mainDeed(raw, at('foodChest'))).toBe('store');
    expect(mainDeed(raw, at('ammoChest'))).toBe('open');
    expect(mainDeed(ball, at('ammoChest'))).toBe('store');
    expect(mainDeed(ball, at('foodChest'))).toBeNull();
    expect(mainDeed(lit, at('ammoChest'))).toBeNull();
    expect(mainDeed(raw, at('stove'))).toBe('cook');
    expect(mainDeed(raw, at('stove', true))).toBe('takeOut');
    expect(mainDeed(ball, at('stove'))).toBeNull();
  });

  it('munição carrega o canhão vazio; carregado, ele é assumido', () => {
    for (const hand of [ball, bomb, lit]) {
      expect(mainDeed(hand, at('cannon'))).toBe('load');
      expect(mainDeed(hand, at('cannon', true))).toBe('man');
      expect(mainDeed(hand, at('cannon', false, true))).toBe('man');
    }
    expect(mainDeed(raw, at('cannon'))).toBe('man');
  });

  it('Q acende o canhão carregado antes da bomba na mão, e a bomba acesa passa a ser arremessada', () => {
    expect(sideDeed(bomb, at('cannon', true))).toBe('lightFuse');
    expect(sideDeed(bomb, at('cannon'))).toBe('lightBomb');
    expect(sideDeed(bomb, null)).toBe('lightBomb');
    expect(sideDeed(lit, null)).toBe('throw');
    expect(sideDeed(lit, at('cannon', true))).toBe('lightFuse');
  });

  it('tem resposta para toda combinação de item e alvo', () => {
    const kinds: StationKind[] = ['lamp', 'sail', 'capstan', 'helm', 'foodChest', 'ammoChest', 'stove', 'cannon', 'mapTable'];
    for (const hand of [null, raw, { kind: 'fish', cooked: 9 } as Meat, ball, bomb, lit]) {
      for (const kind of kinds) for (const filled of [true, false]) for (const busy of [true, false]) {
        for (const deed of both(hand, at(kind, filled, busy))) if (deed === 'throw' || deed === 'store' || deed === 'cook' || deed === 'load') expect(hand).not.toBeNull();
      }
    }
  });
});
