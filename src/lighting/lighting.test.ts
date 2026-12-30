import { describe, expect, it } from 'vitest';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour } from '../atmosphere/day';
import type { StormSky } from '../atmosphere/storm-sky';
import { focusOf } from '../ocean/focus';
import { SHIPS, buildShip } from '../ships';
import { Lighting } from './lighting';

const CALM: StormSky = { walls: [], top: 1, low: [0, 0, 0], high: [0, 0, 0], detail: 0 };

describe('centro do mapa de sombras', () => {
  const lighting = new Lighting();
  lighting.shadowMap = 1024;
  const ship = buildShip(SHIPS[0]);
  ship.position.set(500, 0, -900);
  lighting.follow(ship);
  const air = atmosphereAt(shownDay(steadyHour('noon'), 0), { coast: 1, open: 0, storm: 0 });
  const centerWith = (away: number | null) => {
    lighting.centerShadows(away === null ? null : focusOf(ship.position, { x: 500 + away, y: 0, z: -900 }));
    lighting.update(air, CALM);
    return lighting.sun.target.position.clone();
  };

  it('fica no navio e passa a quem se afasta dele, em passos de texel e sem saltos', () => {
    const home = centerWith(null);
    expect(centerWith(5).distanceTo(home)).toBeLessThan(1e-9);
    const { shadow } = lighting.sun;
    const texel = (shadow.camera.right - shadow.camera.left) / shadow.mapSize.x;
    let last = home;
    for (let away = 0; away <= 60; away += 0.1) {
      const now = centerWith(away);
      expect(now.distanceTo(last)).toBeLessThan(0.3 + 2 * texel);
      last = now;
    }
    expect(last.x - home.x).toBeCloseTo(60, 0);
    expect(centerWith(null).distanceTo(home)).toBeLessThan(1e-9);
  });
});
