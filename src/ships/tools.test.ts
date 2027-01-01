import { describe, expect, it } from 'vitest';
import { BALANCE } from '../damage/balance';
import { REACH } from '../player/targeting';
import { EYE_HEIGHT } from '../player/player';
import { SHIPS } from './index';
import { shipModel } from './ship-model';
import { BUCKET } from './bucket';
import { HOLD } from './layout';
import { bucketPart, hookSpot, pilePose, pileSpot, PLANKS_PART } from './parts/tools';

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('tábuas e baldes: $name', ({ config }) => {
  const { layout, partNames } = shipModel(config);
  const { foot } = layout.companionway.flight;

  it('o estoque é o das regras do dano', () => {
    const { planks, buckets } = BALANCE[config.id as 'sloop'];
    expect(config.stores).toMatchObject({ plank: planks, bucket: buckets });
    expect(layout.bucketHooks).toHaveLength(buckets);
    expect(partNames).toEqual(expect.arrayContaining([PLANKS_PART, bucketPart(buckets - 1)]));
  });

  it('os ganchos ficam ao pé da escada, à mão, e nenhum balde entra noutra peça, em carga ou num furo', () => {
    const eye = { x: foot.x - 0.7, y: foot.y + EYE_HEIGHT, z: foot.z + 0.2 };
    const spot = hookSpot(layout);
    expect(Math.hypot(spot.x - eye.x, spot.y - eye.y, spot.z - eye.z)).toBeLessThan(REACH);
    const floor = layout.room('hold')!.floor;
    layout.bucketHooks.forEach(({ x, y, z }, i) => {
      const box = { x0: x - 2 * BUCKET.rim, x1: x, z0: z - BUCKET.rim, z1: z + BUCKET.rim };
      expect(y - BUCKET.height, `${i}`).toBeGreaterThan(floor(0.5) + 0.15);
      expect(y).toBeLessThan(foot.y + EYE_HEIGHT + 0.1);
      const hits = layout.footprints.filter((f) => f.level === HOLD && f.kind !== 'companionway' && box.x0 < f.x1 && f.x0 < box.x1 && box.z0 < f.z1 && f.z0 < box.z1);
      expect(hits.map(({ name }) => name)).toEqual([]);
      for (const { position: p } of layout.cargoSpots) expect(Math.max(Math.abs(p.x - x + BUCKET.rim) - BUCKET.rim, Math.abs(p.z - z) - BUCKET.rim), `carga ${i}`).toBeGreaterThan(0.3);
      for (const { position: p } of layout.holeSlots) expect(Math.hypot(p.x - x, p.y - y, p.z - z)).toBeGreaterThan(0.5);
    });
  });

  it('a pilha baixa com o estoque, sempre no piso', () => {
    const top = pileSpot(layout);
    const base = layout.holdProps.find(({ kind }) => kind === 'planks')!.position;
    expect(top.clone().applyMatrix4(pilePose(layout, 1)).y).toBeCloseTo(top.y);
    expect(top.clone().applyMatrix4(pilePose(layout, 0.5)).y).toBeCloseTo((top.y + base.y) / 2);
    expect(base.clone().applyMatrix4(pilePose(layout, 0.1)).y).toBeCloseTo(base.y);
  });
});
