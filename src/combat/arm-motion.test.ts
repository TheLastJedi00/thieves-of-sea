import { describe, expect, it } from 'vitest';
import { SWITCH_TIME } from '../items/inventory';
import { ARM_KINDS } from '../items/items';
import { armPose, AT_REST, kickAt, reloadAt, sweepAt, SWING_TIME, type ArmPose } from './arm-motion';
import { GUNS, SWORD } from './arms';

const T = 30_000_000;
const IDLE = { used: null, reload: null };
const gap = (a: ArmPose, b: ArmPose): number => Math.max(...(Object.keys(a) as (keyof ArmPose)[]).map((key) => Math.abs(a[key] - b[key])));

describe('a arma na própria mão', () => {
  it.each(ARM_KINDS)('%s: sobe ao ser escolhida e para no repouso', (kind) => {
    expect(armPose(kind, IDLE, T, T).up).toBeLessThan(-0.25);
    expect(gap(armPose(kind, IDLE, T, T + SWITCH_TIME), AT_REST)).toBeLessThan(1e-6);
  });

  it('a lâmina passa pelo meio do arco no instante em que o golpe conta', () => {
    expect(sweepAt(0)).toBeCloseTo(-1);
    expect(sweepAt(SWORD.lag)).toBeCloseTo(0);
    expect(sweepAt(SWORD.lag + 0.1)).toBeCloseTo(1);
  });

  it('nenhum movimento salta de um quadro ao outro, e todos voltam ao repouso', () => {
    const cases = [
      ['sword', { used: { kind: 'sword', t: T }, reload: null }, SWING_TIME, 0.35],
      ['revolver', { used: { kind: 'revolver', t: T }, reload: null }, 1, 0.35],
      ['rifle', { used: { kind: 'rifle', t: T }, reload: null }, 1, 0.2],
      ['revolver', { used: null, reload: { gun: 'revolver', since: T } }, GUNS.revolver.reload, 0.12],
      ['rifle', { used: null, reload: { gun: 'rifle', since: T } }, GUNS.rifle.reload, 0.12],
    ] as const;
    for (const [kind, arms, time, most] of cases) {
      let before = armPose(kind, arms, T - 9, T);
      expect(gap(before, AT_REST), kind).toBeLessThan(0.02);
      for (let age = 0; age <= time + 1e-6; age += 1 / 120) {
        const pose = armPose(kind, arms, T - 9, T + age);
        expect(gap(pose, before), `${kind} ${age}`).toBeLessThan(most);
        before = pose;
      }
      expect(gap(armPose(kind, arms, T - 9, T + time + 1e-3), AT_REST), kind).toBeLessThan(0.02);
    }
  });

  it('o coice é forte e curto, e o do tiro de outra arma não conta', () => {
    expect(kickAt(0.035)).toBeCloseTo(1);
    expect(kickAt(0.5)).toBeLessThan(0.02);
    expect(armPose('rifle', { used: { kind: 'revolver', t: T }, reload: null }, T - 9, T + 0.04)).toEqual(AT_REST);
  });

  it('recarregando, a arma se abaixa e volta a tempo', () => {
    expect(reloadAt(1.5, 3).down).toBe(1);
    expect(reloadAt(3, 3).down).toBe(0);
  });
});
