import { describe, expect, it } from 'vitest';
import { launchFrom } from '../combat/flight';
import { Projectiles } from '../combat/projectiles';
import { BOMB_FUSE, IDLE_CANNON } from '../combat/cannon';
import { IDLE_OPERATOR, letGoPosts, operate, type Hands } from '../controls/operator';
import { createControls, helmAt, sailAt } from '../controls/ship-controls';
import { NO_ACTIONS } from '../input/actions';
import { createGear, dropAll, EMPTY_GRIP, KIT_GRIP } from '../items/crew';
import { freshItem } from '../items/items';
import { buildShip, SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { shipHost } from '../ships/ship-host';
import { landSpaceOf } from '../world/land-space';
import type { Object3D, Vector3 } from 'three';
import { stepBody, type Surroundings } from './body';
import { DEATH_FADE, deathScreen, goesLimp, LIMP, respawnPlace, RESPAWN_TIME, wakesUp } from './death';
import { createBody, type Body, type Frame } from './frames';
import type { Ladder } from './ladder';
import { stepVitals } from './life';
import { EYE_HEIGHT, STEP_TIME } from './player';
import { breathAt, createVitals, healthAt, hurt } from './vitals';

const T = 31_400_000;
const land = landSpaceOf({ terrainAt: (x) => (x > 200 ? 1 : -30), slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) });
const ladder: Ladder = { id: 'cais', foot: { x: 300, y: 1, z: 0 }, top: { x: 300, y: 6, z: 0 }, out: { x: 0, y: 0, z: 1 }, landing: { x: 300, y: 5, z: -0.6 } };
const ships = SHIPS.map((config) => {
  const object: Object3D = buildShip(config);
  const data = object.userData as ShipUserData;
  const anchor = object.getObjectByName('captain_cabin')!;
  /** Em marcha, rolado, longe da origem. */
  const frame: Frame = { id: data.id, poseAt: (t) => ({ x: 40, y: 0.3, z: -7 * (t - T), heading: 0.4, pitch: 0.03, roll: 0.15 }) };
  return { config, data, frame, berth: { position: anchor.position, direction: anchor.userData.direction as Vector3 } };
});

describe('tela da morte', () => {
  it('escurece em 1 s, diz a causa e acorda depois de 6 s', () => {
    const dead = hurt(createVitals(), 100, 'drown', T);
    expect(deathScreen(createVitals(), T)).toBeNull();
    expect(deathScreen(dead, T)).toEqual({ dark: 0, notice: 'Você se afogou' });
    expect(deathScreen(dead, T + DEATH_FADE / 2)!.dark).toBeCloseTo(0.5);
    expect(deathScreen(dead, T + 5)!.dark).toBe(1);
    expect(deathScreen(hurt(createVitals(), 100, 'lava', T), T)!.notice).toBe('A lava levou você');
    expect(wakesUp(createVitals(), T)).toBe(false);
    expect(wakesUp(dead, T + RESPAWN_TIME - 0.01)).toBe(false);
    expect(wakesUp(dead, T + RESPAWN_TIME)).toBe(true);
  });
});

describe.each(ships.map((s) => [s.config.name, s] as const))('morte e volta: %s', (_, { data, frame, berth }) => {
  const around: Surroundings = { land, waterAt: () => 0, hosts: [shipHost(data, frame)], ladders: [ladder] };
  const step = (body: Body, seconds: number, from: number) => {
    let vitals = hurt(createVitals(), 100, 'bomb', from);
    for (let i = 1; i <= Math.round(seconds / STEP_TIME); i++) {
      const next = stepBody(body, LIMP, around, from + i * STEP_TIME);
      body = next.body;
      vitals = stepVitals(vitals, next, around, from + i * STEP_TIME);
    }
    return { body, vitals };
  };

  it('acorda na sala do capitão, onde o navio estiver, em pé, com vida e fôlego cheios', () => {
    const { body } = step(respawnPlace({ frame: data.id, berth }), 2, T + 500);
    expect(body).toMatchObject({ frame: data.id, mode: 'walk', grounded: true });
    expect(data.roomAt(body)).toBe('cabin');
    expect(Math.hypot(body.x - berth.position.x, body.z - berth.position.z)).toBeLessThan(1e-6);
    expect([healthAt(createVitals(), T), breathAt(createVitals(), T)]).toEqual([100, 30]);
  });

  it('de qualquer modo em que se morra, o corpo larga tudo e a morte fica como foi', () => {
    const cabin = respawnPlace({ frame: data.id, berth });
    const modes: Body[] = [
      cabin,
      { ...cabin, y: cabin.y + 0.3, mode: 'air', grounded: false, vy: 1 },
      { ...cabin, mode: 'ladder', ladder: data.ladders[0].id, rung: 1, grounded: false },
      createBody('world', 260, 1, 0),
      { ...createBody('world', 260, 9, 0), mode: 'air', grounded: false },
      { ...createBody('world', 100, -EYE_HEIGHT, 90), mode: 'swim', grounded: false },
      { ...createBody('world', 100, -9, 90), mode: 'dive', grounded: false },
      { ...createBody('world', 300, 2, 0.35), mode: 'ladder', ladder: 'cais', rung: 2, grounded: false },
      { ...createBody('world', 260, 1, 0), mode: 'air', grounded: false, vault: { x: 260, y: 2, z: -0.5, steps: 20 } },
    ];
    for (const start of modes) {
      const { body, vitals } = step(goesLimp(start), RESPAWN_TIME, T);
      expect(body.mode, start.mode).not.toBe('ladder');
      expect(vitals.death).toEqual({ t: T, cause: 'bomb' });
      expect(Number.isFinite(body.x + body.y + body.z)).toBe(true);
    }
  });
});

describe('o que cai das mãos', () => {
  const gear = createGear({ meat: 1, ball: 1, bomb: 1, plank: 1 }, 2);
  const world = { waterAt: () => 0, strikeAt: () => null, groundAt: () => null };
  const drop = (item: Parameters<Projectiles['launch']>[1], explodesAt: number | null) => {
    const flying = new Projectiles();
    const start = launchFrom(() => ({ x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 }), { x: 0, y: 40, z: 0 }, { x: 0, y: 0, z: 0 }, 0, T);
    flying.launch({ id: 'x-0', ammo: 'bomb', ...start, explodesAt }, item, { from: 'mine', crew: 'mine', by: 0, thrown: true });
    return flying.advance(T + 10, () => world)[0].impact;
  };

  it('a bala cai no lugar da morte, o recolhido se perde, e voltam os itens iniciais', () => {
    const eating = { station: { kind: 'eat', index: 0, frame: 'hands' }, startedAt: T, duration: 1.5 } as const;
    expect(dropAll(gear, { ...EMPTY_GRIP, item: freshItem('ball') }, 0.3, T)).toEqual({ gear, grip: KIT_GRIP, events: [{ kind: 'dropped', item: freshItem('ball'), t: T }] });
    expect(dropAll(gear, { ...EMPTY_GRIP, item: freshItem('pork'), eating }, 0.3, T)).toEqual({ gear, grip: KIT_GRIP, events: [] });
    expect(dropAll(gear, { ...EMPTY_GRIP, menu: { chest: 'food', index: 0 } }, 0.3, T)).toEqual({ gear, grip: KIT_GRIP, events: [] });
  });

  it('a bomba acesa cai acesa e segue o próprio pavio', () => {
    const lit = { kind: 'bomb', litAt: T - 7 } as const;
    expect(dropAll(gear, { ...EMPTY_GRIP, item: lit }, 0.3, T).events).toEqual([{ kind: 'dropped', item: lit, t: T }]);
    expect(drop(lit, lit.litAt + BOMB_FUSE)).toMatchObject({ kind: 'air', explodes: true, t: T + 1 });
    expect(drop(freshItem('bomb'), null)).toMatchObject({ kind: 'water', explodes: false });
  });

  it('o canhão fica apontado para onde estava', () => {
    const turning = { ...gear, cannons: [IDLE_CANNON, { ...IDLE_CANNON, yaw: { value: 0, dir: 1, since: T - 0.5 } as const }] };
    const { gear: left, grip } = dropAll(turning, { ...EMPTY_GRIP, gun: 1 }, 0.3, T);
    expect(grip).toEqual(KIT_GRIP);
    expect(left.cannons[1].yaw).toMatchObject({ dir: 0, since: T });
    expect(left.cannons[1].yaw.value).toBeGreaterThan(0.1);
  });
});

describe('postos largados', () => {
  const { config } = ships[2];
  const work = (hands: Partial<Hands>, from = IDLE_OPERATOR) => operate(from, createControls(config, 0), config.handling, { target: null, actions: NO_ACTIONS, moveX: 0, people: 1, ...hands }, T);
  const pull = { ...NO_ACTIONS, interact: { held: true, pressed: true } };

  it('a corda, o timão e o mapa ficam onde estão', () => {
    const sail = work({ target: { kind: 'sail', index: 1 }, actions: pull });
    const left = letGoPosts(sail.operator, sail.controls, config.handling, [], T + 3);
    expect(left.operator).toEqual(IDLE_OPERATOR);
    expect(sailAt(left.controls, 1, T + 90)).toBe(sailAt(sail.controls, 1, T + 3));

    const helm = work({ moveX: 1 }, { ...IDLE_OPERATOR, steering: true });
    const free = letGoPosts(helm.operator, helm.controls, config.handling, [], T + 1);
    expect(free.operator).toEqual(IDLE_OPERATOR);
    expect(helmAt(free.controls, T + 90)).toBe(helmAt(helm.controls, T + 1));
    expect(helmAt(free.controls, T + 90)).not.toBe(0);

    const { controls } = work({});
    expect(letGoPosts({ ...IDLE_OPERATOR, reading: true }, controls, config.handling, [], T)).toEqual({ operator: IDLE_OPERATOR, controls });
  });
});
