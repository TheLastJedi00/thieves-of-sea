import { expect, it } from 'vitest';
import { DESTINATIONS } from '../../destinations';
import { ISLANDS } from '../../islands';
import { heightAt } from '../../terrain';

const crags = ISLANDS.filter(({ region }) => region === 'crags');
const sum = (count: (island: (typeof crags)[number]) => number): number => crags.reduce((total, island) => total + count(island), 0);

it('os Rochedos somam 27 ilhas, 61 achados e 60 lugares de cavar', () => {
  expect(crags).toHaveLength(27);
  expect(sum(({ finds = [] }) => finds.length)).toBe(61);
  expect(sum(({ digs = [] }) => digs.length)).toBe(60);
});

it('dois arcos de navio e o farol têm destino, com o navio em água funda', () => {
  const marks = DESTINATIONS.filter(({ id }) => id.startsWith('arch-') || id === 'lighthouse');
  expect(marks.map(({ id }) => id).sort()).toEqual(['arch-arco-do-vento', 'arch-porto-da-quilha', 'lighthouse']);
  for (const { id, place } of marks) expect(heightAt(place.x, place.z), id).toBeLessThan(-8);
});
