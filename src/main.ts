import './style.css';
import { SHIPS, buildShip } from './ships';
import { getSurfaceTextures } from './textures/surface-textures';
import { SURFACES } from './textures/surfaces';
import type { ShipUserData } from './ships/build-ship';
import { applyBobbing } from './viewer/bobbing';
import { FIRST_PERSON_FOV, FIRST_PERSON_VIEWS, FirstPersonCamera, type FirstPersonView } from './viewer/first-person';
import { Hud } from './viewer/hud';
import { Ocean } from './viewer/ocean';
import { OrbitCamera } from './viewer/orbit';
import { Showcase } from './viewer/showcase';
import { Stage } from './viewer/stage';

const app = document.querySelector<HTMLDivElement>('#app')!;
const stage = new Stage(app);
const hud = new Hud(app, stage);
const orbit = new OrbitCamera(stage.camera, stage.canvas);
const showcase = new Showcase(stage, orbit, hud);
const firstPerson = new FirstPersonCamera(stage.camera, stage.canvas);
const ORBIT_FOV = stage.camera.fov;

const textureKiB = Math.round(getSurfaceTextures().bytes / 1024);
hud.stats.setLine('textures', `Texturas ${textureKiB} KiB · ${SURFACES.length} camadas`);

const ocean = new Ocean();
stage.scene.add(ocean);

stage.onUpdate((_dt, time) => {
  ocean.update(time);
  const ship = showcase.object;
  if (ship) {
    const { length, beam } = ship.userData as ShipUserData;
    applyBobbing(ship, length, beam, time);
  }
  if (cameraMode === 'orbit') orbit.update();
  else firstPerson.update();
});

type CameraMode = 'orbit' | FirstPersonView;
let cameraMode: CameraMode = 'orbit';

/** Anchor do modo em primeira pessoa (timão, sala do capitão ou porão). */
const anchorOf = (mode: FirstPersonView) => FIRST_PERSON_VIEWS.find((view) => view.id === mode)!.anchor;

function setCameraMode(mode: CameraMode): void {
  cameraMode = mode;
  orbit.controls.enabled = mode === 'orbit';
  firstPerson.enabled = mode !== 'orbit';
  stage.camera.fov = mode === 'orbit' ? ORBIT_FOV : FIRST_PERSON_FOV;
  stage.camera.updateProjectionMatrix();
  const ship = showcase.object;
  if (!ship) return;
  if (mode === 'orbit') orbit.frame(ship);
  else firstPerson.attach(ship, anchorOf(mode));
}

hud.createSelector(
  'Câmera',
  [{ id: 'orbit', label: 'Órbita' }, ...FIRST_PERSON_VIEWS.map(({ id, label }) => ({ id, label }))],
  (id) => setCameraMode(id as CameraMode),
  hud.bottom,
);

hud.createSelector(
  'Navio',
  SHIPS.map(({ id, name }) => ({ id, label: name })),
  (id) => {
    const config = SHIPS.find((s) => s.id === id)!;
    showcase.show(buildShip(config), config.name);
    const { length, waterline } = showcase.object!.userData as ShipUserData;
    ocean.setHull(showcase.object, length, waterline);
    // Mantém o modo de câmera: em primeira pessoa, vai para o mesmo anchor do novo navio.
    if (cameraMode !== 'orbit') firstPerson.attach(showcase.object!, anchorOf(cameraMode));
  },
);

// Só em desenvolvimento: acesso pelo console para inspecionar a cena (ex.: posicionar a câmera).
if (import.meta.env.DEV) Object.assign(window, { viewer: { stage, orbit, showcase } });

stage.start();
