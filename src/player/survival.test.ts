import { describe, expect, it } from 'vitest';
import { landSpace } from '../world/land-space';
import { BodySim, type BodyInput, type Surroundings } from './body';
import { CURRENT_HOLD, CURRENT_WAIT } from './current';
import { RESPAWN_TIME } from './death';
import { createBody } from './frames';
import { Survival, type Fate, type Moment } from './survival';
import { breathAt, burn, FULL_BREATH, FULL_HEALTH, healthAt, hurt } from './vitals';

const NOW = 31_400_000;
const STILL: BodyInput = { moveX: 0, moveY: 0 };
const moment: Moment = { body: createBody('world', 1500, 0, 1500, 0), input: STILL, away: true, fought: false, land: landSpace() };

/** Instantes em que algo aconteceu, contados de `NOW`, a `fps` quadros por segundo. */
function play(survival: Survival, seconds: number, fps = 60, change: (s: number) => Partial<Moment> = () => ({})): [Fate, number][] {
  const fates: [Fate, number][] = [];
  for (let i = 1; i <= seconds * fps; i++) {
    const fate = survival.update({ ...moment, ...change(i / fps) }, NOW + i / fps);
    if (fate) fates.push([fate, i / fps]);
  }
  return fates;
}

describe('a vida de um quadro ao outro', () => {
  it('avisa a morte uma vez e acorda 6 s depois com tudo cheio, em qualquer taxa de quadros', () => {
    for (const fps of [20, 60, 144]) {
      const survival = new Survival();
      survival.vitals = hurt(survival.vitals, 200, 'fall', NOW);
      const [died, woke, ...rest] = play(survival, 8, fps);
      expect(died).toEqual(['died', 1 / fps]);
      expect(woke[0]).toBe('woke');
      expect(woke[1]).toBeCloseTo(RESPAWN_TIME, 1);
      expect(rest).toEqual([]);
      expect([healthAt(survival.vitals, NOW + 8), breathAt(survival.vitals, NOW + 8)]).toEqual([FULL_HEALTH, FULL_BREATH]);
    }
  });

  it('guarda quem deu o tiro que o matou, só enquanto está morto e só se foi o tiro', () => {
    const ball = (by: number, t = NOW) => ({ kind: 'ball', distance: 0, t, shot: `${by}-${t}`, by }) as const;
    const shot = new Survival();
    shot.struck(ball(4));
    expect([shot.dead, shot.killedBy]).toEqual([false, null]);
    shot.struck(ball(5));
    shot.struck(ball(6));
    expect([shot.dead, shot.killedBy]).toEqual([true, 5]);
    play(shot, 8);
    expect([shot.dead, shot.killedBy]).toEqual([false, null]);
    // A lava o matou antes de a bala chegar.
    const burnt = new Survival();
    burnt.vitals = burn(burnt.vitals, true, NOW - 10);
    burnt.struck(ball(4));
    expect([burnt.vitals.death?.cause, burnt.killedBy]).toEqual(['lava', null]);
  });

  it('com o navio afundado, quem morreu e quem a corrente leva esperam ele voltar', () => {
    const adrift = (s: number) => ({ adrift: s < 20 });
    const dead = new Survival();
    dead.vitals = hurt(dead.vitals, 200, 'drown', NOW);
    expect(play(dead, 25, 60, adrift)).toEqual([['died', 1 / 60], ['woke', expect.closeTo(20, 1)]]);
    const swept = new Survival();
    swept.ask(NOW);
    expect(play(swept, 25, 60, adrift)).toEqual([['returned', expect.closeTo(20, 1)]]);
  });

  it('a corrente traz de volta em 10 s com a mesma vida, e mover-se, lutar ou chegar antes a cancela', () => {
    const asked = () => {
      const survival = new Survival();
      survival.vitals = hurt(survival.vitals, 30, 'fall', NOW - 1);
      survival.ask(NOW);
      return survival;
    };
    const back = asked();
    expect(play(back, 12)).toEqual([['returned', expect.closeTo(CURRENT_WAIT, 1)]]);
    expect(healthAt(back.vitals, NOW + 12)).toBe(70);
    for (const change of [{ input: { moveX: 0, moveY: 1 } }, { fought: true }, { away: false }]) {
      const survival = asked();
      expect(play(survival, 12, 60, (s) => (s > 5 ? change : {}))).toEqual([]);
      expect(survival.trip).toBeNull();
    }
  });

  it('segurar 2 s pede a volta; soltar, não; morto, não se pede nada', () => {
    const survival = new Survival();
    const E = (pressed: boolean) => ({ held: true, pressed });
    for (let i = 0; i < CURRENT_HOLD * 20; i++) survival.hold(true, E(i === 0), NOW + i / 20);
    survival.hold(true, { held: false, pressed: false }, NOW + CURRENT_HOLD);
    expect(survival).toMatchObject({ pull: null, trip: null });
    survival.hold(true, E(true), NOW + 3);
    survival.hold(true, E(false), NOW + 3 + CURRENT_HOLD);
    expect(survival.trip).toEqual({ since: NOW + 3 + CURRENT_HOLD });

    const dead = new Survival();
    dead.vitals = hurt(dead.vitals, 200, 'bomb', NOW);
    dead.ask(NOW + 1);
    expect(dead.trip).toBeNull();
    expect(dead.hungry(NOW + 1)).toBe(false);
  });

  it('só há fome com vida a recuperar', () => {
    const survival = new Survival();
    expect(survival.hungry(NOW)).toBe(false);
    survival.vitals = hurt(survival.vitals, 1, 'fall', NOW);
    expect(survival.hungry(NOW)).toBe(true);
  });

  it('uma hora de aba escondida debaixo d’água não gasta fôlego nem vida', () => {
    const survival = new Survival();
    const around: Surroundings = { land: landSpace(), waterAt: () => 0 };
    const sim = new BodySim({ ...createBody('world', 1500, -6, 1500, 0), mode: 'dive', grounded: false }, NOW);
    let t = NOW;
    const frame = (dt: number) => {
      t += dt;
      sim.update(t, { ...STILL, dive: true }, around, (step, at) => survival.step(step, around, at));
      expect(survival.update({ ...moment, body: sim.body }, t)).toBeNull();
    };
    for (let i = 0; i < 600; i++) frame(1 / 60);
    const breath = breathAt(survival.vitals, t);
    expect(breath).toBeCloseTo(FULL_BREATH - 10, 1);
    frame(3600);
    expect(breathAt(survival.vitals, t)).toBeCloseTo(breath, 0);
    expect(healthAt(survival.vitals, t)).toBe(FULL_HEALTH);
    // E segue contando dali.
    for (let i = 0; i < 300; i++) frame(1 / 60);
    expect(breathAt(survival.vitals, t)).toBeCloseTo(breath - 5, 0);
  });
});
