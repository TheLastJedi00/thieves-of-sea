import './style.css';
import { atmosphereAt } from './atmosphere/atmosphere';
import type { QualitySettings } from './atmosphere/quality';
import { stormSkyAt } from './atmosphere/storm-sky';
import { underwater } from './atmosphere/underwater';
import { stormsAt } from './climate/storms';
import { shownDay } from './atmosphere/day';
import { inTruce } from './damage/truce';
import { ActionButtons } from './input/action-buttons';
import { NO_ACTIONS, NO_INPUT, NO_LOOK, type ActionStates } from './input/actions';
import { safeInsets } from './input/dom';
import { Input } from './input/input';
import { KeyboardMouse } from './input/keyboard-mouse';
import { TouchControls } from './input/touch-controls';
import { bucketsLeft, EMPTY_GRIP, gearPrompt, menuOf, settleGear, workTarget, aimLabel } from './items/crew';
import { LampGlow } from './lighting/lamp-glow';
import { adaptExposure } from './lighting/exposure';
import { holdProgress } from './player/hold-task';
import { canReturn, offersCurrent } from './player/current';
import { CURRENT_PROMPT, ladderPrompt, withItem } from './player/prompts';
import { WORLD } from './player/frames';
import { createVitals } from './player/vitals';
import { Archipelago } from './islands/archipelago';
import { CliffSpray } from './ocean/cliff-spray';
import { focusOf } from './ocean/focus';
import { HullSpray } from './ocean/hull-spray';
import { Ocean } from './ocean/ocean';
import { waterColorAt } from './ocean/shallows';
import { SHORE_MAP_BYTES } from './ocean/shore-map';
import { Spray } from './ocean/spray';
import { aimInfo, routeLabel } from './controls/chart-info';
import { chartPrompt } from './controls/chart-table';
import { trimsAt } from './controls/sailing';
import { fullnessLabel } from './sea/sail-trim';
import { holdsBody, promptFor } from './controls/operator';
import { helmAt } from './controls/ship-controls';
import { FREE_ROOM } from './controls/aground';
import { freePlaceNear, SEABED } from './controls/grounding';
import { Stranding } from './controls/stranding';
import { readConfig } from './lobby/config';
import { invitedTo } from './lobby/invite';
import type { GamePort } from './lobby/port';
import type { ShipId } from './net/names';
import type { ShipSlot } from './net/position';
import type { Resumed, Session, SessionEvent, ShipState } from './net/session';
import { Boarding, inSlices, once } from './viewer/boarding';
import { SeaClock, systemTime } from './sea/clock';
import { liveShare, seaWeather } from './sea/sea-state';
import { waterHeight } from './sea/waves';
import { SHIPS, buildShip } from './ships';
import { CHART_TEXTURE_BYTES, prepareChart } from './textures/chart-art';
import { getSurfaceTextures } from './textures/surface-textures';
import { SURFACES } from './textures/surfaces';
import { WATER_TEXTURE_BYTES } from './textures/water-textures';
import type { ShipUserData } from './ships/build-ship';
import { Battle } from './viewer/battle';
import { ChartView } from './viewer/chart-view';
import type { Company } from './viewer/company';
import type { Freight } from './viewer/freight';
import type { Flooding } from './viewer/flooding';
import { DevPanel } from './viewer/dev-panel';
import { FIRST_PERSON_FOV } from './viewer/first-person';
import { Deckhand } from './viewer/deckhand';
import { devHooks } from './viewer/dev-hooks';
import { Fleet } from './viewer/fleet';
import { addFullscreenButton } from './viewer/fullscreen';
import { Hud } from './viewer/hud';
import { ItemView } from './viewer/item-view';
import { InteractionHud } from './viewer/interaction-hud';
import { Lighthouse } from './viewer/lighthouse';
import { Shade } from './viewer/shade';
import { VitalsHud } from './viewer/vitals-hud';
import { ReadingCamera } from './viewer/reading-camera';
import { Seafarer, type Deck } from './viewer/seafarer';
import { Volcanoes } from './viewer/volcanoes';
import { QUALITY_CHOICES, QualityControl, type QualityChoice } from './viewer/quality-control';
import { Showcase } from './viewer/showcase';
import { liveSkies } from './viewer/skies';
import type { SoloBench } from './viewer/solo-bench';
import type { Repairs } from './viewer/repairs';
import type { Shipwreck } from './viewer/shipwreck';
import type { SoloDamage } from './viewer/solo-damage';
import { Stage } from './viewer/stage';
import { Submersion } from './viewer/submersion';
import { createVessel, depthUnder, fighting, floatVessel, freshState, mooringOf, placeOf, poseVessel, sinksAt, splashing, toHelm, type Vessel } from './viewer/vessel';
import { Rain } from './weather/rain';
import { BORDER_NOTICES, borderAt, isBeyond } from './world/border';
import { beaconPrompt, FIXTURES } from './world/beacon-post';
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
addFullscreenButton(app);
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

/** Quanto o painel de desenvolvimento adiantou a hora do aparelho, em milissegundos. */
let ahead = 0;
const deviceNow = (): number => systemTime() + ahead;
const clock = new SeaClock(deviceNow);
const spray = new Spray(clock.now());
const hullSpray = new HullSpray(spray, clock.now());
const cliffSpray = new CliffSpray(spray, clock.now());
stage.scene.add(spray);
battle = new Battle(stage.scene, spray, clock.now());
battle.effects.limit = particles;
const submersion = new Submersion((bubbles) => battle.effects.emit(bubbles), spray);
volcanoes = new Volcanoes(stage.scene, clock.now(), effects!.fewPlumes);
const skies = liveSkies();
const waterAt = (x: number, z: number, t: number): number => waterHeight(skies.sea, x, z, t);
const lighthouse = new Lighthouse(undefined, (particles) => battle.effects.emit(particles));
/** O que as mãos deste jogador fazem. */
const deckhand = new Deckhand(player, battle, interaction, lighthouse);
/** Os navios do mapa. */
const fleet = new Fleet(() => skies.sea);
/** Os outros jogadores. Sozinho, não há nenhum, e nada deles se baixa. */
let company: Company | null = null;
const gather = once(async () => {
  const { Company } = await import('./viewer/company');
  // Se o navio em que o jogador está some, ele volta ao timão do dele.
  company = new Company(fleet, battle, stage.scene, () => skies.sea, (ship) => {
    if (player.deck === ship && fleet.own) toHelm(player, fleet.own, clock.now());
  });
  vitalsHud.root.after(company.hud.root);
  return company;
});
/** A carga, desenhada e nas mãos. Só há a de quem está sozinho, e ela se baixa depois do começo. */
let freight: Freight | null = null;
const shade = new Shade();
const homeward = hud.createButton('Voltar ao navio', () => player.survival.ask(clock.now()));

/** O item na mão e o que voa, desenhados com o navio do jogador. */
let items: ItemView | null = null;
let chartView: ChartView | null = null;
const stranding = new Stranding();
/** O navio cujos conveses barram a chuva: o último em que o jogador esteve. */
let sheltering: Vessel | Deck | null = null;
/** O navio está além da borda do mapa. */
let beyond = false;

/** Os navios que a água reconhece agora. */
let afloat: readonly Vessel[] = [];
function setAfloat(ships: readonly Vessel[]): void {
  if (ships.length === afloat.length && ships.every((ship, i) => ship === afloat[i])) return;
  afloat = ships;
  ocean.setShips(ships.map((ship) => ({ object: ship.object, length: ship.data.length, beam: ship.data.beam, cutout: ship.data.cutout, awash: () => clock.now() >= sinksAt(ship) })));
}

/** O que o painel de desenvolvimento muda por fora na viagem de quem está sozinho. */
let solo: SoloBench | null = null;
/** O dano dos navios e a água a bordo. Só se baixam com o que mostrar. */
let flooding: Flooding | null = null;
let wounds: SoloDamage | null = null;
/** Os consertos nas mãos deste jogador. */
let repairs: Repairs | null = null;
let shipwreck: Shipwreck | null = null;
const glow = new LampGlow();
stage.scene.add(glow);
/** O que acontece na viagem e se mostra uma vez. As idas e vindas das pessoas, a entrada as anuncia. */
function hear(event: SessionEvent): void {
  const { own } = fleet;
  if (!own) return;
  if (event.kind === 'grounding') {
    const { shock } = event;
    const aboard = player.deck === own;
    wounds?.bump(own, shock, shock.kind === 'ship' ? fleet.at(Number(shock.other) as ShipSlot) : null, clock.now());
    if (shock.kind !== 'ship') return void (aboard && battle.jolt(shock.strength, shock.t));
    battle.ram(fighting(own), shock, aboard);
    if (!aboard || shock.jolt! < 1) return;
    const name = fleet.at(Number(shock.other) as ShipSlot)?.data.name;
    interaction.announce(name ? `Batemos ${name === 'Chalupa' ? 'na' : 'no'} ${name}!` : 'Batemos noutro navio!', clock.now(), 3);
  } else if (event.kind === 'burst') {
    const ship = fleet.at(event.slot);
    if (ship) battle.burst(fighting(ship), event.gun, event.t, player.deck === ship ? player.room : null);
  } else if (event.kind === 'shot') {
    const { id, seat, shot } = event;
    const { session } = boarding;
    if (shot.from === own.slot && !shot.thrown) deckhand.fired = true;
    // O que este jogador publica como responsável sai do navio dele; o arremesso já voa desde a mão.
    if (seat === session?.seat) battle.shoot(fighting(own), id, shot, shot.by ?? seat);
    else company?.hear(event, session?.mates ?? []);
  } else if (event.kind === 'died') {
    if (boarding.session?.status !== 'alone') company?.mourn(event, boarding.session!, clock.now());
  }
}

/** A viagem, em rede ou sozinho: dela vêm os navios e as pessoas, e a ela vão o corpo e os pedidos deste jogador. */
const boarding = new Boarding(clock, () => ({
  body: player.body,
  ship: fleet.ships.find((ship) => ship === player.deck)?.slot ?? null,
  vitals: player.survival.vitals,
  killedBy: player.survival.killedBy,
  item: deckhand.grip.item,
}), hear);

const dev =
  import.meta.env.DEV && new URLSearchParams(location.search).has('dev')
    ? new DevPanel(stage, hud, devHooks({
        hud, interaction, clock, skies, fleet, player, deckhand, battle, islands, gather,
        session: () => boarding.session,
        solo: () => solo,
        freight: () => freight,
        wounds: () => wounds,
        skip: (ms) => (ahead += ms),
        stage,
        passes: ocean.passes,
        watching: (view) => {
          input.enabled = view !== 'orbit';
          interaction.visible = vitalsHud.visible = view === null;
        },
      }))
    : null;

let lastFrame = performance.now();
stage.onUpdate((dt) => {
  boarding.update();
  const now = clock.now();
  // Tempo real do quadro: o `dt` do palco é limitado e esconderia a lentidão.
  const frame = performance.now();
  quality.frame((frame - lastFrame) / 1000);
  lastFrame = frame;
  const { session } = boarding;
  dev?.sail(now);
  fleet.sync([...(session?.ships ?? []), ...(dev?.ships ?? [])]);
  shipwreck?.bringBack(fleet.own!, fleet.ships, now);
  flooding?.sync(fleet.ships, now);
  lighthouse.litAt = session?.lighthouse ?? null;
  const own = fleet.own!;
  const { object: ship, data } = own;
  floatVessel(own, now);
  submersion.release(stage.camera);
  fleet.float(now);
  shipwreck?.update(own, fleet.ships, now);
  /** O navio do jogador naufragou e ainda não voltou. */
  const adrift = now >= sinksAt(own);

  touch.pinching = deckhand.operator.reading;
  const read = input.read();
  // A câmera livre fica com as teclas: o corpo não anda nem mexe em nada.
  const actions = dev?.flying ? NO_INPUT : read;
  // Num navio que mergulha, só está quem ainda não saiu.
  const decks = fleet.ships.filter((ship) => now < (ship.flood?.leaveAt ?? Infinity) || ship === player.deck);
  const mates = [...(session?.mates ?? []), ...(dev?.mates(now) ?? [])];
  /** O que as mãos pedem aos postos. */
  let hands: ActionStates = NO_ACTIONS;
  if (dev?.outside) dev.update(dt, ship, read, (x, z) => waterAt(x, z, now), terrainAt);
  else {
    const { reading } = deckhand.operator;
    // Lendo o mapa, as mãos correm a vista, e a cabeça fica parada.
    const look = reading ? NO_LOOK : actions.look;
    const loads = freight?.look(fleet.ships.filter(({ flood }) => now < (flood?.spillsAt ?? Infinity)), (x, z, t) => waterAt(x, z, t), now);
    const turn = player.update({ t: now, dt, read: actions, look, post: deckhand.post, burden: freight?.carrying ? 'cargo' : deckhand.grip.item ? 'item' : 'free', loads, own, decks, fought: deckhand.fought, waterAt, adrift });
    hands = turn.actions;
    if (turn.fate === 'died') deckhand.fallDead(own, now);
    else if (turn.fate === 'returned') deckhand.grip = EMPTY_GRIP;
    freight?.handle({ target: player.target, actions: hands, fate: turn.fate, free: deckhand.free }, now);
    readingCamera.update(dt, reading, ship, chartView!.table);
  }
  const { sea, day } = skies;
  // Com a câmera em órbita, o mar fica no navio; de resto, em quem olha.
  ocean.update(sea, now, dev?.outside && !dev.flying ? ship.position : focusOf(ship.position, stage.camera.position));
  // Luz, céu, névoa e chuva são os do lugar de quem olha.
  const eye = stage.camera.position;
  submersion.update(stage.camera, { surface: waterAt(eye.x, eye.z, now), dry: dev?.outside ? !dev.flying || ocean.isInsideHull(eye) : (player.dry && now < sinksAt(player.deck as Vessel)) || ocean.isInsideHull(eye), t: now });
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
  const load = player.target?.kind === 'cargo' || player.target?.kind === 'cargoSpot' ? player.target : null;
  /** Com um volume nos braços, ou um na mira, os postos não têm as mãos. */
  const laden = freight?.carrying === true;
  const target = feet && !load && !laden ? player.aimedOn(own) : null;
  /** Também o que não é do navio: uma escada, o farol. Diante deles, não se come. */
  const aimed = feet && player.target;
  const post = laden || load ? null : aimed;
  const work = laden ? NO_ACTIONS : hands;
  const { mode } = player.body;
  const hungry = player.survival.hungry(now);
  const hooked = (): number => bucketsLeft(data.stores.bucket, [deckhand.grip.item, ...mates.filter(({ ship }) => ship === own.slot).map(({ item }) => item)]);
  deckhand.update(own, { target: post, hands: work, input: actions, look: readingCamera.drag(actions.look, stage.canvas.clientHeight), hungry, buckets: hooked() }, now, dt);
  repairs?.update({ own, target, actions: work }, now);
  dev?.help();
  // Os navios de mentira do painel não têm quem os leve; os do mapa disparam pelo responsável de cada um.
  if (session?.status === 'alone') for (const ship of fleet.others) {
    const settled = settleGear(ship.gear, EMPTY_GRIP, now);
    ship.gear = settled.gear;
    for (const event of settled.events) deckhand.react(ship, event, now);
  }
  battle.victim = inTruce((player.deck as Vessel | null)?.damage, now) ? null : player.victim(own.frame.id, now);
  battle.update(now, stage.camera, atmosphere, fighting(own), decks.map(fighting), fleet.worldOf, items!.fuseTip);
  // Sozinho, só o painel de desenvolvimento quebra navios: em rede, o golpe é do responsável por cada um.
  const blasts = battle.takeBlasts();
  if (wounds) {
    const struck = (id: string | null) => decks.find(({ frame }) => frame.id === id);
    for (const landing of battle.landings) {
      const ship = struck(landing.impact.ship);
      if (ship) wounds.land(ship, landing, now);
    }
    for (const blast of blasts) {
      const ship = struck(blast.ship);
      if (ship) wounds.blast(ship, blast, now);
    }
    wounds.roam(own, placeOf(own, now), now);
  }
  const trims = trimsAt(own.controls, data.masts, placeOf(own, now), now);
  const { survival } = player;
  const drifting = feet !== null && !adrift && !aimed && offersCurrent(player.body, own.frame, now);
  survival.hold(drifting, hands.interact, now);
  if (feet && survival.vitals.burning) battle.scorch(feet, now);
  for (const harm of battle.takeHarms()) survival.struck(harm);
  deckhand.tend(post, work, now);
  const { grip, operator } = deckhand;
  data.parts.highlight(target);
  poseVessel(own, now);
  data.parts.poseStove(own.gear.stove, now, own.flood?.fireOutAt);
  const buckets = hooked();
  data.parts.poseTools(own.gear.stock.fresh.plank / data.stores.plank, buckets);
  data.parts.poseLids(grip.menu?.chest ?? null, dt);
  items!.hold(ship, grip.item, feet && stage.camera, deck === own ? room : null);
  items!.fly(ship, battle.flying(fighting(own), now));
  company?.update({ mates, shaded: effects.shadowMap > 0 ? own.slot : null, ladders: FIXTURES.ladders, eye, atmosphere, t: now, dt });
  freight?.draw(stage.camera, now);
  company?.crew.fuses.forEach((tip, i) => battle.fizz(tip, now, i));
  for (const at of decks) at.data.parts.doors.update([...(feet && deck === at ? [{ ...feet, running: player.body.running }] : []), ...(company?.crew.aboard(at.slot) ?? [])], dt);
  if (deck && deck !== sheltering) {
    sheltering = deck;
    rain.setShip({ object: deck.object, cover: deck.data.cover });
  }
  prepareChart();
  const stranded = stranding.update(own.voyage, data.profile, now);
  if (stranded && deck === own) interaction.announce(stranded, now, 3);
  const place = placeOf(own, now);
  // Fora da sala, a mesa mostra a carta pintada no tampo.
  chartView!.visible = deck === own && room === 'cabin';
  chartView!.reading.value = readingCamera.amount;
  if (chartView!.visible) chartView!.update(own.chart, place, storms);
  const cargo = feet && !operator.reading && !operator.steering ? (freight?.prompt(load, now) ?? null) : null;
  const offered = cargo ?? (operator.reading ? chartPrompt(own.chart, place, storms) : (operator.steering ? null : gearPrompt(own.gear, grip, target, now, { mode, hungry, buckets, wet: repairs?.wet(own, now), doused: now >= (own.flood?.fireOutAt ?? Infinity) })) ?? promptFor(operator, workTarget(grip, target), own.controls, data.masts, trims.map(({ deviation }) => fullnessLabel(deviation)), now, depthUnder(own, now), stranding.label));
  const prompt = cargo || !repairs ? offered : repairs.prompt(offered, target, own, now);
  const ladder = feet && ladderPrompt(player.body, player.target?.kind === 'ladder');
  const outside = ladder || (aimed?.kind === 'beacon' ? beaconPrompt(lighthouse.litAt, grip.item ? 'item' : 'free', now) : drifting && !survival.trip ? CURRENT_PROMPT : null);
  // Diante de uma escada ou do farol, ainda se usa o que está na mão.
  interaction.showPrompt(survival.dead ? null : outside ? withItem(outside, prompt?.interactAlt) : (prompt ?? (feet && shipwreck?.sighted(stage.camera, fleet.others, now)) ?? null));
  vitalsHud.update(survival, now);
  homeward.hidden = adrift || !canReturn(player.body, own.frame.id, survival.vitals) || survival.trip !== null;
  const holding = deckhand.mending?.progress ?? deckhand.holding;
  interaction.showProgress(holding && holdProgress(holding, now));
  interaction.showMotion(!feet || survival.dead || holdsBody(operator) || grip.gun !== null ? null : player.pad, laden);
  interaction.showChart(operator.reading && own.chart.view ? { route: routeLabel(aimInfo(own.chart.view, place)), zoom: own.chart.view.zoom } : null);
  interaction.showList(grip.menu && { entries: menuOf(own.gear.stock, grip.menu.chest), index: grip.menu.index });
  interaction.showGun(grip.gun === null ? null : aimLabel(own.gear.cannons[grip.gun], data.traverse, now));
  if (isBeyond(beyond, ship.position.x, ship.position.z) !== beyond) {
    beyond = !beyond;
    interaction.announce(beyond ? BORDER_NOTICES.out : BORDER_NOTICES.back, now, 4);
  }
  interaction.update(now);
  interaction.showHelm(operator.steering ? { helm: helmAt(own.controls, now), heading: place.heading } : null);

  company?.label({ camera: stage.camera, ship: decks.find((ship) => ship === deck) ?? null, room, t: now });

  fleet.strangers?.show(atmosphere, eye, deck, dt);
  flooding?.show(fleet.ships, eye, (x, z) => waterColorAt(weather.mix, x, z), now);
  setAfloat(fleet.afloat.filter(({ flood }) => now < (flood?.goneAt ?? Infinity)));
  cliffSpray.update(eye, sea, now);
  // Encalhado ou afundando, o casco não bate nas ondas.
  hullSpray.update(afloat.filter((ship) => !ship.voyage.aground && now < sinksAt(ship)).map(splashing), sea, now, wounds ? (it, slams) => {
    if (it.key === own.frame.id) wounds!.slam(own, slams, it.points, seaWeather(sea, now, ship.position.x, ship.position.z).mix.storm, now);
  } : undefined);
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

/** Põe o jogador no timão de um navio deste tipo: o da sessão, com o estado que ela dá, ou um parado, perto do de antes. */
function takeShip(id: string, berth: ShipState | null): Vessel {
  const config = SHIPS.find((s) => s.id === id)!;
  const object = buildShip(config);
  const data = object.userData as ShipUserData;
  const now = clock.now();
  const before = fleet.own;
  // O navio novo recomeça parado, no rumo do anterior e no lugar dele ou, se não couber, no mais próximo.
  const place = before ? freePlaceNear(SEABED, data.profile, placeOf(before, now), FREE_ROOM) : START;
  const state = berth ? { controls: berth.controls, voyage: berth.voyage, gear: berth.gear, chart: berth.chart, manned: berth.posts } : freshState(config, { lamps: data.parts.lamps.spots, guns: data.guns }, place, now);
  const own = createVessel(object, config, berth?.slot ?? 0, false, state, () => skies.sea);
  fleet.own = own;
  deckhand.reset();
  readingCamera.reset();
  input.release();
  data.parts.pose(own.controls, placeOf(own, now), now, mooringOf(own, now), own.damage);
  floatVessel(own, now);
  showcase.show(object, config.name);
  items?.dispose();
  items = new ItemView(data.parts.lamps.uniforms);
  object.add(items);
  chartView?.dispose();
  chartView = new ChartView(data.parts.lamps.uniforms, object.getObjectByName('map_table')!.position);
  object.add(chartView);
  setAfloat(fleet.afloat);
  stage.lighting.follow(object);
  rain.setShip({ object, cover: data.cover });
  sheltering = own;
  toHelm(player, own, now);
  dev?.setShip(own);
  return own;
}

/** Troca de viagem: as mãos passam a pedir a esta. */
function follow(session: Session): void {
  boarding.join(session);
  deckhand.session = session;
}

/** O jogador vai para longe de repente: nada do que voava o segue, e as ilhas de lá se montam já. */
function relocate(): void {
  battle.reset();
  islands.arrive();
}

function leaveVoyage(): boolean {
  deckhand.session = null;
  repairs?.dispose();
  solo = wounds = flooding = repairs = shipwreck = null;
  freight?.dispose();
  freight = null;
  return boarding.leave();
}

/** Baixa a carga desta viagem. */
async function haul(session: Session): Promise<void> {
  const [{ Freight }, { LocalCargoDesk }] = await Promise.all([import('./viewer/freight'), import('./cargo/desk')]);
  const loaded = new Freight(stage.scene, new LocalCargoDesk(() => clock.now()), player, (text) => interaction.announce(text, clock.now()));
  await loaded.prepare(stage.renderer, stage.camera).catch(() => undefined);
  if (boarding.session === session) freight = loaded;
  else loaded.dispose();
}

/** Zarpa sozinho num navio destes, na mesma sessão do jogo em rede. O navio já aparece parado enquanto ela se abre. */
async function sailAlone(id: string): Promise<void> {
  leaveVoyage();
  const own = takeShip(id, null);
  // Fica fora do começo, que só desenha o navio parado.
  const [{ LocalServer, openSolo }, { modelOf }] = await Promise.all([import('./net/local-transport'), import('./viewer/berth')]);
  const server = new LocalServer(deviceNow);
  const session = await openSolo({ ship: id as ShipId, place: placeOf(own, clock.now()), deviceNow, modelOf, sea: () => skies.sea, seabed: SEABED, fireOutAt: () => fleet.own?.flood?.fireOutAt ?? Infinity, company: dev ? () => dev.company : undefined, wounds: () => wounds?.woundsOf(own) }, server);
  // Enquanto se abria, o jogador trocou de navio ou entrou numa viagem.
  if (fleet.own !== own || boarding.session) return session.close();
  follow(session);
  await haul(session);
  if (!import.meta.env.DEV) return;
  const [{ SoloBench }, { SoloDamage }, { Flooding }, { Repairs }, { BilgeGauge }, { Shipwreck }, { rest }] = await Promise.all([import('./viewer/solo-bench'), import('./viewer/solo-damage'), import('./viewer/flooding'), import('./viewer/repairs'), import('./viewer/bilge-gauge'), import('./viewer/shipwreck'), import('./items/galley')]);
  if (boarding.session !== session) return;
  const bench = (solo = new SoloBench(server));
  wounds = new SoloDamage(own, (slot) => fleet.at(slot), (t) => {
    const { gear: { stove }, flood } = own;
    if (stove.meat) bench.tend(rest(stove, t, flood?.fireOutAt));
  });
  flooding = new Flooding(wounds, ocean.ripples);
  shipwreck = new Shipwreck({ player, deckhand, wounds, bench, freight: () => freight, moved: relocate, waterAt, groundAt: terrainAt, announce: (text, seconds) => interaction.announce(text, clock.now(), seconds) });
  repairs = new Repairs(wounds, deckhand, player, spray, { gauge: new BilgeGauge(vitalsHud.bars), worldOf: fleet.worldOf, announce: (text, seconds) => interaction.announce(text, clock.now(), seconds), rig: (controls) => bench.rig(controls), jolt: (strength) => battle.jolt(strength, clock.now()) });
}

const shipSelector = hud.createSelector('Navio', SHIPS.map(({ id, name }) => ({ id, label: name })), (id) => {
  // Uma versão nova publicada no meio do jogo pode ter levado o que falta baixar.
  sailAlone(id).catch(() => interaction.announce('Não deu para zarpar: recarregue a página', clock.now(), 6));
});

hud.createSelector('Qualidade', QUALITY_CHOICES, (id) => quality.select(id as QualityChoice), hud.bottom);

// Só em desenvolvimento: acesso pelo console para inspecionar a cena (ex.: posicionar a câmera).
if (import.meta.env.DEV) Object.assign(window, { viewer: { stage, showcase, ocean, submersion, islands, clock, spray, rain, player, input, quality, dev, fleet, get crew() { return company?.crew; }, deckhand, skies, get freight() { return freight; }, get repairs() { return repairs; }, get wounds() { return wounds; }, vessel: () => fleet.own, other: () => fleet.others[0] ?? null, grip: () => deckhand.grip, battle, lighthouse, volcanoes } });

stage.start();

/** Quem volta a uma viagem reaparece onde estava, com o que tinha na mão. O navio de outra tripulação pode já não estar lá. */
function resume(own: Vessel, { place, item, vitals }: Resumed): void {
  const now = clock.now();
  player.survival.vitals = vitals ?? createVitals();
  deckhand.grip = { ...EMPTY_GRIP, item };
  if (!place || vitals?.death) return;
  const ship = place.ship === null ? null : fleet.at(place.ship);
  if (place.ship !== null && !ship) return;
  ship?.object.updateMatrixWorld(true);
  player.place(company!.bodyOf(place, ship?.frame.id ?? WORLD.id), [own, ...fleet.others], now);
}

const port: GamePort = {
  deviceNow,
  modelOf: (ship) => company!.modelOf(ship),
  seabed: SEABED,
  prepare: once(async () => {
    const company = await gather();
    // As malhas que falharem se fazem quando alguém chegar.
    await inSlices(company.prepare(stage, ocean.passes, islands.terrain)).catch(() => undefined);
  }),
  preview: (ship) => {
    if (fleet.own?.config.id !== ship) shipSelector.select(ship);
  },
  board: (session) => {
    leaveVoyage();
    follow(session);
    relocate();
    const { ships, resumed } = session;
    const berth = ships.find((ship) => ship.own)!;
    const own = takeShip(berth.ship, berth);
    fleet.sync(ships);
    resume(own, resumed);
    shipSelector.visible = false;
  },
  ashore: () => {
    if (!leaveVoyage()) return;
    shipSelector.visible = true;
    relocate();
    // O navio da viagem ficou com a tripulação: aqui recomeça um igual, no ponto de partida.
    const { id } = fleet.own!.config;
    fleet.own = null;
    player.survival.vitals = createVitals();
    shipSelector.select(id);
  },
  pause: (paused) => {
    input.enabled = !paused;
  },
  announce: (text) => company?.hud.announce(text, clock.now()),
};

const config = readConfig(import.meta.env);
// Em desenvolvimento, sem a configuração da rede, o jogo abre direto no modo sozinho.
if (!import.meta.env.DEV || config || invitedTo(location.search) !== null) void import('./lobby').then(({ openLobby }) => openLobby(app, port, config));
