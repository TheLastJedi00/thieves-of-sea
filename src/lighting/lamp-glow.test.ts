import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour, type HourId } from '../atmosphere/day';
import { mixAt, steadySea } from '../sea/sea-state';
import type { SeaStateId } from '../sea/waves';
import type { ShipUserData } from '../ships/build-ship';
import { SHIPS } from '../ships';
import { buildForeignShip } from '../ships/ship-levels';
import { volcanoes } from '../world/volcano';
import { LampGlow, MAX_BEACONS, MAX_GLOWS, type Beacon } from './lamp-glow';

const at = (hour: HourId, sea: SeaStateId) => atmosphereAt(shownDay(steadyHour(hour), 0), mixAt(steadySea(sea), 0));

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('luzes de longe: $name', ({ config }) => {
  const object = buildForeignShip(config);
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
    expect(glow.length * 4).toBeLessThanOrEqual(MAX_GLOWS - MAX_BEACONS);
  });
});

describe('luzes avulsas', () => {
  const eye = new Vector3(0, 5, 0);
  const crater = (distance: number, more: Partial<Beacon> = {}): Beacon => ({ x: distance, y: 200, z: 0, reach: 6000, radius: 60, rising: true, ...more });
  const strengthOf = (beacon: Beacon, a = at('night', 'coast')) => {
    const points = new LampGlow();
    points.update([], a, eye, [beacon]);
    return points.shown === 0 ? 0 : points.geometry.getAttribute('strength').getX(0);
  };

  it('quatro Galeões acesos, os vulcões e o farol cabem', () => {
    const object = buildForeignShip(SHIPS.find(({ id }) => id === 'galleon')!);
    const { parts, glow } = object.userData as ShipUserData;
    parts.lamps.update(parts.lamps.spots.map(() => true), parts.poses);
    const count = (beacons: Beacon[]) => {
      const points = new LampGlow();
      points.update(Array.from({ length: 4 }, () => ({ object, glow, lamps: parts.lamps, own: false })), at('night', 'coast'), new Vector3(0, 5, 250), beacons);
      return points.shown;
    };
    const lights = [...volcanoes().flatMap(({ glow }) => (glow ? [glow] : [])), {}].map(() => crater(1500));
    expect(lights.length).toBeLessThanOrEqual(MAX_BEACONS);
    expect(count(lights)).toBe(count([]) + lights.length);
    expect(4 * glow.length + lights.length).toBeLessThanOrEqual(MAX_GLOWS);
  });

  it('cada uma tem o próprio alcance; de dia e na Tempestade, some', () => {
    expect(strengthOf(crater(6000))).toBeGreaterThan(0.004);
    expect(strengthOf(crater(6700))).toBe(0);
    expect(strengthOf(crater(1500, { reach: 1200 }))).toBe(0);
    expect(strengthOf(crater(2000), at('noon', 'coast'))).toBe(0);
    expect(strengthOf(crater(400), at('night', 'storm'))).toBe(0);
    expect(strengthOf(crater(2000, { cover: 1 }))).toBe(0);
    expect(strengthOf(crater(2000, { power: 0.5 }))).toBeCloseTo(0.5 * strengthOf(crater(2000)));
  });

  it('de perto dá lugar à própria lava', () => {
    expect(strengthOf(crater(60, { y: 5 }))).toBe(0);
    expect(strengthOf(crater(400))).toBeGreaterThan(0.9);
    // A luz de um farol continua acesa.
    expect(strengthOf(crater(60, { y: 5, rising: false }))).toBeGreaterThan(0.9);
  });
});
