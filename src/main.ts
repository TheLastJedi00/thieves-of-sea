import type { Object3D, Vector3 } from 'three';
import './style.css';
import { atmosphereAt } from './atmosphere/atmosphere';
import type { QualitySettings } from './atmosphere/quality';
import { HOURS, changeHour, dayAt, steadyHour, type HourId } from './atmosphere/day';
import { ActionButtons } from './input/action-buttons';
import { NO_ACTIONS, NO_MOVE, type ActionStates } from './input/actions';
import { safeInsets } from './input/dom';
import { Input } from './input/input';
import { KeyboardMouse } from './input/keyboard-mouse';
import { TouchControls } from './input/touch-controls';
import { hullSight } from './atmosphere/sight';
import { LampGlow } from './lighting/lamp-glow';
import { adaptExposure } from './lighting/exposure';
import { aimAt } from './player/targeting';
import { HullSpray, type SplashingShip } from './ocean/hull-spray';
import { Ocean } from './ocean/ocean';
import { Spray } from './ocean/spray';
import { IDLE_OPERATOR, operate, promptFor, type Hands, type Operator } from './controls/operator';
import { createControls, helmAt, type ShipControls } from './controls/ship-controls';
import { advance, startVoyage, type Voyage } from './controls/voyage';
import { SeaClock } from './sea/clock';
import { changeSea, mixAt, steadySea } from './sea/sea-state';
import { courseAt, shipPose } from './sea/ship-motion';
import { SEA_STATES, seaMoment, surfaceAt, type SeaStateId } from './sea/waves';
import { SHIPS, buildShip } from './ships';
import { getSurfaceTextures } from './textures/surface-textures';
import { SURFACES } from './textures/surfaces';
import { WATER_TEXTURE_BYTES } from './textures/water-textures';
import type { ShipUserData } from './ships/build-ship';
import { SLAM_ANCHORS } from './ships/parts/slam-points';
import { DevPanel } from './viewer/dev-panel';
import { FIRST_PERSON_FOV, FirstPersonCamera } from './viewer/first-person';
import { Hud } from './viewer/hud';
import { InteractionHud } from './viewer/interaction-hud';
import { placeShip } from './viewer/ship-placement';
import { QUALITY_CHOICES, QualityControl, type QualityChoice } from './viewer/quality-control';
import { Showcase, disposeModel } from './viewer/showcase';
import { Stage } from './viewer/stage';
import { Rain } from './weather/rain';

const app = document.querySelector<HTMLDivElement>('#app')!;
const stage = new Stage(app);
const hud = new Hud(app, stage);
const showcase = new Showcase(stage, hud);
const firstPerson = new FirstPersonCamera(stage.camera);
stage.camera.fov = FIRST_PERSON_FOV;
stage.camera.updateProjectionMatrix();
const interaction = new InteractionHud(app);
const touch = new TouchControls(stage.canvas, undefined, safeInsets);
const input = new Input([new KeyboardMouse(stage.canvas), touch, new ActionButtons(interaction.buttons)]);
input.enabled = true;
app.append(touch.element);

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
/** O navio do jogador. */
interface Vessel {
  readonly object: Object3D;
  readonly data: ShipUserData;
  controls: ShipControls;
  voyage: Voyage;
}
let vessel: Vessel | null = null;
let operator: Operator = IDLE_OPERATOR;
/** Navio parado do painel de desenvolvimento, visto como o de outra tripulação. */
let other: Vessel | null = null;
let otherLit = true;

/** Navios que a água reconhece: o do jogador e os que estão à vista. */
let afloat: readonly Vessel[] = [];
function setAfloat(ships: readonly Vessel[]): void {
  if (ships.length === afloat.length && ships.every((ship, i) => ship === afloat[i])) return;
  afloat = ships;
  ocean.setShips(ships.map(({ object, data: { length, beam, cutout } }) => ({ object, length, beam, cutout })));
}

const glow = new LampGlow();
stage.scene.add(glow);

function removeOther(): void {
  if (!other) return;
  setAfloat(afloat.filter((ship) => ship !== other));
  stage.scene.remove(other.object);
  disposeModel(other.object);
  other = null;
}

function placeOther(distance: number): void {
  removeOther();
  const config = SHIPS.find((s) => s.id === 'brigantine')!;
  const object = buildShip(config, { foreign: true });
  const data = object.userData as ShipUserData;
  const now = clock.now();
  const { x, z, heading } = courseAt(vessel!.voyage.course, now);
  // De lado para quem olha, para mostrar o costado.
  const place = { x: x + Math.sin(heading) * distance, z: z - Math.cos(heading) * distance, heading: heading + Math.PI / 2 };
  other = { object, data, controls: createControls(config, data.parts.lamps.spots.length), voyage: startVoyage(place, now) };
  lightOther(otherLit);
  stage.scene.add(object);
}

function lightOther(on: boolean): void {
  otherLit = on;
  if (other) other.controls = { ...other.controls, lamps: other.controls.lamps.map(() => on) };
}

const dev =
  import.meta.env.DEV && new URLSearchParams(location.search).has('dev')
    ? new DevPanel(stage, hud, {
        goTo: (view) => {
          if (!vessel) return;
          letGo(vessel);
          firstPerson.start(vessel.object, view);
        },
        testShip: (distance) => (distance === null ? removeOther() : placeOther(distance)),
        testLights: lightOther,
        orbiting: (on) => {
          input.enabled = !on;
          interaction.visible = !on;
        },
      })
    : null;

/** Põe o navio na rota, sobre a água do instante `t`. */
function floatShip({ object, data: { length, beam, motion }, voyage }: Vessel, t: number): void {
  placeShip(object, shipPose({ length, beam, lag: motion.lag }, courseAt(voyage.course, t), mixAt(sea, t), t));
}

/** O navio, como a detecção de impactos o vê. */
function splashing(ship: Vessel): SplashingShip {
  const { object, data: { id, length, beam, motion }, voyage } = ship;
  const anchors = SLAM_ANCHORS.map((name) => object.getObjectByName(name)!);
  return {
    key: ship === other ? 'other' : id,
    hull: { length, beam, lag: motion.lag },
    course: voyage.course,
    points: anchors.map((anchor) => anchor.position),
    outward: anchors.map((anchor) => anchor.userData.direction as Vector3),
  };
}

/** Passa ao navio o que as mãos do jogador fazem. A rota já foi levada até `t` com os controles antigos. */
function handle(own: Vessel, hands: Hands, t: number): void {
  const wasSteering = operator.steering;
  ({ operator, controls: own.controls } = operate(operator, own.controls, own.data.handling, hands, t));
  if (operator.steering && !wasSteering) firstPerson.stand(own.object.getObjectByName('helm')!.position);
}

/** Larga tudo: o trabalho em curso para onde está. */
function letGo(own: Vessel): void {
  const t = clock.now();
  own.voyage = advance(own.voyage, own.controls, own.data.handling, own.data.motion.speed, t);
  handle(own, { target: null, actions: operator.steering ? RELEASE : NO_ACTIONS, moveX: 0, people: 1 }, t);
}
const RELEASE: ActionStates = { ...NO_ACTIONS, interact: { held: false, pressed: true } };

/** O que some do navio de longe. */
const SHIP_MESHES = ['hull', 'sails', 'rigging', 'glass', 'moving'];

let lastFrame = performance.now();
stage.onUpdate((dt) => {
  const now = clock.now();
  // Tempo real do quadro: o `dt` do palco é limitado e esconderia a lentidão.
  const frame = performance.now();
  quality.frame((frame - lastFrame) / 1000);
  lastFrame = frame;
  const own = vessel!;
  const { object: ship, data } = own;
  own.voyage = advance(own.voyage, own.controls, data.handling, data.motion.speed, now);
  floatShip(own, now);
  const mix = mixAt(sea, now);
  ocean.update(mix, now, ship.position);
  const atmosphere = atmosphereAt(dayAt(day, now), mix);
  stage.lighting.update(atmosphere);
  if (other) {
    floatShip(other, now);
    other.data.parts.pose(other.controls, now);
  }
  rain.update(mix, now, atmosphere.rain);

  const actions = input.read();
  if (dev?.orbiting) {
    const water = seaMoment(mix, now);
    dev.orbit.update(ship, (x, z) => surfaceAt(water, x, z).height);
  } else firstPerson.update(dt, operator.steering ? { ...actions, move: NO_MOVE } : actions);
  const feet = dev?.orbiting ? null : firstPerson.feet;
  const room = feet && data.roomAt(feet);
  const sight = feet && firstPerson.sight;
  const target = sight && !operator.steering ? aimAt(data.stations, sight.eye, sight.look, room) : null;
  handle(own, { target, actions: actions.actions, moveX: actions.move.x, people: 1 + (dev?.helpers ?? 0) }, now);
  data.parts.highlight(target);
  data.parts.pose(own.controls, now);
  data.parts.doors.update(feet ? [feet] : [], dt);
  interaction.showPrompt(promptFor(operator, target, own.controls, data.masts, now));
  interaction.showHelm(operator.steering ? { helm: helmAt(own.controls, now), heading: courseAt(own.voyage.course, now).heading } : null);

  if (other) {
    const sight = hullSight(atmosphere, stage.camera.position.distanceTo(other.object.position));
    other.data.sight.value = sight;
    for (const name of SHIP_MESHES) other.object.getObjectByName(name)!.visible = sight > 0;
    setAfloat(sight > 0 ? [own, other] : [own]);
  }
  hullSpray.update(afloat.map(splashing), sea, now);
  glow.update([own, ...(other ? [other] : [])].map((ship) => ({ object: ship.object, glow: ship.data.glow, lamps: ship.data.parts.lamps, own: ship === own })), atmosphere, stage.camera.position);

  // Dentro de um cômodo quase não se vê o mar: sem reflexo nem transparência para calcular.
  const indoors = room !== null;
  ocean.passes.enabled = !indoors;
  ship.getObjectByName('shafts')!.visible = effects.shafts && indoors && atmosphere.sunDisc + atmosphere.moonDisc > 0;
  stage.lighting.rays.enabled = effects.sunRays && !indoors;
  stage.renderer.toneMappingExposure = adaptExposure(stage.renderer.toneMappingExposure, indoors, atmosphere.night, data.parts.lamps.litIn(room), dt);
});

stage.onBeforeRender(() => stage.lighting.withoutFog(() => ocean.passes.render(stage.renderer, stage.scene, stage.camera)));
stage.onBeforeRender(() => stage.lighting.rays.prepare(stage.renderer, stage.scene, stage.camera));

hud.createSelector(
  'Navio',
  SHIPS.map(({ id, name }) => ({ id, label: name })),
  (id) => {
    const config = SHIPS.find((s) => s.id === id)!;
    const ship = buildShip(config);
    const data = ship.userData as ShipUserData;
    const now = clock.now();
    // O navio novo recomeça parado, no lugar e no rumo do anterior.
    const place = vessel ? courseAt(vessel.voyage.course, now) : { x: 0, z: 0, heading: 0 };
    vessel = { object: ship, data, controls: createControls(config, data.parts.lamps.spots.length), voyage: startVoyage(place, now) };
    operator = IDLE_OPERATOR;
    input.release();
    data.parts.pose(vessel.controls, now);
    floatShip(vessel, now);
    showcase.show(ship, config.name);
    setAfloat([vessel, ...afloat.filter((ship) => ship === other)]);
    stage.lighting.follow(ship);
    rain.setShip({ object: ship, cover: data.cover });
    firstPerson.start(ship, 'captain');
    dev?.setShip(ship);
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

hud.createSelector('Qualidade', QUALITY_CHOICES, (id) => quality.select(id as QualityChoice), hud.bottom);

// Só em desenvolvimento: acesso pelo console para inspecionar a cena (ex.: posicionar a câmera).
if (import.meta.env.DEV) Object.assign(window, { viewer: { stage, showcase, ocean, clock, spray, rain, firstPerson, input, quality, dev, vessel: () => vessel } });

stage.start();
