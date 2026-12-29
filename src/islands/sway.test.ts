import { describe, expect, it } from 'vitest';
import { windAt } from '../climate/climate';
import { IslandTextures } from '../textures/island-textures';
import { Flora } from './flora';
import { swayAt, swayClock } from './sway';

const T = 31_000_000;
/** Deslocamento, em metros, da ponta de uma folha que vai a 0,8 m no vento mais forte. */
const flora = new Flora(new IslandTextures().uniforms);
const tip = (t: number, phase: number, wind = windAt(-3500, 1200, t)): [number, number] => {
  flora.blow(wind, { coast: 0, open: 0, storm: 1 }, t);
  const { x, y, z } = flora.uniforms.floraWind.value;
  const push = 0.8 * swayAt(z, phase, 6);
  return [x * push, y * push];
};

describe('balanço das plantas', () => {
  it('a folha nunca salta, nem com o vento girando', () => {
    // Um dia inteiro de vento, e uma volta completa em 20 s, muito mais depressa que no jogo.
    const turning = (t: number) => ({ dirX: Math.sin(((t - T) * Math.PI) / 10), dirZ: -Math.cos(((t - T) * Math.PI) / 10) });
    for (const [from, seconds, wind] of [[T, 30, turning], [T, 60, undefined], [T + 700, 60, undefined]] as const) {
      let before = tip(from, 1.3, wind?.(from));
      for (let t = from; t < from + seconds; t += 1 / 60) {
        const now = tip(t, 1.3, wind?.(t));
        expect(Math.hypot(now[0] - before[0], now[1] - before[1])).toBeLessThan(0.03);
        before = now;
      }
    }
  });

  it('mudar o rumo muda só o lado, e não o compasso', () => {
    const [north, east] = [tip(T, 2, { dirX: 0, dirZ: -1 }), tip(T, 2, { dirX: 1, dirZ: 0 })];
    expect(north[1]).toBeCloseTo(-east[0], 9);
  });

  it('a planta vai para onde o vento vai, sem passar do balanço dela', () => {
    for (let clock = 0; clock < 2 * Math.PI; clock += 0.05) {
      for (const phase of [0, 1, 3, 5]) {
        expect(swayAt(clock, phase, 6)).toBeGreaterThan(0);
        expect(swayAt(clock, phase, 6)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('duas plantas não balançam juntas, e o relógio grande não perde precisão', () => {
    expect(Math.abs(swayAt(1, 0, 6) - swayAt(1, 2, 6))).toBeGreaterThan(0.1);
    expect(swayClock(T + 9)).toBeCloseTo(swayClock(T), 6);
    expect(Math.fround(swayClock(T))).toBeCloseTo(swayClock(T), 6);
  });
});
