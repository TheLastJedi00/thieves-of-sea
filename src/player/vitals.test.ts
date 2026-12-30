import { describe, expect, it } from 'vitest';
import { breathAt, breathe, burn, createVitals, FULL_BREATH, FULL_HEALTH, healthAt, heal, hurt, hurtByShot, settleVitals, type Vitals } from './vitals';

/** O relógio do mar já passou de 30 milhões de segundos. */
const T = 31_400_000;

describe('fôlego', () => {
  it('dura 30 s e volta inteiro em 4 s com a cabeça de fora', () => {
    const under = breathe(createVitals(), true, T);
    expect(breathAt(under, T + 15)).toBeCloseTo(15);
    expect(breathAt(under, T + 40)).toBe(0);
    const empty = breathe(settleVitals(under, T + 30), false, T + 30);
    expect(breathAt(empty, T + 32)).toBeCloseTo(FULL_BREATH / 2);
    expect(breathAt(empty, T + 34)).toBe(FULL_BREATH);
  });

  it('mergulhar de novo antes de recuperar parte de onde estava', () => {
    let v = breathe(createVitals(), true, T);
    v = breathe(v, false, T + 30);
    v = breathe(v, true, T + 32);
    expect(breathAt(v, T + 37)).toBeCloseTo(10);
  });
});

describe('afogamento', () => {
  const under = breathe(createVitals(), true, T);

  it('sem fôlego, tira 10 por segundo: morre-se aos 40 s, em qualquer taxa de quadros', () => {
    expect(healthAt(settleVitals(under, T + 29), T + 29)).toBe(FULL_HEALTH);
    expect(healthAt(settleVitals(under, T + 34), T + 34)).toBeCloseTo(60);
    for (const fps of [7, 20, 60, 144]) {
      let v = under;
      for (let i = 1; i <= 45 * fps; i++) v = breathe(settleVitals(v, T + i / fps), true, T + i / fps);
      expect(v.death?.cause, `${fps}`).toBe('drown');
      expect(v.death!.t - T).toBeCloseTo(40, 4);
      expect(healthAt(v, T + 60)).toBe(0);
    }
    expect(settleVitals(under, T + 1000).death!.t).toBeCloseTo(T + 40, 4);
  });

  it('a cabeça de fora para o dano, sem devolver a vida', () => {
    const v = breathe(under, false, T + 33);
    expect(healthAt(v, T + 33)).toBeCloseTo(70);
    expect(healthAt(settleVitals(v, T + 500), T + 500)).toBeCloseTo(70);
  });
});

describe('vida', () => {
  it('perde e recupera pontos, entre 0 e 100, e só guarda evento', () => {
    let v = hurt(createVitals(), 30, 'fall', T);
    expect(healthAt(v, T + 100)).toBe(70);
    expect(v.wound).toEqual({ amount: 30, cause: 'fall', t: T });
    v = heal(v, 20, T + 1);
    expect(healthAt(v, T + 1)).toBe(90);
    expect(healthAt(heal(v, 50, T + 2), T + 2)).toBe(100);
    expect(hurt(v, 0, 'fall', T + 3)).toBe(v);
    expect(settleVitals(v, T + 9)).toBe(v);
    expect(breathe(v, false, T + 9)).toBe(v);
    expect(burn(v, false, T + 9)).toBe(v);
  });

  it('morre uma vez só, com a causa e o instante, e nada mais a muda', () => {
    const dead = hurt(hurt(createVitals(), 70, 'ball', T), 80, 'bomb', T + 1);
    expect(dead.death).toEqual({ t: T + 1, cause: 'bomb' });
    expect(healthAt(dead, T + 2)).toBe(0);
    for (const same of [hurt(dead, 5, 'fall', T + 2), heal(dead, 50, T + 2), breathe(dead, true, T + 2), burn(dead, true, T + 2), settleVitals(dead, T + 99)]) expect(same).toBe(dead);
  });

  it('o dano que chega depois de o fôlego matar não troca a causa', () => {
    expect(hurt(breathe(createVitals(), true, T), 80, 'bomb', T + 50).death).toEqual({ t: expect.closeTo(T + 40, 4), cause: 'drown' });
  });

  it('o mesmo tiro fere uma vez, mesmo contado duas', () => {
    const once = hurt(createVitals(), 25, 'splinters', T, 'galleon-3');
    expect(hurt(once, 25, 'splinters', T + 0.1, 'galleon-3')).toBe(once);
    expect(healthAt(hurt(once, 25, 'splinters', T + 0.1, 'galleon-4'), T + 1)).toBe(50);
  });
});

describe('tiros', () => {
  it('hurtByShot usa a tabela, e um tiro de antes do último evento não cobra duas vezes o que fere por segundo', () => {
    const v = burn(createVitals(), true, T);
    const hit = hurtByShot(v, { kind: 'splinters', distance: 1, sheltered: false, t: T - 0.05, shot: 'a' });
    expect(healthAt(hit, T + 1)).toBeCloseTo(100 - 20 - 25 - 25);
  });
});

describe('estado', () => {
  it('vai e volta em JSON no meio de tudo', () => {
    const scenes: Vitals[] = [createVitals(), breathe(createVitals(), true, T), settleVitals(breathe(createVitals(), true, T), T + 33), burn(createVitals(), true, T), hurt(createVitals(), 200, 'fall', T)];
    for (const v of scenes) {
      const copy = JSON.parse(JSON.stringify(v)) as Vitals;
      expect(copy).toEqual(v);
      expect(settleVitals(copy, T + 38)).toEqual(settleVitals(v, T + 38));
    }
  });
});
