import './style.css';
import { SHIPS, buildShip } from './ships';
import { getSurfaceTextures } from './textures/surface-textures';
import { SURFACES } from './textures/surfaces';
import type { ShipUserData } from './ships/build-ship';
import { applyBobbing } from './viewer/bobbing';
import { CAPTAIN_FOV, CaptainCamera } from './viewer/captain';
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
const captain = new CaptainCamera(stage.camera, stage.canvas);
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
  if (cameraMode === 'captain') captain.update();
  else orbit.update();
});

type CameraMode = 'orbit' | 'captain';
let cameraMode: CameraMode = 'orbit';

function setCameraMode(mode: CameraMode): void {
  cameraMode = mode;
  orbit.controls.enabled = mode === 'orbit';
  captain.enabled = mode === 'captain';
  stage.camera.fov = mode === 'captain' ? CAPTAIN_FOV : ORBIT_FOV;
  stage.camera.updateProjectionMatrix();
  const ship = showcase.object;
  if (!ship) return;
  if (mode === 'captain') captain.attach(ship);
  else orbit.frame(ship);
}

hud.createSelector(
  'Câmera',
  [
    { id: 'orbit', label: 'Órbita' },
    { id: 'captain', label: 'Capitão' },
  ],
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
    // Mantém o modo de câmera: no modo Capitão, vai para o timão do novo navio.
    if (cameraMode === 'captain') captain.attach(showcase.object!);
  },
);

// Só em desenvolvimento: acesso pelo console para inspecionar a cena (ex.: posicionar a câmera).
if (import.meta.env.DEV) Object.assign(window, { viewer: { stage, orbit, showcase } });

stage.start();
