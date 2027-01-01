import { describe, expect, it } from 'vitest';
import { NO_ACTIONS, NO_MOVE, type ActionStates } from '../input/actions';
import type { StationKind } from '../player/targeting';
import { createGear, dropAll, EMPTY_GRIP, gearPrompt, handleGear, workTarget, type CrewInput, type Grip } from './crew';
import { freshItem, type Item } from './items';
import { mainDeed, sideDeed, type Deed, type TargetState } from './rules';

const E: ActionStates = { ...NO_ACTIONS, interact: { held: true, pressed: true } };
const Q: ActionStates = { ...NO_ACTIONS, interactAlt: { held: true, pressed: true } };
const PLANK = freshItem('plank');
const EMPTY = freshItem('bucket');
const FULL: Item = { kind: 'bucket', water: 1 };
const STORES = { meat: 1, ball: 1, bomb: 1, plank: 3 };
const HANDS: readonly (Item | null)[] = [null, freshItem('pork'), { kind: 'pork', cooked: 12 }, freshItem('ball'), freshItem('bomb'), { kind: 'bomb', litAt: 0 }, PLANK, EMPTY, FULL];
const KINDS: readonly StationKind[] = ['lamp', 'sail', 'brace', 'capstan', 'helm', 'foodChest', 'ammoChest', 'stove', 'cannon', 'mapTable', 'ladder', 'beacon', 'hole', 'stump', 'planks', 'bucketHook'];
const TARGETS: readonly (TargetState | null)[] = [null, ...KINDS.flatMap((kind) => [false, true].flatMap((filled) => [false, true].flatMap((busy) => [false, true].map((broken) => ({ kind, filled, busy, broken })))))];

describe('tábua e balde nas regras das mãos', () => {
  it('pilha, ganchos, furo e toco, com cada coisa na mão', () => {
    const main = (kind: StationKind, more: Partial<TargetState> = {}): Deed[] => HANDS.map((hand) => mainDeed(hand, { kind, ...more }));
    expect(main('planks')).toEqual(['take', null, null, null, null, null, 'store', null, null]);
    expect(main('bucketHook', { filled: true })).toEqual(['take', null, null, null, null, null, null, 'store', null]);
    expect(main('bucketHook')).toEqual([null, null, null, null, null, null, null, 'store', null]);
    for (const kind of ['hole', 'stump'] as const) expect(main(kind, { broken: true })).toEqual([null, null, null, null, null, null, 'mend', null, null]);
  });

  it('timão e adriça só aceitam a tábua com algo a consertar', () => {
    for (const kind of ['helm', 'sail'] as const) {
      expect(mainDeed(PLANK, { kind })).toBeNull();
      expect(mainDeed(PLANK, { kind, broken: true })).toBe('mend');
      expect(mainDeed(null, { kind, broken: true })).toBe('operate');
      expect(mainDeed(EMPTY, { kind, broken: true })).toBeNull();
    }
  });

  it('em todo alvo: só a tábua prega, só o balde vazio enche, só o cheio despeja, e o balde nunca é arremessado', () => {
    for (const hand of HANDS) for (const target of TARGETS) for (const wet of [false, true]) {
      const [main, side] = [mainDeed(hand, target, { wet }), sideDeed(hand, target)];
      const what = `${JSON.stringify(hand)} ${JSON.stringify(target)} ${wet}`;
      expect(main === 'mend', what).toBe(hand === PLANK && target?.broken === true);
      if (main === 'fill') expect([hand, wet], what).toEqual([EMPTY, true]);
      if (side === 'pour') expect(hand, what).toBe(FULL);
      if (hand?.kind === 'bucket') expect(['throw', 'lightBomb', 'operate'], what).not.toContain(side);
      if (hand === PLANK) expect([null, 'throw', 'lightFuse'].filter((it) => it !== null), what).toContain(side);
    }
    expect(mainDeed(EMPTY, null, { wet: true })).toBe('fill');
    expect(mainDeed(EMPTY, null)).toBeNull();
    expect(sideDeed(EMPTY, null)).toBeNull();
    // Diante de um alvo que o balde vazio usa, vale o alvo.
    expect(mainDeed(EMPTY, { kind: 'lamp' }, { wet: true })).toBe('operate');
    expect(mainDeed(EMPTY, { kind: 'bucketHook' }, { wet: true })).toBe('store');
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

describe('estoque de tábuas e ganchos', () => {
  const run = (grip: Grip, gear: ReturnType<typeof createGear>, input: Partial<CrewInput>) =>
    handleGear(gear, grip, { target: null, actions: NO_ACTIONS, move: NO_MOVE, pick: null, scroll: 0, ...input }, 0.3, 0);

  it('pega e devolve tábuas até acabar', () => {
    let state = { gear: createGear(STORES, 1), grip: EMPTY_GRIP };
    const pile = { kind: 'planks', index: 0 } as const;
    for (let left = 2; left >= 0; left--) {
      state = run({ ...state.grip, item: null }, state.gear, { target: pile, actions: E });
      expect([state.grip.item, state.gear.stock.fresh.plank]).toEqual([PLANK, left]);
    }
    state = run(EMPTY_GRIP, state.gear, { target: pile, actions: E });
    expect(state.grip.item).toBeNull();
    state = run({ ...EMPTY_GRIP, item: PLANK }, state.gear, { target: pile, actions: E });
    expect([state.grip.item, state.gear.stock.fresh.plank]).toEqual([null, 1]);
  });

  it('o balde nunca se perde: em qualquer sequência, os dos ganchos e os das mãos são os do navio', () => {
    let seed = 7;
    const next = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)];
    let gear = createGear(STORES, 1);
    const grips = [EMPTY_GRIP, EMPTY_GRIP, EMPTY_GRIP];
    const held = () => grips.filter(({ item }) => item?.kind === 'bucket').length;
    const TOTAL = 2;
    let taken = 0;
    for (let i = 0; i < 4000; i++) {
      const who = Math.floor(next() * grips.length);
      const target = pick([null, null, ...KINDS.map((kind) => ({ kind, index: 0 }))]);
      const before = grips[who].item;
      if (next() < 0.04) {
        const dead = dropAll(gear, grips[who], 0.3, i);
        ({ gear } = dead);
        grips[who] = dead.grip;
        expect(dead.events.some((event) => 'item' in event && event.item.kind === 'bucket')).toBe(false);
      } else {
        // Encher e despejar são de quem conhece a água: aqui, o balde muda sozinho.
        if (before?.kind === 'bucket' && next() < 0.3) grips[who] = { ...grips[who], item: { kind: 'bucket', water: pick([0, 0.4, 1]) } };
        const done = run(grips[who], gear, { target, actions: pick([E, Q, NO_ACTIONS]), mode: pick(['walk', 'walk', 'walk', 'ladder', 'swim', 'dive'] as const), buckets: TOTAL - held(), hungry: next() < 0.5 });
        ({ gear } = done);
        grips[who] = done.grip;
        expect(done.events.some((event) => 'item' in event && event.item.kind === 'bucket')).toBe(false);
      }
      if (before === null && grips[who].item?.kind === 'bucket') taken++;
      expect(held()).toBeLessThanOrEqual(TOTAL);
    }
    expect(taken).toBeGreaterThan(20);
  });

  it('quem cai no mar solta o balde, que volta ao gancho; na escada, ele fica', () => {
    const grip = { ...EMPTY_GRIP, item: FULL };
    expect(run(grip, createGear(STORES, 1), { mode: 'swim' })).toMatchObject({ grip: { item: null }, events: [] });
    expect(run(grip, createGear(STORES, 1), { mode: 'ladder' }).grip.item).toBe(FULL);
  });
});

describe('pá e mapa do tesouro', () => {
  const [SHOVEL, MAP] = [freshItem('shovel'), freshItem('map')];
  const gear = createGear(STORES, 1);
  const rack = { kind: 'shovelRack', index: 0 } as const;
  const run = (item: Item | null, input: Partial<CrewInput>) => handleGear(gear, { ...EMPTY_GRIP, item }, { target: null, actions: NO_ACTIONS, move: NO_MOVE, pick: null, scroll: 0, ...input }, 0.3, 0);

  it('no suporte: E pega ou guarda a pá, e Q pega o mapa de quem o tem', () => {
    expect(run(null, { target: rack, actions: E, shovels: 1 }).grip.item).toEqual(SHOVEL);
    expect(run(null, { target: rack, actions: E, shovels: 0 }).grip.item).toBeNull();
    expect(run(SHOVEL, { target: rack, actions: E }).grip.item).toBeNull();
    expect(run(null, { target: rack, actions: Q, charted: true }).grip.item).toEqual(MAP);
    expect(run(null, { target: rack, actions: Q }).grip.item).toBeNull();
    expect(gearPrompt(gear, EMPTY_GRIP, rack, 0, { shovels: 2, charted: true })).toEqual({ title: 'Pás · 2', interact: { label: 'Pegar', hold: false }, interactAlt: { label: 'Pegar o mapa', hold: false } });
  });

  it('E abre o mapa e Q o guarda; com a pá em terra, Q o abre sem a largar', () => {
    expect(run(MAP, { actions: E })).toMatchObject({ grip: { item: MAP }, events: [{ kind: 'read' }] });
    expect(run(MAP, { actions: Q })).toMatchObject({ grip: { item: null }, events: [] });
    expect(run(SHOVEL, { actions: Q, seeking: true })).toMatchObject({ grip: { item: SHOVEL }, events: [{ kind: 'read' }] });
    expect(run(SHOVEL, { actions: Q })).toMatchObject({ grip: { item: null }, events: [] });
  });

  it('em todo alvo: nenhum dos dois se arremessa, se guarda num baú ou cai com quem morre', () => {
    for (const hand of [SHOVEL, MAP]) {
      for (const target of TARGETS) for (const seeking of [false, true]) {
        expect([null, 'operate', 'man', 'read', 'store']).toContain(mainDeed(hand, target));
        expect(['read', 'putAway', 'lightFuse']).toContain(sideDeed(hand, target, { seeking }));
      }
      for (const kind of ['foodChest', 'ammoChest', 'planks', 'bucketHook'] as const) expect(mainDeed(hand, { kind, filled: true })).not.toBe('store');
      expect(dropAll(gear, { ...EMPTY_GRIP, item: hand }, 0.3, 0).events).toEqual([]);
      // Nadando, seguem na mão até se largarem.
      expect(run(hand, { mode: 'swim' }).grip.item).toEqual(hand);
      expect(run(hand, { mode: 'swim', actions: Q }).grip.item).toBeNull();
    }
  });
});
