import { Vector3, type BufferAttribute, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { advanceFlight, launch, MUZZLE_SPEED, toShip, toWorld, type Shot, type Strike, type World } from '../combat/flight';
import type { Vec3 } from '../player/nav';
import { steadySea } from '../sea/sea-state';
import { shipPose, type ShipPose } from '../sea/ship-motion';
import type { ShipUserData } from './build-ship';
import { insideHull } from './hits';
import { HullShape } from './hull-shape';
import { buildShip, SHIPS } from './index';
import { rigAround, rigTargets, strikeRig, STUMP_HEIGHT, type RigState } from './rig-targets';
import { PART_ATTRIBUTE } from './part-poses';
import { yardsPart } from './parts/context';
import { HELM_PART } from './parts/fittings';
import { yardTurn } from './sail-shape';

/** Sorteio com semente. */
function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
const between = (roll: () => number, a: number, b: number): number => a + (b - a) * roll();
const STILL: RigState = { angle: () => 0 };
const T = 5000;

describe.each(SHIPS.map((c) => [c.name, c] as const))('Alvos do mastreamento: %s', (_name, config) => {
  const shape = new HullShape(config);
  const targets = rigTargets(config, shape);
  const world = (state: RigState, poseAt: (t: number) => ShipPose): World => ({
    waterAt: () => -Infinity,
    groundAt: () => null,
    strikeAt: (from, to, t, since) => {
      const [start, point] = [toShip(poseAt(since), from), toShip(poseAt(t), to)];
      const strike: Strike = { ship: 'alvo', part: 'hull', index: 0, point, toward: point.x < start.x ? -1 : 1 };
      if (insideHull(shape, point)) return strike;
      const rig = strikeRig(targets, state, start, point);
      return rig && { ...strike, part: rig.part, index: rig.index };
    },
  });

  it('as cápsulas cobrem as vergas e a roda desenhadas, em qualquer ângulo', () => {
    const ship = buildShip(config);
    const { poses } = (ship.userData as ShipUserData).parts;
    const { attributes } = (ship.getObjectByName('moving') as Mesh).geometry;
    const vertices = (name: string): Vector3[] => Array.from({ length: attributes.position.count }, (_, i) => i).filter((i) => poses.names[(attributes[PART_ATTRIBUTE] as BufferAttribute).getX(i)] === name).map((i) => new Vector3().fromBufferAttribute(attributes.position as BufferAttribute, i));
    config.masts.forEach((mast, i) => {
      const { yard } = targets.masts[i];
      const drawn = vertices(yardsPart(i));
      expect(drawn.length).toBeGreaterThan(0);
      for (const angle of [-mast.swing, 0, mast.swing / 3]) {
        const turn = yardTurn(mast, shape.z(mast.s), angle);
        const covered = drawn.filter((p) => rigAround(targets, { angle: () => angle }, p.clone().applyMatrix4(turn), 0).some(({ part, index }) => part === 'yard' && index === i));
        // As pontas desenhadas da verga estão entre as cobertas.
        for (const end of [yard.a, yard.b]) expect(Math.min(...covered.map((p) => p.distanceTo(new Vector3(end.x, end.y, end.z)))), `verga ${i}`).toBeLessThan(0.4);
      }
    });
    const wheel = vertices(HELM_PART);
    const middle = wheel.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(wheel.length);
    expect(middle.distanceTo(new Vector3(targets.helm.x, targets.helm.y, targets.helm.z))).toBeLessThan(0.15);
  });

  it('uma bala a 70 m/s nunca atravessa mastro, verga ou timão sem acertar, em todos os ângulos', () => {
    const roll = dice(7);
    const seen = new Set<string>();
    const place = (t: number) => ({ x: 40, z: -7 * (t - T), heading: 0.7 + 0.2 * (t - T) });
    const poseAt = (t: number) => shipPose({ length: config.hull.length, beam: config.hull.beam, lag: config.motion.lag }, place(t), steadySea('storm'), t);
    for (let n = 0; n < 600; n++) {
      const state: RigState = { angle: (mast) => config.masts[mast].swing * Math.sin(n + mast) };
      // Um ponto do eixo de uma peça e uma bala que passa por ele, vinda de qualquer lado.
      const mast = n % config.masts.length;
      const { z, y0, y1, yard } = targets.masts[mast];
      const kind = (['mast', 'yard', 'helm'] as const)[Math.floor(n / config.masts.length) % 3];
      const k = roll();
      const onYard = new Vector3(yard.a.x, yard.a.y, yard.a.z).lerp(new Vector3(yard.b.x, yard.b.y, yard.b.z), k).applyMatrix4(yardTurn(config.masts[mast], z, state.angle(mast)));
      const aim: Vec3 = kind === 'mast' ? { x: 0, y: y0 + (y1 - y0) * k, z } : kind === 'yard' ? onYard : targets.helm;
      const [turn, rise] = [between(roll, 0, 2 * Math.PI), between(roll, -1.2, 1.2)];
      const velocity = { x: Math.cos(rise) * Math.sin(turn) * MUZZLE_SPEED, y: Math.sin(rise) * MUZZLE_SPEED, z: Math.cos(rise) * Math.cos(turn) * MUZZLE_SPEED };
      const flying = between(roll, 0.02, 0.5);
      // De trás para a frente: a bala está no alvo depois de `flying` segundos, sem contar a queda, que é de milímetros por passo.
      const probe: Shot = { id: 'a', ammo: 'ball', t: T, position: { x: 0, y: 0, z: 0 }, velocity, explodesAt: null };
      const moved = advanceTo(probe, T + flying);
      const target = toWorld(poseAt(T + flying), aim);
      const shot = { ...probe, position: { x: target.x - moved.x, y: target.y - moved.y, z: target.z - moved.z } };
      const { impact } = advanceFlight(launch(shot), T + flying + 0.05, world(state, poseAt));
      expect(impact, `tiro ${n} em ${kind}`).toMatchObject({ kind: 'hull', ship: 'alvo' });
      expect(impact!.t).toBeLessThanOrEqual(T + flying + 1e-6);
      const { strike } = impact!;
      seen.add(strike!.part);
      if (strike!.part !== 'hull' && impact!.t > T + 0.02) {
        // Parou na superfície da peça, e não dentro nem longe dela.
        expect(rigAround(targets, state, strike!.point, 0.06).some(({ part, index }) => part === strike!.part && index === strike!.index)).toBe(true);
      }
    }
    expect([...seen].sort()).toEqual(['helm', 'hull', 'mast', 'yard']);
  });

  it('a bala que acerta o casco cai no mesmo ponto e instante de quando só havia casco', () => {
    const roll = dice(11);
    const flat = (): ShipPose => ({ x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 });
    const full = { ...world(STILL, flat), waterAt: () => 0 };
    const hullOnly: World = { ...full, strikeAt: (_, point) => (insideHull(shape, point) ? { ship: 'alvo', part: 'hull', index: 0, point, toward: 1 } : null) };
    let same = 0;
    for (let n = 0; n < 300; n++) {
      const side = n % 2 ? 1 : -1;
      const from = { x: side * between(roll, 20, 80), y: between(roll, 1, 6), z: between(roll, -30, 30) };
      const aim = { x: 0, y: between(roll, 0.2, shape.gunwaleY(0.5)), z: shape.z(between(roll, 0.05, 0.95)) };
      const away = Math.hypot(aim.x - from.x, aim.y - from.y, aim.z - from.z);
      const pace = MUZZLE_SPEED / away;
      const shot: Shot = { id: 'a', ammo: 'ball', t: T, position: from, velocity: { x: (aim.x - from.x) * pace, y: (aim.y - from.y) * pace + 4 * away / MUZZLE_SPEED, z: (aim.z - from.z) * pace }, explodesAt: null };
      const [before, now] = [hullOnly, full].map((it) => advanceFlight(launch(shot), T + 12, it).impact!);
      if (now.strike && now.strike.part !== 'hull') {
        expect(now.t).toBeLessThanOrEqual(before.t);
        continue;
      }
      expect([now.kind, now.t, now.position, now.ship]).toEqual([before.kind, before.t, before.position, before.ship]);
      if (now.kind === 'hull') {
        same++;
        expect(now.strike!.toward).toBe(-side);
      }
    }
    expect(same).toBeGreaterThan(100);
  });

  it('acerta a primeira peça do caminho, e a bala vai para o outro bordo', () => {
    const [{ z, y0, radius }] = targets.masts;
    const y = y0 + 1.5;
    const hit = strikeRig(targets, STILL, { x: 3, y, z }, { x: -3, y, z })!;
    expect(hit).toMatchObject({ part: 'mast', index: 0 });
    expect(hit.along).toBeCloseTo((3 - radius) / 6, 5);
    expect(strikeRig(targets, STILL, { x: 0, y, z }, { x: 1, y, z })?.along).toBe(0);
    expect(strikeRig(targets, STILL, { x: 3, y, z }, { x: 1, y, z })).toBeNull();
  });

  it('do mastro caído só resta o toco, sem verga', () => {
    const down: RigState = { angle: () => 0, isDown: (mast) => mast === 0 };
    const [{ z, y0, yard }] = targets.masts;
    const across = (y: number, state: RigState) => strikeRig(targets, state, { x: 3, y, z }, { x: -3, y, z });
    expect(across(y0 + STUMP_HEIGHT - 0.1, down)).toMatchObject({ part: 'mast' });
    expect(across(y0 + STUMP_HEIGHT + 0.7, down)).toBeNull();
    expect(rigAround(targets, down, yard.b, 0.1).some(({ part, index }) => part === 'yard' && index === 0)).toBe(false);
  });
});

/** Deslocamento do voo até `t`, saindo da origem. */
function advanceTo(shot: Shot, t: number): Vec3 {
  const { impact } = advanceFlight(launch({ ...shot, explodesAt: t, ammo: 'bomb' }), t + 1, { waterAt: () => -Infinity, strikeAt: () => null, groundAt: () => null });
  return impact!.position;
}
