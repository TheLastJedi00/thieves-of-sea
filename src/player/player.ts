import { clamp, lerp } from '../core/math';
import { MAX_MOVE, STEP_HEIGHT, fall, isFooting, move, rise, spaceOf, type Moved, type Place, type Vec3 } from './nav';

/**
 * Movimento do jogador: estado + entrada → novo estado, em passos fixos. Puro e no espaço do
 * lugar: o navio leva o jogador consigo. A mesma sequência de entradas dá sempre a mesma trajetória.
 */

/** Olhos acima dos pés, em metros. */
export const EYE_HEIGHT = 1.7;
/** Velocidade no plano, em m/s, e a fração dela nas escadas. */
export const MOVE_SPEED = 3;
export const RAMP_SPEED = 0.6;
/** Correndo, só para a frente. */
export const RUN_SPEED = 5;
/** Para cima, no salto, em m/s: 0,90 m de altura. */
export const JUMP_SPEED = 4.2;
/** Folga do salto, em segundos: depois de perder o chão, e da tecla apertada antes de pousar. */
export const JUMP_PATIENCE = 0.1;
/** Segundos até a velocidade máxima e até parar. */
export const ACCELERATION_TIME = 0.15;
export const STOP_TIME = 0.1;
/** Fração da aceleração que resta no ar. */
export const AIR_CONTROL = 0.3;
export const GRAVITY = 9.81;
/** Limite do olhar para cima e para baixo (80°). */
export const MAX_PITCH = (80 * Math.PI) / 180;
/** Passo fixo da simulação, em segundos. */
export const STEP_TIME = 1 / 60;
/** Tempo máximo simulado por quadro; o resto de um quadro longo se perde. */
export const MAX_FRAME = 0.25;

const PATIENCE = Math.round(JUMP_PATIENCE / STEP_TIME);

/** Velocidade do que levava o corpo quando ele perdeu o chão, no plano. */
type Drift = Readonly<{ x: number; z: number }>;
const AT_REST: Drift = { x: 0, z: 0 };

/** Estado serializável em JSON, no espaço do lugar. */
export interface PlayerState {
  /** Pés do jogador. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  /** Convenção do Three.js: 0 olha para -Z (proa), positivo gira para a esquerda. */
  readonly yaw: number;
  readonly pitch: number;
  readonly grounded: boolean;
  /** Se corria ao perder o chão: no ar não se começa a correr. */
  readonly running: boolean;
  /** Passos em que ainda se pode saltar depois de perder o chão, e em que a tecla já apertada espera por ele. */
  readonly grace: number;
  readonly asked: number;
  /** Se a tecla de saltar estava apertada no passo anterior. */
  readonly jumpHeld: boolean;
  /** Último piso firme. */
  readonly firm: Readonly<Vec3>;
}

export interface PlayerInput {
  /** Para a direita, de -1 a 1. */
  readonly moveX: number;
  /** Para a frente, de -1 a 1. */
  readonly moveY: number;
  readonly run?: boolean;
  /** Tecla de saltar, segurada; na água, é subir. */
  readonly jump?: boolean;
}

/** O que o lugar muda no andar. */
export interface Going {
  /** Fração da velocidade: o vau e o que se carrega. */
  readonly speed?: number;
  /** Se dá para correr e para saltar. */
  readonly run?: boolean;
  readonly jump?: boolean;
  /** No ar, a velocidade que o corpo trouxe do navio: o controle no ar se soma a ela, em vez de freá-la. */
  readonly drift?: Drift;
}

/** Jogador parado, com os pés em (x, y, z). */
export const createPlayer = (x: number, y: number, z: number, yaw = 0): PlayerState => ({
  x,
  y,
  z,
  vx: 0,
  vy: 0,
  vz: 0,
  yaw,
  pitch: 0,
  grounded: true,
  running: false,
  grace: PATIENCE,
  asked: 0,
  jumpHeld: false,
  firm: { x, y, z },
});

/** Gira o olhar. O yaw fica em (-π, π]. */
export function turn<S extends PlayerState>(state: S, yaw: number, pitch: number): S {
  const turned = state.yaw + yaw;
  // Sair de um navio inclinado pode deixar o olhar além do limite: ele volta sem salto.
  const limit = Math.max(MAX_PITCH, Math.abs(state.pitch));
  return {
    ...state,
    yaw: turned - 2 * Math.PI * Math.ceil((turned - Math.PI) / (2 * Math.PI)),
    pitch: clamp(state.pitch + pitch, -limit, limit),
  };
}

/** Avança `STEP_TIME` segundos. */
export function stepPlayer(state: PlayerState, input: PlayerInput, place: Place, { speed = 1, run = true, jump = true, drift = AT_REST }: Going = {}): PlayerState {
  const space = spaceOf(place);
  const under = state.grounded ? space.supportAt(state.x, state.z, state.y, STEP_HEIGHT) : null;
  const jumpHeld = input.jump === true;
  const asked = !jump ? 0 : jumpHeld && !state.jumpHeld ? PATIENCE : Math.max(0, state.asked - 1);
  const jumps = asked > 0 && (state.grounded ? !under || isFooting(under) : state.grace > 0);
  const ahead = input.run === true && run && input.moveY > 0 && Math.abs(input.moveX) <= input.moveY + 1e-6;
  const running = ahead && (state.grounded || state.running);
  const { vx, vz } = accelerate(state, input, (running ? RUN_SPEED : MOVE_SPEED) * (under?.kind === 'ramp' ? RAMP_SPEED : 1) * speed, state.grounded ? AT_REST : drift);

  let at: Moved = { x: state.x, y: state.y, z: state.z, ground: jumps ? null : under };
  let grounded = state.grounded && !jumps;
  let vy = jumps ? JUMP_SPEED : grounded ? 0 : state.vy;
  // Quanto o corpo sobe neste passo, pela parábola exata: a altura do salto não depende do tamanho do passo.
  const climb = vy * STEP_TIME - (GRAVITY * STEP_TIME * STEP_TIME) / 2;
  if (climb > 0) {
    const higher = rise(space, at, climb);
    // A cabeça tocou o teto: começa a cair.
    if (!higher || higher.y < at.y + climb - 1e-6) vy = 0;
    at = higher ?? at;
  }

  // No plano, em trechos curtos, para não pular paredes sem espessura.
  const parts = Math.max(1, Math.ceil((Math.hypot(vx, vz) * STEP_TIME) / MAX_MOVE - 1e-9));
  for (let i = 0; i < parts; i++) {
    const dt = STEP_TIME / parts;
    const next = move(space, at, at.x + vx * dt, at.z + vz * dt, grounded);
    if (!next) {
      // Sem saída neste trecho: fica onde está, no chão em que já estava.
      at = { ...at, ground: grounded ? space.supportAt(at.x, at.z, at.y, 0) : null };
      break;
    }
    at = next;
    grounded = next.ground !== null;
  }

  // Parede e canto tiram a parte da velocidade que não virou movimento; o empurrão não a aumenta.
  const moved = { x: (at.x - state.x) / STEP_TIME, z: (at.z - state.z) / STEP_TIME };
  const limit = Math.min(1, Math.hypot(vx, vz) / (Math.hypot(moved.x, moved.z) || 1));
  const rest = { vx: moved.x * limit, vz: moved.z * limit, yaw: state.yaw, pitch: state.pitch, running, jumpHeld };
  const land = (p: Vec3, firm: Readonly<Vec3>): PlayerState => ({ x: p.x, y: p.y, z: p.z, ...rest, vy: 0, grounded: true, grace: PATIENCE, asked: jumps ? 0 : asked, firm });
  const fly = (p: Vec3): PlayerState => ({ x: p.x, y: p.y, z: p.z, ...rest, vy: vy - GRAVITY * STEP_TIME, grounded: false, grace: jumps ? 0 : Math.max(0, state.grace - 1), asked: jumps ? 0 : asked, firm: state.firm });

  if (at.ground) return land(at, { x: at.x, y: at.y, z: at.z });
  if (climb > 0) return fly(at);
  const next = fall(space, at, -climb);
  // Apoiado em quinas: parado, mas livre para andar.
  if (!next) return land(at, state.firm);
  return next.ground ? land(next, { x: next.x, y: next.y, z: next.z }) : fly(next);
}

/** Aproxima a velocidade no plano da que a entrada pede, somada à de `drift`. */
function accelerate(state: PlayerState, { moveX, moveY }: PlayerInput, maxSpeed: number, drift: Drift): { vx: number; vz: number } {
  const scale = maxSpeed / Math.max(1, Math.hypot(moveX, moveY));
  const sin = Math.sin(state.yaw);
  const cos = Math.cos(state.yaw);
  const dx = (moveX * cos - moveY * sin) * scale + drift.x - state.vx;
  const dz = (-moveX * sin - moveY * cos) * scale + drift.z - state.vz;
  const change = Math.hypot(dx, dz);
  const rate = MOVE_SPEED / (moveX === 0 && moveY === 0 ? STOP_TIME : ACCELERATION_TIME);
  const step = rate * STEP_TIME * (state.grounded ? 1 : AIR_CONTROL);
  const t = change <= step ? 1 : step / change;
  return { vx: state.vx + dx * t, vz: state.vz + dz * t };
}

/** Simulação do jogador no ritmo dos quadros: passos fixos por dentro, posição interpolada por fora. */
export class PlayerSim {
  private previous: PlayerState;
  private pending = 0;

  constructor(
    public nav: Place,
    private current: PlayerState,
  ) {
    this.previous = current;
  }

  get state(): PlayerState {
    return this.current;
  }

  /** Põe o jogador em outro lugar (e, se dado, em outro navio), sem interpolar o salto. */
  teleport(state: PlayerState, nav = this.nav): void {
    this.nav = nav;
    this.current = state;
    this.previous = state;
    this.pending = 0;
  }

  /** O olhar muda na hora, sem esperar o próximo passo. */
  look(yaw: number, pitch: number): void {
    this.current = turn(this.current, yaw, pitch);
  }

  update(dt: number, input: PlayerInput): void {
    this.pending += clamp(dt, 0, MAX_FRAME);
    // A folga evita perder um passo pela soma de frações de segundo.
    while (this.pending >= STEP_TIME - 1e-9) {
      this.pending = Math.max(0, this.pending - STEP_TIME);
      this.previous = this.current;
      this.current = stepPlayer(this.current, input, this.nav);
    }
  }

  /** Pés do jogador, interpolados entre os dois últimos passos. */
  position(): Vec3 {
    const t = this.pending / STEP_TIME;
    return {
      x: lerp(this.previous.x, this.current.x, t),
      y: lerp(this.previous.y, this.current.y, t),
      z: lerp(this.previous.z, this.current.z, t),
    };
  }

  /** Olhos do jogador, interpolados. */
  eye(): Vec3 {
    const p = this.position();
    return { ...p, y: p.y + EYE_HEIGHT };
  }
}
