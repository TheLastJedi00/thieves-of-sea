import { describe, expect, it } from 'vitest';
import { windAt } from '../climate/climate';
import { seabedOf } from '../controls/grounding';
import { atRest } from '../controls/work';
import { braceYards, createControls, driveAt, haulSail, helmAt, lowerSails, sailAt, steer, yardAt, type ShipControls } from '../controls/ship-controls';
import { advance, DRIFT_SPEED, startVoyage, type SailingShip, type Voyage } from '../controls/voyage';
import { courseAt, topSpeed } from '../sea/ship-motion';
import { windHeading } from '../sea/wind';
import { hullProfile } from '../ships/hull-profile';
import { bail, intact, sinksAt, strike, type Blow, type ShipDamage } from './damage';
import { HULLS, slotsOf } from './test-hulls';
import { woundsOf } from './wounds';

const SEA = seabedOf({ terrainAt: () => -200, obstaclesNear: () => [], clearanceAt: () => Infinity });
const T = 31_000_000;
let count = 0;
const blow = (over: Partial<Blow>): Blow => ({ id: `g${count++}`, source: 'ball', t: T, holes: [], masts: [], yards: [], helm: false, side: 1, ...over });

describe.each(HULLS)('O dano na rota: $name', ({ config, hull, shape }) => {
  const ship: SailingShip = { ...config, profile: hullProfile(shape, config) };
  const open: ShipControls = { ...createControls(config, 0), sails: config.masts.map(() => atRest(1)) };
  const whole = intact(hull, T);
  const drive = (damage: ShipDamage, controls = open, t = T) => driveAt(controls, config.handling, config.masts.map(() => 1), t, 'home', woundsOf(damage, hull));
  const flooded = (level: number) => bail(whole, hull, -level * hull.capacity, T);
  const turning = { ...open, helm: atRest(1) };

  it('sem dano, a rota é a mesma de antes, passo a passo', () => {
    const start = startVoyage({ x: 0, z: 0, heading: 1 }, T);
    const hurt = woundsOf(whole, hull);
    let controls = haulSail(createControls(config, 0), config.handling, 0, 1, 2, T);
    let [a, b]: Voyage[] = [start, start];
    for (let t = T; t < T + 120; t += 0.7) {
      if (t > T + 20 && controls.helm.rate === 0 && controls.helm.value === 0) controls = steer(controls, 1, t);
      [a, b] = [advance(a, controls, ship, t, SEA).voyage, advance(b, controls, ship, t, SEA, hurt).voyage];
      expect(b).toEqual(a);
    }
  });

  it('a água tira até metade da velocidade, em degraus, e 30% do giro', () => {
    expect([0, 0.5, 1].map((level) => drive(flooded(level)).speed)).toEqual([1, 0.75, 0.5]);
    expect(drive(flooded(0.33)).speed * 20 % 1).toBeCloseTo(0);
    expect(drive(flooded(1), turning).turn).toBeCloseTo(config.handling.turn * 0.7);
    expect(drive(flooded(0.5), turning).turn).toBeCloseTo(config.handling.turn * 0.85);
  });

  it('mastro caído não puxa, a verga quebrada só leva à meia vela, e o timão quebrado gira pela metade', () => {
    const masts = config.masts.length;
    const fallen = strike(whole, blow({ masts: [0, 0, 0] }), hull);
    expect(drive(fallen).speed).toBeCloseTo((masts - 1) / masts, 1);
    expect(drive(strike(whole, blow({ yards: [0] }), hull)).speed).toBeCloseTo((masts - 0.5) / masts, 1);
    expect(drive(strike(whole, blow({ helm: true }), hull), turning).turn).toBeCloseTo(config.handling.turn / 2);
  });

  it('com todos os mastros caídos, só sobra a deriva', () => {
    const damage = strike(whole, blow({ masts: config.masts.flatMap((_, i) => [i, i, i]) }), hull);
    const voyage = advance(startVoyage({ x: 0, z: 0, heading: 0 }, T), open, ship, T + 60, SEA, woundsOf(damage, hull)).voyage;
    expect(voyage.course.speed).toBe(0);
    expect(topSpeed(voyage.course, T + 60)).toBeCloseTo(DRIFT_SPEED);
  });

  it('os cabos sentem o dano: mastro caído não responde, a verga pesa o dobro e para na meia vela, e a roda também', () => {
    const { handling } = config;
    const furled = createControls(config, 0);
    const [fallen, yard, helm] = [blow({ masts: [0, 0, 0] }), blow({ yards: [0] }), blow({ helm: true })].map((it) => woundsOf(strike(whole, it, hull), hull));
    expect(haulSail(furled, handling, 0, 1, 1, T, fallen).sails[0].rate).toBe(0);
    expect(braceYards(furled, handling, 0, 1, 1, T, fallen).yards[0].rate).toBe(0);
    const turned = (wounds?: typeof yard) => yardAt(braceYards(furled, handling, 0, 1, 1, T, wounds), 0, T + 1);
    expect(turned(yard)).toBeCloseTo(turned() / 2);
    expect(helmAt(steer(furled, 1, T, helm), T + 1)).toBeCloseTo(helmAt(steer(furled, 1, T), T + 1) / 2);
    let controls = furled;
    for (let t = T; t < T + 60; t += 0.1) controls = haulSail(controls, handling, 0, 1, 1, t, yard);
    expect(sailAt(controls, 0, T + 60)).toBe(0.5);
    const cut = lowerSails(open, yard, T + 1);
    expect(sailAt(cut, 0, T + 1)).toBe(0.5);
    expect(sailAt(lowerSails(open, fallen, T + 1), 0, T + 1)).toBe(0);
    expect(lowerSails(cut, yard, T + 2)).toBe(cut);
  });

  /** Uma viagem com golpes, consertos e giro no meio, com a taxa de quadros dada. */
  const fight = (frame: number, seabed = SEA): Voyage => {
    const [a, b] = slotsOf(hull, true);
    const events: [number, (damage: ShipDamage, t: number) => ShipDamage][] = [
      [5.23, (d, t) => strike(d, blow({ id: 'um', t, holes: [a, b] }), hull)],
      [17, (d, t) => strike(d, blow({ id: 'dois', t, yards: [0], helm: true }), hull)],
      [33.33, (d, t) => bail(d, hull, 6, t)],
      [48.1, (d, t) => strike(d, blow({ id: 'tres', t, masts: [0, 0, 0] }), hull)],
    ];
    const controls = steer(open, 1, T);
    let [damage, voyage] = [whole, startVoyage({ x: 0, z: 0, heading: windHeading(windAt(0, 0, T)) }, T)];
    let next = 0;
    const to = (t: number) => (voyage = advance(voyage, controls, ship, t, seabed, woundsOf(damage, hull)).voyage);
    for (let past = 0; past <= 60; past += frame) {
      while (next < events.length && events[next][0] <= past) {
        const [at, change] = events[next++];
        to(T + at);
        damage = change(damage, T + at);
      }
      to(T + past);
    }
    return to(T + 60);
  };

  it('a rota com dano não depende da taxa de quadros', () => {
    const smooth = fight(1 / 144);
    for (const frame of [1 / 60, 1 / 20, 0.37, 2.9]) expect(fight(frame)).toEqual(smooth);
    const sound = advance(startVoyage({ x: 0, z: 0, heading: windHeading(windAt(0, 0, T)) }, T), steer(open, 1, T), ship, T + 60, SEA).voyage;
    expect(courseAt(sound.course, T + 60)).not.toEqual(courseAt(smooth.course, T + 60));
  });

  it('nem a de um navio encalhado', () => {
    const shoal = seabedOf({ terrainAt: () => -config.hull.draft, obstaclesNear: () => [], clearanceAt: () => 0 });
    const stuck = fight(1 / 60, shoal);
    expect(stuck.aground).not.toBeNull();
    expect(fight(1.3, shoal)).toEqual(stuck);
  });

  it('com o porão cheio, o navio perde a velocidade em 4 s, e o timão não o vira mais', () => {
    const sunk = woundsOf(bail(whole, hull, -hull.capacity, T + 30), hull);
    const start = startVoyage({ x: 0, z: 0, heading: windHeading(windAt(0, 0, T)) }, T);
    const sailing = advance(start, turning, ship, T + 30, SEA, woundsOf(whole, hull)).voyage;
    const speedOf = (voyage: Voyage, t: number) => Math.hypot(courseAt(voyage.course, t + 0.05).x - courseAt(voyage.course, t).x, courseAt(voyage.course, t + 0.05).z - courseAt(voyage.course, t).z) / 0.05;
    expect(speedOf(sailing, T + 30)).toBeGreaterThan(1);
    const { voyage } = advance(sailing, turning, ship, T + 40, SEA, sunk);
    // A água é ouvida a cada segundo cheio.
    expect(speedOf(voyage, T + 35.1)).toBeLessThanOrEqual(DRIFT_SPEED + 1e-6);
    expect([voyage.course.speed, voyage.course.turn]).toEqual([0, 0]);
  });

  it('com o porão enchendo, a velocidade cai em degraus até o fundo', () => {
    const damage = strike(whole, blow({ holes: slotsOf(hull, true).slice(0, 2) }), hull);
    const end = sinksAt(damage, hull)!;
    const at = (t: number) => drive(damage, open, t).speed;
    let last = 1;
    for (let t = T; t <= end; t += 0.5) {
      expect(at(t)).toBeLessThanOrEqual(last);
      last = at(t);
    }
    expect(last).toBe(0.5);
  });
});
