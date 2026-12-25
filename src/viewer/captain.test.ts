import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SHIPS, buildShip } from '../ships';
import { CaptainCamera, EYE_HEIGHT, MAX_PITCH } from './captain';

const fakeElement = { addEventListener: () => {} } as unknown as HTMLElement;

describe('CaptainCamera', () => {
  const ship = buildShip(SHIPS[1]);
  const helm = ship.getObjectByName('helm')!;

  it('fica nos olhos do capitão, sobre o timão, e acompanha o balanço do navio', () => {
    const camera = new PerspectiveCamera();
    const captain = new CaptainCamera(camera, fakeElement);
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
    const captain = new CaptainCamera(new PerspectiveCamera(), fakeElement);
    captain.attach(ship);
    captain.look(120, -100000);
    expect(captain.pitch).toBeCloseTo(MAX_PITCH);
    expect(captain.yaw).toBeLessThan(0);
    captain.attach(buildShip(SHIPS[0]));
    expect(captain.yaw).toBe(0);
    expect(captain.pitch).toBe(0);
  });
});
