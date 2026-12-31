import { describe, expect, it } from 'vitest';
import { windAt } from '../climate/climate';
import type { Impact, Shot, Strike } from '../combat/flight';
import type { Grounding } from '../controls/grounding';
import { VOYAGE_TICK } from '../controls/voyage';
import { steadySea } from '../sea/sea-state';
import { slamsAt, type Slam, type SlamShip } from '../sea/slam';
import { windHeading } from '../sea/wind';
import { buildShip } from '../ships';
import { SLAM_ANCHORS } from '../ships/parts/slam-points';
import { rigTargets } from '../ships/rig-targets';
import { STORM } from './balance';
import { intact, patch, strike, type ShipDamage } from './damage';
import { blackBlow, blastBlow, blowKey, groundBlow, lastBlow, shotBlow, stormBlow, type Rigged } from './sources';
import { HULLS, slotsOf } from './test-hulls';

const T = 31_000_000;
const shot: Shot = { id: '3-12', ammo: 'ball', t: T, position: { x: 0, y: 0, z: 0 }, velocity: { x: 70, y: 0, z: 0 }, explodesAt: null };
const landing = (on: Partial<Strike>, explodes = false, more: { thrown?: boolean; from?: string } = {}) => {
  const strike: Strike = { ship: 'alvo', part: 'hull', index: 0, point: { x: 1, y: 0, z: 0 }, toward: -1, ...on };
  const impact: Impact = { kind: 'hull', t: T + 1, position: strike.point, explodes, ship: strike.ship, strike, soil: null };
  return { shot, impact, thrown: false, from: 'outro', ...more };
};

describe.each(HULLS)('Origens dos golpes: $name', ({ hull, config, shape }) => {
  const whole = intact(hull, T);
  const rig: Rigged = { targets: rigTargets(config, shape), state: { angle: () => 0 } };
  const low = slotsOf(hull, true, 1);
  const { position } = hull.slots[low[0]];
  const point = { x: 3, y: 0.1, z: position.z };

  it('a bala abre um furo; a bomba, os dois mais próximos do bordo', () => {
    const ball = shotBlow(hull, whole, rig, landing({ point }))!;
    expect(ball).toMatchObject({ source: 'ball', holes: [low[0]], masts: [], side: -1, t: T + 1 });
    const bomb = shotBlow(hull, whole, rig, landing({ point }, true))!;
    expect(bomb.source).toBe('bomb');
    expect(bomb.holes).toHaveLength(2);
    expect(bomb.holes).toContain(low[0]);
    expect(bomb.holes.every((i) => hull.slots[i].side === 1)).toBe(true);
  });

  it('a identidade leva lugar, sequência e instante do disparo', () => {
    const one = shotBlow(hull, whole, rig, landing({ point }))!;
    const other = shotBlow(hull, whole, rig, { ...landing({ point }), shot: { ...shot, t: T + 0.5 } })!;
    expect(one.id).toMatch(/^3-12:/);
    expect(other.id).not.toBe(one.id);
    const once = strike(whole, one, hull);
    expect(strike(once, shotBlow(hull, once, rig, landing({ point }))!, hull)).toBe(once);
  });

  it('acima do convés e nas pontas, a bala só tira lascas, e o que se arremessa sem pavio também', () => {
    expect(shotBlow(hull, whole, rig, landing({ point: { ...point, y: hull.deckAt(point.z) + 0.1 } }))).toBeNull();
    expect(shotBlow(hull, whole, rig, landing({ point: { x: 0.2, y: 0.5, z: shape.z(0) } }))).toBeNull();
    expect(shotBlow(hull, whole, rig, landing({ point }, false, { thrown: true }))).toBeNull();
  });

  it('mastro, verga e timão: a bala quebra a peça em que para, e a bomba, tudo a 2,5 m', () => {
    expect(shotBlow(hull, whole, rig, landing({ part: 'mast', index: 0 }))).toMatchObject({ masts: [0], yards: [], helm: false, holes: [] });
    expect(shotBlow(hull, whole, rig, landing({ part: 'yard', index: 0 }))).toMatchObject({ masts: [], yards: [0] });
    expect(shotBlow(hull, whole, rig, landing({ part: 'helm' }))).toMatchObject({ masts: [], yards: [], helm: true });
    const { yard, z } = rig.targets.masts[0];
    const joint = { x: 0, y: yard.a.y, z };
    expect(shotBlow(hull, whole, rig, landing({ part: 'mast', point: joint }, true))).toMatchObject({ masts: [0], yards: [0], holes: [] });
  });

  it('a bomba a bordo abre as vagas a até 2,5 m, dos dois bordos, no próprio navio', () => {
    const near = { ...position, x: position.x - 1 };
    const blow = blastBlow(hull, whole, rig, 'x', T, near)!;
    expect(blow.holes[0]).toBe(low[0]);
    expect(blow.holes.length).toBeLessThanOrEqual(2);
    for (const i of blow.holes) expect(Math.hypot(hull.slots[i].position.x - near.x, hull.slots[i].position.y - near.y, hull.slots[i].position.z - near.z)).toBeLessThanOrEqual(2.5);
    expect(shotBlow(hull, whole, rig, landing({ point: near }, true, { thrown: true, from: 'alvo' }))!.holes).toEqual(blow.holes);
    expect(blastBlow(hull, whole, rig, 'x', T, { x: 0, y: 30, z: 60 })).toBeNull();
  });

  it('choques: limites de velocidade, bordo e um golpe a cada 10 s', () => {
    const shock = (kind: 'bottom' | 'obstacle' | 'ship', speed: number, t = T): Grounding => ({ t, kind, speed, strength: 1, point: { x: -1, y: -1, z: shape.z(0.98) }, normal: { x: 1, y: 0, z: 0 } });
    const holes = (...args: Parameters<typeof shock>) => groundBlow(hull, whole, shock(...args))?.holes ?? [];
    expect([1.99, 2, 4.49, 4.5, 7].map((v) => holes('obstacle', v).length)).toEqual([0, 1, 1, 2, 2]);
    expect([2, 4.49, 4.5, 7].map((v) => holes('bottom', v).length)).toEqual([0, 0, 1, 1]);
    expect(holes('ship', 7)).toEqual([]);
    for (const i of holes('obstacle', 7)) expect(hull.slots[i]).toMatchObject({ side: -1, low: true });
    const hit = strike(whole, groundBlow(hull, whole, shock('obstacle', 3))!, hull);
    expect(groundBlow(hull, hit, shock('obstacle', 7, T + 9.9))).toBeNull();
    expect(groundBlow(hull, hit, shock('obstacle', 7, T + 10.05))).not.toBeNull();
  });

  it('Tempestade: um furo alto a cada 45 s, com até 3 abertos', () => {
    const points = [{ x: 0, y: 0, z: shape.z(1) }, { x: 1, y: 0, z: shape.z(0.88) }, { x: -1, y: 0, z: shape.z(0.88) }];
    const slam = (tick: number, strength = 0.5, at = 2): Slam => ({ point: at, tick, strength, seed: 3 });
    const tick = Math.round(T / VOYAGE_TICK);
    expect(stormBlow(hull, whole, [slam(tick)], points, 0.49)).toBeNull();
    expect(stormBlow(hull, whole, [slam(tick, 0.49)], points, 1)).toBeNull();
    expect(stormBlow(hull, whole, [], points, 1)).toBeNull();
    let damage = whole;
    const opened: number[] = [];
    for (let k = tick; k < tick + 300 / VOYAGE_TICK; k++) {
      const blow = stormBlow(hull, damage, [slam(k, 0.6, k % 3)], points, 1);
      if (!blow) continue;
      opened.push(k);
      damage = strike(damage, blow, hull);
      if (opened.length === 1) expect(hull.slots[blow.holes[0]].low).toBe(false);
    }
    expect(opened.map((k) => k - tick)).toEqual([0, 900, 1800]);
    damage = patch(damage, hull, damage.holes[0].slot, damage.water.since);
    expect(stormBlow(hull, damage, [slam(tick + 6000)], points, 1)).not.toBeNull();
  });

  it('Águas Negras: um a cada 5 s, dois a partir da metade da faixa, baixos primeiro e em bordos alternados', () => {
    const run = (border: number) => {
      let damage: ShipDamage = whole;
      const blows: number[][] = [];
      for (let tick = 0; tick < 20 * 100; tick++) {
        const blow = blackBlow(hull, damage, border, tick, 30);
        if (!blow) continue;
        blows.push([tick, ...blow.holes]);
        // A água não conta aqui: só a ordem das vagas.
        damage = { ...strike(damage, { ...blow, t: T }, hull), water: whole.water };
      }
      return blows;
    };
    expect(run(0)).toEqual([]);
    const single = run(0.1);
    expect(single.slice(0, 3).map(([tick]) => tick)).toEqual([130, 230, 330]);
    const order = single.map(([, slot]) => hull.slots[slot]);
    const lows = slotsOf(hull, true).length;
    expect(order.slice(0, lows).every(({ low }) => low)).toBe(true);
    expect(order.slice(0, 4).map(({ side }) => side)).toEqual([-1, 1, -1, 1]);
    const double = run(0.5);
    expect(double[0]).toHaveLength(3);
    expect(new Set(double[0].slice(1).map((i) => hull.slots[i].side)).size).toBe(2);
  });
});

describe('memória dos golpes', () => {
  it('o último instante de uma origem sai das identidades', () => {
    const recent = [blowKey('storm', 900), blowKey('ram', 1000, '0-1'), blowKey('ram', 1100, '0-2'), '3-12:abc', blowKey('storm', 1200)];
    expect(lastBlow({ recent }, 'storm')).toBeCloseTo(60);
    expect(lastBlow({ recent }, 'ram', '0-1')).toBeCloseTo(50);
    expect(lastBlow({ recent }, 'ram')).toBeCloseTo(55);
    expect(lastBlow({ recent }, 'ground')).toBe(-Infinity);
  });
});

/** 10 minutos de Tempestade: batidas do casco fortes o bastante para furar, com o mar vindo de onde se pede. */
function slamsIn(config: (typeof HULLS)[number]['config'], against: boolean): number {
  const sea = steadySea('storm');
  const ship = buildShip(config);
  const points = SLAM_ANCHORS.map((name) => ship.getObjectByName(name)!.position);
  const wind = windHeading(windAt(0, 0, 300));
  const target: SlamShip = { key: 'x', hull: { length: config.hull.length, beam: config.hull.beam, lag: config.motion.lag }, points, course: { x: 0, z: 0, heading: against ? wind + Math.PI : wind, fromSpeed: config.motion.speed, speed: config.motion.speed, startedAt: 0 } };
  let count = 0;
  for (let tick = 0; tick < 600 / VOYAGE_TICK; tick++) count += slamsAt(target, sea, tick).filter(({ strength }) => strength >= STORM.strength).length;
  return count;
}

describe.each(HULLS)('Mar de popa: $name', ({ config }) => {
  it('correr com as ondas não fura; de proa, sim', () => {
    expect(slamsIn(config, false)).toBe(0);
    expect(slamsIn(config, true)).toBeGreaterThan(0);
  }, 60_000);
});
