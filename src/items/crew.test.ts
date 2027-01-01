import { describe, expect, it } from 'vitest';
import { FUSE_TIME, BOMB_FUSE } from '../combat/cannon';
import { NO_ACTIONS, NO_MOVE, type ActionStates } from '../input/actions';
import { createGear, EMPTY_GRIP, gearPrompt, handleGear, menuOf, workTarget, type CrewInput } from './crew';
import { PAN_TIME } from './galley';

const press = (key: 'interact' | 'interactAlt'): ActionStates => ({ ...NO_ACTIONS, [key]: { held: true, pressed: true } });
const E = press('interact');
const Q = press('interactAlt');

/** Tripulante com o navio, para escrever as cenas em sequência. */
function crew() {
  let gear = createGear({ meat: 1, ball: 2, bomb: 1, plank: 1 }, 2);
  let grip = EMPTY_GRIP;
  return {
    get gear() { return gear; },
    get grip() { return grip; },
    act(t: number, target: CrewInput['target'], input: Partial<CrewInput> = {}) {
      const result = handleGear(gear, grip, { target, actions: NO_ACTIONS, move: NO_MOVE, pick: null, scroll: 0, ...input }, 0.3, t);
      ({ gear, grip } = result);
      return result.events;
    },
  };
}
const FOOD = { kind: 'foodChest', index: 0 } as const;
const AMMO = { kind: 'ammoChest', index: 1 } as const;
const STOVE = { kind: 'stove', index: 0 } as const;
const GUN = { kind: 'cannon', index: 1 } as const;

describe('mãos do tripulante', () => {
  it('abre o baú, escolhe pelo número, assa e é avaliado', () => {
    const c = crew();
    c.act(0, FOOD, { actions: E });
    expect(c.grip.menu).toEqual({ chest: 'food', index: 0 });
    c.act(1, FOOD, { pick: 2 });
    expect(c.grip).toMatchObject({ item: { kind: 'fish' }, menu: null });
    c.act(2, STOVE, { actions: E });
    expect(c.grip.item).toBeNull();
    const [served] = c.act(2 + PAN_TIME + 7, STOVE, { actions: E });
    expect(served).toMatchObject({ kind: 'served', meat: { kind: 'fish' } });
    c.act(20, FOOD, { actions: E });
    expect(menuOf(c.gear.stock, 'food').map((e) => e.label)).toContain('Peixe ao ponto');
  });

  it('a roda anda pela lista, dando a volta, e E pega; item esgotado não sai', () => {
    const c = crew();
    c.act(0, AMMO, { actions: E });
    c.act(1, AMMO, { scroll: -1 });
    expect(c.grip.menu?.index).toBe(1);
    c.act(2, AMMO, { actions: E });
    expect(c.grip.item?.kind).toBe('bomb');
    c.act(3, null, { actions: Q });
    c.act(4, null, { actions: Q });
    c.act(5, AMMO, { actions: E });
    c.act(6, AMMO, { pick: 1 });
    expect(c.grip.item).toBeNull();
    expect(c.grip.menu).not.toBeNull();
  });

  it('o baú se fecha ao perder a mira ou com Q', () => {
    const c = crew();
    c.act(0, FOOD, { actions: E });
    c.act(1, null);
    expect(c.grip.menu).toBeNull();
    c.act(2, FOOD, { actions: E });
    c.act(3, FOOD, { actions: Q });
    expect(c.grip.menu).toBeNull();
  });

  it('carrega, assume, aponta, acende e atira, mesmo largando o canhão', () => {
    const c = crew();
    c.act(0, AMMO, { actions: E });
    c.act(1, AMMO, { pick: 0 });
    c.act(2, GUN, { actions: E });
    expect(c.gear.cannons[1].load?.ammo.kind).toBe('ball');
    c.act(3.5, GUN, { actions: E });
    expect(c.grip.gun).toBe(1);
    c.act(4, null, { move: { x: 1, y: 0 } });
    c.act(5, null);
    expect(c.gear.cannons[1].yaw.value).toBeGreaterThan(0.2);
    c.act(6, null, { actions: Q });
    c.act(6.1, null, { actions: E });
    expect(c.grip.gun).toBeNull();
    expect(c.act(6 + FUSE_TIME + 0.01, null)).toMatchObject([{ kind: 'cannon', gun: 1, outcome: { kind: 'shot', t: 6 + FUSE_TIME } }]);
    expect(c.gear.cannons[1].load).toBeNull();
  });

  it('a bomba acende na mão, pode ser arremessada, ou explode ali', () => {
    const c = crew();
    c.act(0, AMMO, { actions: E });
    c.act(1, AMMO, { pick: 1 });
    c.act(2, null, { actions: Q });
    expect(c.grip.item).toEqual({ kind: 'bomb', litAt: 2 });
    expect(c.act(2 + BOMB_FUSE, null)).toEqual([{ kind: 'handBurst', t: 2 + BOMB_FUSE }]);
    expect(c.grip.item).toBeNull();
  });

  it('de mãos ocupadas, os postos do navio não respondem, menos as luminárias', () => {
    const grip = { ...EMPTY_GRIP, item: { kind: 'ball', litAt: null } as const };
    const gear = createGear({ meat: 1, ball: 1, bomb: 1, plank: 1 }, 1);
    expect(workTarget(grip, { kind: 'sail', index: 0 })).toBeNull();
    expect(workTarget(grip, { kind: 'lamp', index: 0 })).toEqual({ kind: 'lamp', index: 0 });
    expect(workTarget(EMPTY_GRIP, { kind: 'helm', index: 0 })).not.toBeNull();
    expect(gearPrompt(gear, grip, { kind: 'sail', index: 0 }, 0)?.title).toContain('Mãos ocupadas');
    expect(gearPrompt(gear, grip, { kind: 'lamp', index: 0 }, 0)).toBeNull();
    expect(gearPrompt(gear, EMPTY_GRIP, { kind: 'sail', index: 0 }, 0)).toBeNull();
    expect(gearPrompt(gear, EMPTY_GRIP, null, 0)).toBeNull();
  });
});
