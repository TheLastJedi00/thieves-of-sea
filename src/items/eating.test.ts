import { describe, expect, it } from 'vitest';
import { NO_ACTIONS, NO_MOVE, type ActionStates } from '../input/actions';
import type { StationKind } from '../player/targeting';
import { createGear, EAT_TIME, EMPTY_GRIP, gearPrompt, handleGear, type CrewInput, type Grip } from './crew';
import { HEALING } from './galley';
import { freshItem, ITEM_KINDS, type Item, type Meat } from './items';
import { mainDeed, sideDeed, type Deed, type TargetState } from './rules';

const PRESS: ActionStates = { ...NO_ACTIONS, interact: { held: true, pressed: true } };
const HOLD: ActionStates = { ...NO_ACTIONS, interact: { held: true, pressed: false } };
const Q: ActionStates = { ...NO_ACTIONS, interactAlt: { held: true, pressed: true } };
const T = 31_400_000;
const pork = (cooked: number): Meat => ({ kind: 'pork', cooked });
const STOVE = { kind: 'stove', index: 0 } as const;

function crew(item: Item | null = null) {
  let gear = createGear({ meat: 1, ball: 2, bomb: 1, plank: 1 }, 1);
  let grip: Grip = { ...EMPTY_GRIP, item };
  return {
    get gear() { return gear; },
    get grip() { return grip; },
    act(t: number, input: Partial<CrewInput> = {}) {
      const result = handleGear(gear, grip, { target: null, actions: NO_ACTIONS, move: NO_MOVE, pick: null, scroll: 0, hungry: true, ...input }, 0.3, T + t);
      ({ gear, grip } = result);
      return result.events;
    },
  };
}

const KINDS: readonly StationKind[] = ['lamp', 'sail', 'brace', 'capstan', 'helm', 'foodChest', 'ammoChest', 'stove', 'cannon', 'mapTable', 'ladder', 'beacon'];
const HANDS: readonly (Item | null)[] = [null, ...ITEM_KINDS.map(freshItem), pork(12), { kind: 'bomb', litAt: T }];
const TARGETS: readonly TargetState[] = KINDS.flatMap((kind) => [{ kind }, { kind, filled: true }, { kind, filled: true, busy: true }, { kind, busy: true }]);

describe('regras das mãos', () => {
  it('nenhuma combinação de item e alvo muda com fome', () => {
    for (const hand of HANDS) {
      for (const target of TARGETS) expect(mainDeed(hand, target, { hungry: true }), `${hand?.kind} ${JSON.stringify(target)}`).toBe(mainDeed(hand, target));
    }
  });

  it('com alvo, E e Q fazem o do alvo, e não se come', () => {
    /** Mãos livres, carne crua, carne assada, bala, bomba e bomba acesa. */
    const hands: (Item | null)[] = [null, freshItem('pork'), pork(12), freshItem('ball'), freshItem('bomb'), { kind: 'bomb', litAt: T }];
    const main: Partial<Record<StationKind, Deed[]>> = {
      foodChest: ['open', 'store', 'store', null, null, null],
      ammoChest: ['open', 'open', 'open', 'store', 'store', null],
      stove: [null, 'cook', 'cook', null, null, null],
      cannon: ['man', 'man', 'man', 'load', 'load', 'load'],
      lamp: hands.map(() => 'operate'),
    };
    const busy: Deed[] = ['operate', 'operate', 'operate', null, null, null];
    const inHand: Deed[] = [null, 'throw', 'throw', 'throw', 'lightBomb', 'throw'];
    for (const kind of KINDS.filter((k) => k !== 'ladder' && k !== 'beacon')) {
      const ropes = ['sail', 'brace', 'capstan', 'helm', 'mapTable'].includes(kind);
      expect(hands.map((h) => mainDeed(h, { kind }, { hungry: true })), kind).toEqual(main[kind] ?? busy);
      expect(hands.map((h) => sideDeed(h, { kind })), kind).toEqual(ropes ? ['operate', 'operate', 'operate', ...inHand.slice(3)] : inHand);
    }
    expect(hands.map((h) => mainDeed(h, { kind: 'stove', filled: true }, { hungry: true }))).toEqual(['takeOut', 'takeOut', 'takeOut', null, null, null]);
    expect(hands.map((h) => sideDeed(h, { kind: 'cannon', filled: true }))).toEqual(hands.map(() => 'lightFuse'));
  });

  it('sem alvo, só a carne se come, e só com fome', () => {
    for (const hand of HANDS) {
      expect(mainDeed(hand, null)).toBeNull();
      expect(mainDeed(hand, null, { hungry: true })).toBe(hand && 'cooked' in hand ? 'eat' : null);
    }
  });
});

describe('comer', () => {
  it('segurar 1,5 s cura o que o ponto da carne diz, uma vez', () => {
    for (const [cooked, amount] of [[0, HEALING.raw], [6, HEALING.rare], [12, HEALING.done], [30, HEALING.burnt]] as const) {
      const c = crew(pork(cooked));
      c.act(0, { actions: PRESS });
      expect(c.act(EAT_TIME - 0.1, { actions: HOLD })).toEqual([]);
      expect(c.grip.item).not.toBeNull();
      expect(c.act(EAT_TIME, { actions: HOLD })).toEqual([{ kind: 'eaten', meat: pork(cooked), amount, t: T + EAT_TIME }]);
      expect(c.grip).toEqual(EMPTY_GRIP);
      expect(c.act(EAT_TIME * 3, { actions: HOLD })).toEqual([]);
    }
  });

  it('soltar, ganhar um alvo, arremessar ou ficar de vida cheia cancela', () => {
    for (const change of [{ actions: NO_ACTIONS }, { actions: HOLD, target: STOVE }, { actions: HOLD, hungry: false }] as Partial<CrewInput>[]) {
      const c = crew(pork(12));
      c.act(0, { actions: PRESS });
      c.act(1, change);
      expect(c.grip.eating).toBeNull();
      c.act(5, { actions: HOLD });
      expect(c.grip.item).toEqual(pork(12));
    }
    const c = crew(pork(12));
    c.act(0, { actions: PRESS });
    expect(c.act(1, { actions: { ...Q, interact: HOLD.interact } })).toMatchObject([{ kind: 'thrown' }]);
    expect(c.grip).toEqual(EMPTY_GRIP);
  });

  it('o toque que tirou a carne do fogão não começa a comer', () => {
    const c = crew(freshItem('pork'));
    c.act(0, { actions: PRESS, target: STOVE });
    expect(c.act(12, { actions: PRESS, target: STOVE })).toMatchObject([{ kind: 'served' }]);
    c.act(12.1, { actions: HOLD });
    c.act(15, { actions: HOLD });
    expect(c.grip).toMatchObject({ item: { kind: 'pork' }, eating: null });
    c.act(16, { actions: PRESS });
    expect(c.act(16 + EAT_TIME, { actions: HOLD })).toMatchObject([{ kind: 'eaten' }]);
  });

  it('o aviso diz o ganho e que se segura; com a vida cheia, não oferece', () => {
    const c = crew(pork(12));
    expect(gearPrompt(c.gear, c.grip, null, T, { hungry: true })).toEqual({ title: 'Porco ao ponto', interact: { label: 'Comer (+50)', hold: true }, interactAlt: { label: 'Arremessar', hold: false } });
    expect(gearPrompt(c.gear, c.grip, null, T)?.interact).toBeUndefined();
    expect(gearPrompt(c.gear, c.grip, STOVE, T, { hungry: true })?.interact).toEqual({ label: 'Assar', hold: false });
  });
});

describe('mãos na água e na escada', () => {
  it('nadando, não se come, arremessa nem acende: Q solta o item, que se perde', () => {
    for (const mode of ['swim', 'dive'] as const) {
      for (const item of [pork(12), freshItem('bomb'), freshItem('ball')]) {
        const c = crew(item);
        c.act(0, { mode, actions: PRESS });
        expect(c.act(5, { mode, actions: HOLD })).toEqual([]);
        expect(c.grip).toMatchObject({ item, eating: null });
        expect(gearPrompt(c.gear, c.grip, null, T, { hungry: true, mode })).toMatchObject({ interactAlt: { label: 'Soltar', hold: false } });
        expect(gearPrompt(c.gear, c.grip, null, T, { hungry: true, mode })?.interact).toBeUndefined();
        expect(c.act(6, { mode, actions: Q })).toEqual([{ kind: 'sunk', item, t: T + 6 }]);
        expect(c.grip.item).toBeNull();
      }
    }
  });

  it('o pavio da bomba apaga no mergulho, e não na superfície', () => {
    const c = crew({ kind: 'bomb', litAt: T });
    c.act(1, { mode: 'swim' });
    expect(c.grip.item).toEqual({ kind: 'bomb', litAt: T });
    c.act(2, { mode: 'dive' });
    expect(c.grip.item).toEqual({ kind: 'bomb', litAt: null });
    expect(c.act(20, { mode: 'dive' })).toEqual([]);
  });

  it('na escada, as mãos só a seguram', () => {
    const c = crew(pork(12));
    c.act(0, { mode: 'ladder', actions: PRESS });
    expect(c.act(5, { mode: 'ladder', actions: { ...Q, interact: HOLD.interact } })).toEqual([]);
    expect(c.grip.item).toEqual(pork(12));
    expect(gearPrompt(c.gear, c.grip, null, T, { hungry: true, mode: 'ladder' })).toBeNull();
  });
});
