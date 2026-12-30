import { describe, expect, it } from 'vitest';
import { readout } from './readout';
import { breathe, burn, createVitals, heal, hurt } from './vitals';

const NOW = 31_400_000;

describe('o que a tela mostra da vida', () => {
  it('cheia e quieta, nada; ferida, a barra até sarar e 3 s depois', () => {
    const well = createVitals();
    expect(readout(well, null, -Infinity, NOW)).toEqual({ health: null, breath: null, hurt: 0, lost: null, lava: 0, death: null });
    const hit = hurt(well, 25, 'splinters', NOW);
    expect(readout(hit, null, NOW, NOW)).toMatchObject({ health: 75, hurt: 1, lost: 25 });
    expect(readout(hit, null, NOW, NOW + 0.31)).toMatchObject({ health: 75, hurt: 0, lost: 25 });
    expect(readout(hit, null, NOW, NOW + 60)).toMatchObject({ health: 75, lost: null });
    const healed = heal(hit, 50, NOW + 60);
    expect(readout(healed, null, NOW + 60, NOW + 62).health).toBe(100);
    expect(readout(healed, null, NOW + 60, NOW + 64).health).toBeNull();
  });

  it('fôlego só debaixo d’água ou voltando, e baixo a menos de um quarto', () => {
    const under = breathe(createVitals(), true, NOW);
    expect(readout(under, null, 0, NOW + 15).breath).toEqual({ share: expect.closeTo(0.5, 5), low: false });
    expect(readout(under, null, 0, NOW + 25).breath!.low).toBe(true);
    const out = breathe(under, false, NOW + 15);
    expect(readout(out, null, 0, NOW + 16).breath).not.toBeNull();
    expect(readout(out, null, 0, NOW + 20).breath).toBeNull();
  });

  it('a lava avisa mais perto, e a borda vermelha fica enquanto ela queima', () => {
    const well = createVitals();
    const [far, near] = [3, 1].map((away) => readout(well, away, 0, NOW).lava);
    expect(far).toBeGreaterThan(0);
    expect(near).toBeGreaterThan(far);
    expect(readout(burn(well, true, NOW), 0, 0, NOW + 1).hurt).toBeGreaterThan(0.5);
    expect(readout(hurt(well, 200, 'lava', NOW), 0, 0, NOW + 2)).toMatchObject({ health: 0, lava: 0, death: { dark: 1, notice: 'A lava levou você' } });
  });
});
