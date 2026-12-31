import { expect, it } from 'vitest';
import { DEEP, FLEET, gapOf, NOW, sailing } from '../controls/ram-suite';
import { companyOf } from '../controls/alongside';
import { advance } from '../controls/voyage';
import { courseAt } from '../sea/ship-motion';
import { APPROACHES, neighbourOf, orderRival, rivalAt, sailRival } from './dev-rival';

it('o rival do painel investe contra o navio do jogador de cada jeito, e obedece às ordens', () => {
  for (const ship of ['sloop', 'brigantine', 'galleon'] as const) {
    for (const approach of APPROACHES) {
      const own = sailing('0', FLEET[0], { x: 0, z: 0, heading: 0.7 }, 0, 0);
      let rival = rivalAt(ship, approach, { x: 0, z: 0, heading: 0.7 }, own.ship.profile, NOW);
      const foe = { ...own, ship: FLEET.find(({ id }) => id === ship)!, voyage: rival.voyage };
      expect(gapOf(own, foe, NOW), `${ship} ${approach}`).toBeGreaterThan(5);
      let shocks = 0;
      for (let t = NOW; t < NOW + 25; t += 0.05) {
        const seen = neighbourOf(rival);
        rival = sailRival(rival, [{ id: '0', profile: own.ship.profile, controls: own.controls, voyage: own.voyage }], t, DEEP);
        const passage = advance(own.voyage, own.controls, own.ship, t, DEEP, undefined, companyOf('0', [seen]));
        own.voyage = passage.voyage;
        shocks += passage.groundings.length;
      }
      expect(shocks, `${ship} ${approach}`).toBeGreaterThan(0);
    }
  }
  const rival = rivalAt('sloop', 'side', { x: 0, z: 0, heading: 0 }, FLEET[0].profile, NOW);
  const turned = sailRival(orderRival(rival, 'starboard', NOW), [], NOW + 10, DEEP);
  expect(courseAt(turned.voyage.course, NOW + 10).heading).toBeGreaterThan(courseAt(rival.voyage.course, NOW).heading + 0.5);
  expect(orderRival(rival, 'anchor', NOW).controls.anchor.value).toBe(1);
  expect(orderRival(rival, 'furl', NOW).controls.sails.every(({ value }) => value === 0)).toBe(true);
});
