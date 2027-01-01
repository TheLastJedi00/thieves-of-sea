import { describe, expect, it } from 'vitest';
import { OUTPOSTS } from './data';
import { SHOPS } from './outposts';
import { Chatter, counterLabel, LINES, lineFor, spoken, vendorName, type Situation, type Speaker } from './talk';

const T = 31_400_000;
const SITUATIONS: readonly Situation[] = ['greet', 'sell', 'alarm'];
const ALL = SHOPS.flatMap((shop) => SITUATIONS.flatMap((situation) => LINES[shop][situation]));

describe('nomes', () => {
  it('trinta, sem nenhum repetido, e o balcão diz o nome e a loja', () => {
    const names = OUTPOSTS.flatMap((_, post) => SHOPS.map((shop) => vendorName(shop, post)));
    expect(names.every((name) => name?.length > 0)).toBe(true);
    expect(new Set(names).size).toBe(30);
    expect(counterLabel('buyer', 0)).toBe('Anselmo Trinta-Contas · Feitoria');
    expect(counterLabel('grocer', OUTPOSTS.findIndex(({ id }) => id === 'farol-do-norte'))).toBe('Norma Geada · Armazém');
    expect(counterLabel('dyer', 9)).toBe('Sílvia Pincel · Ateliê');
  });
});

describe('falas', () => {
  it('quatro por loja e situação, de até 60 caracteres, e nenhuma repetida', () => {
    for (const shop of SHOPS) for (const situation of SITUATIONS) expect(LINES[shop][situation]).toHaveLength(4);
    for (const line of ALL) expect(line.length, line).toBeLessThanOrEqual(60);
    expect(new Set(ALL.map((line) => line.toLowerCase())).size).toBe(36);
  });

  it('o relógio passa pelas quatro, e a mesma vale para todos', () => {
    for (const shop of SHOPS) for (const situation of SITUATIONS) {
      expect(new Set([0, 1, 2, 3].map((n) => lineFor(shop, situation, 2, T + 20 * n))).size).toBe(4);
      expect(lineFor(shop, situation, 2, T + 1)).toBe(lineFor(shop, situation, 2, T + 1.5));
    }
  });

  it('quem fala se apresenta, com o tratamento', () => {
    expect(spoken('grocer', 'greet', 0, T)).toMatch(/^Dona Quitéria: “.+”$/);
    expect(spoken('buyer', 'greet', 0, T)).toMatch(/^Anselmo: “.+”$/);
  });
});

describe('quando se fala', () => {
  const at = (buyer: number, grocer = 30, hidden = false): Speaker[] => [{ shop: 'buyer', distance: buyer, hidden }, { shop: 'grocer', distance: grocer, hidden }];

  it('cumprimenta uma vez por chegada, e de novo só depois de ele se afastar', () => {
    const chatter = new Chatter();
    expect(chatter.hear(0, at(8), true, T)).toBeNull();
    expect(chatter.hear(0, at(4), true, T)).toBe(spoken('buyer', 'greet', 0, T));
    expect(chatter.hear(0, at(2), true, T + 10)).toBeNull();
    expect(chatter.hear(0, at(9), true, T + 20)).toBeNull();
    expect(chatter.hear(0, at(3), true, T + 30)).toBeNull();
    expect(chatter.hear(0, at(17), true, T + 40)).toBeNull();
    expect(chatter.hear(0, at(3), true, T + 50)).toBe(spoken('buyer', 'greet', 0, T + 50));
  });

  it('espera a vez: com outro aviso na tela, cala, e fala depois', () => {
    const chatter = new Chatter();
    expect(chatter.hear(0, at(3), false, T)).toBeNull();
    expect(chatter.hear(0, at(3), true, T + 1)).not.toBeNull();
  });

  it('sob ataque, só o mais perto grita, uma vez por susto, e ninguém cumprimenta', () => {
    const chatter = new Chatter();
    expect(chatter.hear(0, at(15, 12, true), true, T)).toBe(spoken('grocer', 'alarm', 0, T));
    expect(chatter.hear(0, at(3, 24, true), true, T + 3)).toBeNull();
    expect(chatter.hear(0, at(12, 12), true, T + 7)).toBeNull();
    expect(chatter.hear(0, at(12, 24, true), true, T + 9)).toBe(spoken('buyer', 'alarm', 0, T + 9));
    expect(new Chatter().hear(0, at(25, 28, true), true, T)).toBeNull();
  });

  it('noutro posto, começa de novo', () => {
    const chatter = new Chatter();
    chatter.hear(0, at(3), true, T);
    expect(chatter.hear(1, at(3), true, T + 1)).toBe(spoken('buyer', 'greet', 1, T + 1));
  });
});
