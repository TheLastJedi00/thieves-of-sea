import { describe, expect, it } from 'vitest';
import type { ActionStates } from '../input/actions';
import { galleon } from '../ships/configs/galleon';
import { IDLE_OPERATOR, operate, promptFor, sailName, type Hands, type Operator } from './operator';
import { anchorAt, createControls, helmAt, sailAt, type ShipControls } from './ship-controls';

const { handling, masts } = galleon;
const NOTHING: ActionStates = { interact: { held: false, pressed: false }, interactAlt: { held: false, pressed: false } };
const press = (key: 'interact' | 'interactAlt', pressed = true): ActionStates => ({ ...NOTHING, [key]: { held: true, pressed } });
const hands = (partial: Partial<Hands>): Hands => ({ target: null, actions: NOTHING, moveX: 0, people: 1, ...partial });

/** Uma sessão: cada chamada é um quadro. */
function session() {
  let operator: Operator = IDLE_OPERATOR;
  let controls: ShipControls = createControls(galleon, 3);
  return {
    at: (t: number, partial: Partial<Hands> = {}) => ({ operator, controls } = operate(operator, controls, handling, hands(partial), t)),
    get controls() {
      return controls;
    },
    get operator() {
      return operator;
    },
  };
}
const SAIL = { kind: 'sail', index: 1 } as const;
const CAPSTAN = { kind: 'capstan', index: 0 } as const;

describe('operar o navio', () => {
  it('segurar abre a vela da mira, e soltar ou desviar o olhar para onde está', () => {
    for (const stop of [{ target: SAIL }, { actions: press('interact', false) }]) {
      const s = session();
      s.at(0, { target: SAIL, actions: press('interact') });
      s.at(2, { target: SAIL, actions: press('interact', false) });
      s.at(3, stop);
      const open = sailAt(s.controls, 1, 3);
      expect(open).toBeCloseTo(3 / 9, 2);
      expect(sailAt(s.controls, 1, 60)).toBe(open);
      expect(sailAt(s.controls, 0, 60)).toBe(0);
    }
  });

  it('enquanto nada começa nem para, o estado é o mesmo objeto', () => {
    const s = session();
    s.at(0, { target: SAIL, actions: press('interact') });
    const before = s.controls;
    s.at(1, { target: SAIL, actions: press('interact', false) });
    expect(s.controls).toBe(before);
  });

  it('ajudantes que chegam no meio apressam o trabalho', () => {
    const s = session();
    s.at(0, { target: SAIL, actions: press('interact') });
    s.at(1, { target: SAIL, actions: press('interact', false), people: 3 });
    expect(sailAt(s.controls, 1, 2)).toBeCloseTo((1 + 3) / 9, 2);
  });

  it('um toque solta a âncora, segurar a sobe, e largar não a deixa cair de volta', () => {
    const s = session();
    s.at(0, { target: CAPSTAN, actions: press('interactAlt') });
    s.at(0.1);
    expect(anchorAt(s.controls, 5)).toBe(1);
    s.at(5, { target: CAPSTAN, actions: press('interact') });
    s.at(21);
    expect(anchorAt(s.controls, 21)).toBeCloseTo(0.5, 2);
    expect(anchorAt(s.controls, 90)).toBeCloseTo(0.5, 2);
  });

  it('o timão se assume e se larga com um toque, e a roda fica onde estava', () => {
    const s = session();
    s.at(0, { moveX: 1 });
    expect(helmAt(s.controls, 5)).toBe(0);
    s.at(5, { target: { kind: 'helm', index: 0 }, actions: press('interact') });
    expect(s.operator.steering).toBe(true);
    s.at(5.1, { moveX: 1 });
    s.at(6.3, { moveX: 0 });
    const held = helmAt(s.controls, 6.3);
    expect(held).toBeGreaterThan(0.3);
    // Larga olhando para outro lado, ainda com o joystick inclinado.
    s.at(7, { target: SAIL, actions: press('interact'), moveX: 1 });
    expect(s.operator.steering).toBe(false);
    expect(helmAt(s.controls, 60)).toBe(held);
  });

  it('cada toque numa luminária muda só ela', () => {
    const s = session();
    s.at(0, { target: { kind: 'lamp', index: 1 }, actions: press('interact') });
    s.at(0.1, { target: { kind: 'lamp', index: 1 }, actions: press('interact', false) });
    expect(s.controls.lamps).toEqual([true, false, true]);
  });
});

describe('avisos', () => {
  const prompt = (controls: ShipControls, target: Hands['target'], t = 0) => promptFor(IDLE_OPERATOR, target, controls, masts, t);

  it('oferecem só o que se pode fazer agora', () => {
    const start = createControls(galleon, 1);
    expect(prompt(start, SAIL)).toMatchObject({ title: 'Velas do mastro grande · recolhida', interact: { label: 'Abrir', hold: true } });
    expect(prompt(start, SAIL)?.interactAlt).toBeUndefined();
    expect(prompt(start, CAPSTAN)?.interact).toBeUndefined();
    expect(prompt(start, CAPSTAN)?.interactAlt).toEqual({ label: 'Soltar', hold: false });
    expect(prompt(start, { kind: 'lamp', index: 0 })?.interact?.label).toBe('Apagar');
    expect(prompt(start, null)).toBeNull();
  });

  it('os mastros têm nome conforme a ordem a partir da proa', () => {
    expect(masts.map((_, i) => sailName(masts, i))).toEqual(['Velas do traquete', 'Velas do mastro grande', 'Velas do mastro de mezena']);
    expect(sailName([{ s: 0.6 }], 0)).toBe('Vela');
  });
});
