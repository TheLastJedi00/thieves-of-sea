import { describe, expect, it } from 'vitest';
import { bulletDamage, FULL_ARMS, GUNS, refill, stepArms, strayed, SWORD, type ArmInput, type Arms } from './arms';

const T = 31_400_000;
const IDLE: ArmInput = { arm: null, attack: false, reload: false, running: false, auto: false };
const act = (arms: Arms, over: Partial<ArmInput>, t: number) => stepArms(arms, { ...IDLE, ...over }, T + t);
/** Leva a arma de `from` a `to`, quadro a quadro. */
function hold(arms: Arms, over: Partial<ArmInput>, from: number, to: number, fps = 60): Arms {
  for (let k = 1; k <= Math.round((to - from) * fps); k++) arms = act(arms, over, from + k / fps).arms;
  return arms;
}

describe('tabela das armas', () => {
  it('o revólver perde força de 12 a 40 m, e o rifle, nunca', () => {
    expect([0, 12, 26, 40, 40.1].map((d) => bulletDamage('revolver', d))).toEqual([30, 30, 20, 10, 0]);
    expect([0, 300, 301].map((d) => bulletDamage('rifle', d))).toEqual([70, 70, 0]);
    expect(SWORD.damage).toBe(35);
  });
});

describe('estado das armas', () => {
  it('a espada golpeia a cada 0,6 s', () => {
    const first = act(FULL_ARMS, { arm: 'sword', attack: true }, 0);
    expect(first.act).toBe('swing');
    expect(act(first.arms, { arm: 'sword', attack: true }, 0.55).act).toBeNull();
    expect(act(first.arms, { arm: 'sword', attack: true }, 0.6).act).toBe('swing');
  });

  it('o revólver dá cinco tiros, um a cada 0,5 s, e depois estala e recarrega', () => {
    let arms = FULL_ARMS;
    for (let i = 0; i < 5; i++) {
      if (i > 0) expect(act(arms, { arm: 'revolver', attack: true }, i * 0.5 - 0.1).act).toBeNull();
      const shot = act(arms, { arm: 'revolver', attack: true }, i * 0.5);
      expect(shot.act).toBe('shot');
      ({ arms } = shot);
    }
    const dry = act(arms, { arm: 'revolver', attack: true }, 2.5);
    expect(dry.act).toBe('empty');
    expect(dry.arms.reload).toEqual({ gun: 'revolver', since: T + 2.5 });
  });

  it('a recarga enche o tambor só ao fim, igual em qualquer taxa de quadros, e tira da reserva', () => {
    for (const fps of [20, 60, 144]) {
      let { arms } = act(FULL_ARMS, { arm: 'revolver', attack: true }, 0);
      ({ arms } = act(arms, { arm: 'revolver', reload: true }, 1));
      arms = hold(arms, { arm: 'revolver' }, 1, 3.9, fps);
      expect(arms.guns.revolver).toEqual({ loaded: 4, spare: 15 });
      arms = hold(arms, { arm: 'revolver' }, 3.9, 4.1, fps);
      expect(arms.guns.revolver).toEqual({ loaded: 5, spare: 14 });
      expect(arms.reload).toBeNull();
    }
  });

  it('trocar de casa, correr ou perder as mãos interrompe a recarga, que recomeça do zero', () => {
    const { arms } = act(act(FULL_ARMS, { arm: 'rifle', attack: true }, 0).arms, { arm: 'rifle', reload: true }, 0);
    for (const stop of [{ arm: 'sword' }, { arm: null }, { arm: 'rifle', running: true }] as const) {
      const cut = act(arms, stop, 3.4).arms;
      expect(cut.reload).toBeNull();
      expect(cut.guns.rifle).toEqual({ loaded: 0, spare: 10 });
      const again = act(cut, { arm: 'rifle', reload: true }, 3.5).arms;
      expect(act(again, { arm: 'rifle' }, 6.9).arms.guns.rifle.loaded).toBe(0);
      expect(act(again, { arm: 'rifle' }, 7).arms.guns.rifle).toEqual({ loaded: 1, spare: 9 });
    }
    expect(act(FULL_ARMS, { arm: 'rifle', reload: true }, 0).arms.reload).toBeNull();
  });

  it('no toque, recarrega sozinha ao esvaziar; no computador, não', () => {
    const { arms } = act(FULL_ARMS, { arm: 'rifle', attack: true }, 0);
    expect(act(arms, { arm: 'rifle' }, 1).arms.reload).toBeNull();
    expect(act(arms, { arm: 'rifle', auto: true }, 1).arms.reload).not.toBeNull();
  });

  it('sem reserva, só estala; a caixa de munição completa a reserva, e não a arma', () => {
    const dry: Arms = { ...FULL_ARMS, guns: { ...FULL_ARMS.guns, rifle: { loaded: 0, spare: 0 } } };
    expect(act(dry, { arm: 'rifle', attack: true, auto: true }, 0)).toEqual({ arms: dry, act: 'empty' });
    expect(refill(dry).guns).toEqual({ revolver: { loaded: 5, spare: 15 }, rifle: { loaded: 0, spare: 10 } });
    expect(refill(FULL_ARMS)).toBe(FULL_ARMS);
  });
});

describe('desvio do tiro', () => {
  it('nunca passa do maior, para qualquer lado, e é nenhum pela luneta', () => {
    const most = GUNS.rifle.spread;
    for (const aim of [{ x: 0, y: 0, z: -1 }, { x: 0.6, y: -0.8, z: 0 }, { x: 0, y: 1, z: 0 }]) {
      const offs: number[] = [];
      for (let u = 0; u <= 1; u += 0.1) for (let v = 0; v < 1; v += 0.1) {
        const d = strayed(aim, most, u, v);
        expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1);
        offs.push(Math.acos(Math.min(1, d.x * aim.x + d.y * aim.y + d.z * aim.z)));
      }
      expect(Math.max(...offs)).toBeLessThanOrEqual(most + 1e-6);
      expect(Math.max(...offs)).toBeGreaterThan(most * 0.95);
      expect(strayed(aim, 0, 1, 0.3)).toEqual(aim);
    }
  });
});
