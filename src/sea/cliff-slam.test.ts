import { describe, expect, it } from 'vitest';
import { landWith } from '../world/land';
import { CRAG_ISLE } from '../world/sample-crags';
import { shoreOf } from '../world/shore';
import { shoreNodesOf } from '../world/shore-nodes';
import { surfShoreOf } from '../world/surf-points';
import { reliefOf } from '../world/terrain';
import { cliffSlamsAt, SURF_PAUSE, type CliffSlam } from './cliff-slam';
import { steadySea } from './sea-state';
import { SLAM_TICK } from './slam';
import type { SeaStateId } from './waves';
import { windAt } from '../climate/climate';

const shore = surfShoreOf(CRAG_ISLE);
const relief = reliefOf([CRAG_ISLE]);
const { waterDepthAt: depthAt } = shoreNodesOf(shoreOf([CRAG_ISLE], relief, landWith([CRAG_ISLE])).depthAt);
const START = Math.round(31_000_000 / SLAM_TICK);
const MINUTES = 3;

const watch = (id: SeaStateId): CliffSlam[] => {
  const slams: CliffSlam[] = [];
  for (let tick = START; tick < START + (MINUTES * 60) / SLAM_TICK; tick++) slams.push(...cliffSlamsAt(shore, steadySea(id), tick, { depthAt }));
  return slams;
};
const wind = windAt(shore.x, shore.z, START * SLAM_TICK);
const facing = ({ outX, outZ }: { outX: number; outZ: number }): number => -(outX * wind.dirX + outZ * wind.dirZ);

describe('ondas nos paredões', () => {
  const [open, storm] = [watch('open'), watch('storm')];
  const exposed = shore.points.filter((point) => facing(point) > 0.6).length;
  /** Jatos por ponto exposto a cada 7,5 s, o tempo entre duas ondas grandes. */
  const share = (slams: readonly CliffSlam[]): number => slams.filter(({ point }) => facing(point) > 0.6).length / exposed / ((MINUTES * 60) / 7.5);

  it('no Litoral só há espuma', () => {
    expect(watch('coast')).toEqual([]);
  });

  it('no Alto mar, parte das ondas dá jato; na Tempestade, mais, e com mais força', () => {
    const mean = (slams: readonly CliffSlam[]) => slams.reduce((sum, { strength }) => sum + strength, 0) / slams.length;
    console.info(`Jatos por ponto exposto a cada 7,5 s: Alto mar ${share(open).toFixed(2)} (força ${mean(open).toFixed(2)}), Tempestade ${share(storm).toFixed(2)} (${mean(storm).toFixed(2)})`);
    expect(share(open)).toBeGreaterThan(0.05);
    expect(share(storm)).toBeGreaterThan(0.35);
    expect(share(storm)).toBeGreaterThan(share(open));
    expect(mean(storm)).toBeGreaterThan(mean(open));
    for (const { strength } of storm) {
      expect(strength).toBeGreaterThanOrEqual(0);
      expect(strength).toBeLessThanOrEqual(1);
    }
  });

  it('só nas paredes viradas contra as ondas', () => {
    for (const { point } of [...open, ...storm]) expect(facing(point)).toBeGreaterThan(-0.05);
    expect(shore.points.filter((point) => facing(point) < -0.3).length).toBeGreaterThan(5);
  });

  it('cada ponto descansa 3 s entre um jato e outro', () => {
    const last = new Map<string, number>();
    for (const { point, tick } of storm) {
      expect((tick - (last.get(point.key) ?? -Infinity)) * SLAM_TICK).toBeGreaterThanOrEqual(SURF_PAUSE);
      last.set(point.key, tick);
    }
  });

  it('é uma função pura do passo: vale em qualquer ordem e com qualquer parte dos pontos', () => {
    for (const slam of storm.slice(0, 40).reverse()) expect(cliffSlamsAt(shore, steadySea('storm'), slam.tick, { depthAt, points: [slam.point] })).toEqual([slam]);
    expect(new Set(storm.map(({ seed }) => seed)).size).toBe(storm.length);
  });
});
