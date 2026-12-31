import { PerspectiveCamera } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { STAGES } from '../damage/sinking';
import { NO_INPUT, NO_LOOK } from '../input/actions';
import { createWaterUniforms } from '../ocean/water-material';
import { createBody, WORLD } from '../player/frames';
import { steadySea } from '../sea/sea-state';
import { waterHeight } from '../sea/waves';
import { buildShip, SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { WorldFixtures } from '../world/fixtures';
import { terrainAt } from '../world/land';
import { bodyAt } from './first-person';
import { Flooding } from './flooding';
import { Seafarer } from './seafarer';
import { Shipwreck } from './shipwreck';
import { SoloDamage } from './solo-damage';
import { createVessel, floatVessel, freshState, sinksAt, type Vessel } from './vessel';

const T = 31_400_000;
const FPS = 30;
const SEA = steadySea('open');
const waterAt = (x: number, z: number, t: number): number => waterHeight(SEA, x, z, t);
const objects = new Map<number, ReturnType<typeof buildShip>>();
beforeAll(() => SHIPS.forEach((config, i) => objects.set(i, buildShip(config))), 120_000);

/** Um jogador num navio de verdade, no Alto mar, e o porão cheio em `T`. */
function sinking(index: number) {
  const [config, object] = [SHIPS[index], objects.get(index)!];
  const { parts, guns } = object.userData as ShipUserData;
  const own: Vessel = createVessel(object, config, 0, false, freshState(config, { lamps: parts.lamps.spots, guns }, { x: 1500, z: 1500, heading: 0.7 }, T), () => SEA);
  const wounds = new SoloDamage(own, () => own);
  const flooding = new Flooding(wounds, createWaterUniforms());
  const player = new Seafarer(new PerspectiveCamera(), new WorldFixtures([]));
  player.place(bodyAt(object, 'captain', own.frame.id), [own], T);
  const [letGo, said] = [vi.fn(), [] as string[]];
  const wreck = new Shipwreck({ player, deckhand: { letGo }, waterAt, groundAt: terrainAt, announce: (text) => said.push(text) });
  wounds.fill(own, 1, T);
  let t = T;
  const step = (): void => {
    t += 1 / FPS;
    flooding.sync([own], t);
    floatVessel(own, t);
    wreck.update(own, [own], t);
    const decks = [own].filter((ship) => t < (ship.flood?.leaveAt ?? Infinity) || ship === player.deck);
    player.update({ t, dt: 1 / FPS, read: NO_INPUT, look: NO_LOOK, post: null, burden: 'free', own, decks, fought: false, waterAt, adrift: t >= sinksAt(own) });
  };
  const run = (until: number, each: () => void = () => {}): void => {
    while (t < T + until) {
      step();
      each();
    }
  };
  return { own, player, letGo, said, run, now: () => t };
}

describe('naufrágio com o jogador a bordo', () => {
  it.each(SHIPS.map(({ name }, i) => [name, i] as const))('%s: de cada cômodo, sai nadando vivo e à tona', (_name, index) => {
    const rooms = (objects.get(index)!.userData as ShipUserData).nav.floors.map(({ id }) => id);
    for (const at of ['captain_cabin', 'hold', 'helm', ...(rooms.includes('forecastle') ? ['forecastle', 'upper_cabin'] : [])]) {
      const { own, player, letGo, said, run, now } = sinking(index);
      const spot = own.object.getObjectByName(at);
      if (!spot) continue;
      player.place(createBody(own.frame.id, spot.position.x, spot.position.y, spot.position.z), [own], T);
      run(STAGES.leave - 0.1);
      expect(player.deck).toBe(own);
      run(STAGES.leave + 0.1);
      expect(player.room).toBeNull();
      run(17);
      expect(player.deck).toBeNull();
      expect(player.body.frame).toBe(WORLD.id);
      run(STAGES.back - 1);
      const { x, y, z } = player.view.eye!;
      expect(player.body.mode).toBe('swim');
      expect(y - waterAt(x, z, now())).toBeGreaterThan(0);
      expect(player.survival.vitals.health.value).toBe(100);
      expect(letGo).toHaveBeenCalledTimes(1);
      expect(said).toHaveLength(1);
    }
  });
});
