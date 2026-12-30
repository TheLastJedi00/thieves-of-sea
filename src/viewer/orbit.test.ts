import { BoxGeometry, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour } from '../atmosphere/day';
import { OrbitCamera, WATER_CLEARANCE } from './orbit';
import { VIEW_RANGE } from './view-range';

/** Elemento mínimo para o OrbitControls no Node. */
const element = () => {
  const node = { style: {}, clientHeight: 600, clientWidth: 800, addEventListener() {}, removeEventListener() {}, getRootNode: () => node, ownerDocument: {} };
  node.ownerDocument = node;
  return node as unknown as HTMLElement;
};

const setup = (x = 0, z = 0) => {
  const ship = new Mesh(new BoxGeometry(6, 10, 20));
  ship.position.set(x, 0, z);
  const camera = new PerspectiveCamera(50, 4 / 3, VIEW_RANGE.near, VIEW_RANGE.far);
  const orbit = new OrbitCamera(camera, element());
  orbit.frame(ship);
  return { ship, camera, orbit };
};
const calm = () => 0;

describe('câmera orbital', () => {
  it('enquadra o navio do mesmo jeito em qualquer lugar do mapa', () => {
    const near = setup();
    const far = setup(5000, -8000);
    const offset = far.camera.position.clone().sub(new Vector3(5000, 0, -8000));
    expect(offset.distanceTo(near.camera.position)).toBeLessThan(1e-6);
  });

  it('vê até depois do fim da névoa, e a 2 km a profundidade separa o que está a 2,5 m', () => {
    const { camera } = setup();
    expect(camera.far).toBeGreaterThan(atmosphereAt(shownDay(steadyHour('noon'), 0), { coast: 1, open: 0, storm: 0 }).fogEnd + 500);
    const depth = (distance: number) => new Vector3(0, 0, -distance).applyMatrix4(camera.projectionMatrix).z;
    expect((depth(2002.5) - depth(2000)) / 2).toBeGreaterThan(2 ** -24);
  });

  it('acompanha o deslocamento na horizontal, sem subir, descer nem girar com o balanço', () => {
    const { ship, camera, orbit } = setup();
    orbit.update(ship, calm);
    const position = camera.position.clone();
    const quaternion = camera.quaternion.clone();
    ship.position.set(30, 2.5, -70);
    ship.rotation.set(0.2, 0, 0.1);
    orbit.update(ship, calm);
    expect(camera.position.clone().sub(position).distanceTo(new Vector3(30, 0, -70))).toBeLessThan(1e-6);
    expect(camera.quaternion.angleTo(quaternion)).toBeLessThan(1e-6);
    expect(orbit.controls.target.x).toBeCloseTo(30);
    expect(orbit.controls.target.z).toBeCloseTo(-70);
  });

  it('fica acima da água onde ela está e volta ao lugar quando a onda passa', () => {
    const { ship, camera, orbit } = setup();
    orbit.update(ship, calm);
    const rest = camera.position.clone();
    const crest = rest.y + 3;
    for (let i = 0; i < 200; i++) orbit.update(ship, () => crest);
    expect(camera.position.y).toBeCloseTo(crest + WATER_CLEARANCE);
    const view = camera.getWorldDirection(new Vector3());
    expect(view.angleTo(orbit.controls.target.clone().sub(camera.position))).toBeLessThan(1e-6);
    orbit.update(ship, calm);
    expect(camera.position.distanceTo(rest)).toBeLessThan(1e-6);
  });
});
