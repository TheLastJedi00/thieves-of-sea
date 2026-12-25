import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SHIPS, buildShip } from '../ships';
import { EYE_HEIGHT, FIRST_PERSON_VIEWS, FirstPersonCamera, MAX_PITCH } from './first-person';

const fakeElement = { addEventListener: () => {} } as unknown as HTMLElement;

describe('FirstPersonCamera', () => {
  const ship = buildShip(SHIPS[1]);
  const helm = ship.getObjectByName('helm')!;

  it('fica nos olhos do capitão, sobre o timão, e acompanha o balanço do navio', () => {
    const camera = new PerspectiveCamera();
    const captain = new FirstPersonCamera(camera, fakeElement);
    captain.attach(ship);

    ship.position.set(5, 1, -3);
    ship.rotation.set(0.05, 0, 0.1);
    captain.update();

    const expected = ship.localToWorld(helm.position.clone().add(new Vector3(0, EYE_HEIGHT, 0)));
    expect(camera.position.distanceTo(expected)).toBeLessThan(1e-6);
    // Sem girar o olhar, a câmera aponta para a proa do navio (-Z local), inclinada com ele.
    const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const shipForward = new Vector3(0, 0, -1).applyQuaternion(ship.quaternion);
    expect(forward.dot(shipForward)).toBeCloseTo(1);
  });

  it('limita o pitch e volta a olhar para a proa ao trocar de navio', () => {
    const captain = new FirstPersonCamera(new PerspectiveCamera(), fakeElement);
    captain.attach(ship);
    captain.look(120, -100000);
    expect(captain.pitch).toBeCloseTo(MAX_PITCH);
    expect(captain.yaw).toBeLessThan(0);
    captain.attach(buildShip(SHIPS[0]));
    expect(captain.yaw).toBe(0);
    expect(captain.pitch).toBe(0);
  });

  it.each(SHIPS.map((c) => [c.name, c] as const))('%s: cada ponto de vista existe e começa olhando na direção do anchor', (_name, config) => {
    const other = buildShip(config);
    const camera = new PerspectiveCamera();
    const view = new FirstPersonCamera(camera, fakeElement);
    for (const { anchor } of FIRST_PERSON_VIEWS) {
      const target = other.getObjectByName(anchor);
      expect(target, anchor).toBeDefined();
      view.attach(other, anchor);
      view.update();
      expect(camera.position.distanceTo(target!.position.clone().add(new Vector3(0, EYE_HEIGHT, 0)))).toBeLessThan(1e-6);
      const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const expected = (target!.userData.direction as Vector3 | undefined) ?? new Vector3(0, 0, -1);
      expect(forward.dot(expected), anchor).toBeCloseTo(1);
    }
  });

  it('ao trocar de navio sem anchor, mantém o ponto de vista atual', () => {
    const view = new FirstPersonCamera(new PerspectiveCamera(), fakeElement);
    view.attach(ship, 'hold');
    const other = buildShip(SHIPS[2]);
    view.attach(other);
    expect(view.eyeLocal()!.distanceTo(other.getObjectByName('hold')!.position.clone().add(new Vector3(0, EYE_HEIGHT, 0)))).toBeLessThan(1e-6);
  });
});
