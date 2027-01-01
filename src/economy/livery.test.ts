import { describe, expect, it } from 'vitest';
import { LOOKS, lookOf } from './prices';
import { LIVERY_PARTS, lookFor, mostOf, PLAIN, readLivery, wear, writeLivery } from './livery';

describe('aparência do navio', () => {
  it('são cinco índices numa linha, e 0 é a de graça', () => {
    expect(LIVERY_PARTS).toEqual(['flag', 'trim', 'sails', 'hull', 'emblem']);
    expect(writeLivery(PLAIN)).toBe('0.0.0.0.0');
    const livery = { flag: 12, trim: 10, sails: 1, hull: 0, emblem: 8 };
    expect(writeLivery(livery)).toBe('12.10.1.0.8');
    expect(readLivery('12.10.1.0.8')).toEqual(livery);
  });

  it('cada categoria vai até as opções dela mais os quatro conjuntos', () => {
    LIVERY_PARTS.forEach((part, i) => {
      const last = LOOKS[part].options + LOOKS.set.options;
      const at = (index: number) => readLivery(LIVERY_PARTS.map((_, k) => (k === i ? index : 0)).join('.'));
      expect(at(last)?.[part]).toBe(last);
      expect(at(last + 1)).toBeNull();
    });
    for (const bad of ['', '1.2.3.4', '1.2.3.4.5.6', '-1.0.0.0.0', '1.5.0.0.x', '01.0.0.0.0', ' 1.0.0.0.0', 7, null, undefined, [0, 0, 0, 0, 0]]) expect(readLivery(bad), String(bad)).toBeNull();
  });

  it('diz que compra dá direito a cada índice', () => {
    expect(lookFor('hull', 0)).toBeNull();
    expect(lookFor('hull', 8)).toBe('hull.8');
    expect(lookFor('hull', 9)).toBe('set.1');
    expect(lookFor('trim', 7)).toBe('set.1');
    expect(lookFor('emblem', 12)).toBe('set.4');
    expect(lookFor('outfit', 6)).toBe('outfit.6');
    for (const part of LIVERY_PARTS) for (let i = 1; i <= LOOKS[part].options + 4; i++) expect(lookOf(lookFor(part, i)!)).not.toBeNull();
  });

  it('uma opção troca só a parte dela, e um conjunto, as cinco', () => {
    const one = wear(PLAIN, 'hull', 3);
    expect(one).toEqual({ ...PLAIN, hull: 3 });
    expect(wear(one, 'hull', 0)).toEqual(PLAIN);
    expect(writeLivery(wear(one, 'set', 1))).toBe('9.7.9.9.9');
    for (const part of LIVERY_PARTS) expect(wear(one, 'set', 4)[part]).toBe(mostOf(part));
    expect(wear(one, 'set', 0)).toEqual(PLAIN);
  });
});
