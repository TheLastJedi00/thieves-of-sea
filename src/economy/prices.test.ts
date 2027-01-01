import { expect, it } from 'vitest';
import { MEATS } from '../items/items';
import { SHIPS } from '../ships';
import { basicsOf, CHEST_ODDS, crateValue, fillCost, GOODS, LOOKS, lookOf, SALVAGE_ODDS, type Look } from './prices';

it('a aparência toda soma 79.600 de ouro', () => {
  expect(Object.values(LOOKS).reduce((sum, { options, gold }) => sum + options * gold, 0)).toBe(79_600);
});

it('encher cada navio além do básico custa o que a spec diz', () => {
  expect(SHIPS.map((ship) => fillCost(basicsOf(ship, MEATS.length)))).toEqual([252, 448, 736]);
});

it('um baú vale 428 em média, e um salvado, 130', () => {
  const chest = (Object.keys(CHEST_ODDS) as (keyof typeof CHEST_ODDS)[]).reduce((sum, kind) => sum + CHEST_ODDS[kind] * GOODS[kind].gold, 0);
  expect(chest).toBeCloseTo(427.5, 6);
  const salvage = SALVAGE_ODDS.reduce((sum, { share, kinds }) => sum + (share * kinds.reduce((all, kind) => all + GOODS[kind].gold, 0)) / kinds.length, 0);
  expect(salvage).toBeCloseTo(130, 6);
});

it('o caixote paga 50 e mais 32 por quilômetro, em ouro inteiro', () => {
  expect([0, 1000, 2800, 4400].map(crateValue)).toEqual([50, 82, 140, 191]);
});

it('a identidade de uma aparência só vale para o que se vende', () => {
  expect(lookOf('hull.3')).toEqual({ look: 'hull', option: 3, gold: 1500 });
  for (const look of Object.keys(LOOKS) as Look[]) {
    expect(lookOf(`${look}.${LOOKS[look].options}`)).not.toBeNull();
    expect(lookOf(`${look}.${LOOKS[look].options + 1}`)).toBeNull();
  }
  for (const wrong of ['', 'hull', 'hull.0', 'hull.01', 'hull.-1', 'hull.3.1', 'toString.1', 'gold.1', 'hull.3 ']) expect(lookOf(wrong), wrong).toBeNull();
});
