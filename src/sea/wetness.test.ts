import { describe, expect, it } from 'vitest';
import { DRY_TIME, dryingRate, splashed, startWetness, stepWetness, wetLine, type Wetness, type WetWeather } from './wetness';

const NOON: WetWeather = { storm: 0, open: 0, night: 0, height: 0.95 };
const SUNSET: WetWeather = { ...NOON, height: 0.15 };
const NIGHT: WetWeather = { ...NOON, night: 1, height: 0.6 };
const STORM: WetWeather = { storm: 1, open: 0, night: 0, height: 0.95 };

const run = (from: Wetness, weather: WetWeather, seconds: number, dt = 1 / 30): Wetness => {
  let now = from;
  for (let t = 0; t < seconds; t += dt) now = stepWetness(now, weather, dt);
  return now;
};
const SOAKED: Wetness = { rain: 1, splash: [1, 1, 1], soaking: [0, 0, 0] };

describe('umidade do navio', () => {
  it('seca mais depressa com o sol a pino, devagar no pôr do sol e muito devagar à noite', () => {
    const [noon, sunset, night] = [NOON, SUNSET, NIGHT].map(dryingRate);
    expect(noon).toBeGreaterThan(2 * sunset);
    expect(sunset).toBeGreaterThan(1.2 * night);
    expect(night).toBeCloseTo(1 / DRY_TIME.night);
    expect(dryingRate({ ...NOON, open: 1 })).toBeLessThan(noon);
    expect(run(SOAKED, NOON, 60).rain).toBeGreaterThan(0.2);
    expect(run(SOAKED, NOON, 100)).toEqual({ rain: 0, splash: [0, 0, 0], soaking: [0, 0, 0] });
  });

  it('na tempestade encharca em menos de meio minuto e nunca seca', () => {
    const wet = run(startWetness({ storm: 0 }), STORM, 30);
    expect(wet.rain).toBe(1);
    expect(run({ ...wet, splash: [1, 0, 0] }, STORM, 600)).toEqual({ ...wet, splash: [1, 0, 0] });
    expect(dryingRate({ ...STORM, storm: 0.15 })).toBe(0);
  });

  it('quem aparece já dentro da tempestade está encharcado, e fora dela, seco', () => {
    expect(startWetness({ storm: 1 }).rain).toBe(1);
    expect(startWetness({ storm: 0 })).toEqual({ rain: 0, splash: [0, 0, 0], soaking: [0, 0, 0] });
  });

  it('a batida molha só o lado dela, sem salto, e mais quanto mais forte', () => {
    const after = (strength: number) => run(splashed(startWetness({ storm: 0 }), [{ point: 1, strength }]), NOON, 1);
    const [weak, strong] = [after(0), after(1)];
    expect(weak.splash[0] + weak.splash[2]).toBe(0);
    expect(strong.splash[1]).toBeGreaterThan(weak.splash[1]);
    expect(weak.splash[1]).toBeGreaterThan(0.2);
    expect(stepWetness(splashed(startWetness({ storm: 0 }), [{ point: 1, strength: 1 }]), NOON, 1 / 60).splash[1]).toBeLessThan(0.03);
    expect(run(strong, NOON, 100).splash[1]).toBe(0);
  });

  it('fica entre 0 e 1 com batidas seguidas, em qualquer taxa de quadros', () => {
    for (const dt of [1 / 120, 1 / 20]) {
      let now = startWetness({ storm: 0 });
      for (let i = 0; i < 50; i++) now = run(splashed(now, [{ point: 0, strength: 1 }]), NOON, 0.5, dt);
      expect(now.splash[0]).toBeGreaterThan(0.9);
      for (const value of [now.rain, ...now.splash, ...now.soaking]) expect(value).toBeGreaterThanOrEqual(0), expect(value).toBeLessThanOrEqual(1);
    }
  });

  it('a faixa da linha d’água sobe com o mar', () => {
    expect(wetLine({ open: 0, storm: 0 })).toBeLessThan(wetLine({ open: 1, storm: 0 }));
    expect(wetLine({ open: 1, storm: 0 })).toBeLessThan(wetLine({ open: 0, storm: 1 }));
  });
});
