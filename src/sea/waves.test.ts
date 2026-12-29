import { describe, expect, it } from 'vitest';
import { FAN, FAN_STEP, GRAVITY, SEA_STATES, TRAINS, WAVES, seaMoment, steepness, surfaceAt, swellFor, type SeaMix, type SeaMoment } from './waves';

const pure = (id: (typeof SEA_STATES)[number]['id']): SeaMix => ({ coast: 0, open: 0, storm: 0, [id]: 1 });
const only = pure;
const deg = (degrees: number) => (degrees * Math.PI) / 180;

/** Pontos e instantes espalhados, sempre os mesmos. */
const samples = (count: number) => Array.from({ length: count }, (_, i) => ({ x: (i * 37.3) % 900, z: (i * 91.7) % 700, t: i * 0.77 }));
/** Os rumos de uma volta e meia, de meio em meio grau. */
const headings = Array.from({ length: 1080 }, (_, i) => deg(i / 2 - 180));

describe('banco de ondas', () => {
  it('segue a dispersão de águas profundas', () => {
    for (const w of WAVES) {
      expect(w.omega ** 2).toBeCloseTo(GRAVITY * w.k, 9);
      expect(Math.hypot(w.dirX, w.dirZ)).toBeCloseTo(1, 9);
    }
  });

  it('tem 12 direções fixas por onda, de 30 em 30°, com fases próprias', () => {
    expect(TRAINS).toHaveLength(96);
    TRAINS.forEach(({ dirX, dirZ, phase }, n) => {
      expect(Math.hypot(dirX, dirZ)).toBeCloseTo(1, 12);
      const next = TRAINS[n - (n % FAN) + ((n + 1) % FAN)];
      expect(dirX * next.dirX + dirZ * next.dirZ).toBeCloseTo(Math.cos(FAN_STEP), 12);
      expect(dirX * next.dirZ - dirZ * next.dirX).toBeCloseTo(Math.sin(FAN_STEP), 12);
      expect(phase).toBeGreaterThanOrEqual(0);
      expect(phase).toBeLessThan(2 * Math.PI);
    });
    expect(new Set(TRAINS.map(({ phase }) => phase.toFixed(4))).size).toBe(96);
  });

  it('nunca dobra a superfície, em nenhum estado, mistura nem vento', () => {
    const steepest = (mix: SeaMix) => Math.max(...headings.map((heading) => steepness(swellFor(heading, mix))));
    expect(steepest(only('coast'))).toBeLessThan(1);
    for (let i = 0; i <= 10; i++) {
      const mix = { coast: 0, open: i / 10, storm: 1 - i / 10 };
      expect(steepest(mix)).toBeLessThan(1);
      for (const { x, z, t } of samples(200)) expect(surfaceAt(seaMoment(mix, t), x, z).compression).toBeGreaterThan(0);
    }
  });
});

describe('leque de direções', () => {
  it('reparte cada onda entre as duas vizinhas do vento, com a energia de sempre', () => {
    let [least, energyError, closest] = [Infinity, 0, 1];
    for (const { id, amplitudes } of SEA_STATES) {
      for (const heading of headings) {
        const { trains, amplitudes: parts } = swellFor(heading, only(id));
        WAVES.forEach(({ spread }, i) => {
          const [a, b] = [parts[2 * i], parts[2 * i + 1]];
          least = Math.min(least, a, b);
          energyError = Math.max(energyError, Math.abs(Math.hypot(a, b) - amplitudes[i]));
          const [x, z] = [Math.sin(heading + spread), -Math.cos(heading + spread)];
          for (const { dirX, dirZ } of [trains[2 * i], trains[2 * i + 1]].map((n) => TRAINS[n])) closest = Math.min(closest, dirX * x + dirZ * z);
        });
        expect([...trains].map((n) => Math.floor(n / FAN))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]);
      }
    }
    expect(least).toBeGreaterThanOrEqual(0);
    expect(energyError).toBeLessThan(1e-9);
    // A direção pedida fica entre as duas, a no máximo um passo de cada uma.
    expect(closest).toBeGreaterThan(Math.cos(FAN_STEP) - 1e-9);
  });

  it('as ondas longas vão com o vento, com até 5° de diferença', () => {
    for (const heading of headings) {
      const { trains, amplitudes } = swellFor(heading, only('storm'));
      const mean = (from: number) => {
        let [x, z] = [0, 0];
        for (let i = 2 * from; i < trains.length; i++) {
          x += amplitudes[i] ** 2 * TRAINS[trains[i]].dirX;
          z += amplitudes[i] ** 2 * TRAINS[trains[i]].dirZ;
        }
        // Ângulo entre a direção média e a do vento.
        return Math.abs(Math.atan2(x * Math.cos(heading) + z * Math.sin(heading), x * Math.sin(heading) - z * Math.cos(heading)));
      };
      expect(mean(7)).toBeLessThan(deg(3.3)); // a de 110 m
      expect(mean(5)).toBeLessThan(deg(5)); // as três mais longas
    }
  });

  it('nenhum trem salta quando o vento gira, e os pares não trocam todos juntos', () => {
    const each = (heading: number) => {
      const all = new Float64Array(TRAINS.length);
      const { trains, amplitudes } = swellFor(heading, only('storm'));
      trains.forEach((n, i) => (all[n] = amplitudes[i]));
      return { all, pairs: trains };
    };
    let last = each(-1);
    let [jump, swaps] = [0, 0];
    for (let heading = -1; heading < 7; heading += 0.001) {
      const now = each(heading);
      now.all.forEach((amplitude, n) => (jump = Math.max(jump, Math.abs(amplitude - last.all[n]))));
      swaps = Math.max(swaps, now.pairs.filter((n, i) => i % 2 === 0 && n !== last.pairs[i]).length);
      last = now;
    }
    expect(jump).toBeLessThan(0.008);
    expect(swaps).toBe(1);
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
    within(significant('open'), 3.3, 4.5);
    within(significant('storm'), 7, 9);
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
