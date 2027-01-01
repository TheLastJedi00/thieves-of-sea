import { describe, expect, it } from 'vitest';
import { LIVERY_PARTS, mostOf, PLAIN_LIVERY, readLivery, readOutfit, wear, writeLivery, type Livery } from './livery';
import { LOOKS } from './prices';

describe('a aparência em texto', () => {
  const full: Livery = { flag: 12, trim: 10, sails: 12, hull: 12, emblem: 12 };

  it('a de graça e a mais cara cabem em 10 caracteres, e voltam iguais', () => {
    expect(writeLivery(PLAIN_LIVERY)).toBe('0.0.0.0.0');
    for (const livery of [PLAIN_LIVERY, full, { flag: 3, trim: 6, sails: 8, hull: 11, emblem: 1 }]) {
      const text = writeLivery(livery);
      expect(text.length).toBeLessThanOrEqual(10);
      expect(readLivery(text)).toEqual(livery);
    }
    expect(writeLivery(full)).toBe('c.a.c.c.c');
  });

  it('entende também o índice de dois algarismos', () => {
    expect(readLivery('12.10.0.9.1')).toEqual({ flag: 12, trim: 10, sails: 0, hull: 9, emblem: 1 });
  });

  it('o que falta ou não se entende é a cor de graça', () => {
    for (const text of [undefined, null, '', 'azul', '1.2.3', '1.2.3.4.5.6', '-1.0.0.0.0']) expect(readLivery(text), String(text)).toEqual(PLAIN_LIVERY);
    // Só a parte que não existe se perde.
    expect(readLivery('d.b.1.2.z')).toEqual({ flag: 0, trim: 0, sails: 1, hull: 2, emblem: 0 });
  });
});

describe('vestir', () => {
  it('uma opção troca só a parte dela', () => {
    const one = wear(PLAIN_LIVERY, 'hull', 3);
    expect(one).toEqual({ ...PLAIN_LIVERY, hull: 3 });
    expect(wear(one, 'flag', 8)).toEqual({ ...PLAIN_LIVERY, hull: 3, flag: 8 });
    expect(wear(one, 'hull', 0)).toEqual(PLAIN_LIVERY);
  });

  it('um conjunto troca as cinco, com os índices além das opções de cada uma', () => {
    for (let set = 1; set <= LOOKS.set.options; set++) {
      const livery = wear(PLAIN_LIVERY, 'set', set);
      for (const part of LIVERY_PARTS) expect(livery[part]).toBe(LOOKS[part].options + set);
    }
    expect(wear(wear(PLAIN_LIVERY, 'set', 2), 'set', 0)).toEqual(PLAIN_LIVERY);
    for (const part of LIVERY_PARTS) expect(wear(PLAIN_LIVERY, 'set', 4)[part]).toBe(mostOf(part));
  });
});

it('a roupa vai de 0 a 6, e o resto é a de graça', () => {
  expect([0, 1, 6].map(readOutfit)).toEqual([0, 1, 6]);
  for (const odd of [undefined, null, 7, -1, 2.5, Number.NaN]) expect(readOutfit(odd)).toBe(0);
});
