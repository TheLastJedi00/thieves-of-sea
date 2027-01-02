import { describe, expect, it } from 'vitest';
import { LOOPS } from './catalog';
import { gustAt, LOOP_LAYERS } from './loops';
import { makeTexture, TEXTURE_RATE } from './textures';

/** A maior semelhança da série com ela mesma, `from` a `to` passos depois. */
function echo(series: readonly number[], from: number, to: number): number {
  const mean = series.reduce((sum, v) => sum + v, 0) / series.length;
  const flat = series.map((v) => v - mean);
  const power = flat.reduce((sum, v) => sum + v * v, 0) / flat.length;
  let most = 0;
  for (let lag = from; lag <= to; lag++) {
    let sum = 0;
    for (let i = lag; i < flat.length; i++) sum += flat[i] * flat[i - lag];
    most = Math.max(most, sum / (flat.length - lag) / power);
  }
  return most;
}

describe('vela solta', () => {
  const T = 31_400_000;
  const gusts = Array.from({ length: 6000 }, (_, i) => gustAt(T + i / 20));

  it('vem em lufadas, com pausas, e não se repete', () => {
    expect(gusts.filter((v) => v === 0).length / gusts.length).toBeGreaterThan(0.2);
    expect(Math.max(...gusts)).toBeGreaterThan(0.7);
    // Além do trecho de uma lufada, nada lembra o que já passou.
    expect(echo(gusts, 34, 200)).toBeLessThan(0.3);
  });

  it('o tremular de cada lufada também não tem compasso de motor', () => {
    const cloth = makeTexture('cloth');
    const step = TEXTURE_RATE / 50;
    const force = Array.from({ length: Math.floor(cloth.length / step) }, (_, i) => Math.hypot(...cloth.subarray(i * step, (i + 1) * step)));
    expect(echo(force, 8, 150)).toBeLessThan(0.3);
  });

  it('é grave, baixa e só se ouve de perto', () => {
    expect(LOOPS['vela-solta'].range).toBe(10);
    expect(LOOPS['vela-solta'].gain).toBeLessThanOrEqual(0.35 / 4);
    for (const { filter, freq, gain } of LOOP_LAYERS['vela-solta']) {
      expect(filter).toBe('lowpass');
      for (let i = 0; i < 400; i++) {
        expect(freq(1, 0, T + i / 7)).toBeLessThanOrEqual(700);
        expect(gain(1, 0, T + i / 7)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('cada mastro tem as suas lufadas', () => {
    const other = Array.from({ length: 6000 }, (_, i) => gustAt(T + i / 20, 1 / 3));
    const alike = gusts.filter((v, i) => Math.abs(v - other[i]) < 0.05).length;
    expect(alike / gusts.length).toBeLessThan(0.5);
  });
});
