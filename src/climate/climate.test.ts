import { describe, expect, it } from 'vitest';
import { windHeading, wrapAngle } from '../sea/wind';
import { START } from '../world/start';
import { climateAt, climateNodes, weatherAt, windAt, type Weather } from './climate';
import { regionWeights } from './regions';
import { prevailingWind, typicalWeather } from './seas';
import { stormsAt } from './storms';

/** Dezenas de milhões de segundos, como o relógio em uso. */
const NOW = 31_000_000;
const MINUTE = 60;
const degrees = (radians: number): number => (radians * 180) / Math.PI;
/** Rumo, Litoral, Alto mar, Tempestade e cinza, numa lista. */
const values = ({ heading, mix, ash }: Weather): number[] => [heading, mix.coast, mix.open, mix.storm, ash];
const expectClose = (a: Weather, b: Weather, digits = 6): void => values(a).forEach((v, i) => expect(v).toBeCloseTo(values(b)[i], digits));

describe('clima por posição', () => {
  it('longe das fronteiras, vale o do mar', () => {
    for (const [id, x, z] of [['middle', 0, 0], ['crags', 0, -4000], ['embers', 3464, 2000], ['palms', -3464, 2000]] as const) {
      for (let t = NOW; t < NOW + 90 * MINUTE; t += 7 * MINUTE) {
        const { heading, mix, ash } = weatherAt(x, z, t);
        const typical = typicalWeather(id, t);
        expect(heading).toBeCloseTo(prevailingWind(id, t), 6);
        expect(ash).toBeCloseTo(typical.ash, 6);
        expect(mix.coast).toBeCloseTo(typical.coast * (1 - mix.storm), 6);
        expect(mix.coast + mix.open + mix.storm).toBeCloseTo(1, 12);
      }
    }
  });

  it('nos nós, vale a média dos mares pelo peso; entre eles, a dos quatro vizinhos', () => {
    const weights = regionWeights(2500, -1500);
    expect(weights.crags * weights.embers).toBeGreaterThan(0);
    const mean = weights.crags * prevailingWind('crags', NOW) + weights.embers * prevailingWind('embers', NOW);
    expect(weatherAt(2500, -1500, NOW).heading).toBeCloseTo(mean, 6);

    const [a, b, c, d] = [[2500, -1500], [3000, -1500], [2500, -1000], [3000, -1000]].map(([x, z]) => values(weatherAt(x, z, NOW)));
    values(weatherAt(2600, -1100, NOW)).forEach((v, i) => expect(v).toBeCloseTo(0.2 * (0.8 * a[i] + 0.2 * b[i]) + 0.8 * (0.8 * c[i] + 0.2 * d[i]), 6));
  });

  it('além de 6 km, vale a borda', () => {
    expectClose(weatherAt(9000, 700, NOW), weatherAt(6000, 700, NOW), 12);
    expectClose(weatherAt(-7000, -20000, NOW), weatherAt(-6000, -6000, NOW), 12);
  });

  it('é Tempestade quase pura no centro de uma tempestade, sem mudar o rumo do vento', () => {
    for (let k = 0; k < 9; k++) {
      const t = NOW + 600 * k;
      const storm = stormsAt(t).find(({ strength }) => strength === 1)!;
      const { mix, heading } = weatherAt(storm.x, storm.z, t);
      expect(mix.storm).toBeGreaterThan(0.995); // o quarto nó pode ficar a mais de 500 m do centro
      const headings = (['middle', 'palms', 'embers', 'crags'] as const).map((id) => prevailingWind(id, t));
      expect(heading).toBeGreaterThanOrEqual(Math.min(...headings) - 1e-6);
      expect(heading).toBeLessThanOrEqual(Math.max(...headings) + 1e-6);
    }
  });

  it('nenhuma tempestade chega ao Porto do Meio, a 800 m em volta', () => {
    for (let t = NOW; t < NOW + 90 * MINUTE; t += 20) {
      for (const [x, z] of [[0, 0], [800, 0], [-800, 0], [0, 800], [0, -800]]) expect(weatherAt(x, z, t).mix.storm).toBe(0);
    }
  });

  it('não salta ao cruzar o mapa, as fronteiras e as tempestades', () => {
    for (const [dx, dz] of [[1, 0], [0, 1], [0.8, 0.6], [-0.6, 0.8]]) {
      let last = values(weatherAt(-7000 * dx, -7000 * dz, NOW));
      for (let d = -6990; d <= 7000; d += 10) {
        const here = values(weatherAt(d * dx, d * dz, NOW));
        expect(Math.abs(degrees(here[0] - last[0]))).toBeLessThan(2.5);
        for (let i = 1; i < 5; i++) expect(Math.abs(here[i] - last[i])).toBeLessThan(0.04);
        last = here;
      }
    }
  });

  it('não salta no tempo, nem quando uma tempestade nasce ou some', () => {
    const storm = stormsAt(NOW)[2];
    const birth = storm.id * 600;
    for (const [x, z] of [[0, 400], [2500, -1500], [storm.x, storm.z]]) {
      let last = values(weatherAt(x, z, birth - 5));
      for (let t = birth - 5; t < birth + 60; t += 1 / 20) {
        const here = values(weatherAt(x, z, t));
        here.forEach((v, i) => expect(Math.abs(v - last[i])).toBeLessThan(0.001));
        last = here;
      }
    }
  });

  it('a resposta não depende da ordem das chamadas', () => {
    const points = Array.from({ length: 60 }, (_, i) => [(i * 977) % 12000 - 6000, (i * 1409) % 12000 - 6000, NOW + ((i * 733) % 5400)] as const);
    const forward = points.map(([x, z, t]) => weatherAt(x, z, t));
    expect([...points].reverse().map(([x, z, t]) => weatherAt(x, z, t)).reverse()).toEqual(forward);
  });
});

describe('janela de nós', () => {
  it('tem 4 × 4 nós de 500 m em volta do ponto, e dá o mesmo clima a até 500 m dele', () => {
    for (const [x, z] of [[0, 0], [130, -480], [2740, -1510], [-5990, 5990], [6900, 100]]) {
      const nodes = climateNodes(x, z, NOW);
      expect(nodes.values).toHaveLength(64);
      expect([nodes.x % 500, nodes.z % 500].map(Math.abs)).toEqual([0, 0]);
      for (const dx of [-500, -210, 0, 333, 500]) {
        for (const dz of [-500, -77, 0, 250, 500]) expectClose(climateAt(nodes, x + dx, z + dz), weatherAt(x + dx, z + dz, NOW));
      }
    }
  });

  it('guarda rumo, Alto mar, Tempestade e cinza, com os nós ao longo de X', () => {
    const nodes = climateNodes(2740, -1510, NOW);
    for (const [i, j] of [[0, 0], [3, 0], [1, 2], [3, 3]]) {
      const { heading, mix, ash } = weatherAt(nodes.x + 500 * i, nodes.z + 500 * j, NOW);
      const at = 4 * (4 * j + i);
      expect([...nodes.values.slice(at, at + 4)]).toEqual([heading, mix.open, mix.storm, ash]);
    }
  });

  it('fora dela, vale a beirada', () => {
    const nodes = climateNodes(2740, -1510, NOW);
    expectClose(climateAt(nodes, nodes.x - 3000, nodes.z + 200), climateAt(nodes, nodes.x, nodes.z + 200), 12);
  });
});

describe('vento por posição', () => {
  it('é unitário e segue o rumo do clima', () => {
    for (const [x, z] of [[0, 0], [2600, -1500], [-3000, 3000]]) {
      const wind = windAt(x, z, NOW);
      expect(Math.hypot(wind.dirX, wind.dirZ)).toBeCloseTo(1, 12);
      expect(wrapAngle(windHeading(wind) - weatherAt(x, z, NOW).heading)).toBeCloseTo(0, 12);
    }
  });

  it('entre dois mares, passa só pelos rumos entre os deles, sem dar a volta', () => {
    for (let t = NOW; t < NOW + 90 * MINUTE; t += 11 * MINUTE) {
      // De Rochedos a Brasas, de Brasas a Palmeiras e de Palmeiras a Rochedos, a 3 km do centro.
      for (const [from, to, start] of [['crags', 'embers', 0], ['embers', 'palms', 120], ['palms', 'crags', 240]] as const) {
        const [a, b] = [prevailingWind(from, t), prevailingWind(to, t)];
        for (let d = start; d <= start + 120; d += 2) {
          const angle = (d * Math.PI) / 180;
          const { heading } = weatherAt(3000 * Math.sin(angle), -3000 * Math.cos(angle), t);
          expect(heading).toBeGreaterThanOrEqual(Math.min(a, b) - 1e-6);
          expect(heading).toBeLessThanOrEqual(Math.max(a, b) + 1e-6);
        }
      }
    }
  });

  it('gira no máximo 7,5° por minuto em todo o mapa', () => {
    for (let x = -6000; x <= 6000; x += 1500) {
      for (let z = -6000; z <= 6000; z += 1500) {
        for (let t = NOW; t < NOW + 180 * MINUTE; t += 2 * MINUTE) {
          expect(Math.abs(degrees(weatherAt(x, z, t + MINUTE).heading - weatherAt(x, z, t).heading))).toBeLessThanOrEqual(7.5);
        }
      }
    }
  });

  it('no ponto de partida, vem sempre por trás, de 5° a 55° da quilha', () => {
    for (let t = NOW; t < NOW + 600 * MINUTE; t += MINUTE) {
      const off = degrees(wrapAngle(windHeading(windAt(START.x, START.z, t)) - START.heading));
      expect(off).toBeGreaterThan(5);
      expect(off).toBeLessThan(55);
    }
  });
});
