import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { trimOf } from '../sea/sail-trim';
import { billowOf, flutterAt, LIMP_FILL, MAX_FILL, ripple, rippleClock, SAIL_SHAPE_GLSL, sailPoint, yardTurn } from './sail-shape';

const deg = (d: number): number => (d * Math.PI) / 180;

describe('forma da vela', () => {
  it('os punhos e as bordas presas não tremulam, nem o pano diante do mastro', () => {
    for (const edges of ['square', 'boomed', 'loose'] as const) {
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) expect(flutterAt(edges, u, v)).toBeCloseTo(0);
    }
    for (let k = 0; k <= 4; k++) {
      expect(flutterAt('square', 0.5, k / 4)).toBeCloseTo(0);
      expect(flutterAt('square', k / 4, 1)).toBeCloseTo(0);
      expect(flutterAt('boomed', 0, k / 4)).toBeCloseTo(0);
      expect(flutterAt('boomed', k / 4, 0)).toBeCloseTo(0);
    }
  });

  it('a tremulação cabe em -1…1, e a fase do relógio emenda sem salto', () => {
    for (let p = 0; p < 13; p += 0.1) {
      for (let t = 0; t < 3; t += 0.1) expect(Math.abs(ripple(p, rippleClock(t)))).toBeLessThanOrEqual(1);
      expect(ripple(p, 2 * Math.PI)).toBeCloseTo(ripple(p, 0));
    }
  });

  it('o shader faz a mesma conta', () => {
    const wave = SAIL_SHAPE_GLSL.match(/float wave = (.+);/)![1];
    const inShader = new Function('phase', 'time', `return ${wave.replaceAll('sin', 'Math.sin').replaceAll('wind.z', 'time')}`) as typeof ripple;
    for (let p = 0; p < 12; p += 0.7) expect(inShader(p, 1.3)).toBeCloseTo(ripple(p, 1.3), 9);
    const vertex = { bulge: new Vector3(0, 0, -2), flat: new Vector3(0, 0, 1), flutter: 0.1, phase: 0 };
    expect(sailPoint(new Vector3(1, 2, -2), vertex, 0.5, 1).toArray()).toEqual([1, 2, -0.9]);
  });

  it('o bojo segue o rendimento e nunca joga a redonda para trás do mastro', () => {
    const square = (wind: number) => billowOf(true, trimOf('square', deg(45), 0, wind), 0, wind, 0);
    expect(square(0).fill).toBeGreaterThan(1.15);
    expect(square(0).fill).toBeLessThanOrEqual(MAX_FILL);
    expect(square(Math.PI).fill).toBeCloseTo(LIMP_FILL);
    expect(square(Math.PI).flutter).toBeGreaterThan(5 * square(0).flutter);
  });

  it('a carangueja muda de bordo passando pela vela plana', () => {
    for (const angle of [-60, -20, 0, 35, 60].map(deg)) {
      let last = NaN;
      for (let w = -180; w <= 180; w++) {
        const { fill } = billowOf(false, trimOf('gaff', deg(60), angle, deg(w)), angle, deg(w), 0);
        expect(Math.abs(fill)).toBeLessThanOrEqual(MAX_FILL + 1e-9);
        if (w > -180) expect(Math.abs(fill - last)).toBeLessThan(0.13);
        last = fill;
      }
    }
    // Retranca a estibordo, com vento de popa: o pano enche para estibordo e para vante.
    expect(billowOf(false, trimOf('gaff', deg(60), deg(50), deg(20)), deg(50), deg(20), 0).fill).toBeGreaterThan(0.9);
  });

  it('ângulo positivo leva a retranca para estibordo e vira a redonda para lá', () => {
    const boom = new Vector3(0, 3, 8).applyMatrix4(yardTurn({ sails: [{ type: 'gaff', bottom: 0, top: 1, length: 1, peakRise: 0 }] }, 1, deg(30)));
    expect(boom.x).toBeGreaterThan(0);
    const face = new Vector3(0, 3, -1).applyMatrix4(yardTurn({ sails: [{ type: 'square', bottom: 0, top: 1, width: 1 }] }, 0, deg(30)));
    expect(face.x).toBeGreaterThan(0);
  });
});
