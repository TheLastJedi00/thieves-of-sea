import { LOOPS, SHOTS, type LoopId, type ShotId, type SoundSpec } from '../../../src/audio/catalog';
import { AudioEngine } from '../../../src/audio/engine';
import { LOOP_KNOBS } from '../../../src/audio/loops';
import { both, everywhere, farShare, hear, IN_CAVE, INDOORS, OPEN_AIR, UNDERWATER, type Heard, type Muffle } from '../../../src/audio/mix';
import { LOOP_GUIDE, REVISED, REVISION, SECTIONS, SHOT_GUIDE, type Guide } from './guia';

declare const SAMPLES: Readonly<Record<string, string>>;

type Props = Record<string, unknown>;
function h(tag: string, props: Props = {}, ...children: (Node | string)[]): HTMLElement {
  const it = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) key.includes('-') || key === 'for' ? it.setAttribute(key, String(value)) : Object.assign(it, { [key]: value });
  it.append(...children);
  return it;
}

const engine = new AudioEngine(async (name) => Uint8Array.from(atob(SAMPLES[name]), (c) => c.charCodeAt(0)).buffer);
engine.most = 48;
const ready = engine.fetch();

// ---- De onde se ouve ---------------------------------------------------------------------------------------------

const PLACES: Readonly<Record<string, { readonly label: string; readonly muffle: Muffle; readonly echo: number }>> = {
  open: { label: 'Ao ar livre', muffle: OPEN_AIR, echo: 0 },
  room: { label: 'De dentro da sala', muffle: INDOORS, echo: 0 },
  water: { label: 'Debaixo d’água', muffle: UNDERWATER, echo: 0 },
  cave: { label: 'Numa gruta', muffle: IN_CAVE, echo: 1 },
};
const NEAR: Readonly<Record<string, { readonly label: string; readonly part: number }>> = { near: { label: 'Perto', part: 0.04 }, middle: { label: 'Médio', part: 0.35 }, far: { label: 'Longe', part: 0.7 } };
const SIDES: Readonly<Record<string, { readonly label: string; readonly angle: number }>> = { left: { label: 'Esquerda', angle: -Math.PI / 2 }, ahead: { label: 'Frente', angle: 0 }, right: { label: 'Direita', angle: Math.PI / 2 } };
const view = { place: 'open', near: 'near', side: 'ahead' };
const EARS = { x: 0, y: 0, z: 0, heading: 0 };
const at = (metres: number, angle = 0, range = 1000, late = false, muffle: Muffle = OPEN_AIR): Heard => hear({ x: Math.sin(angle) * metres, y: 0, z: -Math.cos(angle) * metres }, EARS, range, late, muffle);
/** Como se ouve um som da lista, com a distância, o lado e o lugar escolhidos no alto da página. */
function heardOf({ range, late }: SoundSpec): Heard {
  const { muffle } = PLACES[view.place];
  // Sem o atraso, que aqui só pareceria demora.
  return range === Infinity ? everywhere(muffle) : { ...at(range * NEAR[view.near].part, SIDES[view.side].angle, range, late, muffle), delay: 0 };
}

// ---- O que está tocando ------------------------------------------------------------------------------------------

interface On { x: number; y: number }
const held = new Map<LoopId, On>();
let scene: { readonly id: string; readonly since: number; readonly run: (t: number, before: number) => void; last: number } | null = null;
let timers: number[] = [];
const now = (): number => performance.now() / 1000;
const later = (seconds: number, work: () => void): void => void timers.push(window.setTimeout(work, seconds * 1000));
function hush(): void {
  timers.forEach(clearTimeout);
  timers = [];
  held.clear();
  scene = null;
  engine.reset();
  paint();
}
setInterval(() => {
  const t = now();
  for (const [id, { x, y }] of held) engine.sustain(id, id, x, y, heardOf(LOOPS[id]));
  if (scene) {
    const age = t - scene.since;
    scene.run(age, scene.last);
    scene.last = age;
  }
  engine.frame(t);
}, 33);

async function wake(): Promise<void> {
  engine.unlock();
  await ready;
  while (!engine.running) await new Promise((done) => setTimeout(done, 20));
  engine.setEcho(PLACES[view.place].echo);
}
async function ring(id: ShotId, pick?: number): Promise<void> {
  await wake();
  const { beat } = SHOT_GUIDE[id];
  if (pick !== undefined || !beat) return engine.play(id, heardOf(SHOTS[id]), { pick });
  for (let i = 0; i < beat[0]; i++) later(i * beat[1], () => engine.play(id, heardOf(SHOTS[id])));
}

// ---- Cenas: os sons juntos, como no jogo ---------------------------------------------------------------------------

const shot = (id: ShotId, metres = 2, side = 0, level = 1, muffle: Muffle = OPEN_AIR): void => engine.play(id, at(metres, side, SHOTS[id].range, SHOTS[id].late, muffle), { level });
const loop = (key: string, id: LoopId, x: number, y = 0, metres = 0, side = 0, muffle: Muffle = OPEN_AIR): void => engine.sustain(`cena-${key}`, id, x, y, LOOPS[id].range === Infinity ? everywhere(muffle) : at(metres, side, LOOPS[id].range, false, muffle));
/** Tiro ou explosão, com a troca do som de perto pelo de longe. */
function boom(near: 'canhao' | 'explosao', metres: number, side: number, muffle: Muffle = OPEN_AIR): void {
  const far = farShare(metres);
  if (far < 1) shot(near, metres, side, 1 - far, muffle);
  if (far > 0) shot(`${near}-longe`, metres, side, far, muffle);
}
/** Instantes de uma cena que se repete a cada `length` segundos. */
const cues = (length: number, list: readonly (readonly [at: number, work: () => void])[]) => (t: number, before: number): void => {
  for (const [when, work] of list) if (Math.floor((t - when) / length) > Math.floor((before - when) / length) && t >= when) work();
};
/** Algo que se repete a cada `every` segundos entre `from` e `to`, dentro de `length`. */
const each = (every: number, from: number, to: number, work: () => void) => Array.from({ length: Math.floor((to - from) / every) }, (_, i) => [from + i * every, work] as const);

const SCENES: readonly { readonly id: string; readonly name: string; readonly what: string; readonly run: (t: number, before: number) => void }[] = [
  {
    id: 'zarpar', name: 'Zarpar', what: 'Gaivotas, âncora subindo, vela abrindo e enchendo, e o navio ganha velocidade.',
    run: (() => {
      const go = cues(24, [[1, () => shot('gaivota', 60, -1)], ...each(0.33, 2, 8, () => shot('ancora-catraca', 4, 0.6)), [4.5, () => shot('gaivota', 90, 1)], ...each(0.6, 9, 12, () => shot('corda-rangido', 3, -0.5)), [9, () => shot('vela-abre', 6)], [12, () => shot('corda-trava', 3, -0.5)], [12.6, () => shot('vela-estufa', 7)], ...each(0.28, 15, 17, () => shot('timao-malagueta', 1)), [17, () => shot('timao-centro', 1)], [19, () => shot('casco-range', 5, 1)], [22, () => shot('casco-range', 5, -1)]]);
      return (t, before) => { const k = t % 24; loop('mar', 'mar', 0.15); loop('vento', 'vento', 0.45); loop('casco', 'casco-marcha', Math.max(0, Math.min(0.8, (k - 12) / 8)), 0, 4); go(t, before); };
    })(),
  },
  {
    id: 'praia', name: 'Andar até a praia', what: 'Do cais de madeira à areia, às vagas e à mata, com gaivotas e um porco.',
    run: (() => {
      const go = cues(26, [...each(0.45, 1, 6, () => shot('passo-madeira', 1.6)), ...each(0.45, 6, 12, () => shot('passo-areia', 1.6)), ...each(0.45, 12, 16, () => shot('passo-areia-molhada', 1.6)), ...each(0.5, 16, 19, () => shot('passo-agua', 1.6)), ...each(0.45, 19.5, 26, () => shot('passo-mato', 1.6)), [3, () => shot('gaivota', 50, 1)], [8, () => shot('gaivota', 40, -1)], [14, () => shot('gaivota', 80, 0.3)], [22, () => shot('porco', 7, 1)], [24, () => shot('galinha', 9, -1)]]);
      return (t, before) => { const k = t % 26; const beach = k < 16 ? 45 - k * 2.5 : 5 + Math.max(0, k - 19) * 9; loop('mar', 'mar', 0.05); loop('vento', 'vento', 0.3); loop('praia', 'praia', 0.7, 0, beach, -0.8); if (k > 19) loop('mata', 'mata', 0.4); go(t, before); };
    })(),
  },
  {
    id: 'tempestade', name: 'Tempestade', what: '12 s no convés; depois, 12 s dentro da sala do capitão.',
    run: (() => {
      let inside = false;
      const wall = (): Muffle => (inside ? INDOORS : OPEN_AIR);
      const go = cues(24, [[1.5, () => shot('trovao-perto', 500, 1, 1, wall())], [7, () => shot('trovao-longe', 1700, -1, 1, wall())], [11.2, () => shot('porta-abre', 2)], [13, () => shot('porta-fecha', 2)], [14.5, () => shot('trovao-perto', 600, -1, 1, wall())], [20, () => shot('trovao-longe', 2000, 1, 1, wall())], ...each(3.1, 2, 23, () => shot('onda-casco', 8, 1, 1, wall())), ...each(2.3, 1, 24, () => shot('casco-range', inside ? 2 : 8, -0.7))]);
      return (t, before) => { inside = t % 24 > 12; loop('mar', 'mar', 1, 0, 0, 0, wall()); loop('vento', 'vento', 1, inside ? 0.3 : 0.9, 0, 0, wall()); loop('chuva', 'chuva', 1, inside ? 1 : 0); loop('casco', 'casco-marcha', 0.7, 0, 4, 0, wall()); go(t, before); };
    })(),
  },
  {
    id: 'combate', name: 'Combate', what: 'Você recarrega e atira; o inimigo responde a 400 m e acerta o casco.',
    run: (() => {
      const go = cues(20, [[1, () => shot('recarga', 2)], [4.2, () => boom('canhao', 2, 0.4)], [6, () => shot('impacto-agua', 90)], [8, () => boom('canhao', 400, 0.8)], [10.4, () => shot('bala-passa', 3, 0.9)], [11, () => shot('impacto-agua', 25, -1)], [12, () => boom('canhao', 400, 0.8)], [14.8, () => shot('casco-quebra', 6, 1)], [16.5, () => boom('explosao', 60, -0.8)], [18, () => shot('mastro-estala', 9)]]);
      return (t, before) => { const k = t % 20; loop('mar', 'mar', 0.5); loop('vento', 'vento', 0.6); loop('casco', 'casco-marcha', 0.6, 0, 4); if (k > 2.7 && k < 4.2) loop('pavio', 'pavio', 1, 0, 2); if (k > 14.8) loop('furo', 'agua-entrando', 0.7, 0, 5, 1); go(t, before); };
    })(),
  },
  {
    id: 'porao', name: 'Porão alagando', what: 'Dois furos; um é tapado a marteladas, e o balde tira a água.',
    run: (() => {
      const go = cues(20, [[0.5, () => shot('casco-quebra', 3, 1)], ...each(0.5, 6, 9, () => shot('martelo', 1.5, -0.6)), [11, () => shot('balde-enche', 1)], [13.5, () => shot('balde-despeja', 2, 0.5)], [15, () => shot('balde-enche', 1)], [17.5, () => shot('balde-despeja', 2, 0.5)], ...each(2.7, 2, 19, () => shot('casco-range', 3, 0.7))]);
      return (t, before) => { const k = t % 20; loop('mar', 'mar', 0.5, 0, 0, 0, INDOORS); if (k < 9) loop('a', 'agua-entrando', 0.9, 0, 2, -0.8); loop('b', 'agua-entrando', 0.5, 1, 4, 1); loop('p', 'agua-porao', Math.min(0.8, 0.3 + k / 20), 0, 1); go(t, before); };
    })(),
  },
  {
    id: 'mergulho', name: 'Cair no mar', what: 'Queda, mergulho, falta de ar e volta à tona.',
    run: (() => {
      const go = cues(20, [[1.5, () => shot('mergulho', 1)], ...each(1.3, 3, 13, () => shot('bolhas', 1)), ...[7, 8, 8.9, 9.7, 10.4, 11, 11.55, 12.05, 12.5, 12.9].map((when) => [when, () => shot('coracao')] as const), [13.4, () => shot('folego')], ...each(0.95, 14.6, 19.5, () => shot('bracada', 1)), [5, () => boom('canhao', 200, 1, UNDERWATER)]]);
      return (t, before) => { const k = t % 20; const under = k > 1.6 && k < 13.3; loop('mar', 'mar', 0.3, 0, 0, 0, under ? UNDERWATER : OPEN_AIR); loop('vento', 'vento', 0.4, 0, 0, 0, under ? both(UNDERWATER, INDOORS) : OPEN_AIR); if (under) loop('sub', 'submerso', 0.5); go(t, before); };
    })(),
  },
  {
    id: 'vulcao', name: 'Vulcão e gruta', what: 'Cinza sob os pés, lava perto, e depois uma gruta com eco.',
    run: (() => {
      const go = cues(22, [...each(0.45, 1, 11, () => shot('passo-cascalho', 1.6)), ...each(0.45, 11.5, 21, () => shot('passo-pedra', 1.6)), ...each(1.7, 12, 21, () => shot('gota', 6, 0.8)), [13, () => shot('morcego', 6, -0.5)], [13.5, () => shot('morcego', 9, 0.6)], [10, () => engine.setEcho(0)], [11.5, () => engine.setEcho(1)], [21.8, () => engine.setEcho(0)]]);
      return (t, before) => { const k = t % 22; const cave = k > 11.5 ? IN_CAVE : OPEN_AIR; loop('v', 'vulcao', 0.8, 0, 120, 0.5, cave); loop('m', 'mar', 0.1, 0, 0, 0, cave); loop('w', 'vento', 0.4, 0, 0, 0, cave); if (k < 11.5) loop('l', 'lava', 1, 0, Math.abs(k - 6) * 4 + 3, 1); go(t, before); };
    })(),
  },
];

// ---- Pareceres ---------------------------------------------------------------------------------------------------

type Verdict = 'ok' | 'no';
const KEY = 'thieves-021-pareceres';
const verdicts: Record<string, { verdict?: Verdict; note?: string }> = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } })();
// Som refeito pede parecer novo: o antigo era do som antigo.
try {
  if (Number(localStorage.getItem(`${KEY}-revisao`) ?? 1) < REVISION) {
    for (const id of REVISED) delete verdicts[id];
    localStorage.setItem(KEY, JSON.stringify(verdicts));
    localStorage.setItem(`${KEY}-revisao`, String(REVISION));
  }
} catch { /* Sem onde guardar, não há parecer antigo. */ }
function judge(id: string, change: { verdict?: Verdict; note?: string }): void {
  verdicts[id] = { ...verdicts[id], ...change };
  try { localStorage.setItem(KEY, JSON.stringify(verdicts)); } catch { /* Sem onde guardar, vale só nesta visita. */ }
  paint();
}
const isRevised = (id: string): boolean => (REVISED as readonly string[]).includes(id);
const everyId: readonly string[] = SECTIONS.flatMap(({ loops, shots }) => [...loops, ...shots]);
const nameOf = (id: string): string => (SHOT_GUIDE[id as ShotId] ?? LOOP_GUIDE[id as LoopId]).name;
function summary(): string {
  const of = (verdict?: Verdict): string[] => everyId.filter((id) => verdicts[id]?.verdict === verdict);
  const line = (id: string): string => `- \`${id}\` (${nameOf(id)})${verdicts[id]?.note ? `: ${verdicts[id].note}` : ''}`;
  const [yes, no, left] = [of('ok'), of('no'), of(undefined)];
  return [`# Parecer dos sons da spec 021`, `Aprovados: ${yes.length} de ${everyId.length}.`, no.length ? `\n## Trocar\n${no.map(line).join('\n')}` : '', yes.some((id) => verdicts[id].note) ? `\n## Aprovados com observação\n${yes.filter((id) => verdicts[id].note).map(line).join('\n')}` : '', left.length ? `\n## Sem parecer\n${left.map((id) => `\`${id}\``).join(', ')}` : ''].filter(Boolean).join('\n');
}

// ---- Página ------------------------------------------------------------------------------------------------------

const FROM: Readonly<Record<Guide['from'], string>> = { g: 'Gravação', m: 'Gravação + síntese', s: 'Síntese' };
const painters: (() => void)[] = [];
const paint = (): void => painters.forEach((work) => work());
const press = (label: string, act: () => void, className = ''): HTMLButtonElement => h('button', { type: 'button', className, onclick: act }, label) as HTMLButtonElement;

function segmented<K extends keyof typeof view>(label: string, key: K, options: Readonly<Record<string, { readonly label: string }>>): HTMLElement {
  const buttons = Object.entries(options).map(([id, { label }]) => {
    const it = press(label, () => { view[key] = id; engine.setEcho(PLACES[view.place].echo); paint(); });
    painters.push(() => it.setAttribute('aria-pressed', String(view[key] === id)));
    return it;
  });
  return h('div', { className: 'pick', role: 'group', 'aria-label': label }, h('span', {}, label), h('div', { className: 'segments' }, ...buttons));
}

function knob(axis: 'x' | 'y', label: string, state: On): HTMLElement {
  const input = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(state[axis]), oninput: () => { state[axis] = Number((input as HTMLInputElement).value); } });
  return h('label', { className: 'knob' }, label, input);
}

function card(id: string): HTMLElement {
  const isLoop = id in LOOPS;
  const guide = isLoop ? LOOP_GUIDE[id as LoopId] : SHOT_GUIDE[id as ShotId];
  const spec: SoundSpec = isLoop ? LOOPS[id as LoopId] : SHOTS[id as ShotId];
  const body: HTMLElement[] = [];
  let play: HTMLButtonElement;
  if (isLoop) {
    const key = id as LoopId;
    const state: On = { x: LOOP_GUIDE[key].start[0], y: LOOP_GUIDE[key].start[1] };
    play = press('Tocar', () => void wake().then(() => { held.has(key) ? held.delete(key) : held.set(key, state); paint(); }), 'play');
    painters.push(() => { const on = held.has(key); play.textContent = on ? 'Parar' : 'Tocar'; play.setAttribute('aria-pressed', String(on)); });
    const { x, y } = LOOP_KNOBS[key];
    body.push(knob('x', x, state));
    if (y) body.push(knob('y', y, state));
  } else {
    const key = id as ShotId;
    play = press('Tocar', () => void ring(key), 'play');
    const { count } = SHOTS[key];
    if (count > 1) body.push(h('div', { className: 'takes', role: 'group', 'aria-label': `Variações de ${guide.name}` }, h('span', {}, 'Variações'), ...Array.from({ length: count }, (_, i) => press(String(i + 1), () => void ring(key, i)))));
  }
  const yes = press('Aprovar', () => judge(id, { verdict: verdicts[id]?.verdict === 'ok' ? undefined : 'ok' }), 'yes');
  const no = press('Trocar', () => judge(id, { verdict: verdicts[id]?.verdict === 'no' ? undefined : 'no' }), 'no');
  const note = h('input', { type: 'text', className: 'note', placeholder: 'O que mudar? (ex.: mais grave, mais curto)', value: verdicts[id]?.note ?? '', 'aria-label': `Observação sobre ${guide.name}`, onchange: () => judge(id, { note: (note as HTMLInputElement).value.trim() }) });
  play.setAttribute('aria-label', `Tocar ${guide.name}`);
  const it = h('article', { className: 'card', id: `som-${id}` },
    h('div', { className: 'head' }, play, h('div', {}, h('h3', {}, guide.name, ...(isRevised(id) ? [' ', h('span', { className: 'revised' }, 'Refeito')] : [])), h('p', { className: 'meta' }, h('code', {}, id), ` ${FROM[guide.from]}${spec.range === Infinity ? '' : ` · até ${spec.range.toLocaleString('pt-BR')} m`}`))),
    h('p', {}, guide.when), ...body, h('div', { className: 'judge' }, yes, no), note);
  painters.push(() => {
    const verdict = verdicts[id]?.verdict;
    it.dataset.verdict = verdict ?? '';
    yes.setAttribute('aria-pressed', String(verdict === 'ok'));
    no.setAttribute('aria-pressed', String(verdict === 'no'));
    note.hidden = verdict !== 'no' && !verdicts[id]?.note;
    it.hidden = (pending && verdict !== undefined) || (revisedOnly && !isRevised(id));
  });
  return it;
}

let pending = false;
let revisedOnly = false;
const tally = h('strong', { role: 'status' });
painters.push(() => void (tally.textContent = `${everyId.filter((id) => verdicts[id]?.verdict).length} de ${everyId.length} ouvidos, ${everyId.filter((id) => verdicts[id]?.verdict === 'no').length} para trocar`));
const onlyLeft = press('Só os que faltam', () => { pending = !pending; paint(); });
painters.push(() => onlyLeft.setAttribute('aria-pressed', String(pending)));
const onlyRevised = press('Só os refeitos', () => { revisedOnly = !revisedOnly; paint(); });
painters.push(() => onlyRevised.setAttribute('aria-pressed', String(revisedOnly)));
const report = h('textarea', { readOnly: true, rows: 8, 'aria-label': 'Parecer em texto' }) as HTMLTextAreaElement;
painters.push(() => void (report.value = summary()));
const copied = h('span', { role: 'status' });
const copy = press('Copiar parecer', () => {
  const done = (): void => { copied.textContent = 'Copiado. Cole na conversa.'; setTimeout(() => (copied.textContent = ''), 4000); };
  const byHand = (): void => { report.focus(); report.select(); if (document.execCommand('copy')) done(); else copied.textContent = 'Selecione o texto e copie.'; };
  navigator.clipboard ? navigator.clipboard.writeText(report.value).then(done, byHand) : byHand();
}, 'main');

const volume = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: '0.8', oninput: () => engine.setVolumes({ on: true, master: Number((volume as HTMLInputElement).value), ambience: 1, effects: 1 }) });

const scenes = SCENES.map(({ id, name, what, run }) => {
  const play = press('Tocar', () => void wake().then(() => {
    const was = scene?.id;
    hush();
    if (was !== id) scene = { id, run, since: now(), last: -1 };
    paint();
  }), 'play');
  play.setAttribute('aria-label', `Tocar a cena ${name}`);
  const it = h('article', { className: 'card' }, h('div', { className: 'head' }, play, h('h3', {}, name)), h('p', {}, what));
  painters.push(() => { const on = scene?.id === id; play.textContent = on ? 'Parar' : 'Tocar'; play.setAttribute('aria-pressed', String(on)); });
  return it;
});

document.getElementById('app')!.append(
  h('header', { className: 'sheet' }, h('h1', {}, 'Sons do jogo'), h('p', {}, 'Spec 021. Ouça cada som, aprove ou peça a troca e, no fim, copie o parecer. Estes são os arquivos e o código que entram no jogo.')),
  h('div', { className: 'bar', role: 'region', 'aria-label': 'Como ouvir' },
    segmented('Distância', 'near', NEAR), segmented('Lado', 'side', SIDES), segmented('Onde você está', 'place', PLACES),
    h('label', { className: 'pick' }, h('span', {}, 'Volume'), volume), press('Calar tudo', hush, 'quiet')),
  h('section', {}, h('h2', {}, 'Cenas'), h('p', { className: 'lead' }, 'Os sons juntos, no volume e no ritmo do jogo. Comece por aqui, de preferência com fone. As cenas ignoram distância, lado e lugar.'), h('div', { className: 'grid' }, ...scenes)),
  ...SECTIONS.map(({ name, loops, shots }) => {
    const ids = [...loops, ...shots];
    const all = press('Aprovar os que faltam', () => ids.forEach((id) => verdicts[id]?.verdict || judge(id, { verdict: 'ok' })));
    const section = h('section', {}, h('div', { className: 'title' }, h('h2', {}, name), all), h('div', { className: 'grid' }, ...ids.map(card)));
    painters.push(() => { const left = ids.some((id) => !verdicts[id]?.verdict); all.hidden = !left; section.hidden = (pending && !left) || (revisedOnly && !ids.some(isRevised)); });
    return section;
  }),
  h('section', { className: 'sheet', id: 'parecer' }, h('h2', {}, 'Parecer'), h('p', {}, 'Copie e cole na conversa com quem vai executar a spec.'), report, h('div', { className: 'judge' }, copy, copied)),
  h('footer', { className: 'foot' }, tally, onlyRevised, onlyLeft, h('a', { href: '#parecer' }, 'Ir ao parecer')),
);
paint();
Object.assign(window, { sons: { engine, held, hush } });
