import { describe, expect, it } from 'vitest';
import { weatherAt } from '../climate/climate';
import { LIVE_SEA, steadySea, type SeaState } from './sea-state';
import { FAN, FAN_STEP, GRAVITY, SEA_STATES, TRAINS, WAVES, seaMoment, steepness, surfaceAt, swellFor, waterHeight, type SeaMix, type SeaMoment } from './waves';

const only = (id: (typeof SEA_STATES)[number]['id']): SeaMix => ({ coast: 0, open: 0, storm: 0, [id]: 1 });
const pure = steadySea;
/** Mar imposto com uma mistura qualquer. */
const mixed = (open: number, storm: number): SeaState => {
  const blend = { live: 0, coast: 0, open, storm };
  return { kind: 'forced', from: blend, to: blend, startedAt: 0, duration: 0 };
};
const deg = (degrees: number) => (degrees * Math.PI) / 180;
/** Dezenas de milhões de segundos, como o relógio em uso. */
const NOW = 31_000_000;

/** Pontos e instantes espalhados, sempre os mesmos. */
const samples = (count: number) => Array.from({ length: count }, (_, i) => ({ x: (i * 37.3) % 900, z: (i * 91.7) % 700, t: i * 0.77 }));
/** Os rumos de uma volta e meia, de meio em meio grau. */
const headings = Array.from({ length: 1080 }, (_, i) => deg(i / 2 - 180));

describe('banco de ondas', () => {
  it('segue a dispersão de águas profundas', () => {
    for (const w of WAVES) expect(w.omega ** 2).toBeCloseTo(GRAVITY * w.k, 9);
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
      expect(steepest({ coast: 0, open: i / 10, storm: 1 - i / 10 })).toBeLessThan(1);
      for (const { x, z, t } of samples(200)) expect(surfaceAt(seaMoment(mixed(i / 10, 1 - i / 10), NOW + t), x, z).compression).toBeGreaterThan(0);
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
  /** Superfície pela definição, a partir do ponto de repouso: os 96 trens, com a fase sem redução, no clima de `now`. */
  const displaced = (state: SeaState, x0: number, z0: number, t: number, now = t) => {
    const { mix, heading } = weatherAt(x0, z0, now);
    const { open, storm } = state.kind === 'live' ? mix : state.to;
    let [x, y, z] = [x0, 0, z0];
    TRAINS.forEach(({ dirX, dirZ, phase }, n) => {
      const i = Math.floor(n / FAN);
      const { k, omega, spread } = WAVES[i];
      // Quantos passos do leque separam o trem da direção que o vento pede.
      const off = Math.acos(Math.min(Math.sin(heading + spread) * dirX - Math.cos(heading + spread) * dirZ, 1)) / FAN_STEP;
      if (off >= 1) return;
      const [a, b, c] = SEA_STATES.map(({ amplitudes }) => amplitudes[i]);
      const amplitude = ((1 - open - storm) * a + open * b + storm * c) * Math.cos((off * Math.PI) / 2);
      const f = k * (x0 * dirX + z0 * dirZ) - omega * t + phase;
      x -= amplitude * dirX * Math.sin(f);
      z -= amplitude * dirZ * Math.sin(f);
      y += amplitude * Math.cos(f);
    });
    return { x, y, z };
  };

  it('acha a altura da onda de Gerstner no ponto do mundo, com erro ≤ 1 cm', () => {
    for (const { id } of SEA_STATES) {
      for (const { x, z, t } of samples(500)) {
        const p = displaced(pure(id), x, z, t);
        expect(Math.abs(waterHeight(pure(id), p.x, p.z, t) - p.y), id).toBeLessThanOrEqual(0.01);
      }
    }
  });

  it('continua exata com o relógio alto e longe da origem, no mar de cada região', () => {
    for (const [x, z] of [[4900, -4900], [-4900, -4900], [2600, -1500], [250_000, -180_000]]) {
      for (const state of [LIVE_SEA, pure('storm')]) {
        const p = displaced(state, x, z, NOW + 0.25);
        expect(Math.abs(waterHeight(state, p.x, p.z, NOW + 0.25) - p.y)).toBeLessThanOrEqual(0.01);
      }
    }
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

  it('a velocidade é a da partícula de água, sem contar o vento que gira', () => {
    const d = 1e-4;
    for (const { x, z, t } of samples(50)) {
      const [a, b, p] = [t - d, t + d, t].map((time) => displaced(pure('open'), x, z, time, t));
      const { velocity } = surfaceAt(seaMoment(pure('open'), t), p.x, p.z, 1e-6);
      expect(velocity.y).toBeCloseTo((b.y - a.y) / (2 * d), 2);
      expect(velocity.x).toBeCloseTo((b.x - a.x) / (2 * d), 2);
      expect(velocity.z).toBeCloseTo((b.z - a.z) / (2 * d), 2);
    }
  });

  it('é uma função pura: a ordem das consultas não importa', () => {
    const points = samples(40);
    const read = (list: typeof points) => list.map(({ x, z, t }) => waterHeight(LIVE_SEA, 5 * x, -5 * z, NOW + t));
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
    expect(surfaceAt(moved, 12, 8).height).toBeCloseTo(waterHeight(pure('storm'), 5012, -6992, t), 5);
  });

  it('duas origens próximas dão a mesma água, também com o mar da região', () => {
    for (const [x, z] of [[0, 0], [4900, 4900], [2600, -1500], [-4990, 20]]) {
      const [near, moved] = [[x, z], [x + 330, z - 410]].map(([originX, originZ]) => seaMoment(LIVE_SEA, NOW, { originX, originZ }));
      expect(surfaceAt(moved, -330 + 7, 410 - 3, 1e-6).height).toBeCloseTo(surfaceAt(near, 7, -3, 1e-6).height, 5);
    }
  });

  it('com atraso, só as ondas voltam no tempo', () => {
    const [late, now] = [seaMoment(LIVE_SEA, NOW, { lag: 0.4 }), seaMoment(LIVE_SEA, NOW - 0.4)];
    late.phases.forEach((phase, n) => expect(phase).toBeCloseTo(now.phases[n], 6));
    expect(late.nodes).toEqual(seaMoment(LIVE_SEA, NOW).nodes);
  });
});

describe('mar ao vivo, com o vento girando', () => {
  /** As quinas do mapa, uma fronteira entre dois mares e o Porto do Meio. */
  const places = [[4900, -4900], [-4900, -4900], [4900, 4900], [-4900, 4900], [2600, -1500], [0, 400]] as const;

  it('a altura é contínua no tempo durante uma hora', () => {
    let largest = 0;
    for (const [x, z] of places) {
      for (let t = NOW; t < NOW + 3600; t += 1.7) largest = Math.max(largest, Math.abs(waterHeight(LIVE_SEA, x, z, t + 1 / 20) - waterHeight(LIVE_SEA, x, z, t)));
    }
    expect(largest).toBeLessThan(0.35);
  });

  it('e no espaço, com a crista sempre comprimida acima de zero', () => {
    let [steepest, tightest] = [0, 1];
    for (const [x, z] of places) {
      for (let t = NOW; t < NOW + 3600; t += 97) {
        const sea = seaMoment(LIVE_SEA, t, { originX: x, originZ: z });
        let last = surfaceAt(sea, -10, -10 / 3).height;
        for (let d = -9.9; d < 10; d += 0.1) {
          const { height, compression } = surfaceAt(sea, d, d / 3);
          tightest = Math.min(tightest, compression);
          steepest = Math.max(steepest, Math.abs(height - last));
          last = height;
        }
      }
    }
    expect(tightest).toBeGreaterThan(0.1);
    expect(steepest).toBeLessThan(0.12);
  });

  it('custa poucos microssegundos', () => {
    const time = (run: (i: number) => unknown): number => {
      for (let i = 0; i < 2000; i++) run(i);
      const start = performance.now();
      for (let i = 0; i < 4000; i++) run(i);
      return (performance.now() - start) / 4;
    };
    const sea = seaMoment(LIVE_SEA, NOW);
    const [moment, surface] = [time((i) => seaMoment(LIVE_SEA, NOW + i)), time((i) => surfaceAt(sea, i % 300, (3 * i) % 300))];
    console.info(`Mar: seaMoment ${moment.toFixed(1)} µs, surfaceAt ${surface.toFixed(1)} µs`);
    // Folga larga: os testes rodam em paralelo.
    expect(moment).toBeLessThan(100);
    expect(surface).toBeLessThan(50);
  });
});
