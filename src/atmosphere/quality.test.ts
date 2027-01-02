import { describe, expect, it } from 'vitest';
import { QUALITY, startAuto, stepAuto, type AutoQuality } from './quality';

const run = (state: AutoQuality, dt: number, seconds: number) => {
  for (let t = 0; t < seconds; t += dt) state = stepAuto(state, dt);
  return state;
};

describe('qualidade automática', () => {
  it('desce um nível depois de 5 s abaixo de 30 FPS, até o Baixo', () => {
    expect(run(startAuto('high'), 1 / 20, 4.8).level).toBe('high');
    expect(run(startAuto('high'), 1 / 20, 5.2).level).toBe('medium');
    expect(run(startAuto('high'), 1 / 20, 30).level).toBe('low');
  });

  it('fluida, fica onde está e não sobe sozinha', () => {
    expect(run(startAuto('high'), 1 / 60, 30).level).toBe('high');
    expect(run(startAuto('low'), 1 / 144, 30).level).toBe('low');
  });

  it('ignora o tempo com a aba em segundo plano', () => {
    let state = run(startAuto('high'), 1 / 60, 4);
    state = stepAuto(state, 600);
    expect(run(state, 1 / 60, 10).level).toBe('high');
  });

  it('o Ultra é o Alto com o pedaço dele, e nenhum outro o baixa', () => {
    const { ultra, high } = QUALITY;
    expect({ ...ultra, label: high.label, ultra: false, shadowMap: high.shadowMap, wet: high.wet, rainDrops: high.rainDrops, particles: high.particles, voices: high.voices }).toEqual(high);
    for (const more of ['shadowMap', 'rainDrops', 'particles', 'voices'] as const) expect(ultra[more]).toBeGreaterThan(high[more]);
    expect(Object.values(QUALITY).filter((level) => level.ultra)).toEqual([ultra]);
  });

  it('cada nível custa pelo menos o do anterior', () => {
    const { low, medium, high } = QUALITY;
    expect([low.shadowMap, medium.shadowMap, high.shadowMap]).toEqual([0, 1024, 2048]);
    expect([low.shafts, medium.shafts, high.shafts]).toEqual([false, true, true]);
    expect([low.sunRays, medium.sunRays, high.sunRays]).toEqual([false, false, true]);
    expect([low.rainDrops, medium.rainDrops, high.rainDrops]).toEqual([256, 256, 512]);
  });
});
