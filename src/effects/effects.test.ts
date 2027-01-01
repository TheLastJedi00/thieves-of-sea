import { describe, expect, it } from 'vitest';
import { windAt } from '../climate/climate';
import { QUALITY } from '../atmosphere/quality';
import { EFFECTS_BYTES, EFFECT_SPRITES, generateEffectsAtlas } from '../textures/effects-art';
import { Effects, MAX_EFFECTS } from './effects';
import { detailAt, explosion, groundBurst, MAX_WORDS, muzzleBlast, splinters, windOn, word, type Burst, type Detail } from './recipes';
import { SHAKE_REACH, SHAKE_TIME, shakeAt, shockFrom } from './shake';
import { SOIL_KINDS, type SoilKind } from '../world/soil';

const at = { x: 1, y: 2, z: 3 };
const burst = (detail: Detail): Burst => ({ position: at, t: 100, seed: 7, detail });
const AHEAD = { x: 1, y: 0, z: 0 };
const CALM = { rain: 0, night: 0 };

describe('receitas dos efeitos', () => {
  it('a distância decide o detalhe: completo, poucas grandes e um só quad', () => {
    expect([30, 60, 61, 200, 201].map(detailAt)).toEqual(['full', 'full', 'few', 'few', 'single']);
    for (const make of [(d: Detail) => muzzleBlast(burst(d), AHEAD), (d: Detail) => explosion(burst(d)), (d: Detail) => splinters(burst(d), AHEAD), (d: Detail) => groundBurst(burst(d), AHEAD, 'sand')]) {
      const [full, few, single] = (['full', 'few', 'single'] as const).map(make);
      expect(full.length).toBeGreaterThan(few.length * 2);
      expect(few.length).toBeGreaterThan(1);
      expect(single).toHaveLength(1);
      const largest = (list: typeof few) => Math.max(...list.map((p) => p.size[1]));
      expect(largest(few)).toBeGreaterThan(largest(full));
    }
  });

  it('o chão levanta o que ele é: areia clara, terra, lascas com faíscas ou lava acesa', () => {
    const made = (soil: SoilKind) => groundBurst(burst('full'), AHEAD, soil);
    const has = (soil: SoilKind, sprite: string) => made(soil).some((p) => p.sprite === sprite);
    const light = (soil: SoilKind) => made(soil)[0].tint.reduce((sum, v) => sum + v, 0);
    expect(light('sand')).toBeGreaterThan(light('grass'));
    expect(light('grass')).toBeGreaterThan(light('cinder'));
    expect([has('rock', 'spark'), has('rock', 'shard'), has('sand', 'spark'), has('forest', 'chip')]).toEqual([true, true, false, true]);
    expect(made('lava').some(({ glow, sprite }) => glow === 1 && sprite === 'fire')).toBe(true);
    for (const kind of new Set(Object.values(SOIL_KINDS).flat())) expect(made(kind).length, kind).toBeGreaterThan(10);
    // Um arremesso levanta menos.
    const largest = (scale: number) => Math.max(...groundBurst(burst('full'), AHEAD, 'sand', scale).map((p) => p.size[1]));
    expect(largest(0.3)).toBeCloseTo(0.3 * largest(1));
  });

  it('o mesmo evento dá o mesmo desenho', () => {
    expect(explosion(burst('full'))).toEqual(explosion(burst('full')));
  });

  it('a fumaça vai com o vento do lugar e do instante em que nasce', () => {
    for (const [x, z, t] of [[0, 0, 0], [3464, 2000, 31_000_000], [-3464, 2000, 31_000_900]]) {
      const { dirX, dirZ } = windAt(x, z, t);
      const smoke = explosion({ ...burst('full'), position: { x, y: 2, z }, t }).filter(({ wind }) => wind > 0);
      expect(smoke.length).toBeGreaterThan(3);
      for (const p of smoke) {
        const v = windOn(p);
        expect((v.x * dirX + v.z * dirZ) / Math.hypot(v.x, v.z)).toBeCloseTo(1, 6);
        expect(Math.hypot(v.x, v.z)).toBeCloseTo(3);
      }
    }
    const effects = new Effects(0);
    effects.limit = QUALITY.high.particles;
    const [spark] = explosion(burst('full')).filter(({ sprite }) => sprite === 'spark');
    const [puff] = explosion(burst('full')).filter(({ wind }) => wind > 0);
    effects.emit([spark, puff]);
    const { wind } = effects.geometry.attributes;
    expect([wind.getX(MAX_WORDS), wind.getY(MAX_WORDS)]).toEqual([0, 0]);
    expect([wind.getX(MAX_WORDS + 1), wind.getY(MAX_WORDS + 1)]).toEqual([expect.closeTo(windOn(puff).x, 5), expect.closeTo(windOn(puff).z, 5)]);
  });

  it('só o Ultra dá outra faísca a cada uma, e os outros níveis desenham o mesmo de antes', () => {
    const [spark] = explosion(burst('full')).filter(({ sprite }) => sprite === 'spark');
    const alive = (['high', 'ultra'] as const).map((level) => {
      const effects = new Effects(0);
      effects.limit = QUALITY[level].particles;
      expect(effects.geometry.instanceCount).toBe(QUALITY[level].particles + MAX_WORDS);
      effects.emit([spark]);
      return effects.aliveAt(spark.birth);
    });
    expect(alive).toEqual([1, 2]);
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
