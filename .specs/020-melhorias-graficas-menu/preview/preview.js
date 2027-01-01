/**
 * Prévia da spec 020 dentro do próprio jogo: o quadro é `/?dev`, com o mar, o céu, as ilhas e as regras de sempre.
 * Nada em `src/` muda. Só funciona com `npm run dev`.
 */
import { astroAt, shownDay, steadyHour } from '/src/atmosphere/day.ts';
import { regionWeights } from '/src/climate/regions.ts';
import { stormsAt } from '/src/climate/storms.ts';
import { zoneOf } from '/src/ships/lamp-zones.ts';
import { lettering } from '/src/lobby/pixels.ts';
import { ISLANDS } from '/src/world/islands.ts';
import { regionAt } from '/src/world/map.ts';
import { clearanceAt } from '/src/world/shore.ts';
import { createControls } from './controls.js';
import { LAMPS, patchShip } from './lamps.js';
import { KNOBS, patchFog, patchSky, patchWater } from './sky.js';

const $ = (id) => document.getElementById(id);
const frame = $('game');
const device = $('device');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const touch = matchMedia('(pointer: coarse)').matches;

/** Cobertura e cor das nuvens de cada mar. */
const SKIES = { palms: { cover: 0.38, tint: [1, 1, 0.98] }, middle: { cover: 0.5, tint: [0.95, 0.96, 0.97] }, crags: { cover: 0.8, tint: [0.72, 0.78, 0.85] }, embers: { cover: 0.68, tint: [0.56, 0.47, 0.42] } };
KNOBS.tint.value = [1, 1, 1];

while (!frame.contentWindow?.viewer?.dev || !frame.contentWindow.viewer.fleet.own) await wait(200);
const game = frame.contentWindow.viewer;
const page = frame.contentDocument;
const { stage, dev, clock, ocean, fleet } = game;
const { camera } = stage;

// Interface do jogo: sai o painel de desenvolvimento. Com os controles novos, somem os botões que eles trocam.
const style = page.createElement('style');
style.textContent = `.hud, .fullscreen, .lobby { display: none !important; }
.pv-sky .interaction, .pv-sky .vitals { visibility: hidden; }
.pv-new .prompt-actions, .pv-new .motion-actions, .pv-new .chart-zoom, .pv-new .joystick { opacity: 0 !important; pointer-events: none !important; }`;
page.head.append(style);
[...page.querySelectorAll('.hud button')].find((button) => button.textContent === 'Voltar ao navio')?.classList.add('homeward');
/** Os controles de hoje, como no celular: as regras de toque passam a valer também com o mouse. */
for (const sheet of page.styleSheets) for (const rule of sheet.cssRules) if (rule.media?.mediaText.includes('pointer: coarse')) rule.media.mediaText = rule.media.mediaText.replace('(pointer: coarse)', '(min-width: 1px)');

let dressed = null;
patchSky(stage.lighting.sky);
patchWater(ocean.surface);
patchFog(stage.lighting, () => {
  KNOBS.time.value = clock.now() % 7200;
  if (fleet.own && fleet.own.object !== dressed) patchShip((dressed = fleet.own.object));
  if (dressed) {
    // O piso do cômodo fica abaixo dos olhos: a consulta é pelos pés.
    const eye = dressed.worldToLocal(camera.position.clone());
    const { roomAt } = fleet.own.data;
    LAMPS.room.value = zoneOf(roomAt({ x: eye.x, y: eye.y - 1.5, z: eye.z }) ?? roomAt(eye));
  }
  const weights = regionWeights(camera.position.x, camera.position.z);
  let cover = 0;
  const tint = [0, 0, 0];
  for (const id of Object.keys(SKIES)) {
    cover += weights[id] * SKIES[id].cover;
    SKIES[id].tint.forEach((value, i) => { tint[i] += weights[id] * value; });
  }
  KNOBS.cover.value = cover;
  KNOBS.tint.value = tint;
});

/* ---- Lugares ---- */

const edge = (island, x, z) => Math.hypot(island.x - x, island.z - z) - island.radius;
/** Mar aberto de uma região, longe das tempestades, com mais ilhas entre 400 e 2.400 m. */
function lookout(region) {
  const storms = stormsAt(clock.now());
  let best = null;
  for (let x = -4400; x <= 4400; x += 200) for (let z = -4400; z <= 4400; z += 200) {
    if (regionAt(x, z) !== region || clearanceAt(x, z) < 150 || storms.some((storm) => Math.hypot(storm.x - x, storm.z - z) < 3000)) continue;
    const ranges = ISLANDS.map((island) => edge(island, x, z));
    const score = ranges.filter((d) => d > 300 && d < 900).length * 3 + ranges.filter((d) => d >= 900 && d < 1500).length * 2 + ranges.filter((d) => d >= 1500 && d < 2400).length;
    if (!best || score > best.score) best = { x, z, score };
  }
  return best ?? { x: 0, z: 1200 };
}
/** O ponto e o rumo que põem na mesma tela ilhas de cada faixa de distância, para comparar os alcances da névoa. */
const RANGES = [[350, 900], [950, 1150], [1250, 1550], [1650, 1950], [2200, 4000]];
function ladder(region) {
  const storms = stormsAt(clock.now());
  let best = { score: -1, x: 0, z: 1200, heading: 0 };
  for (let x = -4400; x <= 4400; x += 200) for (let z = -4400; z <= 4400; z += 200) {
    if (regionAt(x, z) !== region || clearanceAt(x, z) < 150 || storms.some((storm) => Math.hypot(storm.x - x, storm.z - z) < 2800)) continue;
    const seen = ISLANDS.map((island) => ({ away: edge(island, x, z), bearing: Math.atan2(island.x - x, z - island.z), size: island.radius })).filter(({ away }) => away < 4000);
    for (let degrees = 0; degrees < 360; degrees += 15) {
      const heading = (degrees * Math.PI) / 180;
      const inView = seen.filter(({ bearing }) => Math.cos(bearing - heading) > 0.86);
      if (inView.some(({ away }) => away < 350)) continue;
      const score = RANGES.reduce((sum, [from, to]) => sum + Math.max(0, ...inView.filter(({ away }) => away >= from && away < to).map(({ size }) => 1 + Math.min(size, 200) / 200)), 0);
      if (score > best.score) best = { score, x, z, heading };
    }
  }
  return best;
}
const nearestStorm = () => stormsAt(clock.now()).filter(({ strength }) => strength > 0.9).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];

/** Leva o navio e põe a câmera de fora, a `height` metros da água, olhando para `heading`. */
async function watch({ x, z }, heading, { height = 7, pitch = 0.1, side = 0, back = 0 } = {}) {
  dev.hooks.travel({ x, z, heading });
  dev.look('free');
  await wait(150);
  const { position } = fleet.own.object;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  camera.position.set(position.x - sin * back + cos * side, height, position.z + cos * back + sin * side);
  dev.free.aim(-heading, pitch);
}
/** Onde o sol ou a lua estará quando a troca de hora acabar. */
const sunHeading = () => { const { direction } = astroAt(shownDay(steadyHour(state.hour), 0)); return Math.atan2(direction.x, -direction.z); };

const state = { scene: 'sunset', hour: 'sunset', region: 'palms', room: 'cabin', pads: false, all: false, shape: touch ? 'full' : 'full', };
let spot = null;

const SCENES = {
  sunset: { label: 'Sol no mar', hour: 'sunset', async go() { await watch(spot, sunHeading(), { back: 30, side: -13, height: 6, pitch: -0.02 }); } },
  clouds: { label: 'Nuvens', hour: 'noon', async go() { await watch(spot, sunHeading() + Math.PI * 0.75, { back: 26, side: 10, height: 6, pitch: 0.24 }); } },
  storm: { label: 'Tempestade', hour: 'noon', async go() {
    const storm = nearestStorm();
    let place = null;
    for (let i = 0; i < 24 && !place; i++) { const a = (i * Math.PI) / 12; const at = { x: storm.x + 1700 * Math.sin(a), z: storm.z - 1700 * Math.cos(a) }; if (Math.max(Math.abs(at.x), Math.abs(at.z)) < 4600 && clearanceAt(at.x, at.z) > 100) place = at; }
    place ??= { x: storm.x, z: storm.z + 1700 };
    await watch(place, Math.atan2(storm.x - place.x, place.z - storm.z), { back: 26, side: 12, height: 6, pitch: 0.18 });
  } },
  mist: { label: 'Névoa e ilhas', hour: 'noon', async go() { const place = ladder(state.region); await watch(place, place.heading, { height: 12, pitch: 0.04, back: 34, side: 16 }); } },
  inside: { label: 'Dentro do navio', hour: 'night', async go() { dev.hooks.travel({ ...spot, heading: 0 }); await wait(150); dev.look(state.room); } },
};

async function show(scene, hour = SCENES[scene].hour) {
  Object.assign(state, { scene, hour });
  spot = lookout(state.region);
  dev.hooks.changeHour(hour);
  paint();
  await SCENES[scene].go();
}

/* ---- Controles e menu ---- */

const pads = createControls($('controls'), frame, {
  onPause: () => openMenu(true),
  onFull: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()),
});
(function mirror() { pads.update(state.all, !!document.fullscreenElement); requestAnimationFrame(mirror); })();

const QUALITIES = [['auto', 'Auto'], ['low', 'Baixo'], ['medium', 'Médio'], ['high', 'Alto'], ['ultra', 'Ultra']];
const chosen = { quality: 'auto', scale: 1, stats: false, blur: false };
const make = (tag, props = {}, ...children) => { const element = Object.assign(document.createElement(tag), props); element.append(...children); return element; };
const choice = (label, on, pick) => { const button = make('button', { type: 'button', textContent: label, onclick: pick }); button.setAttribute('aria-pressed', String(on)); return button; };

const SHIPS = [['sloop', 'Chalupa'], ['brigantine', 'Bergantim'], ['galleon', 'Galeão']];
function swapShip(label, then) {
  [...page.querySelectorAll('.hud button')].find((button) => button.textContent === label)?.click();
  setTimeout(then, 1200);
}

function openMenu(open) {
  const menu = $('menu');
  menu.hidden = !open;
  if (!open) return;
  const row = (...buttons) => make('div', { className: 'row' }, ...buttons);
  const again = () => openMenu(true);
  const title = make('h1', { ariaLabel: 'Menu' }, lettering('Menu'));
  menu.replaceChildren(make('div', { className: 'sheet' },
    title,
    make('section', {}, make('h2', { textContent: 'Gráficos' }),
      row(...QUALITIES.map(([id, label]) => choice(label, chosen.quality === id, () => { chosen.quality = id; game.quality.select(id === 'ultra' ? 'high' : id); again(); }))),
      ...(chosen.quality === 'ultra' ? [make('p', { textContent: 'Recomendado para PC com placa de vídeo.' }), row(choice('Desfoque de movimento', chosen.blur, () => { chosen.blur = !chosen.blur; again(); }))] : [])),
    make('section', {}, make('h2', { textContent: 'Resolução' }), row(...[1, 0.75, 0.5].map((scale) => choice(`${scale * 100}%`, chosen.scale === scale, () => { chosen.scale = scale; stage.renderScale = scale; again(); })))),
    make('section', {}, make('h2', { textContent: 'Navio' }), row(...SHIPS.map(([id, label]) => choice(label, fleet.own.config.id === id, () => swapShip(label, again))))),
    make('section', {}, make('h2', { textContent: 'Tela' }), row(choice('Tela cheia', !!document.fullscreenElement, () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); setTimeout(again, 300); }), choice('Estatísticas', chosen.stats, () => { chosen.stats = !chosen.stats; again(); }))),
    make('button', { type: 'button', className: 'go', textContent: 'Continuar', onclick: () => openMenu(false) }),
  ));
}
addEventListener('keydown', ({ key }) => key === 'Escape' && state.pads && openMenu($('menu').hidden));

/* ---- Painel ---- */

function setNew(on) { KNOBS.on.value = on ? 1 : 0; paint(); }
function usePads(on) {
  state.pads = on;
  if (on) { dev.look('captain'); } else { openMenu(false); show(state.scene, state.hour); }
  paint();
}

function paint() {
  const fresh = KNOBS.on.value > 0;
  page.body.classList.toggle('pv-sky', !state.pads);
  page.body.classList.toggle('pv-new', state.pads && fresh);
  $('controls').hidden = !(state.pads && fresh);
  device.className = state.pads ? state.shape : '';
  const group = (title, ...buttons) => make('fieldset', {}, make('legend', { textContent: title }), ...buttons);
  const look = [
    group('Cena', ...Object.entries(SCENES).map(([id, { label }]) => choice(label, state.scene === id, () => show(id)))),
    group('Hora', ...[['morning', 'Manhã'], ['noon', 'Meio-dia'], ['sunset', 'Pôr do sol'], ['night', 'Noite']].map(([id, label]) => choice(label, state.hour === id, () => show(state.scene, id)))),
    group('Mar', ...[['palms', 'Palmeiras'], ['middle', 'Do Meio'], ['crags', 'Rochedos'], ['embers', 'Brasas']].map(([id, label]) => choice(label, state.region === id, () => { state.region = id; show(state.scene, state.hour); }))),
    ...(state.scene === 'inside' ? [
      group('Lampiões', choice('Como hoje', LAMPS.ultra.value === 0, () => { LAMPS.ultra.value = 0; paint(); }), choice('Ultra', LAMPS.ultra.value === 1, () => { LAMPS.ultra.value = 1; paint(); })),
      group('Cômodo', ...[['cabin', 'Sala do capitão'], ['hold', 'Porão']].map(([id, label]) => choice(label, state.room === id, () => { state.room = id; dev.look(id); paint(); }))),
      group('Navio', ...SHIPS.map(([id, label]) => choice(label, fleet.own?.config.id === id, () => swapShip(label, () => { paint(); dev.look(state.room); })))),
    ] : []),
    group('Névoa fecha em', ...[1200, 1600, 2000].map((reach) => choice(`${reach.toLocaleString('pt-BR')} m`, KNOBS.reach === reach, () => { KNOBS.reach = reach; paint(); }))),
    group('Caminho do sol', choice('Como hoje', KNOBS.sunPath.value === 0, () => { KNOBS.sunPath.value = 0; paint(); }), choice('Ultra', KNOBS.sunPath.value === 1, () => { KNOBS.sunPath.value = 1; paint(); })),
    make('p', { textContent: 'Arraste para olhar. WASD voa, E sobe e Q desce.' }),
  ];
  const hands = [
    group('Tela', ...[['full', 'Inteira'], ['portrait', 'Retrato'], ['landscape', 'Paisagem']].map(([id, label]) => choice(label, state.shape === id, () => { state.shape = id; paint(); }))),
    group('Botões', choice('Os do momento', !state.all, () => { state.all = false; paint(); }), choice('Todos os ícones', state.all, () => { state.all = true; paint(); })),
    group('Hora', ...[['noon', 'Meio-dia'], ['sunset', 'Pôr do sol'], ['night', 'Noite']].map(([id, label]) => choice(label, state.hour === id, () => { state.hour = id; dev.hooks.changeHour(id); paint(); }))),
    group('Lugar', choice('Timão', false, () => dev.look('captain')), choice('Praia', false, () => dev.hooks.strand('beach')), choice('Na água', false, () => dev.hooks.strand('beside'))),
    make('p', { textContent: 'Os controles jogam de verdade: arraste à esquerda para andar e à direita para olhar. O botão de pausa abre o menu.' }),
  ];
  const big = make('div', { className: 'big' }, choice('Como é hoje', !fresh, () => setNew(false)), choice('Proposta', fresh, () => setNew(true)));
  $('panel').replaceChildren(big, group('Ver', choice('Céu e mar', !state.pads, () => usePads(false)), choice('Controles e menu', state.pads, () => usePads(true))), ...(state.pads ? hands : look));
}

$('toggle').addEventListener('click', () => {
  const panel = $('panel');
  panel.hidden = !panel.hidden;
  $('toggle').setAttribute('aria-expanded', String(!panel.hidden));
});
if (touch || innerWidth < 700) $('panel').hidden = true;
$('wait').remove();
await show('sunset');
