import { expect, it } from 'vitest';
import { advance } from '../controls/voyage';
import { FLEET, MAP_SEABED, underSail, underWay } from '../controls/arrival-suite';
import { beforeShoal, nearestBeach, nearestPier, SHOAL_SPEED } from './dev-places';
import { terrainAt } from './land';
import { landSpace } from './land-space';
import { START } from './start';

it('a praia mais próxima é seca, com água logo à frente', () => {
  for (const from of [START, { x: -2700, z: -3000 }, { x: 3000, z: 2500 }]) {
    const { at, seaward } = nearestBeach(from)!;
    expect(terrainAt(at.x, at.z)).toBeGreaterThan(0.3);
    expect(terrainAt(at.x + Math.sin(seaward) * 12, at.z - Math.cos(seaward) * 12)).toBeLessThan(0);
  }
});

it('a ponta do cais mais próximo tem piso debaixo dos pés, e quem chega olha para a terra', () => {
  const { at, heading } = nearestPier(START);
  expect(Math.hypot(at.x - START.x, at.z - START.z)).toBeLessThan(400);
  const ahead = { x: at.x + Math.sin(heading) * 20, z: at.z - Math.cos(heading) * 20 };
  for (const { x, z } of [at, ahead]) expect(landSpace().supportAt(x, z, at.y, 0.3)?.y).toBeCloseTo(at.y, 2);
});

it('o navio levado a um raso encalha em segundos, com uma batida', () => {
  for (const ship of FLEET) {
    const place = beforeShoal(START, ship.profile, MAP_SEABED);
    const { voyage, groundings } = advance(underWay(place, SHOAL_SPEED, 1000), underSail(ship, 0), ship, 1010, MAP_SEABED);
    expect(voyage.aground, ship.name).not.toBeNull();
    expect(groundings, ship.name).toHaveLength(1);
  }
});
