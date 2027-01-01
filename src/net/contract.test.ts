import { describe, expect, it } from 'vitest';
import { RANGES } from './interest';
import { hullSight } from '../atmosphere/sight';
import { advance, startVoyage } from '../controls/voyage';
import { createControls, haulSail } from '../controls/ship-controls';
import { createGear, type Gear } from '../items/crew';
import { damageFrom } from '../player/damage';
import { createBody, WORLD } from '../player/frames';
import type { Ladder } from '../player/ladder';
import { createVitals, hurtByShot } from '../player/vitals';
import { courseAt } from '../sea/ship-motion';
import { SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { buildShip } from '../ships';
import { lighthouseLit } from '../world/lighthouse';
import { START } from '../world/start';
import { postureOf, readPosition, writePosition } from './position';
import { LIMITS, mapNodes, reportVitals, seaTime, serverMs, settled, shotId, type NodeRef } from './schema';
import { toJson, toTree } from './tree';

/** Confere, com o código das specs 012, 015 e 016, que o contrato transmite o que elas produzem. */
const NOW = 31_536_000;
const m = mapNodes('aB3dE9');
const trip = <T>(ref: NodeRef<T>, value: T): T | null => ref.read(toJson(toTree(ref.write(value))));

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('contrato: $name', ({ config }) => {
  const data = buildShip(config).userData as ShipUserData;

  it('quem assume a rota segue dela sem salto', () => {
    let controls = createControls(config, data.parts.lamps.spots.length);
    controls = config.masts.reduce((at, _, mast) => haulSail(at, config.handling, mast, 1, 2, NOW), controls);
    const mine = advance(startVoyage(START, NOW), controls, data, NOW + 30).voyage;
    const read = {
      ...controls,
      sails: controls.sails.map((sail, i) => trip(m.sail(0, i), sail)!),
      yards: controls.yards.map((yard, i) => trip(m.yard(0, i), yard)!),
    };
    const theirs = advance(trip(m.voyage(0), mine)!, read, data, NOW + 90).voyage;
    const same = advance(mine, controls, data, NOW + 90).voyage;
    const [a, b] = [courseAt(same.course, NOW + 90), courseAt(theirs.course, NOW + 90)];
    expect(Math.hypot(a.x - START.x, a.z - START.z)).toBeGreaterThan(20);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.1);
  });

  it('todo posto do navio cabe nos limites do esquema', () => {
    expect(data.guns.length - 1).toBeLessThanOrEqual(LIMITS.maxCannon);
    expect(data.parts.lamps.spots.length - 1).toBeLessThanOrEqual(LIMITS.maxIndex);
    for (const { index } of data.stations) expect(index).toBeLessThanOrEqual(LIMITS.maxIndex);
  });

  it('o estado novo de baús, fogão e canhões passa inteiro', () => {
    const gear = createGear(data.stores, data.guns.length);
    const read: Gear = {
      stock: { fresh: Object.fromEntries(Object.entries(gear.stock.fresh).map(([kind, count]) => [kind, trip(m.stock(0, kind as 'ball'), count)])) as unknown as Gear['stock']['fresh'], cooked: trip(m.cooked(0), gear.stock.cooked)! },
      stove: trip(m.stove(0), gear.stove)!,
      cannons: gear.cannons.map((cannon, i) => ({ ...trip(m.aim(0, i), cannon)!, ...trip(m.charge(0, i), cannon)! })),
    };
    expect(read).toEqual(gear);
  });

  it('a escada de cada bordo é a genérica da 016', () => {
    const ladders: readonly Ladder[] = data.ladders;
    expect(ladders).toHaveLength(2);
  });
});

describe('contrato com as specs 012, 015 e 016', () => {
  it('o corpo novo vira uma amostra, no navio e no mundo', () => {
    for (const ship of [null, 2] as const) {
      const { x, y, z, yaw, pitch, vx, vy, vz, ...body } = createBody(ship === null ? WORLD.id : 'navio', 1, 2, 3, 0.5);
      const sample = readPosition(writePosition({ t: NOW, ship, posture: postureOf(body, false), x, y, z, yaw, pitch, vx, vy, vz }), NOW)!;
      expect(sample).toMatchObject({ ship, posture: 'walk' });
      expect([sample.x, sample.y, sample.z]).toEqual([expect.closeTo(1, 2), expect.closeTo(2, 2), expect.closeTo(3, 2)]);
    }
  });

  it('o dano sai da tabela da 016, uma vez por identidade de tiro', () => {
    const harm = { kind: 'ball', distance: 0.3, t: NOW, shot: shotId(4, 7) } as const;
    const once = hurtByShot(createVitals(), harm);
    expect(once.health.value).toBe(100 - damageFrom(harm));
    expect(hurtByShot(once, harm)).toEqual(once);
    expect(trip(m.vitals(1), reportVitals(once, null))!.health).toEqual(settled(m.vitals(1), reportVitals(once, null)).health);
  });

  it('o farol é um instante só, na hora do servidor', () => {
    const litAt = seaTime(trip(m.beacon, serverMs(NOW))!);
    expect(lighthouseLit(litAt, NOW + 1)).toBe(true);
    expect(lighthouseLit(litAt, NOW - 1)).toBe(false);
  });

  it('de dia o casco some a 1.600 m, até onde se escutam as velas', () => {
    const clear = { night: 0, fogEnd: 5000 };
    expect(hullSight(clear, 1500)).toBeGreaterThan(0);
    expect(hullSight(clear, RANGES.sails)).toBe(0);
  });
});
