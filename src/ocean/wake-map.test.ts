import type { WebGLRenderer } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { QUALITY, type QualityLevel } from '../atmosphere/quality';
import type { ShipCourse } from '../sea/ship-motion';
import { MAX_WAKES, WAKE_TRIANGLES, WakeMap, type WakeMaker } from './wake-map';

const T = 30_000_000;
const CALM = () => ({ coast: 1, open: 0, storm: 0 });
const route = (x: number, speed: number): ShipCourse => ({ x, z: 0, heading: 0, fromSpeed: speed, speed, startedAt: T });
const maker = (i: number, speed = 6, x = 20 * i): WakeMaker => ({ key: `ship-${i}`, course: route(x, speed), length: 18, beam: 6, still: false });

function bench(level: QualityLevel = 'high') {
  const setWake = vi.fn();
  const map = new WakeMap({ setWake });
  map.effects = QUALITY[level].wake;
  return { map, setWake };
}

describe('mapa da esteira', () => {
  it('sem navio em marcha, não há render nem leitura na água', () => {
    const { map, setWake } = bench();
    map.update([maker(0, 0), maker(1, 0.8)], CALM, T + 20, { x: 0, z: 0 });
    expect([map.active, map.triangles]).toEqual([false, 0]);
    expect(setWake).toHaveBeenLastCalledWith(null);
    // Nem toca no renderer.
    expect(() => map.render(null as unknown as WebGLRenderer)).not.toThrow();
  });

  it('navio longe do foco não entra', () => {
    const { map } = bench();
    map.update([maker(0, 6, 400)], CALM, T + 20, { x: 0, z: 0 });
    expect(map.active).toBe(false);
  });

  it('com o mapa cheio de navios, cabe no orçamento, num só draw call', () => {
    const { map, setWake } = bench();
    const ships = Array.from({ length: MAX_WAKES + 3 }, (_, i) => maker(i, 6, 8 * i));
    map.update(ships, CALM, T + 20, { x: 0, z: -100 });
    expect(map.triangles).toBeGreaterThan(MAX_WAKES * 180);
    expect(map.triangles).toBeLessThanOrEqual(WAKE_TRIANGLES);
    expect(WAKE_TRIANGLES).toBeLessThanOrEqual(1_600);
    expect(setWake.mock.lastCall![0]).toMatchObject({ reach: 192, detail: true });
  });

  it('o centro anda em texels inteiros', () => {
    const { map, setWake } = bench();
    for (const x of [0.1, 7.77, 1234.56]) {
      map.update([maker(0, 6, x)], CALM, T + 20, { x, z: -100 });
      const { wake: { reach, size } } = QUALITY.high;
      const steps = setWake.mock.lastCall![0].x / (reach / size);
      expect(steps).toBeCloseTo(Math.round(steps), 6);
    }
  });

  it('a memória de cada nível: 256 KiB no Baixo e 1 MiB nos outros', () => {
    const bytes = (level: QualityLevel) => bench(level).map.bytes / 1024;
    expect([bytes('low'), bytes('medium'), bytes('high')]).toEqual([256, 1024, 1024]);
  });
});
