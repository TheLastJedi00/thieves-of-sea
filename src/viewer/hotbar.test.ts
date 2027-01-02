import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { choose, FIRST_FREE, KIT_BAG, SLOTS, stow } from '../items/inventory';
import { freshItem } from '../items/items';
import { NAME_TIME, nameOf, slotsOf } from './hotbar';

const HANDS = { item: null, bag: KIT_BAG };

describe('barra na tela', () => {
  it('mostra a mão vazia, as armas com os tiros e as pilhas com a quantidade', () => {
    const { bag } = stow(stow(HANDS, [freshItem('plank'), freshItem('plank'), freshItem('plank')], 0).hold, [{ kind: 'pork', cooked: 12 }], 0).hold;
    const slots = slotsOf({ bag, loaded: { revolver: 5, rifle: 0 } });
    expect(slots).toHaveLength(SLOTS);
    expect(slots.map(({ count }) => count)).toEqual([null, null, 5, 0, null, null, 3, null, null]);
    expect(slots[0]).toEqual({ icon: null, count: null, label: 'Mão vazia' });
    expect(slots[FIRST_FREE + 1]).toEqual({ icon: 'porkdone', count: null, label: 'Porco ao ponto' });
  });

  it('o nome aparece por 1,5 s depois da troca, e nunca o da mão vazia', () => {
    const { bag } = choose(HANDS, 1, 100);
    expect([nameOf(bag, 100), nameOf(bag, 100 + NAME_TIME - 0.01), nameOf(bag, 100 + NAME_TIME)]).toEqual(['Espada', 'Espada', null]);
    expect(nameOf(choose({ item: null, bag }, 0, 200).bag, 200)).toBeNull();
    expect(nameOf(KIT_BAG, 31_000_000)).toBeNull();
  });

  it('no toque, as nove casas cabem em 360 px, com pelo menos 38 cada', () => {
    const css = readFileSync('src/viewer/hotbar.css', 'utf8');
    const touch = css.slice(css.indexOf('(pointer: coarse)'));
    const width = Number(/\.hotbar button \{\s*width: (\d+)px/.exec(touch)![1]);
    const overlap = Number(/margin-right: -(\d+)px/.exec(css)![1]);
    expect(width - overlap).toBeGreaterThanOrEqual(38);
    expect(SLOTS * (width - overlap) + overlap).toBeLessThanOrEqual(360);
  });
});
