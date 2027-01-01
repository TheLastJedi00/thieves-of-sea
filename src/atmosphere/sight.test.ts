import { describe, expect, it } from 'vitest';
import { mixAt, steadySea } from '../sea/sea-state';
import { SEA_STATES, type SeaStateId } from '../sea/waves';
import { atmosphereAt, fogAt } from './atmosphere';
import { HOURS, changeHour, shownDay, steadyHour, type HourId } from './day';
import { volcanoes } from '../world/volcano';
import { glowSight, hullSight, lighthouseSight, lightSight, outpostSight } from './sight';

const at = (hour: HourId, sea: SeaStateId) => atmosphereAt(shownDay(steadyHour(hour), 0), mixAt(steadySea(sea), 0));

describe('navio visto de longe', () => {
  it('à noite, o casco é inteiro até 80 m e some aos 160 m, em qualquer mar', () => {
    for (const { id } of SEA_STATES) {
      const a = at('night', id);
      expect(hullSight(a, 80)).toBe(1);
      expect(hullSight(a, 120)).toBeCloseTo(0.5, 2);
      for (const d of [160, 250, 400, 2000]) expect(hullSight(a, d)).toBe(0);
    }
  });

  it('de dia, o casco aparece inteiro enquanto a névoa deixar', () => {
    for (const { id } of HOURS.filter((h) => h.id !== 'night')) {
      expect(hullSight(at(id, 'coast'), 400)).toBe(1);
      expect(hullSight(at(id, 'storm'), 60)).toBe(1);
      expect(hullSight(at(id, 'storm'), 250)).toBe(0);
    }
  });

  it('de dia, com tempo limpo, o casco é inteiro até 1.200 m e some aos 1.600 m, na névoa', () => {
    for (const { id } of HOURS.filter((h) => h.id !== 'night')) {
      for (const sea of ['coast', 'open'] as const) {
        const fog = at(id, sea);
        // De manhã e no fim da tarde, em mar aberto, a névoa o cobre antes.
        if (fog.fogEnd > 1200) expect(hullSight(fog, 1200)).toBe(1);
        if (fog.fogEnd > 1400) expect(hullSight(fog, 1400)).toBeCloseTo(0.5, 2);
        expect(hullSight(fog, 1600)).toBe(0);
      }
    }
  });

  it('com névoa a caminho, o casco sai antes, já encoberto', () => {
    const hazy = atmosphereAt(shownDay(steadyHour('noon'), 0), { coast: 0.5, open: 0, storm: 0.5 });
    const gone = hazy.fogEnd + 50;
    expect(gone).toBeLessThan(1200);
    expect(hullSight(hazy, gone)).toBe(0);
    for (let d = 100; d < 2400; d += 20) if (hullSight(hazy, d) === 0) expect(fogAt(hazy, d - 40, 5, 40)).toBe(1);
  });

  it('as luzes chegam a 800 m à noite e a 350 m na Tempestade', () => {
    for (const sea of ['coast', 'open'] as const) {
      expect(lightSight(at('night', sea), 400)).toBe(1);
      expect(lightSight(at('night', sea), 780)).toBeGreaterThan(0);
      expect(lightSight(at('night', sea), 800)).toBe(0);
      expect(lightSight(at('noon', sea), 100)).toBe(0);
    }
    for (const { id } of HOURS) {
      expect(lightSight(at(id, 'storm'), 250)).toBeGreaterThan(0.4);
      expect(lightSight(at(id, 'storm'), 340)).toBeGreaterThan(0);
      expect(lightSight(at(id, 'storm'), 350)).toBe(0);
    }
  });

  it('nada salta com a distância nem com a chegada da noite', () => {
    const day = changeHour(steadyHour('sunset'), 'night', 0);
    for (const sight of [hullSight, lightSight]) {
      for (const hour of ['noon', 'night'] as const) {
        const a = at(hour, 'coast');
        for (let d = 0; d < 2500; d += 1) expect(Math.abs(sight(a, d + 1) - sight(a, d))).toBeLessThan(0.03);
      }
      for (let t = 0; t < 9; t += 0.02) {
        for (const distance of [150, 1000]) {
          const [a, b] = [t, t + 0.02].map((x) => sight(atmosphereAt(shownDay(day, x), mixAt(steadySea('coast'), 0)), distance));
          expect(Math.abs(a - b)).toBeLessThan(0.02);
        }
      }
    }
  });
});

describe('luz do farol', () => {
  it('à noite, com tempo limpo, some aos 3.200 m; na Tempestade, aos 1.050 m', () => {
    for (const [sea, reach] of [['coast', 3200], ['open', 3200], ['storm', 1050]] as const) {
      const a = at('night', sea);
      expect(lighthouseSight(a, 0.5 * reach)).toBeCloseTo(1, 5);
      expect(lighthouseSight(a, 0.95 * reach)).toBeGreaterThan(0.01);
      expect(lighthouseSight(a, reach)).toBe(0);
    }
  });

  it('chega à Ilha da Sentinela e não ao Porto Rochedo', () => {
    expect(lighthouseSight(at('night', 'open'), 1800)).toBeGreaterThan(0.4);
    expect(lighthouseSight(at('night', 'open'), 3500)).toBe(0);
  });

  it('farol, posto e navio: cada luz vai mais longe que a outra, também na Tempestade', () => {
    for (const sea of ['coast', 'storm'] as const) {
      const a = at('night', sea);
      const end = (sight: typeof outpostSight) => Array.from({ length: 400 }, (_, i) => 10 * i).find((d) => sight(a, d) === 0)!;
      const [ship, post, tower] = [end(lightSight), end(outpostSight), end(lighthouseSight)];
      expect(post).toBeGreaterThanOrEqual(1.9 * ship);
      expect(tower).toBeGreaterThanOrEqual(1.3 * post);
    }
    expect(outpostSight(at('night', 'coast'), 2200)).toBeGreaterThan(0.02);
    expect(outpostSight(at('night', 'coast'), 2400)).toBe(0);
  });

  it('de dia não se vê', () => {
    expect(lighthouseSight(at('noon', 'coast'), 100)).toBe(0);
    expect(lighthouseSight(at('morning', 'open'), 100)).toBe(0);
  });
});

describe('brilho das crateras', () => {
  const reachOf = (id: string) => volcanoes().find((volcano) => volcano.id === id)!.glow!.reach;

  it('o do Monte Trovão se vê a 6 km à noite, o da Garganta a 3 km e o da Boca Quente a 1,2 km', () => {
    for (const [id, reach] of [['monte-trovao', 6000], ['garganta-do-diabo', 3000], ['boca-quente', 1200]] as const) {
      expect(reachOf(id)).toBe(reach);
      expect(glowSight(at('night', 'coast'), 0.5 * reach, reach)).toBe(1);
      expect(glowSight(at('night', 'coast'), reach, reach)).toBeGreaterThan(0.05);
      expect(glowSight(at('night', 'coast'), 1.1 * reach, reach)).toBeCloseTo(0);
      expect(glowSight(at('noon', 'coast'), 100, reach)).toBe(0);
    }
  });

  it('na Tempestade, ou atrás de uma, todos chegam a 350 m, e nenhum aumenta com a distância', () => {
    for (const reach of [1200, 3000, 6000]) {
      expect(glowSight(at('night', 'storm'), 340, reach)).toBeGreaterThan(0);
      expect(glowSight(at('night', 'storm'), 350, reach)).toBe(0);
      expect(glowSight(at('night', 'coast'), 350, reach, 1)).toBe(0);
      for (let d = 0; d < 7000; d += 50) expect(glowSight(at('night', 'coast'), d + 50, reach, 0.3)).toBeLessThanOrEqual(glowSight(at('night', 'coast'), d, reach, 0.3));
    }
  });
});
