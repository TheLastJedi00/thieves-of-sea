/**
 * Ações comuns a todos os dispositivos e a matemática que as produz. Puro: o DOM fica nas
 * fontes (`KeyboardMouse`, `TouchControls`), e o jogador só conhece `InputActions`.
 */

export interface Move {
  /** Para a direita, de -1 a 1. */
  readonly x: number;
  /** Para a frente, de -1 a 1. */
  readonly y: number;
}

/** Giro do olhar em radianos, na convenção do Three.js: yaw positivo à esquerda, pitch para cima. */
export interface Look {
  readonly yaw: number;
  readonly pitch: number;
}

/** A ação principal e a secundária do que está na mira. */
export type HandAction = 'interact' | 'interactAlt';
/** O que as mãos fazem: o que está na mira e o que é das armas (atacar, mirar pela luneta e recarregar). */
export type Action = HandAction | 'attack' | 'aim' | 'reload';
export const ACTIONS: readonly Action[] = ['interact', 'interactAlt', 'attack', 'aim', 'reload'];

export interface ActionState {
  /** Apertada agora. */
  readonly held: boolean;
  /** Apertada desde a última leitura, mesmo que já solta. */
  readonly pressed: boolean;
}
export type ActionStates = Readonly<Record<Action, ActionState>>;

const IDLE: ActionState = { held: false, pressed: false };
const eachAction = (stateOf: (action: Action) => ActionState): ActionStates => Object.fromEntries(ACTIONS.map((action) => [action, stateOf(action)])) as Record<Action, ActionState>;
export const NO_ACTIONS: ActionStates = eachAction(() => IDLE);

/** O que o corpo faz além de andar: saltar (na água, subir), mergulhar e correr. */
export type MotionKey = 'jump' | 'dive' | 'run';
/** Seguradas agora ou tocadas desde a última leitura: um toque mais curto que o quadro ainda conta. */
export type Motion = Readonly<Record<MotionKey, boolean>>;
export const NO_MOTION: Motion = { jump: false, dive: false, run: false };
export const combineMotions = (list: readonly Motion[]): Motion => ({ jump: list.some(({ jump }) => jump), dive: list.some(({ dive }) => dive), run: list.some(({ run }) => run) });

/** Escolha numa lista aberta: a linha pedida, a partir de 0, e os passos da roda do mouse. */
export interface Choice {
  readonly pick: number | null;
  readonly scroll: number;
}
export const NO_CHOICE: Choice = { pick: null, scroll: 0 };

export interface InputActions {
  /** Direção atual, com comprimento de no máximo 1. */
  readonly move: Move;
  /** Giro acumulado desde a última leitura. */
  readonly look: Look;
  readonly actions: ActionStates;
  readonly motion: Motion;
  readonly choice: Choice;
}

/** Um dispositivo. Gamepad e outros entram implementando esta interface. */
export interface InputSource {
  /** Desligada, a fonte ignora os eventos novos. */
  enabled: boolean;
  readonly move: Move;
  /** Devolve o giro acumulado e o zera. */
  takeLook(): Look;
  /** Ações apertadas desde a última leitura. */
  takeActions(): ActionStates;
  /** Saltar, mergulhar e correr, nos dispositivos que têm como pedi-los. */
  takeMotion?(): Motion;
  /** Escolha feita desde a última leitura, nos dispositivos que têm como fazê-la. */
  takeChoice?(): Choice;
  /** Solta teclas, botões e dedos, e descarta o giro acumulado. */
  release(): void;
  dispose(): void;
}

/** Radianos por pixel no arrasto (mouse ou dedo) e com o mouse capturado (pointer lock). */
export const DRAG_LOOK_SPEED = 0.0045;
export const LOCKED_LOOK_SPEED = 0.0022;

export const NO_MOVE: Move = { x: 0, y: 0 };
export const NO_LOOK: Look = { yaw: 0, pitch: 0 };
export const NO_INPUT: InputActions = { move: NO_MOVE, look: NO_LOOK, actions: NO_ACTIONS, motion: NO_MOTION, choice: NO_CHOICE };

/** Posição física da tecla (`event.code`) → direção. */
const KEYS: Readonly<Record<string, Move>> = {
  KeyW: { x: 0, y: 1 },
  ArrowUp: { x: 0, y: 1 },
  KeyS: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: -1 },
  KeyA: { x: -1, y: 0 },
  ArrowLeft: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

/** Tecla → ação. */
export const ACTION_KEYS: Readonly<Record<string, Action>> = { KeyE: 'interact', KeyQ: 'interactAlt', KeyR: 'reload' };
/** Botão do mouse preso → ação. */
export const MOUSE_ACTIONS: Readonly<Record<number, Action>> = { 0: 'attack', 2: 'aim' };

/** `Ctrl` fica de fora: com `W`, fecharia a aba. */
export const MOTION_KEYS: Readonly<Record<string, MotionKey>> = { Space: 'jump', KeyC: 'dive', ShiftLeft: 'run', ShiftRight: 'run' };

/** Intervalo entre dois toques para a frente que fazem correr, em milissegundos. */
export const DOUBLE_TAP = 300;

/** Dois toques seguidos na mesma tecla de ir para a frente correm até ela ser solta. */
export class DoubleTap {
  private last = { code: '', at: -Infinity };
  private running: string | null = null;

  /** `at` em milissegundos. */
  press(code: string, at: number): void {
    if (KEYS[code]?.y !== 1) return;
    if (this.last.code === code && at - this.last.at <= DOUBLE_TAP) this.running = code;
    this.last = { code, at };
  }

  lift(code: string): void {
    if (this.running === code) this.running = null;
  }

  get active(): boolean {
    return this.running !== null;
  }

  release(): void {
    this.running = null;
    this.last = { code: '', at: -Infinity };
  }
}

/** Tecla de número, da fileira ou do teclado numérico → linha da lista. */
export function keyToPick(code: string): number | null {
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  return digit && Number(digit[1]) - 1;
}

export const isMoveKey = (code: string): boolean => Object.hasOwn(KEYS, code);

/** Encurta para comprimento 1 o que passar disso. */
function limit(x: number, y: number): Move {
  const scale = 1 / Math.max(1, Math.hypot(x, y));
  return { x: x * scale, y: y * scale };
}

/** Direção das teclas apertadas. Opostas se anulam, e a diagonal não passa de 1. */
export function keysToMove(pressed: ReadonlySet<string>): Move {
  let x = 0;
  let y = 0;
  for (const code of pressed) {
    x += KEYS[code]?.x ?? 0;
    y += KEYS[code]?.y ?? 0;
  }
  // W e seta para cima juntas valem uma só.
  return limit(Math.sign(x), Math.sign(y));
}

/**
 * Direção do joystick arrastado `dx`, `dy` pixels (Y da tela, para baixo) do centro. Dentro de
 * `deadZone` (fração do raio) é zero; dali até `radius`, cresce de 0 a 1.
 */
export function stickToMove(dx: number, dy: number, radius: number, deadZone: number): Move {
  const distance = Math.hypot(dx, dy);
  const amount = Math.min(1, (distance / radius - deadZone) / (1 - deadZone));
  if (amount <= 0) return NO_MOVE;
  return { x: (dx / distance) * amount, y: (-dy / distance) * amount };
}

export const combineMoves = (moves: readonly Move[]): Move =>
  limit(
    moves.reduce((sum, m) => sum + m.x, 0),
    moves.reduce((sum, m) => sum + m.y, 0),
  );

/** Giro de um arrasto de `dx`, `dy` pixels. */
export const lookFromDrag = (dx: number, dy: number, speed: number): Look => ({ yaw: -dx * speed, pitch: -dy * speed });

/** O que teclas ou dedos apertam, cada um com um identificador. */
class Holders<K extends string> {
  protected readonly holders = new Map<string | number, K>();
  protected readonly pressed = new Set<K>();

  /** A repetição automática da tecla não conta como novo toque. */
  press(holder: string | number, action: K): void {
    if (this.holders.has(holder)) return;
    this.holders.set(holder, action);
    this.pressed.add(action);
  }

  lift(holder: string | number): void {
    this.holders.delete(holder);
  }

  has(holder: string | number): boolean {
    return this.holders.has(holder);
  }

  release(): void {
    this.holders.clear();
    this.pressed.clear();
  }
}

/** Saltar, mergulhar e correr por teclas ou dedos. */
export class MotionTracker extends Holders<MotionKey> {
  take(): Motion {
    const on = new Set([...this.holders.values(), ...this.pressed]);
    this.pressed.clear();
    return { jump: on.has('jump'), dive: on.has('dive'), run: on.has('run') };
  }
}

/** Ações das mãos por teclas ou dedos. */
export class ActionTracker extends Holders<Action> {
  take(): ActionStates {
    const held = new Set(this.holders.values());
    const states = eachAction((action) => ({ held: held.has(action), pressed: this.pressed.has(action) }));
    this.pressed.clear();
    return states;
  }
}

/** Junta as ações de várias fontes. */
export const combineActions = (list: readonly ActionStates[]): ActionStates => eachAction((action) => ({ held: list.some((a) => a[action].held), pressed: list.some((a) => a[action].pressed) }));

/** Soma giros até serem lidos. */
export class LookAccumulator {
  private yaw = 0;
  private pitch = 0;

  add({ yaw, pitch }: Look): void {
    this.yaw += yaw;
    this.pitch += pitch;
  }

  take(): Look {
    const look = { yaw: this.yaw, pitch: this.pitch };
    this.yaw = 0;
    this.pitch = 0;
    return look;
  }
}

/** Guarda a escolha até ser lida. */
export class ChoiceTracker {
  private choice: Choice = NO_CHOICE;

  pick(row: number): void {
    this.choice = { ...this.choice, pick: row };
  }

  scroll(steps: number): void {
    this.choice = { ...this.choice, scroll: this.choice.scroll + steps };
  }

  take(): Choice {
    const { choice } = this;
    this.choice = NO_CHOICE;
    return choice;
  }
}
