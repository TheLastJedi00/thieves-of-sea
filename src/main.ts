import { Vector3, type Object3D } from 'three';
import './style.css';
import { atmosphereAt } from './atmosphere/atmosphere';
import type { QualitySettings } from './atmosphere/quality';
import { HOURS, changeHour, dayAt, steadyHour, type HourId } from './atmosphere/day';
import { safeInsets } from './input/dom';
import { Input } from './input/input';
import { KeyboardMouse } from './input/keyboard-mouse';
import { TouchControls } from './input/touch-controls';
import { adaptExposure } from './lighting/exposure';
import { HullSpray, type SplashingShip } from './ocean/hull-spray';
import { Ocean } from './ocean/ocean';
import { Spray } from './ocean/spray';
import { createControls, type ShipControls } from './controls/ship-controls';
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
import { FIRST_PERSON_FOV, FIRST_PERSON_VIEWS, FirstPersonCamera, viewsOf, type FirstPersonView } from './viewer/first-person';
import { Hud } from './viewer/hud';
import { OrbitCamera } from './viewer/orbit';
import { placeShip } from './viewer/ship-placement';
import { QUALITY_CHOICES, QualityControl, type QualityChoice } from './viewer/quality-control';
import { Showcase } from './viewer/showcase';
import { Stage } from './viewer/stage';
import { Rain } from './weather/rain';

const app = document.querySelector<HTMLDivElement>('#app')!;
const stage = new Stage(app);
const hud = new Hud(app, stage);
const orbit = new OrbitCamera(stage.camera, stage.canvas);
const showcase = new Showcase(stage, orbit, hud);
const firstPerson = new FirstPersonCamera(stage.camera);
const touch = new TouchControls(stage.canvas, undefined, safeInsets);
const input = new Input([new KeyboardMouse(stage.canvas), touch]);
app.append(touch.element);
const ORBIT_FOV = stage.camera.fov;

const textureKiB = Math.round(getSurfaceTextures().bytes / 1024);
hud.stats.setLine('textures', `Texturas ${textureKiB} KiB · ${SURFACES.length} camadas`);
hud.stats.setLine('water', `Água ${Math.round(WATER_TEXTURE_BYTES / 1024)} KiB`);

const rain = new Rain();
stage.scene.add(rain);

let effects: QualitySettings;
const quality = new QualityControl(window.matchMedia('(pointer: coarse)').matches ? 'low' : 'high', (settings) => {
  stage.lighting.shadowMap = settings.shadowMap;
  rain.dropLimit = settings.rainDrops;
  effects = settings;
});
hud.stats.setLine('quality', () => `Qualidade ${quality.label} · alvos ${((stage.lighting.shadowBytes + stage.lighting.rays.bytes) / 2 ** 20).toFixed(1)} MiB`);
hud.stats.setLine('gpu', () => (stage.gpu.milliseconds === null ? 'GPU sem medida' : `GPU ${stage.gpu.milliseconds.toFixed(1)} ms`));

const ocean = new Ocean();
stage.scene.add(ocean);

const clock = new SeaClock();
const spray = new Spray(clock.now());
const hullSpray = new HullSpray(spray, clock.now());
stage.scene.add(spray);
let sea = steadySea(SEA_STATES[0].id);
const FIRST_HOUR: HourId = 'noon';
let day = steadyHour(FIRST_HOUR);
const ORIGIN = new Vector3();

/** Rota do navio exibido; trocar de navio mantém o lugar. */
let course: ShipCourse = { x: 0, z: 0, heading: 0, fromSpeed: 0, speed: 0, startedAt: 0 };
let sailing = false;
let controls: ShipControls;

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

let lastFrame = performance.now();
stage.onUpdate((dt) => {
  const now = clock.now();
  // Tempo real do quadro: o `dt` do palco é limitado e esconderia a lentidão.
  const frame = performance.now();
  quality.frame((frame - lastFrame) / 1000);
  lastFrame = frame;
  const ship = showcase.object;
  if (ship) floatShip(ship, now);
  hullSpray.update(ship ? [splashing(ship)] : [], sea, now);
  const mix = mixAt(sea, now);
  ocean.update(mix, now, ship?.position ?? ORIGIN);
  const atmosphere = atmosphereAt(dayAt(day, now), mix);
  stage.lighting.update(atmosphere);
  rain.update(mix, now, atmosphere.rain);
  if (cameraMode === 'orbit') {
    const water = seaMoment(mix, now);
    orbit.update(ship, (x, z) => surfaceAt(water, x, z).height);
  } else firstPerson.update(dt, input.read());
  if (!ship) return;
  const feet = cameraMode === 'orbit' ? null : firstPerson.feet;
  const userData = ship.userData as ShipUserData;
  userData.parts.pose(controls, now);
  userData.parts.doors.update(feet ? [feet] : [], dt);
  // Dentro de um cômodo quase não se vê o mar: sem reflexo nem transparência para calcular.
  const indoors = feet !== null && (ship.userData as ShipUserData).roomAt(feet) !== null;
  ocean.passes.enabled = !indoors;
  ship.getObjectByName('shafts')!.visible = effects.shafts && indoors && atmosphere.sunDisc + atmosphere.moonDisc > 0;
  stage.lighting.rays.enabled = effects.sunRays && !indoors;
  const lit = feet !== null && userData.parts.lamps.litIn(userData.roomAt(feet));
  stage.renderer.toneMappingExposure = adaptExposure(stage.renderer.toneMappingExposure, indoors, atmosphere.night, lit, dt);
});

stage.onBeforeRender(() => stage.lighting.withoutFog(() => ocean.passes.render(stage.renderer, stage.scene, stage.camera)));
stage.onBeforeRender(() => stage.lighting.rays.prepare(stage.renderer, stage.scene, stage.camera));

type CameraMode = 'orbit' | FirstPersonView;
let cameraMode: CameraMode = 'orbit';

function setCameraMode(mode: CameraMode): void {
  cameraMode = mode;
  orbit.controls.enabled = mode === 'orbit';
  input.enabled = mode !== 'orbit';
  // Teclas e dedos de antes da troca não valem para o novo ponto de partida.
  input.release();
  stage.camera.fov = mode === 'orbit' ? ORBIT_FOV : FIRST_PERSON_FOV;
  stage.camera.updateProjectionMatrix();
  const ship = showcase.object;
  if (!ship) return;
  if (mode === 'orbit') orbit.frame(ship);
  else firstPerson.start(ship, mode);
}

const cameraSelector = hud.createSelector(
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
    controls = createControls(config, (ship.userData as ShipUserData).parts.lamps.spots.length);
    updateSpeed(ship);
    floatShip(ship, clock.now());
    showcase.show(ship, config.name);
    const { length, beam, cutout, cover } = ship.userData as ShipUserData;
    ocean.setShips([{ object: ship, length, beam, cutout }]);
    stage.lighting.follow(ship);
    rain.setShip({ object: ship, cover });
    // Em primeira pessoa, vai para o mesmo ponto de partida do novo navio, ou para o timão se não houver.
    const views = viewsOf(ship);
    cameraSelector.offer(['orbit', ...views]);
    if (cameraMode !== 'orbit') cameraSelector.select(views.includes(cameraMode) ? cameraMode : 'captain');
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
  'Hora',
  HOURS.map(({ id, label }) => ({ id, label })),
  (id) => {
    day = changeHour(day, id as HourId, clock.now());
  },
  hud.top,
  FIRST_HOUR,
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

hud.createSelector('Qualidade', QUALITY_CHOICES, (id) => quality.select(id as QualityChoice), hud.bottom);

// Só em desenvolvimento: acesso pelo console para inspecionar a cena (ex.: posicionar a câmera).
if (import.meta.env.DEV) Object.assign(window, { viewer: { stage, orbit, showcase, ocean, clock, spray, rain, firstPerson, input, quality } });

stage.start();
