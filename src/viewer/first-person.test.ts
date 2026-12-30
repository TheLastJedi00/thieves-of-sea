import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { NO_ACTIONS, NO_CHOICE, NO_MOTION, type InputActions } from '../input/actions';
import { EYE_HEIGHT, MAX_PITCH } from '../player/player';
import { SHIPS, buildShip } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { FIRST_PERSON_VIEWS, FirstPersonCamera, viewsOf } from './first-person';

const IDLE: InputActions = { move: { x: 0, y: 0 }, look: { yaw: 0, pitch: 0 }, actions: NO_ACTIONS, motion: NO_MOTION, choice: NO_CHOICE };
const FRAME = 1 / 60;
const eyesOver = (p: Vector3) => p.clone().add(new Vector3(0, EYE_HEIGHT, 0));

describe('FirstPersonCamera', () => {
  const ship = buildShip(SHIPS[1]);
  const helm = ship.getObjectByName('helm')!;

  it('fica nos olhos do capitão, junto ao timão, e acompanha o balanço do navio', () => {
    const rocking = buildShip(SHIPS[1]);
    const camera = new PerspectiveCamera();
    const view = new FirstPersonCamera(camera);
    view.start(rocking, 'captain');
    rocking.position.set(5, 1, -3);
    rocking.rotation.set(0.05, 0, 0.1);
    view.update(FRAME, IDLE);

    expect(camera.position.distanceTo(rocking.localToWorld(eyesOver(helm.position)))).toBeLessThan(0.05);
    // Sem girar o olhar, a câmera aponta para a proa do navio (-Z local), inclinada com ele.
    const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    expect(forward.dot(new Vector3(0, 0, -1).applyQuaternion(rocking.quaternion))).toBeCloseTo(1);
  });

  it('limita o pitch e volta a olhar na direção do anchor ao recomeçar', () => {
    const view = new FirstPersonCamera(new PerspectiveCamera());
    view.start(ship, 'captain');
    view.update(FRAME, { ...IDLE, look: { yaw: -0.5, pitch: 10 } });
    expect(view.state!.pitch).toBeCloseTo(MAX_PITCH);
    expect(view.state!.yaw).toBeCloseTo(-0.5);
    view.start(buildShip(SHIPS[0]), 'captain');
    expect(view.state).toMatchObject({ yaw: 0, pitch: 0 });
  });

  it('anda no espaço do navio, que o leva junto', () => {
    const moving = buildShip(SHIPS[1]);
    const camera = new PerspectiveCamera();
    const view = new FirstPersonCamera(camera);
    view.start(moving, 'cabin');
    const from = view.feet!;
    for (let i = 0; i < 30; i++) {
      moving.position.z -= 0.1;
      view.update(FRAME, { ...IDLE, move: { x: 0, y: 1 } });
    }
    const to = view.feet!;
    expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeGreaterThan(0.5);
    expect(camera.position.distanceTo(moving.localToWorld(eyesOver(new Vector3(to.x, to.y, to.z))))).toBeLessThan(0.05);
  });

  it.each(SHIPS.map((c) => [c.name, c] as const))('%s: cada ponto de partida fica em pé no piso e olha na direção do anchor', (_name, config) => {
    const other = buildShip(config);
    const { roomAt } = other.userData as ShipUserData;
    const views = viewsOf(other);
    expect(views).toEqual(FIRST_PERSON_VIEWS.map((v) => v.id).slice(0, config.interior.forecastle ? 5 : 3));
    for (const { id, anchor } of FIRST_PERSON_VIEWS.filter((v) => views.includes(v.id))) {
      const camera = new PerspectiveCamera();
      const view = new FirstPersonCamera(camera);
      const target = other.getObjectByName(anchor)!;
      view.start(other, id);
      for (let i = 0; i < 30; i++) view.update(FRAME, IDLE);
      expect(camera.position.distanceTo(eyesOver(target.position)), anchor).toBeLessThan(0.05);
      const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      expect(forward.dot((target.userData.direction as Vector3 | undefined) ?? new Vector3(0, 0, -1)), anchor).toBeCloseTo(1);
      // Só o capitão vê o mar sem janela no meio.
      expect(roomAt(view.feet!) === null, anchor).toBe(id === 'captain');
    }
  });
});
