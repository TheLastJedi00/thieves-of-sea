import { NO_ACTIONS, type ActionStates } from '../input/actions';
import type { Station } from '../player/targeting';
import type { HandlingConfig } from '../ships/types';
import { anchorAt, anchorGrip, braceYards, dropAnchor, haulSail, raiseAnchor, sailAt, steer, toggleLamp, yardAt, type AnchorGrip, type ShipControls } from './ship-controls';

/** Trabalho contínuo em curso, dividido por `people`. */
export interface Task {
  readonly kind: 'sail' | 'brace' | 'capstan' | 'helm';
  readonly index: number;
  readonly dir: 1 | -1;
  readonly people: number;
}

/** O que o jogador faz com as mãos. */
export interface Operator {
  readonly steering: boolean;
  /** Lendo o mapa da mesa. */
  readonly reading: boolean;
  readonly task: Task | null;
}

export const IDLE_OPERATOR: Operator = { steering: false, reading: false, task: null };

/** Se o posto assumido prende o corpo: a direção pedida vai para ele, e não para os pés. */
export const holdsBody = ({ steering, reading }: Operator): boolean => steering || reading;

/** O que chega às mãos neste quadro. */
export interface Hands {
  readonly target: Pick<Station, 'kind' | 'index'> | null;
  readonly actions: ActionStates;
  /** Lado pedido ao timão, de -1 a 1. */
  readonly moveX: number;
  /** Pessoas no posto, contando o jogador. */
  readonly people: number;
  /** Posição de cada mastro, de -1 a 1, em que o vento de agora pega melhor as velas. */
  readonly ideals?: readonly number[];
}

/** Mastro e bordo de um braço, pelo índice do posto. */
const braceOf = (index: number): { mast: number; side: 1 | -1 } => ({ mast: index >> 1, side: index % 2 === 0 ? 1 : -1 });

/** Inclinação do joystick a partir da qual a roda gira. */
const STEER_THRESHOLD = 0.35;

const sameTask = (a: Task | null, b: Task | null): boolean =>
  a === b || (a !== null && b !== null && a.kind === b.kind && a.index === b.index && a.dir === b.dir && a.people === b.people);

/** O trabalho que as mãos pedem: segurar a ação sobre um posto, ou a roda com o timão assumido. */
function taskOf(steering: boolean, { target, actions, moveX, people }: Hands): Task | null {
  if (steering) return Math.abs(moveX) < STEER_THRESHOLD ? null : { kind: 'helm', index: 0, dir: moveX > 0 ? 1 : -1, people: 1 };
  if (target?.kind === 'sail' && actions.interact.held !== actions.interactAlt.held) {
    return { kind: 'sail', index: target.index, dir: actions.interact.held ? 1 : -1, people };
  }
  if (target?.kind === 'brace' && actions.interact.held) return { kind: 'brace', index: target.index, dir: braceOf(target.index).side, people };
  if (target?.kind === 'capstan' && actions.interact.held) return { kind: 'capstan', index: 0, dir: 1, people };
  return null;
}

/** Começa um trabalho ou, com `on` falso, o larga onde está. */
function apply(controls: ShipControls, handling: HandlingConfig, { kind, index, dir, people }: Task, on: boolean, ideals: readonly number[], t: number): ShipControls {
  if (kind === 'sail') return haulSail(controls, handling, index, on ? dir : 0, people, t);
  if (kind === 'brace') {
    const { mast } = braceOf(index);
    return braceYards(controls, handling, mast, on ? dir * people : 0, ideals[mast] ?? 0, t);
  }
  if (kind === 'capstan') return raiseAnchor(controls, handling, on ? people : 0, t);
  return steer(controls, on ? dir : 0, t);
}

/** O que as mãos fizeram nos postos neste quadro: a parte delas, já feita, e o que pedem ao navio, que é de todos. */
export interface PostsAsked {
  /** Quem larga o timão ou a mesa já os largou; quem os quer só os tem com a resposta (`assume`). */
  readonly operator: Operator;
  readonly want: 'helm' | 'table' | null;
  readonly lamp: number | null;
  readonly dropsAnchor: boolean;
}

/** Lê os botões com o que há na mira. Não muda o navio: diz o que lhe pedir. */
export function askPosts(operator: Operator, hands: Hands): PostsAsked {
  const { target, actions } = hands;
  const { pressed } = actions.interact;
  const free = pressed || !holdsBody(operator);
  const [steering, reading] = [operator.steering && !pressed, operator.reading && !pressed];
  const asks = pressed && !holdsBody(operator);
  const task = reading ? null : taskOf(steering, hands);
  return {
    operator: steering === operator.steering && reading === operator.reading && sameTask(task, operator.task) ? operator : { steering, reading, task },
    want: !asks ? null : target?.kind === 'helm' ? 'helm' : target?.kind === 'mapTable' ? 'table' : null,
    lamp: asks && target?.kind === 'lamp' ? target.index : null,
    dropsAnchor: free && target?.kind === 'capstan' && actions.interactAlt.pressed && !task,
  };
}

/** O timão ou a mesa já são deste jogador. */
export const assume = (post: 'helm' | 'table'): Operator => ({ steering: post === 'helm', reading: post === 'table', task: null });

/** Passa o que as mãos fazem aos controles de um navio que só este cliente muda. O estado só muda quando alguém começa ou para. */
export function operate(operator: Operator, controls: ShipControls, handling: HandlingConfig, hands: Hands, t: number): { operator: Operator; controls: ShipControls } {
  const { ideals = [] } = hands;
  const asked = askPosts(operator, hands);
  const { task } = asked.operator;
  let next = asked.lamp === null ? controls : toggleLamp(controls, asked.lamp);
  if (!sameTask(task, operator.task)) {
    if (operator.task) next = apply(next, handling, operator.task, false, ideals, t);
    if (task) next = apply(next, handling, task, true, ideals, t);
  }
  if (asked.dropsAnchor) next = dropAnchor(next, t);
  return { operator: asked.want ? assume(asked.want) : asked.operator, controls: next };
}

/** Larga o que se segura, onde está: a corda, o timão, o mapa. A rota já foi levada até `t` com os controles antigos. */
export function letGoPosts(operator: Operator, controls: ShipControls, handling: HandlingConfig, ideals: readonly number[], t: number): { operator: Operator; controls: ShipControls } {
  return operate({ ...operator, steering: false, reading: false }, controls, handling, { target: null, actions: NO_ACTIONS, moveX: 0, people: 1, ideals }, t);
}

/** Ação oferecida: o verbo e se é preciso segurar. */
export interface Offer {
  readonly label: string;
  readonly hold: boolean;
}

/** Aviso do que está na mira. */
export interface Prompt {
  readonly title: string;
  readonly interact?: Offer;
  readonly interactAlt?: Offer;
}

const percent = (value: number): string => `${Math.round(value * 100)}%`;

export function sailLabel(open: number): string {
  if (open < 0.02) return 'recolhida';
  if (open > 0.98) return 'aberta';
  return Math.abs(open - 0.5) < 0.03 ? 'meia vela' : percent(open);
}

/** O que a âncora faz com `depth` metros de água sob o navio. `down`: quanto do cabo já correu, de 0 a 1. */
export function anchorLabel(down: number, grip: AnchorGrip, depth: number): string {
  switch (grip) {
    case 'home':
      return 'recolhida';
    case 'hold':
      return `segurando, ${Math.round(depth)} m`;
    case 'drag':
      return `arrastando, ${Math.round(depth)} m`;
    case 'loose':
      return down === 1 ? 'não achou o fundo' : `${percent(1 - down)} recolhida`;
  }
}

/** Nome das velas do mastro, conforme a ordem dele a partir da proa. */
export function sailName(masts: readonly { readonly s: number }[], index: number): string {
  if (masts.length === 1) return 'Vela';
  const order = masts.filter((m) => m.s > masts[index].s).length;
  return `Velas do ${['traquete', 'mastro grande', 'mastro de mezena'][order]}`;
}

/** O que mostrar para o que está na mira, ou para quem segura o timão; para quem lê o mapa, vale `chartPrompt`. `fullness` diz como o vento enche as velas de cada mastro, e `depth`, os metros de água no lugar do navio; `stranded`, o que o timão mostra com ele encalhado. */
export function promptFor(operator: Operator, target: Hands['target'], controls: ShipControls, masts: readonly { readonly s: number }[], fullness: readonly string[], t: number, depth = 0, stranded: string | null = null): Prompt | null {
  const helm = stranded ?? 'Timão';
  if (operator.steering) return { title: helm, interact: { label: 'Largar', hold: false } };
  if (!target || operator.reading) return null;
  switch (target.kind) {
    case 'helm':
      return { title: helm, interact: { label: 'Assumir', hold: false } };
    case 'mapTable':
      return { title: 'Mesa de navegação', interact: { label: 'Ver o mapa', hold: false } };
    case 'lamp': {
      const lit = controls.lamps[target.index];
      return { title: `Luminária · ${lit ? 'acesa' : 'apagada'}`, interact: { label: lit ? 'Apagar' : 'Acender', hold: false } };
    }
    case 'sail': {
      const open = sailAt(controls, target.index, t);
      return {
        title: `${sailName(masts, target.index)} · ${sailLabel(open)}`,
        ...(open < 1 ? { interact: { label: 'Abrir', hold: true } } : {}),
        ...(open > 0 ? { interactAlt: { label: 'Recolher', hold: true } } : {}),
      };
    }
    case 'brace': {
      const { mast, side } = braceOf(target.index);
      const furled = sailAt(controls, mast, t) < 0.02;
      const label = `Girar para ${side > 0 ? 'estibordo' : 'bombordo'}`;
      return {
        title: `${sailName(masts, mast)} · ${furled ? 'recolhida' : fullness[mast]}`,
        ...(yardAt(controls, mast, t) * side < 1 ? { interact: { label, hold: true } } : {}),
      };
    }
    case 'capstan': {
      const down = anchorAt(controls, t);
      return {
        title: `Âncora · ${anchorLabel(down, anchorGrip(controls, depth, t), depth)}`,
        ...(down > 0 ? { interact: { label: 'Subir', hold: true } } : {}),
        ...(down < 1 ? { interactAlt: { label: 'Soltar', hold: false } } : {}),
      };
    }
    default:
      return null;
  }
}
