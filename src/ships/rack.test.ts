import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { overlaps, STEP_HEIGHT, supportAt } from '../player/nav';
import { EYE_HEIGHT } from '../player/player';
import { aimAt, lookDirection, REACH } from '../player/targeting';
import { buildShip, SHIPS } from './index';
import type { ShipUserData } from './build-ship';
import { PartContext } from './parts/context';
import { RACK, rackSpot, shovelPart, SHOVELS, buildRack } from './parts/rack';
import { shipModel } from './ship-model';

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('suporte das pás: $name', ({ config }) => {
  const { layout, partNames, shape } = shipModel(config);
  const { position, facing } = layout.shovelRack;
  const box = { x0: position.x - RACK.half, x1: position.x + RACK.half, z0: Math.min(position.z, position.z + facing * RACK.out), z1: Math.max(position.z, position.z + facing * RACK.out) };

  it('cabe em 40 triângulos', () => {
    const ctx = new PartContext(config, shape);
    const before = ctx.solid.triangleCount + ctx.moving.triangleCount;
    buildRack(ctx);
    expect(ctx.solid.triangleCount + ctx.moving.triangleCount - before).toBeLessThanOrEqual(40);
    expect(partNames).toEqual(expect.arrayContaining([shovelPart(0), shovelPart(SHOVELS - 1)]));
  });

  it('fica na antepara, entre a porta e a escada, sem tocar em nada nem passar do alto dela', () => {
    const castle = config.castles.find(({ from, to }) => Math.abs(shape.z(from) - position.z) < 1e-6 || Math.abs(shape.z(to) - position.z) < 1e-6)!;
    expect(RACK.height).toBeLessThan(castle.height);
    const hits = layout.footprints.filter((f) => f.level === -1 && box.x0 < f.x1 && f.x0 < box.x1 && box.z0 < f.z1 && f.z0 < box.z1);
    expect(hits.map(({ name }) => name)).toEqual([]);
    for (const { name, center, width, height, wall } of layout.wallOpenings) {
      if (wall !== 'bulkhead' || Math.abs(center.z - position.z) > 0.3 || center.y + height / 2 < position.y + 0.1) continue;
      const apart = Math.abs(center.x - position.x) > width / 2 + RACK.half || center.y - height / 2 > position.y + RACK.height;
      expect(apart, name).toBe(true);
    }
    for (const { position: p } of layout.cargoSpots) expect(Math.hypot(p.x - position.x, p.z - position.z)).toBeGreaterThan(0.7);
  });

  it('alguém de pé no convés diante dele o tem na mira, sem outro posto no caminho', () => {
    const { nav, stations } = buildShip(config).userData as ShipUserData;
    const spot = rackSpot(layout);
    const feet = { x: position.x, y: position.y, z: position.z + facing * 0.9 };
    const floor = supportAt(nav, feet.x, feet.z, feet.y, STEP_HEIGHT)!.y;
    expect(Math.abs(floor - shape.mainDeckY(shape.sAtZ(feet.z)))).toBeLessThan(0.06);
    expect(overlaps(nav, feet.x, feet.z, floor)).toBe(false);
    const eye = new Vector3(feet.x, feet.y + EYE_HEIGHT, feet.z);
    const to = spot.clone().sub(eye);
    expect(to.length()).toBeLessThan(REACH);
    const look = lookDirection(Math.atan2(-to.x, -to.z), Math.asin(to.y / to.length()));
    expect(aimAt(stations, eye, look, null)?.kind).toBe('shovelRack');
  });
});
