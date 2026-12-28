import { describe, expect, it } from 'vitest';
import { GRAVITY, SEA_STATES, WAVES, seaMoment, steepness, surfaceAt, type SeaMix, type SeaMoment } from './waves';

const pure = (id: (typeof SEA_STATES)[number]['id']): SeaMix => ({ coast: 0, open: 0, storm: 0, [id]: 1 });

/** Pontos e instantes espalhados, sempre os mesmos. */
const samples = (count: number) => Array.from({ length: count }, (_, i) => ({ x: (i * 37.3) % 900, z: (i * 91.7) % 700, t: i * 0.77 }));

describe('banco de ondas', () => {
  it('segue a dispersão de águas profundas', () => {
    for (const w of WAVES) {
      expect(w.omega ** 2).toBeCloseTo(GRAVITY * w.k, 9);
      expect(Math.hypot(w.dirX, w.dirZ)).toBeCloseTo(1, 9);
    }
  });

  it('nunca dobra a superfície, em nenhum estado nem mistura deles', () => {
    for (const state of SEA_STATES) expect(steepness(state.amplitudes), state.id).toBeLessThan(1);
    for (let i = 0; i <= 10; i++) {
      const mix = { coast: 0, open: i / 10, storm: 1 - i / 10 };
      expect(steepness(seaMoment(mix, 0).amplitudes)).toBeLessThan(1);
      for (const { x, z, t } of samples(200)) expect(surfaceAt(seaMoment(mix, t), x, z).compression).toBeGreaterThan(0);
    }
  });
});

describe('surfaceAt', () => {
  /** Superfície pela definição, a partir do ponto de repouso, com a fase sem redução. */
  const displaced = (mix: SeaMix, x0: number, z0: number, t: number) => {
    const { amplitudes } = seaMoment(mix, t);
    let [x, y, z] = [x0, 0, z0];
    WAVES.forEach((w, i) => {
      const f = w.k * (x0 * w.dirX + z0 * w.dirZ) - w.omega * t + w.phase;
      x -= amplitudes[i] * w.dirX * Math.sin(f);
      z -= amplitudes[i] * w.dirZ * Math.sin(f);
      y += amplitudes[i] * Math.cos(f);
    });
    return { x, y, z };
  };

  it('acha a altura da onda de Gerstner no ponto do mundo, com erro ≤ 1 cm', () => {
    for (const { id } of SEA_STATES) {
      for (const { x, z, t } of samples(500)) {
        const p = displaced(pure(id), x, z, t);
        expect(Math.abs(surfaceAt(seaMoment(pure(id), t), p.x, p.z).height - p.y), id).toBeLessThanOrEqual(0.01);
      }
    }
  });

  it('continua exata com o relógio alto e longe da origem', () => {
    const t = 40_000_000.25;
    const p = displaced(pure('storm'), 250_000, -180_000, t);
    expect(Math.abs(surfaceAt(seaMoment(pure('storm'), t), p.x, p.z).height - p.y)).toBeLessThanOrEqual(0.01);
  });

  it('tem normal unitária, coerente com a inclinação da água', () => {
    const d = 0.05;
    for (const { x, z, t } of samples(200)) {
      const sea = seaMoment(pure('storm'), t);
      const { normal } = surfaceAt(sea, x, z, 1e-6);
      const at = (dx: number, dz: number) => surfaceAt(sea, x + dx, z + dz, 1e-6).height;
      expect(Math.hypot(normal.x, normal.y, normal.z)).toBeCloseTo(1, 9);
      expect(-normal.x / normal.y).toBeCloseTo((at(d, 0) - at(-d, 0)) / (2 * d), 1);
      expect(-normal.z / normal.y).toBeCloseTo((at(0, d) - at(0, -d)) / (2 * d), 1);
    }
  });

  it('a velocidade é a da partícula de água', () => {
    const d = 1e-4;
    for (const { x, z, t } of samples(50)) {
      const [a, b, p] = [t - d, t + d, t].map((time) => displaced(pure('open'), x, z, time));
      const { velocity } = surfaceAt(seaMoment(pure('open'), t), p.x, p.z, 1e-6);
      expect(velocity.y).toBeCloseTo((b.y - a.y) / (2 * d), 2);
      expect(velocity.x).toBeCloseTo((b.x - a.x) / (2 * d), 2);
      expect(velocity.z).toBeCloseTo((b.z - a.z) / (2 * d), 2);
    }
  });

  it('é uma função pura: a ordem das consultas não importa', () => {
    const points = samples(40);
    const read = (list: typeof points) => list.map(({ x, z, t }) => surfaceAt(seaMoment(pure('open'), t), x, z).height);
    expect(read([...points].reverse()).reverse()).toEqual(read(points));
  });

  it('os três estados têm alturas significativas distintas', () => {
    const significant = (id: 'coast' | 'open' | 'storm') => {
      const heights = samples(6000).map(({ x, z, t }) => surfaceAt(seaMoment(pure(id), t), x, z).height);
      const mean = heights.reduce((a, b) => a + b, 0) / heights.length;
      return 4 * Math.sqrt(heights.reduce((a, b) => a + (b - mean) ** 2, 0) / heights.length);
    };
    const within = (value: number, min: number, max: number) => {
      expect(value).toBeGreaterThan(min);
      expect(value).toBeLessThan(max);
    };
    within(significant('coast'), 0.2, 0.6);
    within(significant('open'), 1.2, 1.8);
    within(significant('storm'), 3.3, 4.5);
  });
});

describe('seaMoment', () => {
  it('as fases ficam em [0, 2π) e são relativas à origem pedida', () => {
    const t = 12_345_678.9;
    const near: SeaMoment = seaMoment(pure('storm'), t);
    const moved = seaMoment(pure('storm'), t, { originX: 5000, originZ: -7000 });
    for (const sea of [near, moved]) {
      for (const phase of sea.phases) {
        expect(phase).toBeGreaterThanOrEqual(0);
        expect(phase).toBeLessThan(Math.PI * 2);
      }
    }
    expect(surfaceAt(moved, 12, 8).height).toBeCloseTo(surfaceAt(near, 5012, -6992).height, 5);
  });
});
