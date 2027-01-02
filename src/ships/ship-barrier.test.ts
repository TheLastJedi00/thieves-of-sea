import { describe, expect, it } from 'vitest';
import { PLAYER_HEIGHT, type Vec3 } from '../player/nav';
import type { ShipUserData } from './build-ship';
import { SHIPS, buildShip } from './index';
import { strikeShip } from './ship-barrier';

const STILL = { angle: () => 0 };
const EYE = 1.62;

/** Até onde uma bala chega de `from` a `to`, em trechos como os do voo: 1 se nada a para. */
function reach(data: ShipUserData, from: Vec3, to: Vec3): number {
  const parts = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / 0.75);
  const at = (k: number): Vec3 => ({ x: from.x + ((to.x - from.x) * k) / parts, y: from.y + ((to.y - from.y) * k) / parts, z: from.z + ((to.z - from.z) * k) / parts });
  for (let k = 0; k < parts; k++) {
    const along = strikeShip(data, STILL, at(k), at(k + 1));
    if (along !== null) return (k + along) / parts;
  }
  return 1;
}

describe.each(SHIPS.map((config) => [config.name, config] as const))('balas de mão no navio: %s', (_, config) => {
  const ship = buildShip(config);
  const data = ship.userData as ShipUserData;
  const main = data.nav.floors.find(({ id }) => id === 'main')!;
  const hold = data.nav.floors.find(({ id }) => id === 'hold')!;
  /** Lugares do convés longe da borda. */
  const spots = Array.from({ length: 9 }, (_, i) => main.z0 + ((main.z1 - main.z0) * (i + 1)) / 10).map((z) => ({ x: main.halfWidth(z) * 0.55, y: main.height(z), z }));

  it('de fora, quem está no convés se acerta por cima da amurada, e quem está no porão, não', () => {
    const open = spots.filter(({ x, y, z }) => reach(data, { x: x + 40, y: y + EYE + 1, z }, { x, y: y + PLAYER_HEIGHT - 0.2, z }) === 1);
    expect(open.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < 10; i++) {
      const z = hold.z0 + ((hold.z1 - hold.z0) * i) / 10;
      const inside = { x: 0, y: hold.height(z) + 1, z };
      for (const side of [1, -1]) expect(reach(data, { x: side * 30, y: inside.y, z }, inside), `z ${z}`).toBeLessThan(1);
    }
  });

  it('do convés, não se acerta ninguém no porão, nem no cômodo ao lado da antepara', () => {
    // Por uma escotilha aberta, vê-se e atira-se para baixo.
    const covered = spots.filter(({ x, z }) => z > hold.z0 && z < hold.z1 && !main.holes.some((hole) => x > hole.x0 - 0.1 && x < hole.x1 + 0.1 && z > hole.z0 - 0.1 && z < hole.z1 + 0.1));
    expect(covered.length).toBeGreaterThan(1);
    for (const { x, y, z } of covered) expect(reach(data, { x, y: y + EYE, z }, { x, y: hold.height(z) + 1, z })).toBeLessThan(1);
    const cabin = data.nav.floors.find(({ id }) => id === 'cabin')!;
    const z = cabin.z0 + 1.2;
    const y = cabin.height(z) + EYE;
    const side = cabin.halfWidth(z) * 0.7;
    expect(reach(data, { x: side, y, z: cabin.z0 - 2 }, { x: side, y, z })).toBeLessThan(1);
  });

  it('o costado para a bala onde ele está, e o mastro também', () => {
    const z = (hold.z0 + hold.z1) / 2;
    const y = hold.height(z) + 1;
    const k = reach(data, { x: 20, y, z }, { x: 0, y, z });
    const stop = 20 * (1 - k);
    expect(data.hit({ x: stop - 0.05, y, z })).toBe(true);
    expect(data.hit({ x: stop + 0.05, y, z })).toBe(false);
    const { z: mast, y1 } = data.rig.masts[0];
    expect(reach(data, { x: 10, y: y1 - 2, z: mast }, { x: -10, y: y1 - 2, z: mast })).toBeLessThan(1);
    expect(reach(data, { x: 10, y: y1 + 2, z: mast }, { x: -10, y: y1 + 2, z: mast })).toBe(1);
  });
});
