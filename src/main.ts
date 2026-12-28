import { Vector3 } from 'three';
import './style.css';
import { Ocean } from './ocean/ocean';
import { SeaClock } from './sea/clock';
import { changeSea, mixAt, steadySea } from './sea/sea-state';
import { SEA_STATES, seaMoment, surfaceAt, type SeaStateId } from './sea/waves';
import { SHIPS, buildShip } from './ships';
import { getSurfaceTextures } from './textures/surface-textures';
import { SURFACES } from './textures/surfaces';
import { WATER_TEXTURE_BYTES } from './textures/water-textures';
import type { ShipUserData } from './ships/build-ship';
import { applyBobbing } from './viewer/bobbing';
import { FIRST_PERSON_FOV, FIRST_PERSON_VIEWS, FirstPersonCamera, type FirstPersonView } from './viewer/first-person';
import { Hud } from './viewer/hud';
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
hud.stats.setLine('water', `Água ${Math.round(WATER_TEXTURE_BYTES / 1024)} KiB`);

const ocean = new Ocean();
stage.scene.add(ocean);

const clock = new SeaClock();
let sea = steadySea(SEA_STATES[0].id);
const ORIGIN = new Vector3();

stage.onUpdate(() => {
  const now = clock.now();
  const mix = mixAt(sea, now);
  const ship = showcase.object;
  if (ship) {
    const { length, beam } = ship.userData as ShipUserData;
    const water = seaMoment(mix, now);
    applyBobbing(ship, length, beam, now, (x, z) => surfaceAt(water, x, z).height);
  }
  ocean.update(mix, now, ship?.position ?? ORIGIN);
  if (cameraMode === 'orbit') orbit.update();
  else firstPerson.update();
});

stage.onBeforeRender(() => ocean.passes.render(stage.renderer, stage.scene, stage.camera));

type CameraMode = 'orbit' | FirstPersonView;
let cameraMode: CameraMode = 'orbit';

/** Anchor do modo em primeira pessoa (timão, sala do capitão ou porão). */
const anchorOf = (mode: FirstPersonView) => FIRST_PERSON_VIEWS.find((view) => view.id === mode)!.anchor;

function setCameraMode(mode: CameraMode): void {
  cameraMode = mode;
  // A sala e o porão não veem o mar: sem reflexo nem transparência para calcular.
  ocean.passes.enabled = mode === 'orbit' || mode === 'captain';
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
    const { length, beam, cutout } = showcase.object!.userData as ShipUserData;
    ocean.setShips([{ object: showcase.object!, length, beam, cutout }]);
    // Mantém o modo de câmera: em primeira pessoa, vai para o mesmo anchor do novo navio.
    if (cameraMode !== 'orbit') firstPerson.attach(showcase.object!, anchorOf(cameraMode));
  },
);

hud.createSelector(
  'Mar',
  SEA_STATES.map(({ id, label }) => ({ id, label })),
  (id) => {
    sea = changeSea(sea, id as SeaStateId, clock.now());
  },
);

// Só em desenvolvimento: acesso pelo console para inspecionar a cena (ex.: posicionar a câmera).
if (import.meta.env.DEV) Object.assign(window, { viewer: { stage, orbit, showcase, ocean, clock } });

stage.start();
