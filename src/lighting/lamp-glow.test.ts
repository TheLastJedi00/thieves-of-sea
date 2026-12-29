import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour, type HourId } from '../atmosphere/day';
import { mixAt, steadySea } from '../sea/sea-state';
import type { SeaStateId } from '../sea/waves';
import type { ShipUserData } from '../ships/build-ship';
import { SHIPS, buildShip } from '../ships';
import { LampGlow, MAX_GLOWS } from './lamp-glow';

const at = (hour: HourId, sea: SeaStateId) => atmosphereAt(shownDay(steadyHour(hour), 0), mixAt(steadySea(sea), 0));

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('luzes de longe: $name', ({ config }) => {
  const object = buildShip(config, { foreign: true });
  const { parts, glow } = object.userData as ShipUserData;
  const lamps = parts.lamps;
  const all = lamps.spots.map(() => true);
  const light = (lit: readonly boolean[]) => lamps.update(lit, parts.poses);
  const shown = (eye: Vector3, a = at('night', 'coast')) => {
    const points = new LampGlow();
    points.update([{ object, glow, lamps, own: false }], a, eye);
    return points.shown;
  };
  const outside = lamps.spots.filter((l) => l.room === null).length;

  it('apagado, some; aceso, mostra as de fora de qualquer lado', () => {
    light(all.map(() => false));
    for (const angle of [0, 1.5, 3, 4.5]) expect(shown(new Vector3(250 * Math.cos(angle), 5, 250 * Math.sin(angle)))).toBe(0);
    light(lamps.spots.map((l) => l.room === null));
    for (const angle of [0, 1.5, 3, 4.5]) expect(shown(new Vector3(250 * Math.cos(angle), 5, 250 * Math.sin(angle)))).toBe(outside);
  });

  it('a luz da sala sai pela popa, e pela proa só nas janelas viradas para ela', () => {
    light(lamps.spots.map((l) => l.room === 'cabin'));
    expect(shown(new Vector3(0, 5, 250))).toBeGreaterThan(0);
    const forward = glow.filter((g) => g.source === 'cabin' && g.normal!.z < -0.1).length;
    expect(shown(new Vector3(0, 5, -250))).toBe(forward);
    expect(forward).toBeLessThan(shown(new Vector3(0, 5, 250)));
  });

  it('segue o alcance de cada clima e cabe no limite de pontos', () => {
    light(all);
    expect(shown(new Vector3(0, 5, 340), at('noon', 'storm'))).toBeGreaterThan(0);
    expect(shown(new Vector3(0, 5, 420), at('noon', 'storm'))).toBe(0);
    expect(shown(new Vector3(0, 5, 250), at('noon', 'coast'))).toBe(0);
    expect(glow.length * 4).toBeLessThanOrEqual(MAX_GLOWS);
  });
});
