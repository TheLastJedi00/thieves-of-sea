import { describe, expect, it } from 'vitest';
import { NO_ACTIONS, NO_MOVE, type ActionStates } from '../input/actions';
import type { StationKind } from '../player/targeting';
import { createGear, dropAll, EMPTY_GRIP, FILL_TIME, gearPrompt, handleGear, KIT_GRIP, workTarget, type CrewInput, type Grip } from './crew';
import { choose, FIRST_FREE, isHeavy, isKit, PILE, pileInHand, stow } from './inventory';
import { freshItem, type Item } from './items';
import { mainDeed, sideDeed, type Deed, type TargetState } from './rules';

const E: ActionStates = { ...NO_ACTIONS, interact: { held: true, pressed: true } };
const Q: ActionStates = { ...NO_ACTIONS, interactAlt: { held: true, pressed: true } };
const PLANK = freshItem('plank');
const EMPTY = freshItem('bucket');
const FULL: Item = { kind: 'bucket', water: 1 };
const STORES = { meat: 1, ball: 1, bomb: 1, plank: 3 };
const HANDS: readonly (Item | null)[] = [null, freshItem('pork'), { kind: 'pork', cooked: 12 }, freshItem('ball'), freshItem('bomb'), { kind: 'bomb', litAt: 0 }, PLANK, EMPTY, FULL];
const KINDS: readonly StationKind[] = ['lamp', 'sail', 'brace', 'capstan', 'helm', 'foodChest', 'ammoChest', 'stove', 'cannon', 'mapTable', 'ladder', 'beacon', 'hole', 'stump', 'planks', 'shovelRack'];
const TARGETS: readonly (TargetState | null)[] = [null, ...KINDS.flatMap((kind) => [false, true].flatMap((filled) => [false, true].flatMap((busy) => [false, true].map((broken) => ({ kind, filled, busy, broken })))))];

describe('tábua e balde nas regras das mãos', () => {
  it('pilha, furo e toco, com cada coisa na mão', () => {
    const main = (kind: StationKind, more: Partial<TargetState> = {}): Deed[] => HANDS.map((hand) => mainDeed(hand, { kind, ...more }));
    expect(main('planks')).toEqual(['take', 'take', 'take', null, null, null, 'store', 'take', 'take']);
    for (const kind of ['hole', 'stump'] as const) expect(main(kind, { broken: true })).toEqual([null, null, null, null, null, null, 'mend', null, null]);
  });

  it('nos postos o item se guarda sozinho: só a tábua diante do que quebrou e o que ocupa as duas mãos o impedem', () => {
    for (const kind of ['helm', 'sail'] as const) {
      expect(mainDeed(PLANK, { kind })).toBe('operate');
      expect([mainDeed(freshItem('ball'), { kind }), sideDeed(freshItem('ball'), { kind })]).toEqual([null, 'throw']);
      expect(mainDeed(PLANK, { kind, broken: true })).toBe('mend');
      expect(mainDeed(null, { kind, broken: true })).toBe('operate');
      expect(mainDeed(EMPTY, { kind, broken: true })).toBe('operate');
    }
  });

  it('em todo alvo: só a tábua prega, só o balde vazio enche, só o cheio despeja, e o balde nunca é arremessado', () => {
    for (const hand of HANDS) for (const target of TARGETS) for (const wet of [false, true]) {
      const [main, side] = [mainDeed(hand, target, { wet }), sideDeed(hand, target)];
      const what = `${JSON.stringify(hand)} ${JSON.stringify(target)} ${wet}`;
      expect(main === 'mend', what).toBe(hand === PLANK && target?.broken === true);
      if (main === 'fill') expect([hand, wet], what).toEqual([EMPTY, true]);
      if (side === 'pour') expect(hand, what).toBe(FULL);
      if (hand?.kind === 'bucket') expect(['throw', 'lightBomb'], what).not.toContain(side);
      if (hand === PLANK) expect(['throw', 'lightFuse', 'operate'], what).toContain(side);
    }
    expect(mainDeed(EMPTY, null, { wet: true })).toBe('fill');
    expect(mainDeed(EMPTY, null)).toBeNull();
    expect(sideDeed(EMPTY, null)).toBeNull();
    // Diante de um alvo que o balde vazio usa, vale o alvo.
    expect(mainDeed(EMPTY, { kind: 'lamp' }, { wet: true })).toBe('operate');
    expect(mainDeed(EMPTY, { kind: 'foodChest' }, { wet: true })).toBe('fill');
    expect(mainDeed(EMPTY, { kind: 'stove' }, { wet: true })).toBe('fill');
  });

  it('o posto de um mastro caído não responde, e diz por quê', () => {
    const gear = createGear(STORES, 1);
    const brace = { kind: 'brace', index: 0, broken: 'Mastro caído', idle: true } as const;
    expect(workTarget(EMPTY_GRIP, brace)).toBeNull();
    expect(gearPrompt(gear, EMPTY_GRIP, brace, 0)).toEqual({ title: 'Mastro caído' });
    const hole = { kind: 'hole', index: 0, broken: 'Furo no costado' } as const;
    expect(gearPrompt(gear, EMPTY_GRIP, hole, 0)).toEqual({ title: 'Furo no costado' });
    expect(gearPrompt(gear, { ...EMPTY_GRIP, item: PLANK }, hole, 0)).toEqual({ title: 'Furo no costado', interact: { label: 'Pregar', hold: true }, interactAlt: { label: 'Arremessar', hold: false } });
  });
});

const run = (grip: Grip, gear: ReturnType<typeof createGear>, input: Partial<CrewInput>, t = 1) =>
  handleGear(gear, grip, { target: null, actions: NO_ACTIONS, move: NO_MOVE, pick: null, scroll: 0, ...input }, 0.3, t);

describe('a barra e o estoque de tábuas', () => {
  const pile = { kind: 'planks', index: 0 } as const;
  const HOLD: ActionStates = { ...NO_ACTIONS, interact: { held: true, pressed: false } };
  const countOf = (grip: Grip) => grip.bag.piles.flat().filter(({ kind }) => kind === 'plank').length;

  it('pega até a pilha, guarda-a inteira, e do que acabou nada vem', () => {
    let state: { gear: ReturnType<typeof createGear>; grip: Grip } = { gear: createGear(STORES, 1), grip: KIT_GRIP };
    state = run(state.grip, state.gear, { target: pile, actions: E });
    expect([state.grip.item, state.grip.bag.at, state.gear.stock.fresh.plank]).toEqual([PLANK, FIRST_FREE, 2]);
    // Com a tábua na mão, E guarda: para pegar outra, segura-se ou troca-se de casa.
    expect(run(state.grip, state.gear, { target: pile, actions: E }, 2).gear.stock.fresh.plank).toBe(3);
    state = run(choose(state.grip, 0, 2), state.gear, { target: pile, actions: E }, 3);
    expect([pileInHand(state.grip).length, state.gear.stock.fresh.plank]).toEqual([2, 1]);
    const stored = run(state.grip, state.gear, { target: pile, actions: E }, 4);
    expect([stored.grip.item, countOf(stored.grip), stored.gear.stock.fresh.plank]).toEqual([null, 0, 3]);
    const none = createGear({ ...STORES, plank: 0 }, 1);
    expect(run(KIT_GRIP, none, { target: pile, actions: E }).grip.item).toBeNull();
  });

  it('segurar por 0,4 s completa a pilha, com o que houver; soltar antes, não', () => {
    for (const [plank, want] of [[9, PILE], [3, 3]] as const) {
      const first = run(KIT_GRIP, createGear({ ...STORES, plank }, 1), { target: pile, actions: E }, 1);
      const early = run(first.grip, first.gear, { target: pile, actions: HOLD }, 1 + FILL_TIME - 0.01);
      expect(countOf(early.grip)).toBe(1);
      const full = run(early.grip, early.gear, { target: pile, actions: HOLD }, 1 + FILL_TIME);
      expect([countOf(full.grip), full.gear.stock.fresh.plank]).toEqual([want, plank - want]);
      const let_go = run(early.grip, early.gear, { target: pile }, 1.39);
      expect(countOf(run(let_go.grip, let_go.gear, { target: pile, actions: HOLD }, 1.5).grip)).toBe(1);
    }
  });

  it('barra cheia: nada sai do baú, e o aviso o diz', () => {
    const full = { ...KIT_GRIP, ...stow(stow(stow(KIT_GRIP, [freshItem('pork')], 0).hold, [freshItem('fish')], 0).hold, [freshItem('map')], 0).hold };
    const gear = createGear(STORES, 1);
    expect(run(full, gear, { target: pile, actions: E })).toMatchObject({ gear, events: [{ kind: 'noRoom' }] });
    const open = { ...full, menu: { chest: 'food', index: 1 } } as const;
    expect(run(open, gear, { target: { kind: 'foodChest', index: 0 }, actions: E })).toMatchObject({ gear, grip: { menu: null }, events: [{ kind: 'noRoom' }] });
  });

  it('números e roda trocam de casa, menos com o baú aberto, e até a troca acabar nada se usa', () => {
    const gear = createGear(STORES, 1);
    const sword = run(KIT_GRIP, gear, { pick: 1 }, 5).grip;
    expect([sword.item?.kind, run(sword, gear, { scroll: -1 }, 6).grip.item]).toEqual(['sword', null]);
    expect(run({ ...KIT_GRIP, menu: { chest: 'food', index: 0 } }, gear, { target: { kind: 'foodChest', index: 0 }, scroll: 1 }).grip).toMatchObject({ menu: { index: 1 }, bag: { at: 0 } });
    expect(run(sword, gear, { target: pile, actions: E }, 5.1).grip.item?.kind).toBe('sword');
    expect(run(sword, gear, { target: pile, actions: E }, 5.25).grip.item).toEqual(PLANK);
  });

  it('em qualquer sequência, os itens iniciais continuam com cada um, e as tábuas se conservam', () => {
    let seed = 7;
    const next = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)];
    let gear = createGear({ ...STORES, plank: 20 }, 1);
    let grip: Grip = KIT_GRIP;
    let gone = 0;
    for (let i = 1; i < 4000; i++) {
      const target = pick([null, null, pile, ...KINDS.map((kind) => ({ kind, index: 0 }))]);
      if (next() < 0.02) {
        gone += countOf(grip);
        const dead = dropAll(gear, grip, 0.3, i);
        ({ gear, grip } = dead);
        expect(grip).toBe(KIT_GRIP);
      } else {
        const done = run(grip, gear, { target, actions: pick([E, E, Q, HOLD, NO_ACTIONS]), pick: pick([null, null, null, 0, 4, 5, 6, 7, 8]), mode: pick(['walk', 'walk', 'walk', 'walk', 'ladder', 'swim', 'dive'] as const), hungry: next() < 0.5 }, i);
        ({ gear, grip } = done);
        for (const event of done.events) {
          if (!('item' in event)) continue;
          expect(isKit(event.item)).toBe(false);
          if (event.item.kind === 'plank') gone++;
        }
      }
      expect(grip.bag.piles.slice(1, FIRST_FREE).map((it) => it[0]?.kind)).toEqual(KIT_GRIP.bag.piles.slice(1, FIRST_FREE).map((it) => it[0].kind));
      expect(countOf(grip) + gear.stock.fresh.plank + gone).toBe(20);
      if (!isHeavy(grip.item)) expect(grip.item).toBe(grip.bag.piles[grip.bag.at].at(-1) ?? null);
    }
    expect(gone).toBeGreaterThan(5);
  });

  it('quem cai no mar esvazia o balde, e não o perde; na escada, ele fica como está', () => {
    const grip = { ...KIT_GRIP, item: FULL };
    expect(run(grip, createGear(STORES, 1), { mode: 'swim' })).toMatchObject({ grip: { item: EMPTY }, events: [] });
    expect(run(grip, createGear(STORES, 1), { mode: 'ladder' }).grip.item).toBe(FULL);
  });
});

describe('pá e mapa do tesouro', () => {
  const [SHOVEL, MAP] = [freshItem('shovel'), freshItem('map')];
  const gear = createGear(STORES, 1);
  const rack = { kind: 'shovelRack', index: 0 } as const;
  const use = (item: Item | null, input: Partial<CrewInput>) => run({ ...EMPTY_GRIP, item }, gear, input);

  it('no suporte, só se pega o mapa de quem o tem', () => {
    expect(use(null, { target: rack, actions: E }).grip.item).toBeNull();
    expect(use(null, { target: rack, actions: Q, charted: true }).grip.item).toEqual(MAP);
    expect(use(null, { target: rack, actions: Q }).grip.item).toBeNull();
    expect(gearPrompt(gear, EMPTY_GRIP, rack, 0, { charted: true })).toEqual({ title: 'Mapa do tesouro', interactAlt: { label: 'Pegar o mapa', hold: false } });
  });

  it('E abre o mapa, e Q não o tira da barra; com a pá em terra, Q o abre sem a largar', () => {
    expect(use(MAP, { actions: E })).toMatchObject({ grip: { item: MAP }, events: [{ kind: 'read' }] });
    expect(use(MAP, { actions: Q })).toMatchObject({ grip: { item: MAP }, events: [] });
    expect(gearPrompt(gear, { ...EMPTY_GRIP, item: MAP }, null, 0)).toEqual({ title: 'Mapa do tesouro', interact: { label: 'Abrir o mapa', hold: false } });
    expect(use(SHOVEL, { actions: Q, seeking: true })).toMatchObject({ grip: { item: SHOVEL }, events: [{ kind: 'read' }] });
    expect(use(SHOVEL, { actions: Q })).toMatchObject({ grip: { item: SHOVEL }, events: [] });
  });

  it('em todo alvo: nenhum dos dois se arremessa, se guarda num baú ou cai com quem morre', () => {
    for (const hand of [SHOVEL, MAP]) {
      for (const target of TARGETS) for (const seeking of [false, true]) {
        expect([null, 'operate', 'man', 'read', 'open', 'take', 'takeOut']).toContain(mainDeed(hand, target));
        expect([null, 'read', 'lightFuse', 'operate']).toContain(sideDeed(hand, target, { seeking }));
      }
      for (const kind of ['foodChest', 'ammoChest', 'planks', 'shovelRack'] as const) expect(mainDeed(hand, { kind, filled: true })).not.toBe('store');
      expect(dropAll(gear, { ...EMPTY_GRIP, item: hand }, 0.3, 0).events).toEqual([]);
      // Nadando, não se largam.
      expect(use(hand, { mode: 'swim', actions: Q }).grip.item).toEqual(hand);
    }
  });
});
