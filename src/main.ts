import { Vector3, type Object3D } from 'three';
import './style.css';
import { HullSpray, type SplashingShip } from './ocean/hull-spray';
import { Ocean } from './ocean/ocean';
import { Spray } from './ocean/spray';
import { SeaClock } from './sea/clock';
import { changeSea, mixAt, steadySea } from './sea/sea-state';
import { changeSpeed, courseAt, shipPose, type ShipCourse } from './sea/ship-motion';
import { SEA_STATES, seaMoment, surfaceAt, type SeaStateId } from './sea/waves';
import { SHIPS, buildShip } from './ships';
import { getSurfaceTextures } from './textures/surface-textures';
import { SURFACES } from './textures/surfaces';
import { WATER_TEXTURE_BYTES } from './textures/water-textures';
import type { ShipUserData } from './ships/build-ship';
import { SLAM_ANCHORS } from './ships/parts/slam-points';
import { FIRST_PERSON_FOV, FIRST_PERSON_VIEWS, FirstPersonCamera, type FirstPersonView } from './viewer/first-person';
import { Hud } from './viewer/hud';
import { OrbitCamera } from './viewer/orbit';
import { placeShip } from './viewer/ship-placement';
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
const spray = new Spray(clock.now());
const hullSpray = new HullSpray(spray, clock.now());
stage.scene.add(spray);
let sea = steadySea(SEA_STATES[0].id);
const ORIGIN = new Vector3();

/** Rota do navio exibido; trocar de navio mantém o lugar. */
let course: ShipCourse = { x: 0, z: 0, heading: 0, fromSpeed: 0, speed: 0, startedAt: 0 };
let sailing = false;

/** Põe o navio na rota, sobre a água do instante `t`. */
function floatShip(ship: Object3D, t: number): void {
  const { length, beam, motion } = ship.userData as ShipUserData;
  placeShip(ship, shipPose({ length, beam, lag: motion.lag }, courseAt(course, t), mixAt(sea, t), t));
}

/** O navio exibido, como a detecção de impactos o vê. */
function splashing(ship: Object3D): SplashingShip {
  const { id, length, beam, motion } = ship.userData as ShipUserData;
  const anchors = SLAM_ANCHORS.map((name) => ship.getObjectByName(name)!);
  return {
    key: id,
    hull: { length, beam, lag: motion.lag },
    course,
    points: anchors.map((anchor) => anchor.position),
    outward: anchors.map((anchor) => anchor.userData.direction as Vector3),
  };
}

/** Ajusta a velocidade do navio exibido ao seletor de navegação. */
function updateSpeed(ship: Object3D): void {
  course = changeSpeed(course, sailing ? (ship.userData as ShipUserData).motion.speed : 0, clock.now());
}

stage.onUpdate(() => {
  const now = clock.now();
  const ship = showcase.object;
  if (ship) floatShip(ship, now);
  hullSpray.update(ship ? [splashing(ship)] : [], sea, now);
  const mix = mixAt(sea, now);
  ocean.update(mix, now, ship?.position ?? ORIGIN);
  if (cameraMode === 'orbit') {
    const water = seaMoment(mix, now);
    orbit.update(ship, (x, z) => surfaceAt(water, x, z).height);
  } else firstPerson.update();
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
    const ship = buildShip(config);
    updateSpeed(ship);
    floatShip(ship, clock.now());
    showcase.show(ship, config.name);
    const { length, beam, cutout } = ship.userData as ShipUserData;
    ocean.setShips([{ object: ship, length, beam, cutout }]);
    // Mantém o modo de câmera: em primeira pessoa, vai para o mesmo anchor do novo navio.
    if (cameraMode !== 'orbit') firstPerson.attach(ship, anchorOf(cameraMode));
  },
);

hud.createSelector(
  'Mar',
  SEA_STATES.map(({ id, label }) => ({ id, label })),
  (id) => {
    sea = changeSea(sea, id as SeaStateId, clock.now());
  },
);

hud.createSelector(
  'Navegação',
  [
    { id: 'parked', label: 'Parado' },
    { id: 'sailing', label: 'Navegando' },
  ],
  (id) => {
    sailing = id === 'sailing';
    if (showcase.object) updateSpeed(showcase.object);
  },
);

// Só em desenvolvimento: acesso pelo console para inspecionar a cena (ex.: posicionar a câmera).
if (import.meta.env.DEV) Object.assign(window, { viewer: { stage, orbit, showcase, ocean, clock, spray } });

stage.start();
