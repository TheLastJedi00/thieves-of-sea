import { describe, expect, it } from 'vitest';
import { choose, EMPTY_BAG, FIRST_FREE, isHeavy, KIT, KIT_BAG, PILE, pileInHand, roomFor, SLOTS, spend, stepped, stow, swap, without, type Hold } from './inventory';
import { freshItem, type Item, type ItemKind } from './items';

const HANDS: Hold = { item: null, bag: KIT_BAG };
const PLANK = freshItem('plank');
const [PORK, BALL] = [freshItem('pork'), freshItem('ball')];
const take = (hold: Hold, item: Item, count = 1): Hold => stow(hold, Array.from({ length: count }, () => item), 1).hold;
const count = ({ bag, item }: Hold, kind: ItemKind): number => bag.piles.flat().filter((it) => it.kind === kind).length + (isHeavy(item) && item!.kind === kind ? 1 : 0);

describe('barra de inventário', () => {
  it('nove casas: a mão vazia, os cinco iniciais e três livres', () => {
    expect(KIT_BAG.piles.map((pile) => pile[0]?.kind ?? null)).toEqual([null, 'sword', 'revolver', 'rifle', 'shovel', 'bucket', null, null, null]);
    expect([SLOTS, FIRST_FREE, KIT_BAG.at]).toEqual([9, 6, 0]);
    expect(JSON.parse(JSON.stringify(KIT_BAG))).toEqual(KIT_BAG);
  });

  it('troca de casa pelo número ou pela roda, que dá a volta', () => {
    expect(choose(HANDS, 1, 5)).toMatchObject({ item: { kind: 'sword' }, bag: { at: 1, since: 5 } });
    expect(choose(HANDS, 0, 5)).toBe(HANDS);
    expect([stepped(KIT_BAG, -1), stepped({ ...KIT_BAG, at: 8 }, 1)]).toEqual([8, 0]);
    expect(choose(HANDS, 7, 5).item).toBeNull();
  });

  it('o que se pega vai à pilha igual, depois à primeira livre, e fica na mão', () => {
    const two = take(take(choose(HANDS, 1, 0), PLANK), PLANK);
    expect([two.bag.at, two.item, two.bag.piles[FIRST_FREE].length]).toEqual([FIRST_FREE, PLANK, 2]);
    expect(roomFor(two, PLANK)).toBe(PILE - 2);
    const mixed = take(take(two, PORK), { kind: 'pork', cooked: 12 });
    expect(mixed.bag.piles.slice(FIRST_FREE).map((pile) => pile.length)).toEqual([2, 1, 1]);
    // Cheia: só cabe o que tem pilha.
    expect([roomFor(mixed, freshItem('fish')), roomFor(mixed, PLANK), roomFor(mixed, freshItem('map'))]).toEqual([0, 3, 0]);
    expect(stow(mixed, [freshItem('fish')], 2).left).toHaveLength(1);
  });

  it('carnes só se juntam no mesmo ponto, e cada uma guarda o seu forno', () => {
    const rare = take(take(HANDS, { kind: 'pork', cooked: 6 }), { kind: 'pork', cooked: 7 });
    expect(rare.bag.piles[FIRST_FREE].map((it) => 'cooked' in it && it.cooked)).toEqual([6, 7]);
  });

  it('a bala ocupa as duas mãos, trava a barra e devolve o que se segurava', () => {
    const armed = choose(HANDS, 2, 0);
    const loaded = take(armed, BALL);
    expect([loaded.item, loaded.bag.at]).toEqual([BALL, 2]);
    expect(choose(loaded, 1, 3)).toBe(loaded);
    expect([roomFor(loaded, BALL), roomFor(loaded, PLANK)]).toEqual([0, 0]);
    expect(spend(loaded).item).toEqual({ kind: 'revolver' });
  });

  it('gasta um da pilha, ou ela toda, e o balde muda na casa dele', () => {
    const planks = take(HANDS, PLANK, 3);
    expect(pileInHand(spend(planks))).toHaveLength(2);
    expect(spend(planks, 3)).toMatchObject({ item: null, bag: { at: FIRST_FREE } });
    const full = swap(choose(HANDS, 5, 0), { kind: 'bucket', water: 1 });
    expect(choose(choose(full, 1, 1), 5, 2).item).toEqual({ kind: 'bucket', water: 1 });
  });

  it('o mapa que acaba some de onde estiver', () => {
    const mapped = choose(take(HANDS, freshItem('map')), 1, 2);
    expect(without(mapped, 'map')).toMatchObject({ item: { kind: 'sword' }, bag: { at: 1 } });
    expect(count(without(mapped, 'map'), 'map')).toBe(0);
  });

  it('em qualquer sequência, nada se duplica nem some, e a mão é sempre a da casa', () => {
    let seed = 11;
    const next = (n: number) => Math.floor(((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296) * n);
    const kinds = ['plank', 'pork', 'fish', 'ball', 'map'] as const;
    for (let run = 0; run < 20; run++) {
      let hold = HANDS;
      const owned: Partial<Record<ItemKind, number>> = {};
      for (let i = 0; i < 300; i++) {
        const act = next(3);
        if (act === 0) hold = choose(hold, next(SLOTS), i);
        else if (act === 1) {
          const kind = kinds[next(kinds.length)];
          const many = kind === 'plank' ? 1 + next(PILE) : 1;
          const { hold: after, left } = stow(hold, Array.from({ length: many }, () => freshItem(kind)), i);
          owned[kind] = (owned[kind] ?? 0) + many - left.length;
          hold = after;
        } else if (hold.item && !(KIT as readonly string[]).includes(hold.item.kind)) {
          owned[hold.item.kind]! -= 1;
          hold = spend(hold);
        }
        for (const kind of kinds) expect(count(hold, kind)).toBe(owned[kind] ?? 0);
        if (!isHeavy(hold.item)) expect(hold.item).toBe(hold.bag.piles[hold.bag.at].at(-1) ?? null);
        expect(Math.max(...hold.bag.piles.map((pile) => pile.length))).toBeLessThanOrEqual(PILE);
        expect(hold.bag.piles.slice(0, FIRST_FREE)).toEqual(KIT_BAG.piles.slice(0, FIRST_FREE));
      }
    }
  });

  it('sem barra, a mão guarda o que lhe dão', () => {
    const bare: Hold = { item: PLANK, bag: EMPTY_BAG };
    expect([pileInHand(bare), spend(bare).item]).toEqual([[PLANK], null]);
  });
});
