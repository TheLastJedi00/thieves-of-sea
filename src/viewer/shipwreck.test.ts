import { PerspectiveCamera } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { STAGES } from '../damage/sinking';
import { fullStock, type Item } from '../items/items';
import { TRUCE_TIME } from '../damage/homecoming';
import { inTruce } from '../damage/truce';
import { anchorAt, sailAt } from '../controls/ship-controls';
import { HARBORS } from '../world/harbors';
import { healthAt, hurt } from '../player/vitals';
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
import { createVessel, floatVessel, freshState, placeOf, sinksAt, type Vessel } from './vessel';

const T = 31_400_000;
const FPS = 30;
const SEA = steadySea('open');
const waterAt = (x: number, z: number, t: number): number => waterHeight(SEA, x, z, t);
const objects = new Map<number, ReturnType<typeof buildShip>>();
beforeAll(() => SHIPS.forEach((config, i) => objects.set(i, buildShip(config))), 120_000);

/** Um jogador num navio de verdade, no Alto mar, e o porão cheio em `T`. */
function sinking(index: number, others: Vessel[] = []) {
  const [config, object] = [SHIPS[index], objects.get(index)!];
  const { parts, guns } = object.userData as ShipUserData;
  const own: Vessel = createVessel(object, config, 0, false, freshState(config, { lamps: parts.lamps.spots, guns }, { x: 1500, z: 1500, heading: 0.7 }, T), () => SEA);
  const wounds = new SoloDamage(own, () => own);
  const flooding = new Flooding(wounds, createWaterUniforms());
  const player = new Seafarer(new PerspectiveCamera(), new WorldFixtures([]));
  player.place(bodyAt(object, 'captain', own.frame.id), [own], T);
  const [letGo, moved, said] = [vi.fn(), vi.fn(), [] as string[]];
  const deckhand: { grip: { item: Item | null }; letGo: typeof letGo } = { grip: { item: null }, letGo };
  /** O que o banco devolve no quadro seguinte. */
  let fresh: Partial<Vessel> | null = null;
  const bench = { renew: (state: Pick<Vessel, 'controls' | 'voyage' | 'gear'>) => void (fresh = state) };
  const wreck = new Shipwreck({ player, deckhand, wounds, bench, moved, waterAt, groundAt: terrainAt, announce: (text) => said.push(text) });
  wounds.fill(own, 1, T);
  let t = T;
  const step = (): void => {
    t += 1 / FPS;
    if (fresh) Object.assign(own, fresh);
    fresh = null;
    wreck.bringBack(own, [own, ...others], t);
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
  return { own, player, wounds, deckhand, wreck, letGo, moved, said, run, now: () => t };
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

/** O porto mais perto de onde o navio dos testes afunda. */
const NEAREST = [...HARBORS].sort((a, b) => Math.hypot(a.place.x - 1500, a.place.z - 1500) - Math.hypot(b.place.x - 1500, b.place.z - 1500));

describe('volta do navio', () => {
  it.each(SHIPS.map(({ name }, i) => [name, i] as const))('%s: aos 30 s, no porto, inteiro, com o estoque básico, fundeado e em trégua', (_name, index) => {
    const { own, player, said, run, moved, wreck, now } = sinking(index);
    own.gear = { ...own.gear, stock: { fresh: { ...own.gear.stock.fresh, ball: 99, plank: 0 }, cooked: [{ kind: 'pork', cooked: 9 }] } };
    own.controls = { ...own.controls, sails: own.controls.sails.map(() => ({ value: 1, rate: 0, since: T })) };
    player.survival.vitals = hurt(player.survival.vitals, 80, 'ball', T);
    run(STAGES.back - 0.1);
    expect(own.flood!.damage.life).toBe(0);
    let deepest = Infinity;
    run(STAGES.back + 1, () => {
      // Nenhum quadro com o jogador a bordo de um navio no fundo.
      if (player.deck === own) deepest = Math.min(deepest, own.object.position.y);
    });
    expect(deepest).toBeGreaterThan(-3);
    const { place, name } = NEAREST[0];
    const at = placeOf(own, now());
    expect(Math.hypot(at.x - place.x, at.z - place.z)).toBeLessThan(0.5);
    expect(at.heading).toBeCloseTo(place.heading, 2);
    expect(own.flood!.damage).toMatchObject({ life: 1, holes: [], water: { amount: 0 } });
    expect(own.gear.stock).toEqual(fullStock(own.config.stores));
    expect([anchorAt(own.controls, now()), sailAt(own.controls, 0, now())]).toEqual([1, 0]);
    expect(own.posts.stations.length).toBeGreaterThan(10);
    expect(player.deck).toBe(own);
    expect(player.room).toBeNull();
    expect(healthAt(player.survival.vitals, now())).toBe(50);
    expect(moved).toHaveBeenCalledTimes(1);
    expect(said.at(-1)).toContain(name);
    expect(wreck).toBeDefined();
    run(STAGES.back + TRUCE_TIME - 0.5);
    expect(inTruce(own.damage, now())).toBe(true);
    run(STAGES.back + TRUCE_TIME + 0.5);
    expect(inTruce(own.damage, now())).toBe(false);
    expect(said.at(-1)).toBe('Fim da trégua');
    // Volta uma vez só, e naufraga de novo com outro aviso.
    expect(own.flood!.damage.life).toBe(1);
  });

  it('com o porto ocupado, vai ao seguinte', () => {
    const [config, object] = [SHIPS[0], objects.get(0)!];
    const { parts, guns } = object.userData as ShipUserData;
    const other = createVessel(object, config, 1, true, freshState(config, { lamps: parts.lamps.spots, guns }, NEAREST[0].place, T), () => SEA);
    const { own, run, now } = sinking(1, [other]);
    run(STAGES.back + 1);
    const at = placeOf(own, now());
    expect(Math.hypot(at.x - NEAREST[1].place.x, at.z - NEAREST[1].place.z)).toBeLessThan(0.5);
  });

  it('quem está em terra fica, e quem morreu acorda no porto depois da volta', () => {
    const ashore = sinking(0);
    const { place } = NEAREST[3];
    let spot = { x: place.x, z: place.z };
    while (terrainAt(spot.x, spot.z) < 2) spot = { x: spot.x + Math.sin(place.heading), z: spot.z - Math.cos(place.heading) };
    ashore.player.place(createBody(WORLD.id, spot.x, terrainAt(spot.x, spot.z), spot.z), [ashore.own], T);
    ashore.run(STAGES.back + 2);
    expect(ashore.own.flood!.damage.life).toBe(1);
    expect(ashore.player.deck).toBeNull();
    expect(ashore.moved).not.toHaveBeenCalled();

    const dead = sinking(0);
    dead.player.survival.vitals = hurt(dead.player.survival.vitals, 200, 'ball', T + 1);
    dead.run(STAGES.back - 0.2);
    expect(dead.player.survival.dead).toBe(true);
    dead.run(STAGES.back + 1);
    expect(dead.player.survival.dead).toBe(false);
    expect([dead.player.deck, dead.player.room]).toEqual([dead.own, 'cabin']);
  });

  it('quem mira de longe num navio em trégua o reconhece', () => {
    const { own, player, wreck, run, now } = sinking(0);
    run(STAGES.back + 5);
    const camera = new PerspectiveCamera();
    const { x, y, z } = own.object.position;
    const seen = (away: number, at: [number, number, number]) => {
      camera.position.set(x + away, y + 3, z);
      camera.lookAt(...at);
      camera.updateMatrixWorld(true);
      return wreck.sighted(camera, [own], now())?.title;
    };
    expect(seen(100, [x, y + 3, z])).toBeUndefined();
    player.deck = null;
    expect(seen(100, [x, y + 3, z])).toBe('Em trégua');
    expect(seen(100, [x, y + 40, z])).toBeUndefined();
    expect(seen(500, [x, y + 3, z])).toBeUndefined();
    own.damage = { ...own.damage!, truceUntil: null };
    expect(seen(100, [x, y + 3, z])).toBeUndefined();
  });

  it('acender uma bomba acaba com a trégua', () => {
    const { own, deckhand, run, now, said } = sinking(0);
    run(STAGES.back + 5);
    expect(inTruce(own.damage, now())).toBe(true);
    deckhand.grip = { item: { kind: 'bomb', litAt: now() } };
    run(STAGES.back + 5.2);
    expect(inTruce(own.damage, now())).toBe(false);
    expect(said.at(-1)).toBe('Fim da trégua');
  });
});
