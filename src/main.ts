import { Vector3, type Object3D } from 'three';
import './style.css';
import { atmosphereAt } from './atmosphere/atmosphere';
import type { QualitySettings } from './atmosphere/quality';
import { stormSkyAt } from './atmosphere/storm-sky';
import { underwater } from './atmosphere/underwater';
import { stormsAt } from './climate/storms';
import { changeHour, shownDay, steadyHour } from './atmosphere/day';
import { FUSE_TIME, LOAD_TIME } from './combat/cannon';
import { toShip, type World } from './combat/flight';
import type { Airborne } from './combat/projectiles';
import { ActionButtons } from './input/action-buttons';
import { NO_ACTIONS, NO_CHOICE, NO_INPUT, NO_LOOK, NO_MOVE, type ActionStates } from './input/actions';
import { safeInsets } from './input/dom';
import { Input } from './input/input';
import { KeyboardMouse } from './input/keyboard-mouse';
import { TouchControls } from './input/touch-controls';
import { createGear, dropAll, EMPTY_GRIP, fillHands, gearPrompt, handleGear, letGoGun, menuOf, restock, settleGear, workTarget, aimLabel, type Gear, type GearEvent, type Grip } from './items/crew';
import { EMPTY_STOVE, meatLabel } from './items/galley';
import type { Ammo } from './items/items';
import { hullSight } from './atmosphere/sight';
import { LampGlow } from './lighting/lamp-glow';
import { adaptExposure } from './lighting/exposure';
import { holdProgress, type HoldTask } from './player/hold-task';
import { canReturn, offersCurrent } from './player/current';
import { CURRENT_PROMPT, ladderPrompt, withItem } from './player/prompts';
import { FULL_HEALTH, heal, hurt, hurtByShot } from './player/vitals';
import { createBody, WORLD, type Body } from './player/frames';
import { EYE_HEIGHT } from './player/player';
import { HullProbes } from './viewer/hull-probes';
import { beforeShoal, nearestBeach, SHOAL_SPEED } from './world/dev-places';
import { Archipelago } from './islands/archipelago';
import { CliffSpray } from './ocean/cliff-spray';
import { focusOf } from './ocean/focus';
import { HullSpray, type SplashingShip } from './ocean/hull-spray';
import { Ocean } from './ocean/ocean';
import { waterColorAt } from './ocean/shallows';
import { SHORE_MAP_BYTES } from './ocean/shore-map';
import { Spray } from './ocean/spray';
import { aimInfo, routeLabel } from './controls/chart-info';
import { MAX_MARKERS } from './controls/chart-markers';
import { chartPrompt, EMPTY_CHART, handleChart, type Chart, type ChartHands } from './controls/chart-table';
import { trimsAt } from './controls/sailing';
import { fullnessLabel } from './sea/sail-trim';
import { holdsBody, IDLE_OPERATOR, letGoPosts, operate, promptFor, type Hands, type Operator } from './controls/operator';
import { atRest } from './controls/work';
import { createControls, helmAt, moor, type ShipControls } from './controls/ship-controls';
import { FREE_ROOM } from './controls/aground';
import { freePlaceNear, SEABED } from './controls/grounding';
import { Stranding } from './controls/stranding';
import { advance, postpone, startVoyage, type Voyage } from './controls/voyage';
import { SeaClock } from './sea/clock';
import { LIVE_SEA, changeSea, liveShare, seaWeather } from './sea/sea-state';
import { courseAt, type ShipPlace } from './sea/ship-motion';
import { waterHeight } from './sea/waves';
import type { Mooring } from './ships/parts/anchor';
import { SHIPS, buildShip } from './ships';
import { CHART_TEXTURE_BYTES, prepareChart } from './textures/chart-art';
import { getSurfaceTextures } from './textures/surface-textures';
import { SURFACES } from './textures/surfaces';
import { WATER_TEXTURE_BYTES } from './textures/water-textures';
import type { ShipUserData } from './ships/build-ship';
import type { ShipConfig } from './ships/types';
import { SLAM_ANCHORS } from './ships/parts/slam-points';
import { Battle, type FightingShip } from './viewer/battle';
import { ChartView } from './viewer/chart-view';
import { DevPanel } from './viewer/dev-panel';
import { FIRST_PERSON_FOV, bodyAt, type FirstPersonView } from './viewer/first-person';
import { Hud } from './viewer/hud';
import { ItemView } from './viewer/item-view';
import { InteractionHud } from './viewer/interaction-hud';
import { Lighthouse } from './viewer/lighthouse';
import { Shade } from './viewer/shade';
import { VitalsHud } from './viewer/vitals-hud';
import { ReadingCamera } from './viewer/reading-camera';
import { Seafarer, deckOf, type Deck } from './viewer/seafarer';
import { Volcanoes } from './viewer/volcanoes';
import { placeShip } from './viewer/ship-placement';
import { QUALITY_CHOICES, QualityControl, type QualityChoice } from './viewer/quality-control';
import { Showcase, disposeModel } from './viewer/showcase';
import { Stage } from './viewer/stage';
import { Submersion } from './viewer/submersion';
import { Rain } from './weather/rain';
import { BORDER_NOTICES, borderAt, isBeyond } from './world/border';
import { stormPlace } from './world/destinations';
import { beaconPrompt, beaconStand, FIXTURES, tendBeacon } from './world/beacon-post';
import { groundHit } from './world/ground-hit';
import { terrainAt } from './world/land';
import { START } from './world/start';

const app = document.querySelector<HTMLDivElement>('#app')!;
const stage = new Stage(app);
const hud = new Hud(app, stage);
const showcase = new Showcase(stage, hud);
const player = new Seafarer(stage.camera, FIXTURES);
const readingCamera = new ReadingCamera(stage.camera);
stage.camera.fov = FIRST_PERSON_FOV;
stage.camera.updateProjectionMatrix();
const vitalsHud = new VitalsHud(app);
const interaction = new InteractionHud(app);
const touch = new TouchControls(stage.canvas, undefined, safeInsets);
const input = new Input([new KeyboardMouse(stage.canvas), touch, new ActionButtons(interaction.buttons, interaction.list, interaction.zoom)]);
input.enabled = true;
app.append(touch.element);

const textureKiB = Math.round(getSurfaceTextures().bytes / 1024);
hud.stats.setLine('textures', `Texturas ${textureKiB} KiB · ${SURFACES.length} camadas`);
hud.stats.setLine('water', `Água ${Math.round(WATER_TEXTURE_BYTES / 1024)} KiB · costa ${Math.round(SHORE_MAP_BYTES / 1024)} KiB · mapa ${Math.round(CHART_TEXTURE_BYTES / 1024)} KiB`);

const rain = new Rain();
stage.scene.add(rain);

const islands = new Archipelago();
stage.scene.add(islands.terrain, islands.flora);
hud.stats.setLine('islands', () => islands.summary);

let effects: QualitySettings;
let battle: Battle;
let particles = 0;
let volcanoes: Volcanoes;
const quality = new QualityControl(window.matchMedia('(pointer: coarse)').matches ? 'low' : 'high', (settings) => {
  stage.lighting.shadowMap = settings.shadowMap;
  rain.dropLimit = settings.rainDrops;
  particles = settings.particles;
  if (battle) battle.effects.limit = particles;
  if (volcanoes) volcanoes.low = settings.fewPlumes;
  islands.quality = settings;
  effects = settings;
});
hud.stats.setLine('quality', () => `Qualidade ${quality.label} · alvos ${((stage.lighting.shadowBytes + stage.lighting.rays.bytes) / 2 ** 20).toFixed(1)} MiB`);
hud.stats.setLine('gpu', () => (stage.gpu.milliseconds === null ? 'GPU sem medida' : `GPU ${stage.gpu.milliseconds.toFixed(1)} ms`));

const ocean = new Ocean();
stage.scene.add(ocean);

const clock = new SeaClock();
const spray = new Spray(clock.now());
const hullSpray = new HullSpray(spray, clock.now());
const cliffSpray = new CliffSpray(spray, clock.now());
stage.scene.add(spray);
battle = new Battle(stage.scene, spray, clock.now());
battle.effects.limit = particles;
const submersion = new Submersion((bubbles) => battle.effects.emit(bubbles), spray);
volcanoes = new Volcanoes(stage.scene, clock.now(), effects!.fewPlumes);
// O mar da região e a hora do relógio; só o painel de desenvolvimento impõe outros.
let sea = LIVE_SEA;
let day = steadyHour('clock');
/** Um navio com o que se passa nele. */
interface Vessel extends Deck {
  controls: ShipControls;
  voyage: Voyage;
  /** Baús, fogão e canhões. */
  gear: Gear;
  /** Vista e marcadores do mapa na mesa do capitão. */
  chart: Chart;
}
let vessel: Vessel | null = null;
const shade = new Shade();
/** Sondas do casco, do painel de desenvolvimento. */
const probes = new HullProbes();
let probing = false;
const homeward = hud.createButton('Voltar ao navio', () => player.survival.ask(clock.now()));

/** O navio, parado em `place`, com a pose tirada da rota dele. */
function launchVessel(object: Object3D, config: ShipConfig, key: string, place: ShipPlace, t: number): Vessel {
  const { parts, stores, guns } = object.userData as ShipUserData;
  const own: Vessel = {
    ...deckOf(object, key, key === OTHER, () => ({ course: own.voyage.course, sea, seat: own.voyage.seat })),
    controls: moor(createControls(config, parts.lamps.spots.length), depthAt(place)),
    voyage: startVoyage(place, t),
    gear: createGear(stores, guns.length),
    chart: EMPTY_CHART,
  };
  return own;
}
const depthAt = ({ x, z }: Pick<ShipPlace, 'x' | 'z'>): number => -terrainAt(x, z);
const mooringOf = ({ frame }: Vessel, t: number): Mooring => ({ pose: frame.poseAt(t), groundAt: terrainAt });
const OTHER = 'other';
const fleet = (): Vessel[] => [vessel, other].filter((ship) => ship !== null);

let grip: Grip = EMPTY_GRIP;
/** O item na mão e o que voa, desenhados com o navio do jogador. */
let items: ItemView | null = null;
let chartView: ChartView | null = null;

/** Segurando para acender o farol. */
let tending: HoldTask | null = null;
const stranding = new Stranding();
let operator: Operator = IDLE_OPERATOR;
/** Disparou ou arremessou no quadro anterior. */
let fought = false;
/** Navio parado do painel de desenvolvimento, visto como o de outra tripulação. */
let other: Vessel | null = null;
let otherLit = true;
/** O navio cujos conveses barram a chuva: o último em que o jogador esteve. */
let sheltering: Vessel | Deck | null = null;
/** O navio está além da borda do mapa. */
let beyond = false;

/** Navios que a água reconhece: o do jogador e os que estão à vista. */
let afloat: readonly Vessel[] = [];
function setAfloat(ships: readonly Vessel[]): void {
  if (ships.length === afloat.length && ships.every((ship, i) => ship === afloat[i])) return;
  afloat = ships;
  ocean.setShips(ships.map(({ object, data: { length, beam, cutout } }) => ({ object, length, beam, cutout })));
}

const glow = new LampGlow();
stage.scene.add(glow);
const lighthouse = new Lighthouse(undefined, (particles) => battle.effects.emit(particles));

function removeOther(): void {
  if (!other) return;
  if (player.deck === other) toHelm(vessel!);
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
  data.parts.poseStove(EMPTY_STOVE, 0);
  const now = clock.now();
  const { x, z, heading } = courseAt(vessel!.voyage.course, now);
  // De lado para quem olha, para mostrar o costado.
  const place = { x: x + Math.sin(heading) * distance, z: z - Math.cos(heading) * distance, heading: heading + Math.PI / 2 };
  other = launchVessel(object, config, OTHER, place, now);
  lightOther(otherLit);
  stage.scene.add(object);
}

/** Põe o jogador num ponto de partida do navio dele. */
function toHelm(own: Vessel, view: FirstPersonView = 'captain'): void {
  player.place(bodyAt(own.object, view, own.frame.id), [own], clock.now());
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
          toHelm(vessel, view);
        },
        travel: (to) => {
          if (!vessel) return;
          const now = clock.now();
          if (player.deck !== vessel) toHelm(vessel);
          battle.reset();
          islands.arrive();
          vessel.voyage = startVoyage(to === 'storm' ? stormPlace(courseAt(vessel.voyage.course, now), now) : to, now);
        },
        changeSea: (id) => {
          sea = changeSea(sea, id, clock.now());
        },
        changeHour: (id) => {
          day = changeHour(day, id, clock.now());
        },
        advanceClock: (minutes) => {
          const now = clock.now();
          battle.reset();
          for (const ship of [vessel, other]) if (ship) ship.voyage = postpone(advance(ship.voyage, ship.controls, ship.data, now).voyage, minutes * 60);
          clock.offsetMs += minutes * 60_000;
        },
        testShip: (distance) => (distance === null ? removeOther() : placeOther(distance)),
        testLights: lightOther,
        lightBeacon: (on) => {
          lighthouse.litAt = on ? clock.now() : null;
        },
        strand: (where) => {
          if (!vessel) return;
          const now = clock.now();
          letGo(vessel);
          const { x, z, heading } = courseAt(vessel.voyage.course, now);
          const { beam } = vessel.data;
          const swimmer = (away: number): Body => ({ ...createBody(WORLD.id, x + Math.cos(heading) * away, 0.25 - EYE_HEIGHT, z + Math.sin(heading) * away, -heading + Math.PI / 2), mode: 'swim', grounded: false });
          const beach = where === 'beach' ? nearestBeach({ x, z }) : null;
          const body = where === 'beside' ? swimmer(beam / 2 + 3) : where === 'far' ? swimmer(100) : where === 'fire' ? beaconStand() : beach && createBody(WORLD.id, beach.at.x, beach.at.y, beach.at.z, -beach.seaward);
          if (body) player.place(body, fleet(), now);
        },
        runAshore: () => {
          if (!vessel) return;
          const now = clock.now();
          if (player.deck !== vessel) toHelm(vessel);
          battle.reset();
          islands.arrive();
          const place = beforeShoal(courseAt(vessel.voyage.course, now), vessel.data.profile, SEABED);
          vessel.controls = { ...vessel.controls, sails: vessel.controls.sails.map(() => atRest(0)), anchor: atRest(0) };
          const voyage = startVoyage(place, now);
          vessel.voyage = { ...voyage, course: { ...voyage.course, fromSpeed: SHOAL_SPEED, speed: SHOAL_SPEED } };
        },
        ail: (what) => {
          const { survival } = player;
          const now = clock.now();
          if (what === 'heal') survival.vitals = heal(survival.vitals, FULL_HEALTH, now);
          else if (what === 'hurt') survival.vitals = hurt(survival.vitals, 30, 'fall', now);
          else survival.vitals = { ...survival.vitals, breath: { ...survival.vitals.breath, value: 0.01, since: now } };
        },
        showProbes: (on) => {
          probing = on;
          probes.show(on && vessel ? vessel.object : null, vessel?.data.profile);
          hud.stats.setLine('depth', () => (probing && vessel ? probes.update(vessel.data.profile, courseAt(vessel.voyage.course, clock.now())) : ''));
        },
        restock: () => {
          if (vessel) vessel.gear = restock(vessel.gear, vessel.data.stores);
        },
        shoot: (what) => {
          const own = vessel;
          if (!own) return;
          if (what === 'loaded') volley(own, () => true, null);
          else if (what === 'volley') volley(own, () => true, { kind: 'ball', litAt: null });
          else if (other) {
            // O bordo do navio de teste que está virado para o jogador.
            const side = Math.sign(other.object.worldToLocal(own.object.position.clone()).x);
            const { guns } = other.data;
            volley(other, (i) => guns.findIndex((gun) => gun.side === side) === i, { kind: 'ball', litAt: null });
          }
        },
        give: (kind) => {
          grip = fillHands(grip, kind);
        },
        showLevels: (on) => {
          islands.terrain.uniforms.terrainLevels.value = Number(on);
        },
        watching: (view) => {
          input.enabled = view !== 'orbit';
          interaction.visible = vitalsHud.visible = view === null;
        },
      })
    : null;

/** Põe o navio na rota, sobre a água do instante `t`. */
function floatShip(ship: Vessel, t: number): void {
  placeShip(ship.object, ship.frame.poseAt(t));
  ship.object.updateMatrixWorld(true);
}

/** O que um projétil encontra: a água de verdade, os cascos e a terra. */
function worldOf({ from, thrown }: Pick<Airborne, 'from' | 'thrown'>): World {
  return {
    waterAt: (x, z, t) => waterHeight(sea, x, z, t),
    hullAt: (point, t) => {
      for (const ship of fleet()) {
        const own = ship.frame.id === from;
        if (own && !thrown) continue;
        const { x, z } = courseAt(ship.voyage.course, t);
        if (Math.hypot(point.x - x, point.z - z) > ship.data.length) continue;
        const p = toShip(ship.frame.poseAt(t), point);
        if (own ? ship.data.touch(p) : ship.data.hit(p)) return ship.frame.id;
      }
      return null;
    },
    groundAt: groundHit,
  };
}

/** Mostra o que aconteceu nos baús, no fogão e nos canhões. */
function react(ship: Vessel, event: GearEvent, now: number): void {
  const fighter = fighting(ship);
  if (event.kind === 'cannon') battle.fire(fighter, event.gun, event.outcome, player.deck === ship ? player.room : null);
  else if (event.kind === 'served') interaction.announce(`${meatLabel(event.meat)}!`, now);
  else if (event.kind === 'thrown') battle.toss(player.origin, event.item, player.view.sight!, event.t);
  else if (event.kind === 'dropped') battle.drop(player.origin, event.item, player.view.sight!.eye, event.t);
  else if (event.kind === 'eaten') player.survival.vitals = heal(player.survival.vitals, event.amount, event.t);
  else if (event.kind === 'handBurst') battle.burstInHand(player.origin, fleet().filter((deck) => deck === player.deck).map(fighting)[0] ?? null, player.view.sight!, player.room, event.t);
}

const fighting = (ship: Vessel): FightingShip => ({ key: ship.frame.id, object: ship.object, data: ship.data, gear: ship.gear, poseAt: ship.frame.poseAt });

/** Carrega e dispara na hora os canhões de um navio (painel de desenvolvimento). */
function volley(ship: Vessel, chosen: (gun: number) => boolean, load: Ammo | null): void {
  const t = clock.now();
  ship.gear = { ...ship.gear, cannons: ship.gear.cannons.map((cannon, i) => (chosen(i) && (cannon.load || load) ? { ...cannon, load: cannon.load ?? { ammo: load!, since: t - LOAD_TIME }, fuseAt: t - FUSE_TIME, firedAt: null } : cannon)) };
}

/** Quem morre larga o posto onde ele está, e o item cai dali. */
function fallDead(own: Vessel, t: number): void {
  ({ operator, controls: own.controls } = letGoPosts(operator, own.controls, own.data.handling, own.data.masts.map(() => 0), t));
  const left = dropAll(own.gear, grip, own.data.traverse, t);
  ({ gear: own.gear, grip } = left);
  for (const event of left.events) react(own, event, t);
}

/** O navio, como a detecção de impactos o vê. */
function splashing(ship: Vessel): SplashingShip {
  const { object, data: { length, beam, motion }, voyage } = ship;
  const anchors = SLAM_ANCHORS.map((name) => object.getObjectByName(name)!);
  return {
    key: ship.frame.id,
    hull: { length, beam, lag: motion.lag },
    course: voyage.course,
    points: anchors.map((anchor) => anchor.position),
    outward: anchors.map((anchor) => anchor.userData.direction as Vector3),
  };
}

/** Passa ao navio o que as mãos do jogador fazem. A rota já foi levada até `t` com os controles antigos. */
function handle(own: Vessel, hands: Omit<Hands, 'moveX'> & ChartHands, t: number, dt: number): void {
  const was = operator;
  ({ operator, controls: own.controls } = operate(was, own.controls, own.data.handling, { ...hands, moveX: hands.move.x }, t));
  if (operator.steering && !was.steering) player.view.stand(own.object.getObjectByName('helm')!.position);
  const { chart, outcome } = handleChart(own.chart, was, operator, hands, courseAt(own.voyage.course, t), dt);
  own.chart = chart;
  if (outcome === 'full') interaction.announce(`Só cabem ${MAX_MARKERS} marcadores`, t);
}

/** Larga tudo: o trabalho em curso para onde está. */
function letGo(own: Vessel): void {
  const t = clock.now();
  own.voyage = advance(own.voyage, own.controls, own.data, t).voyage;
  ({ gear: own.gear, grip } = letGoGun(own.gear, { ...grip, menu: null }, own.data.traverse, t));
  handle(own, { target: null, actions: holdsBody(operator) ? RELEASE : NO_ACTIONS, move: NO_MOVE, look: NO_LOOK, choice: NO_CHOICE, people: 1 }, t, 0);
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
  const passage = advance(own.voyage, own.controls, data, now);
  own.voyage = passage.voyage;
  if (player.deck === own) for (const { strength, t } of passage.groundings) battle.jolt(strength, t);
  floatShip(own, now);
  submersion.release(stage.camera);
  if (other) {
    floatShip(other, now);
    other.data.parts.pose(other.controls, courseAt(other.voyage.course, now), now, mooringOf(other, now));
    other.data.parts.poseGuns(other.gear.cannons, now);
  }

  touch.pinching = operator.reading;
  const read = input.read();
  // A câmera livre fica com as teclas: o corpo não anda nem mexe em nada.
  const actions = dev?.flying ? NO_INPUT : read;
  const decks = fleet();
  /** O que as mãos pedem aos postos. */
  let hands: ActionStates = NO_ACTIONS;
  if (dev?.outside) dev.update(dt, ship, read, (x, z) => waterHeight(sea, x, z, now), terrainAt);
  else {
    const { reading } = operator;
    // Lendo o mapa, as mãos correm a vista, e a cabeça fica parada.
    const look = reading ? NO_LOOK : actions.look;
    const post = holdsBody(operator) || grip.gun !== null ? 'held' : operator.task || grip.eating || tending || player.survival.pull ? 'work' : null;
    const turn = player.update({ t: now, dt, read: actions, look, post, burden: grip.item ? 'item' : 'free', own, decks, fought, waterAt: (x, z, t) => waterHeight(sea, x, z, t) });
    hands = turn.actions;
    if (turn.fate === 'died') fallDead(own, now);
    else if (turn.fate === 'returned') grip = EMPTY_GRIP;
    readingCamera.update(dt, reading, ship, chartView!.table);
  }
  // Com a câmera em órbita, o mar fica no navio; de resto, em quem olha.
  ocean.update(sea, now, dev?.outside && !dev.flying ? ship.position : focusOf(ship.position, stage.camera.position));
  // Luz, céu, névoa e chuva são os do lugar de quem olha.
  const eye = stage.camera.position;
  submersion.update(stage.camera, { surface: waterHeight(sea, eye.x, eye.z, now), dry: dev?.outside ? !dev.flying || ocean.isInsideHull(eye) : player.dry || ocean.isInsideHull(eye), t: now });
  const { depth } = submersion;
  const weather = seaWeather(sea, now, eye.x, eye.z);
  const [moment, border] = [shownDay(day, now), borderAt(eye.x, eye.z)];
  const storms = stormsAt(now);
  const share = liveShare(sea, now);
  const air = stormSkyAt(atmosphereAt(moment, weather.mix, border, weather.ash), { storms, t: now, eye, day: moment, weather, border, share });
  // Debaixo d'água, a névoa é a água, e as tempestades ficam do lado de fora.
  const atmosphere = depth === null ? air.atmosphere : underwater(air.atmosphere, { mix: weather.mix, color: waterColorAt(weather.mix, eye.x, eye.z) }, depth);
  const sky = depth === null ? air.sky : { ...air.sky, walls: [] };
  stage.lighting.update(atmosphere, sky);
  ocean.seeFromBelow(depth === null ? null : air.atmosphere);
  islands.underwater = volcanoes.submerged = depth !== null;
  const enclosure = 1 - shade.update(dev?.outside || player.deck ? null : player.view.feet, now, dt);
  rain.update(sea, weather, now, atmosphere.rain * (1 - enclosure));
  rain.visible = depth === null;
  const feet = dev?.outside ? null : player.view.feet;
  /** Navio e cômodo em que o jogador está, e o posto do navio dele na mira. */
  const deck = feet && player.deck;
  const room = deck && player.room;
  const target = feet && player.aimedOn(own);
  /** Também o que não é do navio: uma escada, o farol. Diante deles, não se come. */
  const aimed = feet && player.target;
  const { mode } = player.body;
  const hungry = player.survival.hungry(now);
  // O posto que as mãos têm antes de agir: quem pega um item não puxa a corda no mesmo toque.
  const post = workTarget(grip, target);
  const { gun } = grip;
  const crew = handleGear(own.gear, grip, { target: aimed, actions: holdsBody(operator) ? NO_ACTIONS : hands, move: actions.move, ...actions.choice, mode, hungry }, data.traverse, now);
  ({ gear: own.gear, grip } = crew);
  if (grip.gun !== null && grip.gun !== gun) player.view.stand(data.guns[grip.gun].post);
  for (const event of crew.events) react(own, event, now);
  fought = crew.events.some(({ kind }) => kind === 'thrown' || kind === 'cannon');
  if (other) {
    const settled = settleGear(other.gear, EMPTY_GRIP, now);
    other.gear = settled.gear;
    for (const event of settled.events) react(other, event, now);
  }
  battle.victim = player.victim(own.frame.id, now);
  battle.update(now, stage.camera, atmosphere, fighting(own), decks.map(fighting), worldOf, items!.fuseTip);
  const trims = trimsAt(own.controls, data.masts, courseAt(own.voyage.course, now), now);
  handle(own, { ...actions, actions: hands, look: readingCamera.drag(actions.look, stage.canvas.clientHeight), target: post, people: 1 + (dev?.helpers ?? 0), ideals: trims.map(({ ideal }, i) => ideal / data.masts[i].swing) }, now, dt);
  const { survival } = player;
  const drifting = feet !== null && !aimed && offersCurrent(player.body, own.frame, now);
  survival.hold(drifting, hands.interact, now);
  if (feet && survival.vitals.burning) battle.scorch(feet, now);
  for (const harm of battle.takeHarms()) survival.vitals = hurtByShot(survival.vitals, harm);
  ({ task: tending, litAt: lighthouse.litAt } = tendBeacon(tending, lighthouse.litAt, grip.item ? 'item' : 'free', { target: aimed, ...hands.interact }, now));
  data.parts.highlight(target);
  data.parts.pose(own.controls, courseAt(own.voyage.course, now), now, mooringOf(own, now));
  data.parts.poseStove(own.gear.stove, now);
  data.parts.poseLids(grip.menu?.chest ?? null, dt);
  data.parts.poseGuns(own.gear.cannons, now);
  items!.hold(ship, grip.item, feet && stage.camera, deck === own ? room : null);
  items!.fly(ship, battle.flying(fighting(own), now));
  for (const at of decks) at.data.parts.doors.update(feet && deck === at ? [{ ...feet, running: player.body.running }] : [], dt);
  if (deck && deck !== sheltering) {
    sheltering = deck;
    rain.setShip({ object: deck.object, cover: deck.data.cover });
  }
  prepareChart();
  const stranded = stranding.update(own.voyage, data.profile, now);
  if (stranded && deck === own) interaction.announce(stranded, now, 3);
  const place = courseAt(own.voyage.course, now);
  // Fora da sala, a mesa mostra a carta pintada no tampo.
  chartView!.visible = deck === own && room === 'cabin';
  chartView!.reading.value = readingCamera.amount;
  if (chartView!.visible) chartView!.update(own.chart, place, storms);
  const prompt = operator.reading ? chartPrompt(own.chart, place, storms) : (operator.steering ? null : gearPrompt(own.gear, grip, target, now, { mode, hungry })) ?? promptFor(operator, workTarget(grip, target), own.controls, data.masts, trims.map(({ deviation }) => fullnessLabel(deviation)), now, depthAt(place), stranding.label);
  const ladder = feet && ladderPrompt(player.body, player.target?.kind === 'ladder');
  const outside = ladder || (aimed?.kind === 'beacon' ? beaconPrompt(lighthouse.litAt, grip.item ? 'item' : 'free', now) : drifting && !survival.trip ? CURRENT_PROMPT : null);
  // Diante de uma escada ou do farol, ainda se usa o que está na mão.
  interaction.showPrompt(survival.dead ? null : outside ? withItem(outside, prompt?.interactAlt) : prompt);
  vitalsHud.update(survival, now);
  homeward.hidden = !canReturn(player.body, own.frame.id, survival.vitals) || survival.trip !== null;
  const holding = tending ?? survival.pull ?? grip.eating;
  interaction.showProgress(holding && holdProgress(holding, now));
  interaction.showMotion(!feet || survival.dead || holdsBody(operator) || grip.gun !== null ? null : player.pad);
  interaction.showChart(operator.reading && own.chart.view ? { route: routeLabel(aimInfo(own.chart.view, place)), zoom: own.chart.view.zoom } : null);
  interaction.showList(grip.menu && { entries: menuOf(own.gear.stock, grip.menu.chest), index: grip.menu.index });
  interaction.showGun(grip.gun === null ? null : aimLabel(own.gear.cannons[grip.gun], data.traverse, now));
  if (isBeyond(beyond, ship.position.x, ship.position.z) !== beyond) {
    beyond = !beyond;
    interaction.announce(beyond ? BORDER_NOTICES.out : BORDER_NOTICES.back, now, 4);
  }
  interaction.update(now);
  interaction.showHelm(operator.steering ? { helm: helmAt(own.controls, now), heading: place.heading } : null);

  if (other) {
    const sight = hullSight(atmosphere, stage.camera.position.distanceTo(other.object.position));
    other.data.sight.value = sight;
    for (const name of SHIP_MESHES) other.object.getObjectByName(name)!.visible = sight > 0;
    setAfloat(sight > 0 ? [own, other] : [own]);
  }
  cliffSpray.update(eye, sea, now);
  // Encalhado, o casco não bate nas ondas.
  hullSpray.update(afloat.filter(({ voyage }) => !voyage.aground).map(splashing), sea, now);
  lighthouse.update(now, eye, atmosphere, dt);
  volcanoes.update(now, eye, { atmosphere, sky, weather, border, storms, share });
  glow.update(decks.map((ship) => ({ object: ship.object, glow: ship.data.glow, lamps: ship.data.parts.lamps, own: ship === own })), atmosphere, stage.camera.position, [...lighthouse.beacons, ...volcanoes.beacons]);
  glow.visible &&= depth === null;

  if (feet) battle.shakeCamera(stage.camera, now);
  islands.fauna.asleep = day.to === 'clock' ? 'clock' : day.to === 'night';
  volcanoes.drawLandmark(islands.terrain, eye, () => islands.update(stage.camera, atmosphere, weather.mix, now, dt));

  // Dentro de um cômodo quase não se vê o mar, e debaixo d'água, só o avesso dele: sem reflexo nem transparência para calcular.
  const indoors = room != null;
  const seesSea = !indoors && depth === null;
  ocean.passes.enabled = seesSea;
  ship.getObjectByName('shafts')!.visible = effects.shafts && indoors && deck === own && atmosphere.sunDisc + atmosphere.moonDisc > 0;
  stage.lighting.rays.enabled = effects.sunRays && seesSea;
  stage.lighting.rays.covered = islands.sunCover;
  stage.renderer.toneMappingExposure = adaptExposure(stage.renderer.toneMappingExposure, indoors ? 1 : enclosure, atmosphere.night, indoors && deck!.data.parts.lamps.litIn(room), dt);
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
    // O navio novo recomeça parado, no rumo do anterior e no lugar dele ou, se não couber, no mais próximo.
    const place = vessel ? freePlaceNear(SEABED, data.profile, courseAt(vessel.voyage.course, now), FREE_ROOM) : START;
    vessel = launchVessel(ship, config, data.id, place, now);
    operator = IDLE_OPERATOR;
    readingCamera.reset();
    grip = EMPTY_GRIP;
    input.release();
    data.parts.pose(vessel.controls, place, now, mooringOf(vessel, now));
    floatShip(vessel, now);
    showcase.show(ship, config.name);
    items?.dispose();
    items = new ItemView(data.parts.lamps.uniforms);
    ship.add(items);
    chartView?.dispose();
    chartView = new ChartView(data.parts.lamps.uniforms, ship.getObjectByName('map_table')!.position);
    ship.add(chartView);
    setAfloat([vessel, ...afloat.filter((ship) => ship === other)]);
    stage.lighting.follow(ship);
    rain.setShip({ object: ship, cover: data.cover });
    sheltering = vessel;
    toHelm(vessel);
    if (probing) probes.show(ship, data.profile);
    dev?.setShip(ship);
  },
);

hud.createSelector('Qualidade', QUALITY_CHOICES, (id) => quality.select(id as QualityChoice), hud.bottom);

// Só em desenvolvimento: acesso pelo console para inspecionar a cena (ex.: posicionar a câmera).
if (import.meta.env.DEV) Object.assign(window, { viewer: { stage, showcase, ocean, submersion, islands, clock, spray, rain, player, input, quality, dev, vessel: () => vessel, other: () => other, grip: () => grip, battle, lighthouse, volcanoes, volley } });

stage.start();
