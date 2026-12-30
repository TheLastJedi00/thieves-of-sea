import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { BodyInput, Surroundings } from '../player/body';
import { EYE_HEIGHT, MAX_PITCH } from '../player/player';
import type { ShipPose } from '../sea/ship-motion';
import { SHIPS, buildShip } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { shipHost } from '../ships/ship-host';
import { landSpaceOf } from '../world/land-space';
import { FIRST_PERSON_VIEWS, FirstPersonCamera, bodyAt, viewsOf } from './first-person';
import { placeShip } from './ship-placement';

const STILL: BodyInput = { moveX: 0, moveY: 0 };
const NO_LOOK = { yaw: 0, pitch: 0 };
const FRAME = 1 / 60;
/** Relógio alto, como o de verdade. */
const NOW = 31_400_000;
const eyesOver = (p: Vector3) => p.clone().add(new Vector3(0, EYE_HEIGHT, 0));
const forwardOf = (o: Object3D) => new Vector3(0, 0, -1).applyQuaternion(o.quaternion);
const land = landSpaceOf({ terrainAt: () => -40, slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) });
const LEVEL: ShipPose = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 };

/** O navio com a pose dada, o que há em volta dele e a câmera nos olhos de quem parte de `view`. */
function aboard(ship: Object3D, pose: (t: number) => ShipPose, view: Parameters<typeof bodyAt>[1] = 'captain') {
  const data = ship.userData as ShipUserData;
  const around: Surroundings = { land, waterAt: () => 0, hosts: [shipHost(data, { id: data.id, poseAt: pose })] };
  const camera = new PerspectiveCamera();
  const person = new FirstPersonCamera(camera);
  person.place(bodyAt(ship, view, data.id), NOW);
  let t = NOW;
  const step = (input = STILL, look = NO_LOOK, dt = FRAME) => {
    t += dt;
    placeShip(ship, pose(t));
    ship.updateMatrixWorld(true);
    return person.update({ t, dt, input, look, around });
  };
  return { camera, person, step, now: () => t };
}

describe('câmera nos olhos do jogador', () => {
  const ship = buildShip(SHIPS[1]);
  const helm = ship.getObjectByName('helm')!;

  it('fica nos olhos do capitão, junto ao timão, e acompanha o balanço do navio', () => {
    const { camera, step } = aboard(ship, () => ({ x: 5, y: 1, z: -3, heading: 0.8, pitch: 0.05, roll: 0.1 }));
    step();
    expect(camera.position.distanceTo(ship.localToWorld(eyesOver(helm.position)))).toBeLessThan(0.05);
    // Sem girar o olhar, a câmera é a do navio: aponta para a proa e se inclina com ele.
    expect(camera.quaternion.angleTo(ship.quaternion)).toBeLessThan(1e-6);
  });

  it('limita o pitch e volta a olhar na direção do anchor ao recomeçar', () => {
    const { person, step } = aboard(ship, () => LEVEL);
    step(STILL, { yaw: -0.5, pitch: 10 });
    expect(person.body!.pitch).toBeCloseTo(MAX_PITCH);
    expect(person.body!.yaw).toBeCloseTo(-0.5);
    person.place(bodyAt(ship, 'captain', 'brigantine'), NOW);
    expect(person.body).toMatchObject({ yaw: 0, pitch: 0 });
  });

  it('anda no espaço do navio, que o leva junto', () => {
    const { camera, person, step } = aboard(ship, (t) => ({ ...LEVEL, z: -6 * (t - NOW) }), 'cabin');
    const from = person.feet!;
    for (let i = 0; i < 30; i++) step({ moveX: 0, moveY: 1 });
    const to = person.feet!;
    expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeGreaterThan(0.5);
    expect(camera.position.distanceTo(ship.localToWorld(eyesOver(new Vector3(to.x, to.y, to.z))))).toBeLessThan(0.05);
  });

  it.each(SHIPS.map((c) => [c.name, c] as const))('%s: cada ponto de partida fica em pé no piso e olha na direção do anchor', (_name, config) => {
    const other = buildShip(config);
    const { roomAt } = other.userData as ShipUserData;
    const views = viewsOf(other);
    expect(views).toEqual(FIRST_PERSON_VIEWS.map((v) => v.id).slice(0, config.interior.forecastle ? 5 : 3));
    for (const { id, anchor } of FIRST_PERSON_VIEWS.filter((v) => views.includes(v.id))) {
      const { camera, person, step } = aboard(other, () => LEVEL, id);
      const target = other.getObjectByName(anchor)!;
      for (let i = 0; i < 30; i++) step();
      expect(camera.position.distanceTo(eyesOver(target.position)), anchor).toBeLessThan(0.05);
      expect(forwardOf(camera).dot((target.userData.direction as Vector3 | undefined) ?? new Vector3(0, 0, -1)), anchor).toBeCloseTo(1);
      // Só o capitão vê o mar sem janela no meio.
      expect(roomAt(person.feet!) === null, anchor).toBe(id === 'captain');
    }
  });
});

describe('do navio ao mundo e de volta', () => {
  /** Navio a 7 m/s que vira, arfa e rola. */
  const rolling = (t: number): ShipPose => {
    const s = t - NOW;
    return { x: 0, z: -7 * s, y: 0.4 * Math.sin(s), heading: 0.05 * s, pitch: 0.06 * Math.sin(0.8 * s), roll: 0.15 * Math.sin(0.9 * s) };
  };

  it.each([20, 60, 144])('a %d quadros por segundo, pular a amurada não faz a câmera saltar nem girar de repente', (fps) => {
    const ship = buildShip(SHIPS[0]);
    const { camera, person, step } = aboard(ship, rolling);
    const { nav } = ship.userData as ShipUserData;
    // Junto da amurada, a meia-nau, olhando para fora.
    let x = 0;
    while (nav.rail!.holds(x + 0.05, 20, 1)) x += 0.05;
    const { y } = (ship.userData as ShipUserData).ladders[0].landing;
    person.place({ ...person.body!, x: x - 0.9, y, z: 1, yaw: -Math.PI / 2 }, NOW);
    const dt = 1 / fps;
    for (let s = 0; s < 0.1; s += dt) step(STILL, NO_LOOK, dt);
    const [last, turned] = [camera.position.clone(), camera.quaternion.clone()];
    let speed: Vector3 | null = null;
    let left = false;
    for (let s = 0; s < 1.2; s += dt) {
      step({ moveX: 0, moveY: 1, run: true, jump: s > 0.1 }, NO_LOOK, dt);
      const v = camera.position.clone().sub(last).divideScalar(dt);
      // O impulso do salto é um tranco de propósito.
      if (speed && s > 0.2) expect(v.distanceTo(speed), `velocidade em ${s.toFixed(3)} s`).toBeLessThan(3);
      expect(camera.quaternion.angleTo(turned) / dt, `giro em ${s.toFixed(3)} s`).toBeLessThan(1.2);
      last.copy(camera.position);
      turned.copy(camera.quaternion);
      speed = v;
      if (person.body!.frame === 'world' && !left) {
        left = true;
        expect(person.body!.vz).toBeLessThan(-5);
      }
    }
    expect(left).toBe(true);
    // Fora do navio, o corpo volta ao prumo.
    expect(new Vector3(1, 0, 0).applyQuaternion(camera.quaternion).y).toBeCloseTo(0, 6);
  });

  it('no mundo, a câmera não segue o navio, e os olhos são os do corpo', () => {
    const ship = buildShip(SHIPS[0]);
    const { camera, person, step } = aboard(ship, rolling);
    person.place({ ...person.body!, frame: 'world', x: 30, y: 0.25 - EYE_HEIGHT, z: 5, mode: 'swim', grounded: false }, NOW);
    for (let i = 0; i < 60; i++) step();
    expect(camera.position.toArray()).toEqual([expect.closeTo(30, 3), expect.closeTo(0.25, 3), expect.closeTo(5, 3)]);
    expect(person.eye).toMatchObject({ x: expect.closeTo(30, 3), z: expect.closeTo(5, 3) });
  });
});
