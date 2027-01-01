import { type BufferAttribute, Object3D, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { measure } from '../core/measure';
import { freshItem } from '../items/items';
import type { Posture, Sample } from '../net/position';
import type { MateState } from '../net/session';
import { buildShip, SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { createVessel, freshState, type Vessel } from '../viewer/vessel';
import { LIVE_SEA } from '../sea/sea-state';
import { Crew, DETAIL_REACH, type CrewFrame } from './crew';
import { lampAt } from '../ships/lamp-at';

const T = 5000;
const DAY = { night: 0, fogEnd: 5000 };
const NIGHT = { night: 1, fogEnd: 5000 };

const mate = (seat: number, more: Partial<Sample> = {}, rest: Partial<MateState> = {}): MateState => ({
  seat,
  nickname: `P${seat}`,
  ship: 1,
  crewmate: false,
  present: true,
  place: { t: T, ship: null, posture: 'walk' as Posture, x: seat, y: 0, z: -5, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, ...more },
  hands: null,
  item: null,
  vitals: null,
  ...rest,
});
const frame = (mates: readonly MateState[], more: Partial<CrewFrame> = {}): CrewFrame => ({ mates, shipAt: () => null, shaded: null, ladders: [], eye: { x: 0, y: 1.7, z: 0 }, atmosphere: DAY, t: T, dt: 0.016, ...more });

describe('os outros jogadores na tela', () => {
  it('onze pessoas com item na mão cabem em 1 draw call e em 5.500 triângulos', () => {
    const crew = new Crew();
    crew.update(frame(Array.from({ length: 11 }, (_, seat) => mate(seat, {}, { item: freshItem('bomb') }))));
    const { triangles, drawCalls } = measure(crew);
    console.log(`Onze jogadores de perto, com bomba: ${triangles} triângulos`);
    expect(drawCalls).toBe(1);
    expect(triangles).toBeLessThanOrEqual(5_500);
  });

  it('troca de detalhe com folga e só mexe na malha quando a composição muda', () => {
    const crew = new Crew();
    const at = (z: number) => crew.update(frame([mate(0, { z })]));
    const size = () => measure(crew).triangles;
    at(-5);
    const near = size();
    const version = () => (crew.geometry.getAttribute('position') as BufferAttribute).version;
    const before = version();
    at(-DETAIL_REACH * 1.1);
    expect(size()).toBe(near);
    expect(version()).toBe(before);
    at(-DETAIL_REACH * 1.2);
    expect(size()).toBeLessThanOrEqual(120);
    at(-DETAIL_REACH * 1.1);
    expect(size()).toBeLessThanOrEqual(120);
    at(-DETAIL_REACH * 0.9);
    expect(size()).toBe(near);
  });

  it('trocar de roupa refaz só a malha, com os mesmos triângulos', () => {
    const crew = new Crew();
    const colors = () => [...(crew.geometry.getAttribute('surfaceUv') as BufferAttribute).array.slice(0, 300)].join();
    crew.update(frame([mate(0)]));
    const [before, size] = [colors(), measure(crew).triangles];
    crew.update(frame([mate(0, {}, { outfit: 0 })]));
    expect(colors()).toBe(before);
    const seen = new Set([before]);
    for (let outfit = 1; outfit <= 6; outfit++) {
      crew.update(frame([mate(0, {}, { outfit })]));
      expect(measure(crew).triangles).toBe(size);
      seen.add(colors());
    }
    expect(seen.size).toBe(7);
  });

  it('some no escuro à mesma distância que um casco, e não aparece sem lugar', () => {
    const crew = new Crew();
    crew.update(frame([mate(0, { z: -300 }), mate(1, {}, { place: null })], { atmosphere: NIGHT }));
    expect(crew.visible).toBe(false);
    crew.update(frame([mate(0, { z: -300 })]));
    expect(crew.visible).toBe(true);
  });

  it('dá o pavio aceso na mão, no mundo', () => {
    const crew = new Crew();
    crew.update(frame([mate(0, {}, { item: { kind: 'bomb', litAt: T } }), mate(1, {}, { item: freshItem('bomb') })]));
    expect(crew.fuses).toHaveLength(1);
    expect(crew.fuses[0].distanceTo(new Vector3(0.24, 1.3, -5.4))).toBeLessThan(0.35);
  });
});

describe('a bordo', () => {
  let vessel: Vessel;
  beforeAll(() => {
    const [config] = SHIPS;
    const object: Object3D = buildShip(config);
    const { parts, guns } = object.userData as ShipUserData;
    vessel = createVessel(object, config, 1, false, freshState(config, { lamps: parts.lamps.spots, guns }, { x: 0, z: 0, heading: 0 }, T), () => LIVE_SEA);
    object.position.set(500, 1, -300);
    object.updateMatrixWorld(true);
  }, 60_000);

  it('acompanha o navio, e quem segura o timão fica diante dele', () => {
    const crew = new Crew();
    const { x, y, z } = vessel.object.getObjectByName('helm')!.position;
    vessel.manned = { helm: 3 };
    const eye = { x: 500, y: 5, z: -290 };
    const one = mate(3, { ship: 1, x, y, z: z + 0.3 });
    const run = (count: number) => {
      for (let i = 0; i < count; i++) crew.update(frame([one], { shipAt: () => vessel, shaded: 1, eye, t: T + i * 0.02, dt: 0.02 }));
    };
    run(40);
    const [person] = crew.people;
    expect(person.feet.distanceTo(new Vector3(500 + x, 1 + y, -300 + z - 0.12))).toBeLessThan(0.1);
    expect(person.top.y - person.feet.y).toBeGreaterThan(1.7);
    expect(crew.castShadow).toBe(true);
    expect(crew.aboard(1)).toHaveLength(1);
    crew.update(frame([one], { shipAt: () => vessel, shaded: null, eye }));
    expect(crew.castShadow).toBe(false);
  });

  it('a luz de um cômodo só chega a quem está nele', () => {
    const { parts } = vessel.data;
    parts.pose(vessel.controls, { x: 0, z: 0, heading: 0 }, T, { pose: vessel.frame.poseAt(T), groundAt: () => -20 });
    const lamp = parts.lamps.spots.find(({ room }) => room === 'cabin')!;
    const under = { x: lamp.position.x, y: lamp.position.y - 0.8, z: lamp.position.z };
    const inside = lampAt(parts.lamps.uniforms, 'cabin', under);
    expect(inside.y).toBeGreaterThan(0.3);
    expect(lampAt(parts.lamps.uniforms, 'cabin', { ...under, x: 40 }).length()).toBe(0);
    expect(lampAt(parts.lamps.uniforms, 'hold', under).length()).not.toBeCloseTo(inside.length(), 2);
  });
});
