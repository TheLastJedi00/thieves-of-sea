import { describe, expect, it } from 'vitest';
import { NO_ACTIONS, NO_MOVE, type ActionStates } from '../input/actions';
import { askGear, createGear, EMPTY_GRIP, type CrewInput, type Grip } from './crew';
import { freshItem } from './items';
import { fulfil, receive } from './orders';

const E: ActionStates = { ...NO_ACTIONS, interact: { held: true, pressed: true } };
const input = (target: CrewInput['target'], more: Partial<CrewInput> = {}): CrewInput => ({ target, actions: E, move: NO_MOVE, pick: null, scroll: 0, ...more });
const gear = createGear({ meat: 1, ball: 1, bomb: 0, plank: 1 }, 2);
const BALL = freshItem('ball');
const GUN = { kind: 'cannon', index: 1 } as const;

describe('o que as mãos pedem ao navio', () => {
  it('pegar pede ao baú, e a mão só enche com a resposta', () => {
    const open: Grip = { ...EMPTY_GRIP, menu: { chest: 'ammo', index: 0 } };
    const asked = askGear(gear, open, input({ kind: 'ammoChest', index: 0 }), 0);
    expect(asked.order).toEqual({ kind: 'take', item: 'ball' });
    expect(asked.grip).toMatchObject({ item: null, menu: null, filling: { item: 'ball' } });
    expect(receive(asked.grip, asked.order!, { done: true, item: BALL }, 0).grip.item).toEqual(BALL);
    expect(receive(asked.grip, asked.order!, { done: false, reason: 'gone' }, 0).grip.item).toBeNull();
  });

  it('do que acabou nada se pede', () => {
    const open: Grip = { ...EMPTY_GRIP, menu: { chest: 'ammo', index: 1 } };
    expect(askGear(gear, open, input({ kind: 'ammoChest', index: 0 }), 0)).toMatchObject({ order: null, grip: open });
  });

  it('carregar esvazia a mão antes: ela só volta a encher se o canhão foi ocupado', () => {
    const { grip, order } = askGear(gear, { ...EMPTY_GRIP, item: BALL }, input(GUN), 0);
    expect(grip.item).toBeNull();
    expect(order).toEqual({ kind: 'load', gun: 1, item: BALL });
    expect(receive(grip, order!, { done: false, reason: 'busy' }, 0).grip.item).toEqual(BALL);
    expect(receive(grip, order!, { done: false, reason: 'lost' }, 0).grip.item).toBeNull();
    const loaded = fulfil(gear, { kind: 'load', gun: 1, item: BALL }, 0)!.gear;
    expect(fulfil(loaded, { kind: 'load', gun: 1, item: BALL }, 5)).toBeNull();
  });

  it('assumir e mirar são da mão; largar para a mira', () => {
    const manned = askGear(gear, EMPTY_GRIP, input(GUN), 0);
    expect(manned).toMatchObject({ order: null, aim: null, grip: { gun: 1 } });
    expect(askGear(gear, manned.grip, input(null, { actions: NO_ACTIONS, move: { x: 1, y: 0 } }), 1).aim).toEqual({ gun: 1, yaw: 1, pitch: 0 });
    expect(askGear(gear, manned.grip, input(null, { move: { x: 1, y: 0 } }), 2)).toMatchObject({ grip: { gun: null }, aim: { gun: 1, yaw: 0, pitch: 0 } });
  });
});
