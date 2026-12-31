import { describe, expect, it } from 'vitest';
import { IDLE_CANNON } from '../combat/cannon';
import { createBody, WORLD, type Body } from '../player/frames';
import { createVitals, healthAt, hurt } from '../player/vitals';
import { SHIPS } from '../ships';
import { shipModel } from '../ships/ship-model';
import { HARBORS } from '../world/harbors';
import { terrainAt } from '../world/land';
import { intact, strike, type Blow, type ShipDamage } from './damage';
import { damagedHull } from './hull';
import { endTruce, harborFor, isArmed, isRescued, renewed, revived, SAVED_HEALTH, TRUCE_TIME } from './homecoming';
import { inTruce } from './truce';

const T = 31_400_000;
const hullOf = (config: (typeof SHIPS)[number]) => damagedHull(config, shipModel(config).shape, shipModel(config).layout);
const hull = hullOf(SHIPS[0]);
const blow = (id: string, source: Blow['source'], t: number): Blow => ({ id, source, t, holes: [0], masts: [0], yards: [0], helm: true, side: 1 });

describe('porto da volta', () => {
  it('é o mais perto do naufrágio', () => {
    for (const { id, place } of HARBORS) expect(harborFor({ x: place.x + 90, z: place.z - 40 }, []).id).toBe(id);
    expect(HARBORS).toHaveLength(10);
  });

  it('com outro navio a menos de 60 m do porto, é o seguinte', () => {
    const from = { x: 700, z: -300 };
    const near = [...HARBORS].sort((a, b) => Math.hypot(a.place.x - from.x, a.place.z - from.z) - Math.hypot(b.place.x - from.x, b.place.z - from.z));
    const beside = (i: number, away: number) => ({ x: near[i].place.x + away, z: near[i].place.z });
    expect(harborFor(from, [beside(0, 59)])).toBe(near[1]);
    expect(harborFor(from, [beside(0, 61)])).toBe(near[0]);
    expect(harborFor(from, [beside(0, 0), beside(1, 30)])).toBe(near[2]);
    // Com todos ocupados, ele volta assim mesmo.
    expect(harborFor(from, HARBORS.map(({ place }) => place))).toBe(near[0]);
  });
});

describe('navio que volta', () => {
  it('vem inteiro e seco, noutra geração, e serve de JSON', () => {
    for (const config of SHIPS) {
      const its = hullOf(config);
      const wrecked = strike(strike(intact(its, T, 3), blow('a:1', 'ball', T), its), blow('a:2', 'bomb', T + 1), its);
      const back = renewed(wrecked, its, T + 200);
      expect(back).toEqual(intact(its, T + 200, 4, T + 200 + TRUCE_TIME));
      expect(JSON.parse(JSON.stringify(back))).toEqual(back);
    }
  });

  it('a trégua poupa de tiros e colisões por 60 s, mas não do mar', () => {
    const back = renewed(intact(hull, T), hull, T);
    for (const source of ['ball', 'bomb', 'ram'] as const) {
      expect(strike(back, blow('b', source, T + TRUCE_TIME - 0.1), hull)).toBe(back);
      expect(strike(back, blow('b', source, T + TRUCE_TIME), hull)).not.toBe(back);
    }
    for (const source of ['ground', 'storm', 'black'] as const) expect(strike(back, blow('b', source, T + 1), hull).holes).toHaveLength(1);
    expect([inTruce(back, T), inTruce(back, T + 59.9), inTruce(back, T + 60), inTruce(null, T), inTruce(intact(hull, T), T)]).toEqual([true, true, false, false, false]);
  });

  it('acender um canhão ou uma bomba acaba com ela', () => {
    const back = renewed(intact(hull, T), hull, T);
    const ended = endTruce(back, hull, T + 5);
    expect(inTruce(ended, T + 5)).toBe(false);
    expect(strike(ended, blow('b', 'ball', T + 6), hull).holes).toHaveLength(1);
    expect(endTruce(ended, hull, T + 7)).toBe(ended);
    const ball = { load: { ammo: { kind: 'ball', litAt: null }, since: T } } as const;
    expect(isArmed([IDLE_CANNON, { ...IDLE_CANNON, ...ball }], [null])).toBe(false);
    expect(isArmed([{ ...IDLE_CANNON, ...ball, fuseAt: T }], [null])).toBe(true);
    expect(isArmed([], [{ kind: 'bomb', litAt: null }])).toBe(false);
    expect(isArmed([], [null, { kind: 'bomb', litAt: T }])).toBe(true);
  });
});

describe('quem volta com o navio', () => {
  const wreck = { x: 700, z: -300 };
  const swimmer = (away: number): Body => ({ ...createBody(WORLD.id, wreck.x + away, -1, wreck.z), mode: 'swim', grounded: false });
  const saved = (body: Body): boolean => isRescued(body, 'ship-0', wreck, terrainAt);

  it('quem está a bordo ou na água a até 200 m; em terra ou noutro navio, fica', () => {
    expect(saved(createBody('ship-0', 0, 1, 0))).toBe(true);
    expect([saved(swimmer(0)), saved(swimmer(199)), saved(swimmer(201))]).toEqual([true, true, false]);
    expect(saved({ ...swimmer(20), mode: 'dive' })).toBe(true);
    expect(saved({ ...swimmer(20), mode: 'air' })).toBe(true);
    expect(saved({ ...swimmer(20), mode: 'walk', grounded: true })).toBe(false);
    expect(saved({ ...swimmer(20), frame: 'ship-1' })).toBe(false);
  });

  it('volta com pelo menos 50 de vida', () => {
    const weak = hurt(createVitals(), 80, 'ball', T);
    expect(healthAt(revived(weak, T + 1), T + 1)).toBe(SAVED_HEALTH);
    const fit = hurt(createVitals(), 30, 'ball', T);
    expect(healthAt(revived(fit, T + 1), T + 1)).toBe(70);
    const dead: ShipDamage | object = hurt(createVitals(), 200, 'ball', T);
    expect(revived(dead as ReturnType<typeof createVitals>, T + 1)).toBe(dead);
  });
});
