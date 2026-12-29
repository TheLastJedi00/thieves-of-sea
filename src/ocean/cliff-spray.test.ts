import { describe, expect, it, vi } from 'vitest';
import { CRAG_ISLE } from '../world/sample-crags';
import { surfShoreOf } from '../world/surf-points';
import { steadySea } from '../sea/sea-state';
import { CliffSpray, SURF_POINTS, SURF_REACH } from './cliff-spray';
import { Spray, type ShoreBurst } from './spray';

const NOW = 31_000_000;
const ISLE = { ...CRAG_ISLE, id: 'soprada', blowholes: [[55, 0] as const] };
const east = { x: CRAG_ISLE.x + 80, y: 5, z: CRAG_ISLE.z - 20 };
const top = () => 20;

const watch = (fps: number, eye = east, seconds = 40): ShoreBurst[] => {
  const bursts: ShoreBurst[] = [];
  const spray = new Spray(NOW);
  vi.spyOn(spray, 'splash').mockImplementation((burst) => void bursts.push(burst));
  const cliffs = new CliffSpray(spray, NOW, [ISLE], top);
  for (let frame = 0; frame <= seconds * fps; frame++) cliffs.update(eye, steadySea('storm'), NOW + frame / fps);
  return bursts;
};

describe('jatos dos paredões', () => {
  const smooth = watch(60);

  it('são os mesmos em qualquer taxa de quadros', () => {
    expect(smooth.length).toBeGreaterThan(20);
    expect(watch(13)).toEqual(smooth);
  });

  it('saem da água, junto à rocha, e nos sopros, do alto dela', () => {
    for (const { origin, blowhole } of smooth) {
      if (blowhole) expect(origin.y).toBe(20);
      else expect(Math.abs(origin.y)).toBeLessThan(6);
    }
    expect(smooth.some(({ blowhole }) => blowhole)).toBe(true);
  });

  it('só dos 24 pontos mais próximos, a até 120 m do olho', () => {
    const places = new Set(smooth.map(({ origin }) => `${origin.x} ${origin.z}`));
    expect(places.size).toBeLessThanOrEqual(SURF_POINTS);
    for (const { origin } of smooth) expect(Math.hypot(origin.x - east.x, origin.z - east.z)).toBeLessThan(SURF_REACH);
    expect(watch(20, { ...east, x: east.x + 400 })).toEqual([]);
    expect(watch(20, { ...east, y: 130 })).toEqual([]);
  });

  it('no mesmo passo, os mais próximos saem por último e ficam com as partículas', () => {
    const away = ({ origin }: ShoreBurst): number => Math.hypot(origin.x - east.x, origin.z - east.z);
    for (let i = 1; i < smooth.length; i++) if (smooth[i].time === smooth[i - 1].time) expect(away(smooth[i])).toBeLessThanOrEqual(away(smooth[i - 1]));
  });

  it('a ilha sem paredões não tem pontos', () => {
    expect(surfShoreOf({ ...CRAG_ISLE, bluffs: undefined, islets: undefined, valleys: undefined }).points).toEqual([]);
  });
});
