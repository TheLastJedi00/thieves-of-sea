import './style.css';
import { atmosphereAt } from './atmosphere/atmosphere';
import type { CloudBank } from './lighting/cloud-bank';
import type { SeaMix } from './sea/waves';
import type { WakeMap } from './ocean/wake-map';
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
import { isHeavy } from './items/inventory';
import { isArm } from './items/items';
import { gearPrompt, KIT_GRIP, menuOf, settleGear, workTarget, aimLabel } from './items/crew';
import { LampGlow } from './lighting/lamp-glow';
import { adaptExposure } from './lighting/exposure';
import { holdProgress } from './player/hold-task';
import { canReturn, offersCurrent } from './player/current';
import { CURRENT_PROMPT, ladderPrompt, withItem } from './player/prompts';
import { WORLD } from './player/frames';
import { createVitals } from './player/vitals';
import { Archipelago } from './islands/archipelago';
import type { Outposts } from './islands/outposts/outposts';
import { CliffSpray } from './ocean/cliff-spray';
import { focusOf } from './ocean/focus';
import { HullSpray } from './ocean/hull-spray';
import { setWetLook } from './textures/wet-surface';
import { Soaking } from './viewer/soaking';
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
import type { Entry } from './lobby';
import type { GamePort } from './lobby/port';
import { PauseMenu } from './menu/pause';
import type { PauseSheet } from './menu/sheet';
import type { ShipId } from './net/names';
import type { ShipSlot } from './net/position';
import type { Resumed, Session, SessionEvent, ShipState } from './net/session';
import { Boarding, inSlices, once } from './viewer/boarding';
import { SeaClock, systemTime } from './sea/clock';
import { liveShare, seaWeather } from './sea/sea-state';
import { waterHeight } from './sea/waves';
import { SHIPS, buildShip } from './ships';
import { getSurfaceTextures } from './textures/surface-textures';
import { SURFACES } from './textures/surfaces';
import { WATER_TEXTURE_BYTES } from './textures/water-textures';
import type { ShipUserData } from './ships/build-ship';
import { Battle } from './viewer/battle';
import type { ChartView } from './viewer/chart-view';
import type { Aboard, AboardPort } from './viewer/aboard';
import type { aloneOn } from './viewer/alone';
import type { Company } from './viewer/company';
import type { Armory } from './viewer/armory';
import type { GunCamera } from './viewer/gun-camera';
import type { Hotbar } from './viewer/hotbar';
import type { Hunt } from './viewer/hunt';
import type { Shops } from './viewer/shops';
import type { Soundscape } from './viewer/soundscape';
import type { Vendors } from './viewer/vendors';
import { FIRST_PERSON_FOV } from './viewer/first-person';
import { Deckhand } from './viewer/deckhand';
import { Dresser } from './viewer/dresser';
import { Fleet } from './viewer/fleet';
import { Hud } from './viewer/hud';
import { ItemView } from './viewer/item-view';
import { InteractionHud } from './viewer/interaction-hud';
import { Lighthouse } from './viewer/lighthouse';
import { Shade } from './viewer/shade';
import { VitalsHud } from './viewer/vitals-hud';
import { ReadingCamera } from './viewer/reading-camera';
import { Seafarer, type Deck } from './viewer/seafarer';
import { Volcanoes } from './viewer/volcanoes';
import { UltraSwitch } from './ultra/switch';
import { QUALITY_CHOICES, QualityControl, type QualityChoice } from './viewer/quality-control';
import { Showcase } from './viewer/showcase';
import { liveSkies } from './viewer/skies';
import { RENDER_SCALES, Stage } from './viewer/stage';
import { Submersion } from './viewer/submersion';
import { createVessel, depthUnder, fighting, floatVessel, freshState, mooringOf, placeOf, poseVessel, sinksAt, splashing, toHelm, type Vessel } from './viewer/vessel';
import { Rain } from './weather/rain';
import { BORDER_NOTICES, borderAt, isBeyond } from './world/border';
import { beaconPrompt, FIXTURES } from './world/beacon-post';
import { terrainAt } from './world/land';
import { START } from './world/start';

const app = document.querySelector<HTMLDivElement>('#app')!;
const coarse = window.matchMedia('(pointer: coarse)').matches;
const stage = new Stage(app);
const hud = new Hud(app, stage);
const showcase = new Showcase(stage, hud);
const player = new Seafarer(stage.camera, FIXTURES);
const readingCamera = new ReadingCamera(stage.camera);
/** A câmera dos canhões, baixada logo depois do começo: até lá, mira-se pelos olhos. */
let gunCamera: GunCamera | null = null;
stage.camera.fov = FIRST_PERSON_FOV;
stage.camera.updateProjectionMatrix();
const vitalsHud = new VitalsHud(app);
const interaction = new InteractionHud(app);
const touch = new TouchControls(stage.canvas, undefined, safeInsets);
const keyboard = new KeyboardMouse(stage.canvas);
const buttons = new ActionButtons(interaction.buttons, interaction.list, interaction.zoom);
const input = new Input([keyboard, touch, buttons]);
/** A barra de inventário, baixada logo depois do começo. */
let hotbar: Hotbar | null = null;
input.enabled = true;
app.append(touch.element);
/** A câmera está fora dos olhos do jogador (`?dev`), e uma tela de entrada está na frente. */
let [watched, entering] = [false, false];
const handsOn = (): void => void (input.enabled = !watched && !entering && !pause.open);
/** A entrada do jogo, quando ela existe. */
let entry: Entry | null = null;
let sheet: PauseSheet | null = null;
const printSheet = once(() => import('./menu/sheet'));
const pause = new PauseMenu({
  now: () => performance.now(),
  front: () => shops?.front ?? hunt?.front ?? null,
  changed: (open, grab) => {
    handsOn();
    sheet?.dispose();
    sheet = null;
    if (grab) keyboard.grab();
    if (open) printSheet().then(showSheet, () => {
      pause.close();
      interaction.announce('Não deu para abrir o menu: recarregue a página', clock.now(), 6);
    });
  },
});
hud.createButton('pause', 'Pausa', () => pause.toggle());
window.addEventListener('keydown', ({ key, repeat }) => key === 'Escape' && !repeat && pause.escape());
// Com o mouse preso, o navegador guarda o `Esc` para si, e só o solta. Em tela cheia, sai dela.
document.addEventListener('pointerlockchange', () => !document.pointerLockElement && input.enabled && pause.released());
document.addEventListener('fullscreenchange', () => !document.fullscreenElement && !coarse && pause.released());

const textureKiB = Math.round(getSurfaceTextures().bytes / 1024);
hud.setLine('textures', () => `Texturas ${textureKiB} KiB · ${SURFACES.length} camadas`);
hud.setLine('water', () => `Água ${Math.round(WATER_TEXTURE_BYTES / 1024)} KiB · costa ${Math.round(SHORE_MAP_BYTES / 1024)} KiB · mapa ${chartView ? Math.round(chartView.bytes / 1024) : 0} KiB`);

const rain = new Rain();
stage.scene.add(rain);

const islands = new Archipelago();
stage.scene.add(islands.terrain, islands.flora);
hud.setLine('islands', () => islands.summary);

let effects: QualitySettings;
let battle: Battle;
let particles = 0;
let volcanoes: Volcanoes;
/** As construções dos postos avançados, baixadas logo depois do começo. */
let outposts: Outposts | null = null;
/** As nuvens de bom tempo, com a sombra delas, baixadas logo depois do começo. */
let clouds: CloudBank | null = null;
/** A esteira dos navios, baixada logo depois do começo. */
let wakes: WakeMap | null = null;
/** O som, baixado logo depois do começo. */
let sounds: Soundscape | null = null;
const ultra = new UltraSwitch(stage, async () => {
  const { UltraFrame } = await import('./ultra/frame');
  return () => new UltraFrame(stage, ocean.passes);
}, () => {
  quality.select('high');
  interaction.announce('O Ultra não pôde ser carregado', clock.now(), 4);
});
const quality = new QualityControl(coarse ? 'low' : 'high', (settings) => {
  stage.lighting.shadowMap = settings.shadowMap;
  rain.dropLimit = settings.rainDrops;
  particles = settings.particles;
  if (battle) battle.effects.limit = particles;
  if (volcanoes) volcanoes.low = settings.fewPlumes;
  islands.quality = settings;
  if (clouds) clouds.effects = settings.clouds;
  if (wakes) wakes.effects = settings.wake;
  if (outposts) outposts.low = settings.fewPlumes;
  if (sounds) sounds.most = settings.voices;
  setWetLook(settings.wet);
  ultra.on = settings.ultra;
  effects = settings;
});
hud.setLine('quality', () => `Qualidade ${quality.label} · alvos ${((stage.lighting.shadowBytes + stage.lighting.rays.bytes + (stage.output?.bytes ?? 0)) / 2 ** 20).toFixed(1)} MiB`);

const ocean = new Ocean();
stage.scene.add(ocean);

/** Quanto o painel de desenvolvimento adiantou a hora do aparelho, em milissegundos. */
let ahead = 0;
const deviceNow = (): number => systemTime() + ahead;
const clock = new SeaClock(deviceNow);
const spray = new Spray(clock.now());
const hullSpray = new HullSpray(spray, clock.now());
const soaking = new Soaking();
const cliffSpray = new CliffSpray(spray, clock.now());
cliffSpray.onSlam = (point, strength, blowhole) => sounds?.voice.at(blowhole ? 'sopro' : 'onda-pedra', point, { level: 0.3 + 0.7 * strength });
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
/** As cores e os emblemas comprados. Baixam-se com o primeiro navio que os usa ou, em rede, antes do mapa. */
const dresser = new Dresser();
/** Os vendedores dos postos. Baixam-se depois do começo ou, em rede, antes do mapa; sem eles, o jogo segue. */
let vendors: Vendors | null = null;
const hire = once(async () => {
  const [{ Vendors }, { openShops }, { openHunt }] = await Promise.all([import('./viewer/vendors'), import('./viewer/shop-floor'), import('./viewer/hunt-floor')]);
  vendors = new Vendors(stage, battle, interaction);
  openCounters = (session, trade) => openShops({ container: app, bars: vitalsHud.bars, vendors, own: () => fleet.own, announce: aboardPort.announce, mapTaken: (coming) => hunt?.promise(coming) }, session, trade);
  seek = (session) => {
    const it = openHunt({ container: app, scene: stage.scene, player, deckhand, announce: (text, seconds) => interaction.announce(text, clock.now(), seconds) }, session);
    void it.prepare(stage.renderer, stage.camera);
    return it;
  };
});
/** As armas de mão, com a luneta e os tiros de todos. Baixam-se depois do começo ou, em rede, antes do mapa. */
let armory: Armory | null = null;
const arm = once(async () => {
  const [{ Armory }, { createGlass }] = await Promise.all([import('./viewer/armory'), import('./viewer/scope')]);
  const it = new Armory({ scene: stage.scene, camera: stage.camera, glass: createGlass(interaction.root), battle, spray, player, deckhand, fleet, waterAt, people: () => company?.crew.people ?? [], lowerAim: () => buttons.lowerAim(), auto: coarse });
  await it.prepare(stage.renderer).catch(() => undefined);
  armory = it;
});
/** A pá e o mapa do tesouro. Baixam-se com os vendedores. */
let hunt: Hunt | null = null;
let seek: ((session: Session) => Hunt) | null = null;
/** Os balcões dos postos nas mãos do jogador. Baixam-se com os vendedores. */
let shops: Shops | null = null;
type ShopTrip = Parameters<typeof import('./viewer/shop-floor').openShops>;
let openCounters: ((session: ShopTrip[1], trade: ShopTrip[2]) => Shops) | null = null;
/** O dano, a água a bordo, os consertos, a carga e o naufrágio. Baixa-se depois do começo ou, em rede, antes do mapa. */
let aboard: Aboard | null = null;
/** O que se muda por fora na viagem de quem está sozinho, e o dano dos navios dela. */
let solo: Pick<ReturnType<typeof aloneOn>, 'bench' | 'wounds'> | null = null;
const shade = new Shade();
const homeward = hud.createButton('ship', 'Voltar ao navio', () => player.survival.ask(clock.now()));

/** O item na mão e o que voa, desenhados com o navio do jogador. */
let items: ItemView | null = null;
/** O mapa aberto na mesa do capitão, baixado logo depois do começo: só se vê na sala dele. */
let chartView: ChartView | null = null;
let charts: typeof import('./viewer/chart-view') | null = null;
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

const glow = new LampGlow();
stage.scene.add(glow);
/** O que acontece na viagem e se mostra uma vez. As idas e vindas das pessoas, a entrada as anuncia. */
function hear(event: SessionEvent): void {
  const { own } = fleet;
  if (!own) return;
  if (event.kind === 'grounding') {
    const { shock } = event;
    const here = player.deck === own;
    sounds?.voice.aboard(shock.kind === 'ship' ? 'choque' : 'encalhe', own, shock.point, { level: 0.3 + 0.7 * shock.strength });
    solo?.wounds.bump(own, shock, shock.kind === 'ship' ? fleet.at(Number(shock.other) as ShipSlot) : null, clock.now());
    if (shock.kind !== 'ship') return void (here && battle.jolt(shock.strength, shock.t));
    battle.ram(fighting(own), shock, here);
    if (!here || shock.jolt! < 1) return;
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
    if (isArm(shot.item)) {
      const home = company?.wielded(event, session?.mates ?? []) ?? null;
      if (seat !== session?.seat) armory?.hear(event, home);
    } else if (seat === session?.seat) battle.shoot(fighting(own), id, shot, shot.by ?? seat);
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
  item: deckhand.shown,
}), hear);

// Importado à parte: assim, o que só ele usa não entra no começo do jogo publicado.
const dev =
  import.meta.env.DEV && new URLSearchParams(location.search).has('dev')
    ? new (await import('./viewer/dev-panel')).DevPanel(stage, hud, (await import('./viewer/dev-hooks')).devHooks({
        hud, interaction, clock, skies, fleet, player, deckhand, battle, islands, gather,
        session: () => boarding.session,
        solo: () => solo?.bench ?? null,
        freight: () => aboard?.freight ?? null,
        wounds: () => solo?.wounds ?? null,
        skip: (ms) => (ahead += ms),
        stage,
        passes: ocean.passes,
        watching: (view) => {
          watched = view === 'orbit';
          handsOn();
          interaction.visible = vitalsHud.visible = view === null;
        },
      }))
    : null;

if (dev) hud.showsStats = true;

let lastFrame = performance.now();
stage.onUpdate((dt) => {
  boarding.update();
  sheet?.update();
  const now = clock.now();
  // Tempo real do quadro: o `dt` do palco é limitado e esconderia a lentidão.
  const frame = performance.now();
  quality.frame((frame - lastFrame) / 1000);
  lastFrame = frame;
  const { session } = boarding;
  dev?.sail(now);
  const states = [...(session?.ships ?? []), ...(dev?.ships ?? [])];
  fleet.sync(states);
  dresser.update(fleet.ships, now);
  aboard?.sync(states, now);
  lighthouse.litAt = session?.lighthouse ?? null;
  const own = fleet.own!;
  const { object: ship, data } = own;
  floatVessel(own, now);
  submersion.release(stage.camera);
  fleet.float(now);
  aboard?.shipwreck.update(own, fleet.ships, now);
  /** O navio do jogador naufragou e ainda não voltou. */
  const adrift = now >= sinksAt(own);

  touch.pinching = deckhand.operator.reading;
  const read = input.read();
  // A câmera livre fica com as teclas: o corpo não anda nem mexe em nada.
  const browsed = dev?.flying ? NO_INPUT : (shops?.take(read) ?? read);
  const taken = hunt?.take(browsed) ?? browsed;
  // Com o menu aberto, as mãos param, e o canhão também.
  const actions = gunCamera?.steer(taken, own, input.enabled ? deckhand.grip.gun : null, now, dt) ?? taken;
  // Num navio que mergulha, só está quem ainda não saiu.
  const decks = fleet.ships.filter((ship) => now < (ship.flood?.leaveAt ?? Infinity) || ship === player.deck);
  const mates = [...(session?.mates ?? []), ...(dev?.mates(now) ?? [])];
  /** O que as mãos pedem aos postos. */
  let hands: ActionStates = NO_ACTIONS;
  if (dev?.outside) dev.update(dt, ship, read, (x, z) => waterAt(x, z, now), terrainAt);
  else {
    const { reading } = deckhand.operator;
    // Lendo o mapa, as mãos correm a vista, e a cabeça fica parada.
    const look = reading ? NO_LOOK : (armory?.steer(actions.look) ?? actions.look);
    const loads = aboard?.freight.look(fleet.ships.filter(({ flood }) => now < (flood?.spillsAt ?? Infinity)), (x, z, t) => waterAt(x, z, t), now);
    const turn = player.update({ t: now, dt, read: actions, look, post: deckhand.post, burden: aboard?.freight.carrying ? 'cargo' : isHeavy(deckhand.grip.item) ? 'item' : 'free', loads, own, decks, fought: deckhand.fought, waterAt, adrift });
    hands = turn.actions;
    if (turn.fate === 'died') deckhand.fallDead(own, now);
    else if (turn.fate === 'returned') deckhand.lose();
    aboard?.freight.handle({ target: player.target, actions: hands, fate: turn.fate, free: deckhand.free }, now);
    readingCamera.update(dt, reading, ship, ship.getObjectByName('map_table')!.position);
    gunCamera?.update(own, deckhand.grip.gun, waterAt, now, dt);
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
  stage.lighting.update(atmosphere, sky, now);
  clouds?.update({ t: now, eye, atmosphere, mix: weather.mix, submerged: depth !== null });
  ocean.seeFromBelow(depth === null ? null : air.atmosphere);
  islands.underwater = volcanoes.submerged = depth !== null;
  const enclosure = 1 - shade.update(dev?.outside || player.deck ? null : player.view.feet, now, dt);
  rain.update(sea, weather, now, atmosphere.rain * (1 - enclosure));
  rain.visible = depth === null;
  const feet = dev?.outside ? null : player.view.feet;
  /** Navio e cômodo em que o jogador está, e o posto do navio dele na mira. */
  const deck = feet && player.deck;
  const room = deck && player.room;
  /** A câmera saiu dos olhos para um canhão. No Galeão, ela vê o lado de fora (`sight`), com o corpo ainda no porão (`room`). */
  const leaning = gunCamera !== null && gunCamera.amount > 0;
  const sight = gunCamera?.outside ? null : room;
  const load = player.target?.kind === 'cargo' || player.target?.kind === 'cargoSpot' ? player.target : null;
  /** Com um volume nos braços, ou um na mira, os postos não têm as mãos. */
  const laden = aboard?.freight.carrying === true;
  const target = feet && !load && !laden ? player.aimedOn(own) : null;
  /** Também o que não é do navio: uma escada, o farol. Diante deles, não se come. */
  const aimed = feet && player.target;
  const post = laden || load ? null : aimed;
  const work = laden ? NO_ACTIONS : hands;
  const { mode } = player.body;
  // Diante de um volume, `E` o pega, e não come.
  const hungry = !load && player.survival.hungry(now);
  shops?.update({ own, target: aimed, actions: hands, feet, free: deckhand.free, dead: player.survival.dead, t: now });
  deckhand.update(own, { target: post, hands: work, input: actions, look: readingCamera.drag(actions.look, stage.canvas.clientHeight), hungry, laden, kit: hunt?.kit }, now, dt);
  aboard?.repairs.update({ own, target, actions: work }, now);
  hunt?.update({ actions: work, aimed: aimed !== null, t: now });
  dev?.help();
  // Os navios de mentira do painel não têm quem os leve; os do mapa disparam pelo responsável de cada um.
  if (session?.status === 'alone') for (const ship of fleet.others) {
    const settled = settleGear(ship.gear, KIT_GRIP, now);
    ship.gear = settled.gear;
    for (const event of settled.events) deckhand.react(ship, event, now);
  }
  battle.victim = inTruce((player.deck as Vessel | null)?.damage, now) ? null : player.victim(own.frame.id, now);
  battle.update(now, stage.camera, atmosphere, fighting(own), decks.map(fighting), fleet.worldOf, items!.fuseTip);
  const blasts = battle.takeBlasts();
  aboard?.strike(decks, blasts, now);
  solo?.wounds.roam(own, placeOf(own, now), now);
  const trims = trimsAt(own.controls, data.masts, placeOf(own, now), now);
  const { survival } = player;
  const drifting = feet !== null && !adrift && !aimed && offersCurrent(player.body, own.frame, now);
  survival.hold(drifting, hands.interact, now);
  if (feet && survival.vitals.burning) battle.scorch(feet, now);
  armory?.update({ actions: work, choice: actions.choice, free: feet !== null && !laden && !leaning && !shops?.isOpen && !hunt?.front, t: now, dt });
  for (const harm of battle.takeHarms()) survival.struck(harm);
  deckhand.tend(post, work, now);
  const { grip, operator } = deckhand;
  data.parts.highlight(target);
  poseVessel(own, now);
  data.parts.poseStove(own.gear.stove, now, own.flood?.fireOutAt);
  data.parts.poseTools(own.gear.stock.fresh.plank / data.stores.plank);
  data.parts.poseLids(grip.menu?.chest ?? null, dt);
  items!.hold(ship, deckhand.inHand, feet && !leaning ? stage.camera : null, deck === own ? room : null);
  items!.fly(ship, battle.flying(fighting(own), now));
  company?.update({ mates, shaded: effects.shadowMap > 0 ? own.slot : null, ladders: FIXTURES.ladders, eye, atmosphere, lens: armory?.lens, t: now, dt });
  aboard?.freight.draw(stage.camera, now);
  hunt?.draw(stage.camera, feet !== null && !leaning);
  armory?.draw(feet !== null && !leaning, now);
  company?.crew.fuses.forEach((tip, i) => battle.fizz(tip, now, i));
  for (const at of decks) at.data.parts.doors.update([...(feet && deck === at ? [{ ...feet, running: player.body.running }] : []), ...(company?.crew.aboard(at.slot) ?? [])], dt);
  if (deck && deck !== sheltering) {
    sheltering = deck;
    rain.setShip({ object: deck.object, cover: deck.data.cover });
  }
  charts?.prepareChart();
  const stranded = stranding.update(own.voyage, data.profile, now);
  if (stranded && deck === own) interaction.announce(stranded, now, 3);
  const place = placeOf(own, now);
  // Fora da sala, a mesa mostra a carta pintada no tampo.
  if (chartView) {
    chartView.visible = deck === own && room === 'cabin';
    chartView.reading.value = readingCamera.amount;
    if (chartView.visible) chartView.update(own.chart, place, storms, shops?.destination);
  }
  const cargo = feet && !operator.reading && !operator.steering ? (aboard?.freight.prompt(load, now) ?? null) : null;
  const offered = cargo ?? (operator.reading ? chartPrompt(own.chart, place, storms) : (operator.steering ? null : gearPrompt(own.gear, grip, target, now, { mode, hungry, ...hunt?.kit, wet: aboard?.repairs.wet(own, now), doused: now >= (own.flood?.fireOutAt ?? Infinity) })) ?? promptFor(operator, workTarget(grip, target), own.controls, data.masts, trims.map(({ deviation }) => fullnessLabel(deviation)), now, depthUnder(own, now), stranding.label));
  const mended = cargo || !aboard ? offered : aboard.repairs.prompt(offered, target, own, now);
  const prompt = hunt ? hunt.prompt(mended) : mended;
  const ladder = feet && ladderPrompt(player.body, player.target?.kind === 'ladder');
  const outside = ladder || (aimed?.kind === 'beacon' ? beaconPrompt(lighthouse.litAt, isHeavy(grip.item) ? 'item' : 'free', now) : (shops ?? vendors)?.prompt(aimed) ?? (drifting && !survival.trip ? CURRENT_PROMPT : null));
  // Diante de uma escada, do farol ou de um balcão, ainda se usa o que está na mão.
  interaction.showPrompt(survival.dead || shops?.isOpen ? null : outside ? withItem(outside, prompt?.interactAlt) : (prompt ?? (feet && aboard?.shipwreck.sighted(stage.camera, fleet.others, now)) ?? null));
  vitalsHud.update(survival, now);
  homeward.hidden = adrift || !canReturn(player.body, own.frame.id, survival.vitals) || survival.trip !== null;
  const holding = deckhand.mending?.progress ?? deckhand.holding ?? shops?.selling ?? null;
  interaction.showProgress(holding && holdProgress(holding, now));
  interaction.showMotion(!feet || survival.dead || holdsBody(operator) || grip.gun !== null || shops?.isOpen ? null : player.pad, laden);
  interaction.showChart(operator.reading && own.chart.view ? { route: routeLabel(aimInfo(own.chart.view, place)), zoom: own.chart.view.zoom } : null);
  interaction.showList(grip.menu && { entries: menuOf(own.gear.stock, grip.menu.chest), index: grip.menu.index });
  const barred = !feet || survival.dead || deckhand.post === 'held' || grip.menu !== null || shops?.isOpen || hunt?.front;
  hotbar?.show(barred ? null : { bag: grip.bag, locked: laden || isHeavy(grip.item), loaded: armory?.loaded ?? {} }, now);
  hotbar?.arm((!barred && armory?.pad) || { attack: false, aim: null });
  interaction.showGun(grip.gun === null ? null : aimLabel(own.gear.cannons[grip.gun], data.traverse, now));
  if (isBeyond(beyond, ship.position.x, ship.position.z) !== beyond) {
    beyond = !beyond;
    interaction.announce(beyond ? BORDER_NOTICES.out : BORDER_NOTICES.back, now, 4);
  }
  interaction.update(now);
  // Por último: uma conversa só entra onde nenhum aviso entrou.
  vendors?.update({ feet, others: company?.crew.people ?? [], eye, night: outposts?.lit ?? atmosphere.night, listening: !survival.dead && !operator.reading, t: now });
  interaction.showHelm(operator.steering ? { helm: helmAt(own.controls, now), heading: place.heading } : null);

  company?.label({ camera: stage.camera, ship: decks.find((ship) => ship === deck) ?? null, room: sight, t: now });

  fleet.strangers?.show(atmosphere, eye, deck, dt, armory?.lens);
  aboard?.flooding.show(fleet.ships, eye, (x, z) => waterColorAt(weather.mix, x, z), now);
  setAfloat(fleet.afloat.filter(({ flood }) => now < (flood?.goneAt ?? Infinity)));
  cliffSpray.update(eye, sea, now);
  // Encalhado ou afundando, o casco não bate nas ondas.
  hullSpray.update(afloat.filter((ship) => !ship.voyage.aground && now < sinksAt(ship)).map(splashing), sea, now, (it, slams) => {
    soaking.splash(afloat.find((ship) => ship.frame.id === it.key)!, slams);
    for (const slam of slams) sounds?.voice.aboard('onda-casco', afloat.find((ship) => ship.frame.id === it.key)!, it.points[slam.point], { level: 0.3 + 0.7 * slam.strength });
    if (it.key === own.frame.id) aboard?.damage.slam(own, slams, it.points, seaWeather(sea, now, ship.position.x, ship.position.z).mix.storm, now);
  });
  const mixAt = (x: number, z: number): SeaMix => seaWeather(sea, now, x, z).mix;
  soaking.update(afloat, mixAt, atmosphere, dt);
  wakes?.update(afloat.map((it) => ({ key: it.frame.id, course: it.voyage.course, length: it.data.length, beam: it.data.beam, still: it.voyage.aground !== null || now >= sinksAt(it) })), mixAt, now, focusOf(ship.position, eye));
  lighthouse.update(now, eye, atmosphere, dt);
  volcanoes.update(now, eye, { atmosphere, sky, weather, border, storms, share });
  outposts?.update({ eye, atmosphere, mix: weather.mix, t: now, dt });
  glow.update(decks.map((ship) => ({ object: ship.object, glow: ship.data.glow, lamps: ship.data.parts.lamps, own: ship === own })), atmosphere, stage.camera.position, [...lighthouse.beacons, ...volcanoes.beacons, ...(outposts?.beacons ?? [])]);
  glow.visible &&= depth === null;

  if (feet) battle.shakeCamera(stage.camera, now);
  islands.fauna.asleep = day.to === 'clock' ? 'clock' : day.to === 'night';
  volcanoes.drawLandmark(islands.terrain, eye, () => islands.update(stage.camera, atmosphere, weather.mix, now, dt));

  // Dentro de um cômodo quase não se vê o mar, e debaixo d'água, só o avesso dele: sem reflexo nem transparência para calcular.
  const indoors = sight != null;
  const seesSea = !indoors && depth === null;
  ocean.passes.enabled = seesSea;
  ship.getObjectByName('shafts')!.visible = effects.shafts && indoors && deck === own && atmosphere.sunDisc + atmosphere.moonDisc > 0;
  stage.lighting.rays.enabled = effects.sunRays && seesSea;
  stage.lighting.rays.covered = islands.sunCover;
  if (stage.output) stage.output.room = indoors && deck ? { id: sight, ship: deck.object, lamps: deck.data.parts.lamps.uniforms } : null;
  stage.renderer.toneMappingExposure = adaptExposure(stage.renderer.toneMappingExposure, indoors ? 1 : enclosure, atmosphere.night, indoors && deck!.data.parts.lamps.litIn(sight), dt);
  if (feet) sounds?.update({ t: now, eye: (leaning && player.view.eye) || eye, own, ships: fleet.ships, deck: decks.find((it) => it === deck) ?? null, room: room ?? null, body: player.body, feet, vitals: survival.vitals, depth, mix: weather.mix, atmosphere, storms, enclosure, mates, people: company?.crew.people ?? [], battle, grip: deckhand.grip, hand: deckhand.mending?.hand ?? null, carrying: laden, reading: operator.reading || Boolean(hunt?.front), gold: shops?.gold ?? null, arms: armory?.takeNoises() ?? [], beaconLit: lighthouse.litAt, asleep: islands.fauna.asleep }, stage.camera);
});

stage.onBeforeRender(() => stage.lighting.withoutFog(() => ocean.passes.render(stage.renderer, stage.scene, stage.camera)));
stage.onBeforeRender(() => {
  if (ocean.passes.enabled) wakes?.render(stage.renderer);
});
stage.onBeforeRender(() => stage.lighting.rays.prepare(stage.renderer, stage.scene, stage.camera));

/** Abre o mapa na mesa do capitão. Chamado de novo quando o pedaço dele chega. */
function spreadChart({ object, data }: Vessel): void {
  chartView?.dispose();
  chartView = charts && new charts.ChartView(data.parts.lamps.uniforms, object.getObjectByName('map_table')!.position);
  if (chartView) object.add(chartView);
}

/** Põe o jogador no timão de um navio deste tipo: o da sessão, com o estado que ela dá, ou um parado, perto do de antes. */
function takeShip(id: string, berth: ShipState | null): Vessel {
  const config = SHIPS.find((s) => s.id === id)!;
  const object = buildShip(config);
  const data = object.userData as ShipUserData;
  const now = clock.now();
  const before = fleet.own;
  // O navio novo recomeça parado, no rumo do anterior e no lugar dele ou, se não couber, no mais próximo.
  const place = before ? freePlaceNear(SEABED, data.profile, placeOf(before, now), FREE_ROOM) : START;
  const state = berth ? { controls: berth.controls, voyage: berth.voyage, gear: berth.gear, chart: berth.chart, manned: berth.posts, livery: berth.livery } : freshState(config, { lamps: data.parts.lamps.spots, guns: data.guns }, place, now);
  const own = createVessel(object, config, berth?.slot ?? 0, false, state, () => skies.sea);
  fleet.own = own;
  deckhand.reset();
  readingCamera.reset();
  gunCamera?.reset();
  input.release();
  data.parts.pose(own.controls, placeOf(own, now), now, mooringOf(own, now), own.damage);
  floatVessel(own, now);
  showcase.show(object, config.name);
  items?.dispose();
  items = new ItemView(data.parts.lamps.uniforms);
  object.add(items);
  spreadChart(own);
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
  armory?.reset();
  islands.arrive();
  outposts?.arrive();
  sounds?.engine.reset();
}

function leaveVoyage(): boolean {
  deckhand.session = null;
  aboard?.dispose();
  shops?.dispose();
  hunt?.dispose();
  aboard = solo = shops = hunt = null;
  return boarding.leave();
}

/** O que o dano, a carga e o naufrágio alcançam do jogo. */
/** Quantos da tripulação têm um lugar antes do deste jogador. */
const rank = (): number => boarding.session?.mates.filter(({ crewmate, seat }) => crewmate && seat < boarding.session!.seat).length ?? 0;

const aboardPort: AboardPort = {
  scene: stage.scene, fleet, player, deckhand, battle, spray, ripples: ocean.ripples, bars: vitalsHud.bars, moved: relocate, rank, waterAt, groundAt: terrainAt,
  people: () => company?.crew.people ?? [],
  announce: (text, seconds) => interaction.announce(text, clock.now(), seconds),
  now: () => clock.now(),
};

/** Zarpa sozinho num navio destes, na mesma sessão do jogo em rede. O navio já aparece parado enquanto ela se abre. */
async function sailAlone(id: string): Promise<void> {
  leaveVoyage();
  const own = takeShip(id, null);
  // Fica fora do começo, que só desenha o navio parado.
  const [{ LocalServer, openSolo }, { modelOf }] = await Promise.all([import('./net/local-transport'), import('./viewer/berth')]);
  const server = new LocalServer(deviceNow);
  const session = await openSolo({ ship: id as ShipId, place: placeOf(own, clock.now()), deviceNow, modelOf, sea: () => skies.sea, seabed: SEABED, fireOutAt: () => fleet.own?.flood?.fireOutAt ?? Infinity, company: dev ? () => dev.company : undefined, wounds: () => solo?.wounds.woundsOf(own) }, server);
  // Enquanto se abria, o jogador trocou de navio ou entrou numa viagem.
  if (fleet.own !== own || boarding.session) return session.close();
  follow(session);
  const { aloneOn } = await import('./viewer/alone');
  if (boarding.session !== session) return;
  const parts = aloneOn(aboardPort, server, own);
  await parts.aboard.prepare(stage.renderer, stage.camera);
  if (boarding.session !== session) return parts.aboard.dispose();
  solo = parts;
  aboard = parts.aboard;
  await Promise.all([hire(), arm()].map((it) => it.catch(() => undefined)));
  if (boarding.session !== session) return;
  shops = openCounters?.({ contract: null, cargo: parts.aboard.freight.desk }, parts.bench) ?? null;
  hunt = seek?.(session) ?? null;
}

function chooseShip(id: string): void {
  // Uma versão nova publicada no meio do jogo pode ter levado o que falta baixar.
  sailAlone(id).catch(() => interaction.announce('Não deu para zarpar: recarregue a página', clock.now(), 6));
}
chooseShip(SHIPS[0]!.id);

/** Mostra a folha do menu, se ele ainda estiver aberto. */
function showSheet({ PauseSheet }: typeof import('./menu/sheet')): void {
  if (!pause.open || sheet) return;
  sheet = new PauseSheet(app, {
    settings: [
      { label: 'Gráficos', options: QUALITY_CHOICES, now: quality.choice, pick: (id) => {
        quality.select(id as QualityChoice);
        if (coarse && id === 'ultra') sheet?.say('O Ultra é recomendado para PC: aqui, pode travar e gastar bateria');
      } },
      { label: 'Desfoque de movimento', options: [{ id: 'off', label: 'Desligado' }, { id: 'on', label: 'Ligado' }], now: ultra.blur ? 'on' : 'off', pick: (id) => (ultra.blur = id === 'on'), shown: () => quality.choice === 'ultra' },
      { label: 'Resolução', options: RENDER_SCALES.map((scale) => ({ id: String(scale), label: `${scale * 100}%` })), now: String(stage.renderScale), pick: (id) => (stage.renderScale = Number(id) as typeof stage.renderScale) },
      ...(sounds?.settings ?? []),
    ],
    crew: () => entry?.crew ?? null,
    ship: () => fleet.own!.config.id as ShipId,
    sail: chooseShip,
    entry: entry && (() => entry!.open()),
    hud,
    close: () => pause.close(),
  });
}

// Só em desenvolvimento: acesso pelo console para inspecionar a cena (ex.: posicionar a câmera).
if (import.meta.env.DEV) Object.assign(window, { viewer: { stage, showcase, ocean, submersion, islands, clock, spray, rain, player, input, quality, dev, fleet, get crew() { return company?.crew; }, deckhand, skies, get aboard() { return aboard; }, get wounds() { return solo?.wounds; }, vessel: () => fleet.own, other: () => fleet.others[0] ?? null, grip: () => deckhand.grip, battle, lighthouse, volcanoes, get clouds() { return clouds; }, get wakes() { return wakes; }, get sounds() { return sounds; }, get outposts() { return outposts; }, get vendors() { return vendors; }, get hunt() { return hunt; }, get armory() { return armory; } } });

stage.start();

void volcanoes.kindle().catch(() => undefined);

void import('./lighting/cloud-bank').then(({ CloudBank }) => {
  clouds = new CloudBank();
  clouds.effects = effects.clouds;
  stage.scene.add(clouds);
}).catch(() => undefined);

void import('./viewer/chart-view').then((chunk) => {
  charts = chunk;
  if (fleet.own) spreadChart(fleet.own);
}).catch(() => undefined);

void import('./viewer/hotbar').then(({ Hotbar }) => {
  hotbar = new Hotbar(interaction.root);
  buttons.addPanel(hotbar.root);
  buttons.addArms(hotbar.attack, hotbar.aim);
}).catch(() => undefined);

void import('./viewer/gun-camera').then(({ GunCamera }) => {
  gunCamera = new GunCamera(stage.camera, interaction.root.style);
}).catch(() => undefined);

void import('./ocean/wake-map').then(({ WakeMap }) => {
  wakes = new WakeMap(ocean);
  wakes.effects = effects.wake;
}).catch(() => undefined);

void import('./viewer/soundscape').then(({ Soundscape }) => {
  sounds = new Soundscape();
  sounds.most = effects.voices;
}).catch(() => undefined);

// O jogador nasce à vista de um posto. Se o pedaço não baixar, o jogo segue sem as construções.
void import('./islands/outposts/outposts').then(async ({ Outposts }) => {
  const built = new Outposts((particles) => battle.effects.emit(particles));
  built.low = effects.fewPlumes;
  await built.prepare(stage, ocean.passes).catch(() => undefined);
  stage.scene.add((outposts = built));
}, () => undefined);

/** Quem volta a uma viagem reaparece onde estava, com o que tinha na mão. O navio de outra tripulação pode já não estar lá. */
function resume(own: Vessel, { place, item, vitals }: Resumed): void {
  const now = clock.now();
  player.survival.vitals = vitals ?? createVitals();
  // A barra não vai à rede: volta só o que ocupava as duas mãos.
  deckhand.grip = { ...KIT_GRIP, item: isHeavy(item) ? item : null };
  if (!place || vitals?.death) return;
  const ship = place.ship === null ? null : fleet.at(place.ship);
  if (place.ship !== null && !ship) return;
  ship?.object.updateMatrixWorld(true);
  player.place(company!.bodyOf(place, ship?.frame.id ?? WORLD.id), [own, ...fleet.others], now);
}

/** O mesmo, já baixado para o jogo em rede. */
let crewed: typeof import('./viewer/aboard') | null = null;

const port: GamePort = {
  deviceNow,
  modelOf: (ship) => company!.modelOf(ship),
  seabed: SEABED,
  prepare: once(async () => {
    const [company, parts] = await Promise.all([gather(), import('./viewer/aboard'), hire().catch(() => undefined), dresser.ready().catch(() => undefined), arm().catch(() => undefined)]);
    crewed = parts;
    // As malhas que falharem se fazem quando alguém chegar.
    await inSlices(company.prepare(stage, ocean.passes, islands.terrain)).catch(() => undefined);
  }),
  preview: (ship) => {
    if (fleet.own?.config.id !== ship) chooseShip(ship);
  },
  board: (session, bank) => {
    leaveVoyage();
    follow(session);
    relocate();
    const { ships, resumed } = session;
    const berth = ships.find((ship) => ship.own)!;
    const own = takeShip(berth.ship, berth);
    const { Aboard, CrewDamage } = crewed!;
    aboard = new Aboard(aboardPort, new CrewDamage(session), session.cargo, null, session);
    shops = openCounters?.(session, bank) ?? null;
    hunt = seek?.(session) ?? null;
    void aboard.prepare(stage.renderer, stage.camera);
    fleet.sync(ships);
    crewed!.muster(player, own, rank(), clock.now());
    resume(own, resumed);
  },
  ashore: () => {
    if (!leaveVoyage()) return;
    relocate();
    // O navio da viagem ficou com a tripulação: aqui recomeça um igual, no ponto de partida.
    const { id } = fleet.own!.config;
    fleet.own = null;
    player.survival.vitals = createVitals();
    chooseShip(id);
  },
  pause: (paused) => {
    entering = pause.entry = paused;
    handsOn();
  },
  announce: (text) => company?.hud.announce(text, clock.now()),
};

const config = readConfig(import.meta.env);
// Em desenvolvimento, sem a configuração da rede, o jogo abre direto no modo sozinho.
if (!import.meta.env.DEV || config || invitedTo(location.search) !== null) void import('./lobby').then(({ openLobby }) => (entry = openLobby(app, port, config)));
void printSheet().then(({ inviteFullscreen }) => inviteFullscreen(hud), () => undefined);
