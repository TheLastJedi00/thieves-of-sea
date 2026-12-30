import { clamp, lerp } from '../core/math';
import { MAX_MOVE, PLAYER_HEIGHT, STEP_HEIGHT, fall, isFooting, move, overlaps, rise, spaceOf, type Moved, type NavSpace, type Place, type Vec3 } from './nav';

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
  const crossing = under !== null && !isFooting(under) && footingAhead(space, state, input);
  if (under && !isFooting(under) && !crossing) {
    const lower = slideDown(space, { x: state.x, y: under.y, z: state.z, ground: under });
    if (lower) {
      const rest = { vx: (lower.x - state.x) / STEP_TIME, vz: (lower.z - state.z) / STEP_TIME, running: false, grace: 0, asked: 0, jumpHeld };
      return { ...state, x: lower.x, y: lower.y, z: lower.z, ...rest, vy: 0, grounded: lower.ground !== null };
    }
  }
  const asked = !jump ? 0 : jumpHeld && !state.jumpHeld ? PATIENCE : Math.max(0, state.asked - 1);
  const jumps = asked > 0 && !crossing && (state.grounded || state.grace > 0);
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

  if (at.ground) return land(at, isFooting(at.ground) ? { x: at.x, y: at.y, z: at.z } : state.firm);
  if (climb > 0) return fly(at);
  const next = fall(space, at, -climb);
  const pushed = next ? Math.hypot(next.x - at.x, next.z - at.z) : 0;
  if (next && pushed <= MAX_MOVE && (!next.ground || fits(space, next))) return next.ground ? land(next, isFooting(next.ground) ? { x: next.x, y: next.y, z: next.z } : state.firm) : fly(next);
  // Em cima do que não serve de apoio, numa quina ou num vão mais baixo que o corpo: ele escorrega para o lado livre.
  vy = 0;
  const way = next && pushed > MAX_MOVE ? next : wayOut(space, at);
  const slid = way && slideTo(space, at, way);
  if (slid?.ground) return land(slid, { x: slid.x, y: slid.y, z: slid.z });
  // Vai com a velocidade do escorregão: a direção pedida não o segura ali em cima.
  if (slid) return { ...fly(slid), vx: (slid.x - at.x) / STEP_TIME, vz: (slid.z - at.z) / STEP_TIME };
  // Sem lado livre, volta ao último lugar em que esteve de pé.
  return { ...land(state.firm, state.firm), vx: 0, vz: 0 };
}

/** Até onde e quanto acima se procura chão para atravessar andando uma quina íngreme do terreno, em metros. */
const CROSSING = 0.4;
const CROSSING_RISE = 0.15;

/** Se, a um passo largo na direção pedida, há chão: uma quina estreita não derruba quem passa por ela. */
function footingAhead(space: NavSpace, { x, y, z, yaw }: PlayerState, { moveX, moveY }: PlayerInput): boolean {
  const length = Math.hypot(moveX, moveY);
  if (length === 0) return false;
  const [dx, dz] = [(moveX * Math.cos(yaw) - moveY * Math.sin(yaw)) / length, (-moveX * Math.sin(yaw) - moveY * Math.cos(yaw)) / length];
  for (let away = 0.1; away <= CROSSING + 1e-6; away += 0.1) {
    const ahead = space.supportAt(x + dx * away, z + dz * away, y, CROSSING_RISE);
    if (ahead && isFooting(ahead) && ahead.y >= y - 2 * STEP_HEIGHT) return true;
  }
  return false;
}

/** Velocidade com que se escorrega por uma encosta íngreme demais, no plano, em m/s. */
const SLIDE_SPEED = 3;

/** Um passo encosta abaixo, pelo lado que mais desce, ou `null` se não há por onde: ali se fica em pé. */
function slideDown(space: NavSpace, at: Moved): Moved | null {
  let lowest = at;
  let edge: Moved | null = null;
  for (let k = 0; k < 8; k++) {
    const next = move(space, at, at.x + Math.sin((k * Math.PI) / 4) * SLIDE_SPEED * STEP_TIME, at.z - Math.cos((k * Math.PI) / 4) * SLIDE_SPEED * STEP_TIME, true);
    if (next && !next.ground) edge ??= next;
    else if (next && next.y < lowest.y - 1e-4) lowest = next;
  }
  return lowest === at ? edge : lowest;
}

/** Se o corpo cabe em pé ali. */
const fits = (space: NavSpace, { x, y, z }: Vec3): boolean => !overlaps(space, x, z, y) && space.ceilingAt(x, z, y, STEP_HEIGHT) >= y + PLAYER_HEIGHT - 1e-4;

/** Um trecho curto rumo a (x, z), sem descer. */
function slideTo(space: NavSpace, at: Vec3, { x, z }: { x: number; z: number }): Moved | null {
  const away = Math.hypot(x - at.x, z - at.z);
  const share = Math.min(1, MAX_MOVE / (away || 1));
  const next = move(space, at, at.x + (x - at.x) * share, at.z + (z - at.z) * share, false);
  return next && Math.hypot(next.x - at.x, next.z - at.z) > 1e-3 ? next : null;
}

/** Até onde se procura, em metros, um lado livre para quem ficou apoiado numa quina. */
const WAY_REACH = 1.2;
const WAY_STEP = 0.1;

/** O lugar mais próximo, em linha reta, em que o corpo fica em pé ou volta a cair. */
function wayOut(space: NavSpace, at: Vec3): Vec3 | null {
  const blocked = new Set<number>();
  for (let away = WAY_STEP; away <= WAY_REACH; away += WAY_STEP) {
    for (let k = 0; k < 16; k++) {
      if (blocked.has(k)) continue;
      const [x, z] = [at.x + Math.sin((k * Math.PI) / 8) * away, at.z - Math.cos((k * Math.PI) / 8) * away];
      const there = { x, y: at.y, z };
      if (!fits(space, there) || space.crosses(at, there)) {
        blocked.add(k);
        continue;
      }
      const next = fall(space, there, WAY_STEP);
      if (next && Math.hypot(next.x - x, next.z - z) <= MAX_MOVE && (!next.ground || fits(space, next))) return there;
    }
  }
  return null;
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
