import { Euler, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LIVE_SEA, steadySea } from '../sea/sea-state';
import { shipPose, type ShipPose } from '../sea/ship-motion';
import { SEA_STATES, waterHeight } from '../sea/waves';
import { AIM_SPEED, aim, aimOf, BOMB_FUSE, ELEVATION, FUSE_TIME, IDLE_CANNON, isBusy, lightFuse, load, LOAD_TIME, RECOIL, recoilAt, settle } from './cannon';
import { advanceFlight, flightAt, launch, launchFrom, MUZZLE_SPEED, toShip, toWorld, type Shot, type World } from './flight';

const DEGREE = Math.PI / 180;
const TRAVERSE = 20 * DEGREE;
const BALL = { kind: 'ball', litAt: null } as const;

describe('canhão', () => {
  it('faz o ciclo: carrega, aponta, acende, atira, recua e recarrega', () => {
    let c = load(IDLE_CANNON, BALL, 0)!;
    expect(lightFuse(c, 0.5)).toBeNull(); // a bala ainda está entrando
    c = aim(c, TRAVERSE, 1, 1, 1);
    c = aim(c, TRAVERSE, 0, 0, 1.5);
    expect(aimOf(c, TRAVERSE, 9)).toEqual({ yaw: AIM_SPEED / 2, pitch: AIM_SPEED / 2 });
    c = lightFuse(c, 2)!;
    expect(settle(c, 2 + FUSE_TIME - 0.01).outcome).toBeNull();
    const { cannon, outcome } = settle(c, 5);
    expect(outcome).toEqual({ kind: 'shot', t: 2 + FUSE_TIME, ammo: BALL });
    expect(settle(cannon, 9).outcome).toBeNull();
    expect(load(cannon, BALL, 4)).toBeNull();
    expect(load(cannon, BALL, 2 + FUSE_TIME + RECOIL.time)).not.toBeNull();
    expect(aimOf(cannon, TRAVERSE, 9).yaw).toBeCloseTo(AIM_SPEED / 2);
  });

  it('não acende vazio, não carrega duas vezes nem com o pavio aceso', () => {
    expect(lightFuse(IDLE_CANNON, 0)).toBeNull();
    const c = load(IDLE_CANNON, BALL, 0)!;
    expect(load(c, BALL, 5)).toBeNull();
    const lit = lightFuse(c, LOAD_TIME)!;
    expect(isBusy(lit, 1.2)).toBe(true);
    expect(lightFuse(lit, 1.5)).toBeNull();
  });

  it('a mira para nos limites', () => {
    const up = aim(IDLE_CANNON, TRAVERSE, 1, 1, 0);
    expect(aimOf(up, TRAVERSE, 60)).toEqual({ yaw: TRAVERSE, pitch: ELEVATION.max });
    const down = aim(up, TRAVERSE, -1, -1, 60);
    expect(aimOf(down, TRAVERSE, 60)).toEqual({ yaw: TRAVERSE, pitch: ELEVATION.max });
    expect(aimOf(down, TRAVERSE, 120)).toEqual({ yaw: -TRAVERSE, pitch: ELEVATION.min });
  });

  it('a bomba esquecida no canhão explode dentro dele', () => {
    const c = load(IDLE_CANNON, { kind: 'bomb', litAt: 0 }, 5)!;
    expect(settle(c, BOMB_FUSE).outcome).toMatchObject({ kind: 'burst', t: BOMB_FUSE });
    expect(settle(lightFuse(c, 6.2)!, 20).outcome).toMatchObject({ kind: 'shot', t: 7.7 });
    expect(settle(lightFuse(c, 7)!, 20).outcome).toMatchObject({ kind: 'burst', t: BOMB_FUSE });
  });

  it('recua sem saltos e volta', () => {
    const c = { ...IDLE_CANNON, firedAt: 10 };
    expect(recoilAt(c, 9)).toBe(0);
    expect(Math.max(...Array.from({ length: 300 }, (_, i) => recoilAt(c, 10 + i / 100)))).toBeCloseTo(RECOIL.distance, 2);
    expect(recoilAt(c, 10 + RECOIL.time)).toBe(0);
    for (let t = 10; t < 12.1; t += 0.005) expect(Math.abs(recoilAt(c, t + 0.005) - recoilAt(c, t))).toBeLessThan(0.05);
  });
});

const CALM: World = { waterAt: () => 0, strikeAt: () => null, groundAt: () => null };
const FLAT: ShipPose = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 };
const fire = (elevation: number, poseAt: (t: number) => ShipPose = () => FLAT, explodesAt: number | null = null, y = 1.75): Shot => ({
  id: 'a',
  ammo: explodesAt === null ? 'ball' : 'bomb',
  explodesAt,
  ...launchFrom(poseAt, { x: 0, y, z: 0 }, { x: Math.cos(elevation), y: Math.sin(elevation), z: 0 }, MUZZLE_SPEED, 0),
});
const land = (shot: Shot, world = CALM) => advanceFlight(launch(shot), 60, world).impact!;

describe('voo', () => {
  it.each([[0, 40], [5, 95], [10, 150], [15, 195]])('a %i° cai a cerca de %i m', (degrees, range) => {
    const impact = land(fire(degrees * DEGREE));
    expect(impact.kind).toBe('water');
    expect(Math.abs(impact.position.x - range)).toBeLessThan(6);
    expect(impact.t).toBeLessThan(3.8);
  });

  it('com o navio andando, a bala o acompanha no começo e fica para trás no fim', () => {
    const shot = fire(15 * DEGREE, (t) => ({ ...FLAT, z: -7 * t }));
    const { t, position } = land(shot);
    expect(position.z).toBeLessThan(-15);
    const behind = position.z - -7 * t;
    expect(behind).toBeGreaterThan(4);
    expect(behind).toBeLessThan(5.5);
  });

  it('o impacto não depende da taxa de quadros', () => {
    const sea = steadySea('storm');
    const world: World = { waterAt: (x, z, t) => waterHeight(sea, x, z, t), strikeAt: () => null, groundAt: () => null };
    const shot = fire(8 * DEGREE);
    const once = land(shot, world);
    for (const fps of [13, 60, 144]) {
      let flight = launch(shot);
      for (let t = 0; ; t += 1 / fps) {
        const next = advanceFlight(flight, t, world);
        flight = next.flight;
        if (!next.impact) continue;
        expect(next.impact).toEqual(once);
        break;
      }
    }
  });

  it.each(SEA_STATES.map((s) => s.id))('no mar %s, o impacto fica na superfície das ondas', (id) => {
    const sea = steadySea(id);
    const waterAt = (x: number, z: number, t: number) => waterHeight(sea, x, z, t);
    for (const e of [-5, 0, 5, 15]) {
      const { position: p, t, kind } = land(fire(e * DEGREE, undefined, null, 4), { waterAt, strikeAt: () => null, groundAt: () => null });
      expect(kind).toBe('water');
      expect(Math.abs(p.y - waterAt(p.x, p.z, t))).toBeLessThan(0.05);
    }
  });

  it('a 5 km do centro, cai no mar daquele lugar', () => {
    for (const [x, z] of [[4900, -4900], [-4900, 4900]]) {
      const start = fire(5 * DEGREE, undefined, null, 4);
      const shot = { ...start, t: 31_000_000, position: { x, y: 4, z } };
      const { position: p, t } = advanceFlight(launch(shot), 31_000_060, { waterAt: (x, z, t) => waterHeight(LIVE_SEA, x, z, t), strikeAt: () => null, groundAt: () => null }).impact!;
      expect(Math.abs(p.y - waterHeight(LIVE_SEA, p.x, p.z, t))).toBeLessThan(0.05);
    }
  });

  it('a bomba acesa explode no ar no fim do pavio, ou no primeiro toque', () => {
    expect(land(fire(15 * DEGREE, undefined, 1.234))).toMatchObject({ kind: 'air', t: 1.234, explodes: true });
    expect(land(fire(0, undefined, 6))).toMatchObject({ kind: 'water', explodes: true });
    expect(land(fire(0))).toMatchObject({ kind: 'water', explodes: false });
    // Pavio que acabou antes da saída.
    expect(land({ ...fire(0), explodesAt: -1 }).t).toBe(0);
  });

  it('para no casco de outro navio', () => {
    const world: World = { waterAt: () => 0, strikeAt: (_, p) => (p.x > 60 && p.x < 66 && p.y < 6 ? { ship: 'outro', part: 'hull', index: 0, point: p, toward: 1 } : null), groundAt: () => null };
    const impact = land(fire(6 * DEGREE), world);
    expect(impact).toMatchObject({ kind: 'hull', ship: 'outro' });
    expect(impact.position.x).toBeCloseTo(60, 0);
  });

  it('nunca sobe depois de descer e perde velocidade', () => {
    const shot = fire(10 * DEGREE);
    const speed = (t: number) => flightAt(shot, t + 0.01).x - flightAt(shot, t).x;
    expect(speed(2)).toBeLessThan(speed(0.1));
  });
});

describe('pose do navio', () => {
  const pose = shipPose({ length: 22, beam: 6, lag: 0.4 }, { x: 5, z: -9, heading: 1.1 }, steadySea('storm'), 33);

  it('usa o mesmo giro do modelo desenhado, e volta', () => {
    const p = new Vector3(2, 1, -4);
    const drawn = p.clone().applyEuler(new Euler(pose.pitch, -pose.heading, pose.roll, 'YXZ')).add(new Vector3(pose.x, pose.y, pose.z));
    const here = toWorld(pose, p);
    for (const key of ['x', 'y', 'z'] as const) {
      expect(here[key]).toBeCloseTo(drawn[key], 9);
      expect(toShip(pose, here)[key]).toBeCloseTo(p[key], 9);
    }
  });
});
