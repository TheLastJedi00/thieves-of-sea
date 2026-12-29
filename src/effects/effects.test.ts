import { describe, expect, it } from 'vitest';
import { QUALITY } from '../atmosphere/quality';
import { EFFECTS_BYTES, EFFECT_SPRITES, generateEffectsAtlas } from '../textures/effects-art';
import { Effects, MAX_EFFECTS } from './effects';
import { detailAt, explosion, MAX_WORDS, muzzleBlast, splinters, word, type Burst, type Detail } from './recipes';
import { SHAKE_REACH, SHAKE_TIME, shakeAt, shockFrom } from './shake';

const at = { x: 1, y: 2, z: 3 };
const burst = (detail: Detail): Burst => ({ position: at, t: 100, seed: 7, detail });
const AHEAD = { x: 1, y: 0, z: 0 };
const CALM = { rain: 0 };

describe('receitas dos efeitos', () => {
  it('a distância decide o detalhe: completo, poucas grandes e um só quad', () => {
    expect([30, 60, 61, 200, 201].map(detailAt)).toEqual(['full', 'full', 'few', 'few', 'single']);
    for (const make of [(d: Detail) => muzzleBlast(burst(d), AHEAD), (d: Detail) => explosion(burst(d)), (d: Detail) => splinters(burst(d), AHEAD)]) {
      const [full, few, single] = (['full', 'few', 'single'] as const).map(make);
      expect(full.length).toBeGreaterThan(few.length * 2);
      expect(few.length).toBeGreaterThan(1);
      expect(single).toHaveLength(1);
      const largest = (list: typeof few) => Math.max(...list.map((p) => p.size[1]));
      expect(largest(few)).toBeGreaterThan(largest(full));
    }
  });

  it('o mesmo evento dá o mesmo desenho', () => {
    expect(explosion(burst('full'))).toEqual(explosion(burst('full')));
  });

  it('a palavra cresce com a distância, para continuar legível', () => {
    expect(word('bam', at, at, 100, 0).size[0]).toBeGreaterThan(word('bam', at, at, 10, 0).size[0] * 5);
  });
});

describe('Effects', () => {
  it('nunca passa do limite do nível, e se esconde quando nada acontece', () => {
    const effects = new Effects(0);
    effects.update(100, CALM);
    expect(effects.visible).toBe(false);
    for (const limit of [MAX_EFFECTS, QUALITY.low.particles]) {
      effects.limit = limit;
      for (let i = 0; i < 20; i++) effects.emit([...explosion({ ...burst('full'), seed: i }), word('cabum', at, at, 10, 100)]);
      expect(effects.aliveAt(100.2)).toBeLessThanOrEqual(limit + MAX_WORDS);
      expect(effects.aliveAt(100.2)).toBeGreaterThan(limit / 3);
    }
    effects.update(100.1, CALM);
    expect(effects.visible).toBe(true);
    effects.update(110, CALM);
    expect(effects.visible).toBe(false);
  });

  it('não deixa rastro quando o navio muda de lugar', () => {
    const effects = new Effects(0);
    effects.emit(explosion(burst('full')));
    effects.reset();
    effects.update(100.1, CALM);
    expect(effects.visible).toBe(false);
  });

  it('o atlas cabe em 128 KiB, e cada recorte tem desenho dentro dele', () => {
    expect(EFFECTS_BYTES).toBeLessThanOrEqual(128 * 1024);
    const { size, data } = generateEffectsAtlas();
    for (const [name, [x, y, w, h]] of Object.entries(EFFECT_SPRITES)) {
      expect(x + w, name).toBeLessThanOrEqual(size);
      expect(y + h, name).toBeLessThanOrEqual(size);
      let solid = 0;
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (data[(j * size + i) * 4 + 3] > 40) solid++;
      expect(solid / (w * h), name).toBeGreaterThan(0.12);
      expect(solid / (w * h), name).toBeLessThan(0.95);
    }
  });
});

describe('tremor', () => {
  it('é curto, enfraquece com a distância e some a 40 m', () => {
    const size = (d: number, age: number) => Math.hypot(...Object.values(shakeAt([shockFrom(d, 0)], age)));
    expect(size(1, 0.01)).toBeGreaterThan(size(20, 0.01));
    expect(size(SHAKE_REACH, 0.01)).toBe(0);
    expect(size(0, SHAKE_TIME)).toBe(0);
    expect(size(0, 0)).toBeLessThan(0.06);
  });
});
