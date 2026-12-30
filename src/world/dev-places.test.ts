import { expect, it } from 'vitest';
import { advance } from '../controls/voyage';
import { FLEET, MAP_SEABED, underSail, underWay } from '../controls/arrival-suite';
import { beforeShoal, nearestBeach, SHOAL_SPEED } from './dev-places';
import { terrainAt } from './land';
import { START } from './start';

it('a praia mais próxima é seca, com água logo à frente', () => {
  for (const from of [START, { x: -2700, z: -3000 }, { x: 3000, z: 2500 }]) {
    const { at, seaward } = nearestBeach(from)!;
    expect(terrainAt(at.x, at.z)).toBeGreaterThan(0.3);
    expect(terrainAt(at.x + Math.sin(seaward) * 12, at.z - Math.cos(seaward) * 12)).toBeLessThan(0);
  }
});

it('o navio levado a um raso encalha em segundos, com uma batida', () => {
  for (const ship of FLEET) {
    const place = beforeShoal(START, ship.profile, MAP_SEABED);
    const { voyage, groundings } = advance(underWay(place, SHOAL_SPEED, 1000), underSail(ship, 0), ship, 1010, MAP_SEABED);
    expect(voyage.aground, ship.name).not.toBeNull();
    expect(groundings, ship.name).toHaveLength(1);
  }
});
