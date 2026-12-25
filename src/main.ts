import './style.css';
import { SHIPS, buildShip } from './ships';
import type { ShipUserData } from './ships/build-ship';
import { applyBobbing } from './viewer/bobbing';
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
});

type CameraMode = 'orbit' | 'captain';
let cameraMode: CameraMode = 'orbit';

function setCameraMode(mode: CameraMode): void {
  cameraMode = mode;
  orbit.controls.enabled = mode === 'orbit';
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
  },
);

stage.start();
