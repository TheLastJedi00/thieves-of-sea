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
      let [shocks, theirs] = [0, 0];
      for (let t = NOW; t < NOW + 25; t += 0.05) {
        const seen = neighbourOf(rival);
        rival = sailRival(rival, [{ id: '0', profile: own.ship.profile, controls: own.controls, voyage: own.voyage }], t, { seabed: DEEP, shock: () => (theirs += 1) });
        const passage = advance(own.voyage, own.controls, own.ship, t, DEEP, undefined, companyOf('0', [seen]));
        own.voyage = passage.voyage;
        shocks += passage.groundings.length;
      }
      expect(shocks, `${ship} ${approach}`).toBeGreaterThan(0);
      expect(theirs, `${ship} ${approach}`).toBeGreaterThan(0);
    }
  }
  // Quem está afundando não toca em ninguém, e o dano do rival pesa na rota dele.
  const still = rivalAt('sloop', 'side', { x: 0, z: 0, heading: 0 }, FLEET[0].profile, NOW);
  const wrecked = { since: NOW, speedAt: () => 0, turnAt: () => 0, sails: [1], wheel: 1 };
  expect(sailRival(still, [], NOW + 10, { seabed: DEEP, wounds: wrecked }).voyage.course.speed).toBe(0);
  const rival = rivalAt('sloop', 'side', { x: 0, z: 0, heading: 0 }, FLEET[0].profile, NOW);
  const turned = sailRival(orderRival(rival, 'starboard', NOW), [], NOW + 10, { seabed: DEEP });
  expect(courseAt(turned.voyage.course, NOW + 10).heading).toBeGreaterThan(courseAt(rival.voyage.course, NOW).heading + 0.5);
  expect(orderRival(rival, 'anchor', NOW).controls.anchor.value).toBe(1);
  expect(orderRival(rival, 'furl', NOW).controls.sails.every(({ value }) => value === 0)).toBe(true);
});
