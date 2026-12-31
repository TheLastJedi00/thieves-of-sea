import { toShip, toWorld, turnToShip, turnToWorld } from '../combat/flight';
import type { ShipPose } from '../sea/ship-motion';
import { changeFrame, pointVelocity, settleTilt, WORLD, type Body, type Frame } from './frames';
import { pushOut, type HullSolid } from './hull-body';
import { climb, grab, ladderInReach, letGoLadder, type Ladder } from './ladder';
import { LAVA_SPEED, onLava } from './lava';
import { overlaps, PLAYER_RADIUS, STEP_HEIGHT, type NavSpace, type Place, type Vec3 } from './nav';
import { EYE_HEIGHT, MAX_FRAME, STEP_TIME, stepPlayer, turn } from './player';
import { lookDirection } from './targeting';
import { CARGO_WALK, DIVE_KEEL, EYE_AFLOAT, EYE_DIPPED, ledgeAhead, stepSwim, SWIM_FROM, WADE_FROM, wadeSpeed, type WaterAt, type WaterInput } from './water';

/**
 * O corpo do jogador em qualquer lugar: no navio, em terra, na água. Puro, em passos fixos contados do relógio do
 * mar, porque a altura da água depende do instante. A mesma sequência de entradas dá sempre o mesmo corpo.
 */

/** Teclas seguradas agora. Os toques saem delas: o corpo guarda o que estava apertado no passo anterior. */
export interface BodyInput extends WaterInput {
  /** Agarrar ou soltar uma escada. Quem chama só a passa quando não há outro alvo na mira. */
  readonly use?: boolean;
}

/** O que há em volta do corpo, no mundo. */
export interface Surroundings {
  readonly land: NavSpace;
  readonly waterAt: WaterAt;
  /** Navios e lugares fixos por perto. */
  readonly hosts?: readonly Host[];
  /** Escadas do mundo. */
  readonly ladders?: readonly Ladder[];
}

/** Um lugar com espaço próprio: navio ou lugar fixo. */
export interface Host {
  readonly frame: Frame;
  /** Casco, contra quem está do lado de fora. */
  readonly solid: HullSolid | null;
  /** Piso, paredes e teto, no espaço dele. */
  readonly space: Place;
  /** Se quem está ali está dentro da borda. */
  holds(x: number, y: number, z: number): boolean;
  /** Altura da borda no ponto: é por cima dela que se entra. */
  brim(x: number, z: number): number;
  readonly ladders?: readonly Ladder[];
  /** Altura da água lá dentro, no espaço dele, ou `-Infinity` se está seco. A bordo não se nada: só se vadeia. */
  bilgeAt?(t: number): number;
}

/** O que o corpo tocou num passo. Daqui saem o dano, os sons e os respingos. */
export interface Contact {
  /** `land`: pé no chão ou no convés. `splash`: pé na água. */
  readonly kind: 'land' | 'splash';
  readonly t: number;
  /** Descida, em m/s, em relação ao que se tocou. */
  readonly speed: number;
  /** Água até o fundo, em metros, só em `splash`. */
  readonly depth: number;
}

export interface Step {
  readonly body: Body;
  readonly contact: Contact | null;
}

const only = (body: Body): Step => ({ body, contact: null });

/** Acima disto, em metros, nenhuma onda chega ao pé. */
const HIGHEST_WATER = 8;
/** Descida a partir da qual se afunda ao cair na água, em m/s. */
const PLUNGE_SPEED = 2;
/** Tempo para passar uma borda, em segundos: a primeira metade sobe, e a outra avança. */
export const VAULT_TIME = 0.4;
const VAULT_STEPS = Math.round(VAULT_TIME / STEP_TIME);

/** Avança `STEP_TIME` segundos, até o instante `t`. */
export function stepBody(body: Body, input: BodyInput, around: Surroundings, t: number): Step {
  const { body: moved, contact } = act(body, input, around, t);
  const grip = !input.use ? 'up' : moved.grip === 'up' ? 'down' : moved.grip;
  return { body: { ...settleTilt(moved), jumpHeld: input.jump === true, grip }, contact };
}

function act(body: Body, input: BodyInput, around: Surroundings, t: number): Step {
  if (body.vault) return only(stepVault(body));
  const jumped = input.jump === true && !body.jumpHeld;
  const host = hostOf(body, around);
  const frame = host?.frame ?? WORLD;
  if (body.mode === 'ladder') return only(leaveHost(onLadder(body, input, jumped, ladderOf(body, host, around)), host, t));
  if (input.use && body.grip !== 'spent') {
    const reached = ladderInReach(body, frame, around.hosts ?? [], around.ladders ?? [], t);
    if (reached) return only(grab(body, frame, reached, t));
  }
  return host ? aboard(body, input, host, t) : outside(body, input, jumped, around, t);
}

/** O lugar em cujo espaço o corpo está, ou `null` no mundo. */
function hostOf({ frame }: Body, { hosts = [] }: Surroundings): Host | null {
  if (frame === WORLD.id) return null;
  const host = hosts.find((h) => h.frame.id === frame);
  if (!host) throw new Error(`O corpo está em ${frame}, que não está em volta`);
  return host;
}

const ladderOf = ({ ladder }: Body, host: Host | null, { ladders = [] }: Surroundings): Ladder | null => (host ? (host.ladders ?? []) : ladders).find(({ id }) => id === ladder) ?? null;

function onLadder(body: Body, input: BodyInput, jumped: boolean, ladder: Ladder | null): Body {
  if (!ladder) return { ...body, mode: 'air', ladder: null };
  if (jumped || (input.use && body.grip === 'up')) return { ...letGoLadder(body, ladder, jumped), grip: input.use ? 'spent' : 'up' };
  const { body: at, arrived } = climb(body, ladder, input.moveY, input.burden);
  return arrived ? { ...vaultTo(at, ladder.landing), ladder: null } : at;
}

/** Um passo dentro de um navio ou de um lugar fixo. */
function aboard(body: Body, input: BodyInput, host: Host, t: number): Step {
  const cargo = input.burden === 'cargo';
  // Com carga, salta-se só por cima da borda, com ela diante do corpo: o passo para fora sai sozinho.
  const over = cargo && facesOut(body, host);
  const wading = (host.bilgeAt?.(t) ?? -Infinity) - body.y;
  const walked = stepPlayer(body, over && !body.grounded ? { ...input, moveX: 0, moveY: 1 } : input, host.space, {
    speed: (body.grounded ? wadeSpeed(wading) : 1) * (cargo ? CARGO_WALK : 1),
    run: !cargo,
    jump: (!cargo && wading <= WADE_FROM) || over,
  });
  // Quem bate no que não serve de apoio e escorrega dali já levou o tranco.
  const landed = !body.grounded && body.vy < 0 && (walked.grounded || walked.vy > body.vy);
  const contact: Contact | null = landed ? { kind: 'land', t, speed: -body.vy, depth: 0 } : null;
  return { body: leaveHost({ ...body, ...walked, mode: walked.grounded ? 'walk' : 'air', drift: null }, host, t), contact };
}

/** A que distância da borda se passa uma carga por cima dela, em metros. */
const RAIL_REACH = 0.8;

function facesOut({ x, y, z, yaw }: Body, host: Host): boolean {
  const look = lookDirection(yaw, 0);
  return !host.holds(x + look.x * RAIL_REACH, y, z + look.z * RAIL_REACH);
}

/** Passa ao mundo quem está solto do lado de fora da borda, com a velocidade do navio. */
function leaveHost(body: Body, host: Host | null, t: number): Body {
  if (!host || body.mode === 'ladder' || body.vault || host.holds(body.x, body.y, body.z)) return body;
  const out = changeFrame(body, host.frame, WORLD, t);
  const own = turnToWorld(host.frame.poseAt(t), { x: body.vx, y: body.vy, z: body.vz });
  return { ...out, drift: { x: out.vx - own.x, z: out.vz - own.z } };
}

/** Um passo no mundo, sem entrar em casco nenhum. */
function outside(body: Body, input: BodyInput, jumped: boolean, around: Surroundings, t: number): Step {
  const step = inWorld(body, input, jumped, around, t);
  if (step.body.vault) return step;
  const beside = besideHulls(step.body, input.burden === 'cargo', around, t);
  // Cair em cima da borda é bater nela; escorregar pelo costado, não.
  const stopped = beside.vy - step.body.vy;
  const hit = body.mode === 'air' && beside.mode === 'air' && step.body.vy < 0 && stopped > ON_TOP ** 2 * -step.body.vy;
  return { body: enterHost(beside, around, t), contact: step.contact ?? (hit ? { kind: 'land', t, speed: stopped, depth: 0 } : null) };
}

/** Quem chega por cima da borda, caindo ou andando, passa ao espaço do navio ou do lugar fixo. */
function enterHost(body: Body, { hosts = [] }: Surroundings, t: number): Body {
  if (body.mode !== 'walk' && body.mode !== 'air') return body;
  for (const { frame, solid, holds, brim } of hosts) {
    const pose = frame.poseAt(t);
    if (solid && Math.hypot(body.x - pose.x, body.z - pose.z) > solid.reach) continue;
    const { x, y, z } = toShip(pose, { x: body.x, y: body.y + EYE_HEIGHT, z: body.z });
    const feet = y - EYE_HEIGHT;
    if (holds(x, feet, z) && feet >= brim(x, z) - STEP_HEIGHT) return { ...changeFrame(body, WORLD, frame, t), drift: null };
  }
  return body;
}

/** Raio do corpo contra um casco, e alturas dele a partir dos pés: inteiro ou estendido no mergulho. */
const HULL_RADIUS = PLAYER_RADIUS;
const UPRIGHT = [0.25, 0.6, 0.95, 1.3, EYE_HEIGHT];
/** Parte do empurrão, para cima, a partir da qual o corpo está em cima da borda, e quanto ele escorrega dali por passo. */
const ON_TOP = 0.7;
const RAIL_SLIDE = 0.06;
const PRONE = [EYE_HEIGHT - 0.35, EYE_HEIGHT];
/** Vezes em que casco e pedra podem empurrar o corpo um contra o outro. */
const SQUEEZES = 4;

function besideHulls(body: Body, cargo: boolean, around: Surroundings, t: number): Body {
  for (const host of around.hosts ?? []) body = besideHull(body, host, cargo, around, t);
  return body;
}

function besideHull(body: Body, { frame, solid }: Host, cargo: boolean, { land, waterAt, hosts }: Surroundings, t: number): Body {
  if (!solid) return body;
  const pose = frame.poseAt(t);
  if (Math.hypot(body.x - pose.x, body.z - pose.z) > solid.reach + 1) return body;
  const flat = body.mode === 'walk' || (cargo && body.mode === 'swim');
  const start = body;
  for (let i = 0; i < SQUEEZES; i++) {
    const push = pushOut(solid, spheresOf(body, pose), HULL_RADIUS, flat);
    if (!push) return i === 0 ? body : slowed(start, body, frame, t);
    // A borda não é lugar de ficar em pé: o corpo escorrega dela para fora ou, se vinha de fora, para dentro.
    if (push.y > ON_TOP * Math.hypot(push.x, push.y, push.z)) slideOffRail(push, body, frame, t);
    const d = turnToWorld(pose, push);
    body = { ...body, x: body.x + d.x, y: body.y + (flat ? 0 : d.y), z: body.z + d.z };
    // Casco por cima de quem está na superfície: o corpo afunda debaixo dele.
    if (d.y < -0.01 && body.mode === 'swim') body = { ...body, mode: 'dive' };
    if (body.mode === 'dive') body = { ...body, y: Math.min(body.y, waterAt(body.x, body.z, t) + EYE_DIPPED - EYE_HEIGHT) };
    const keel = body.mode === 'dive' ? EYE_HEIGHT - DIVE_KEEL : 0;
    const ground = land.supportAt(body.x, body.z, body.y + keel, STEP_HEIGHT);
    const feet = Math.max(body.y + keel, ground?.y ?? -Infinity);
    const p = land.resolve(body.x, body.z, feet);
    if (!p.clear) break;
    body = { ...body, x: p.x, z: p.z, y: feet - keel };
    if (p.x === body.x && p.z === body.z && i > 0 && !pushOut(solid, spheresOf(body, pose), HULL_RADIUS, flat)) return slowed(start, body, frame, t);
  }
  return freeWater(body, land, waterAt, hosts ?? [], t) ?? start;
}

function slideOffRail(push: Vec3, body: Body, frame: Frame, t: number): void {
  const pose = frame.poseAt(t);
  const at = toShip(pose, body);
  const hull = pointVelocity(frame, at, t);
  const v = turnToShip(pose, { x: body.vx - hull.x, y: body.vy - hull.y, z: body.vz - hull.z });
  const speed = Math.hypot(v.x, v.z);
  // Parado, vai para o bordo mais perto.
  const [dx, dz] = speed > 0.5 ? [v.x / speed, v.z / speed] : [Math.sign(at.x) || 1, 0];
  push.x += dx * RAIL_SLIDE;
  push.z += dz * RAIL_SLIDE;
}

const spheresOf = (body: Body, pose: ShipPose): Vec3[] => (body.mode === 'dive' ? PRONE : UPRIGHT).map((up) => toShip(pose, { x: body.x, y: body.y + up, z: body.z }));

/** O corpo empurrado de `from` a `to` perde a velocidade que ia contra o casco. */
function slowed(from: Body, to: Body, frame: Frame, t: number): Body {
  const n = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  const length = Math.hypot(n.x, n.y, n.z);
  if (length < 1e-6) return to;
  const hull = pointVelocity(frame, toShip(frame.poseAt(t), to), t);
  const into = ((to.vx - hull.x) * n.x + (to.vy - hull.y) * n.y + (to.vz - hull.z) * n.z) / length;
  if (into >= 0) return to;
  return { ...to, vx: to.vx - (into * n.x) / length, vy: to.vy - (into * n.y) / length, vz: to.vz - (into * n.z) / length };
}

/** Até onde se procura água livre em volta de quem ficou espremido, em metros. */
const FREE_REACH = 30;

/** A água livre mais próxima, longe de pedra e de casco, ou `null`. */
function freeWater(body: Body, land: NavSpace, waterAt: WaterAt, hosts: readonly Host[], t: number): Body | null {
  for (let away = 0.5; away <= FREE_REACH; away += 0.5) {
    for (let k = 0; k < 16; k++) {
      const [x, z] = [body.x + Math.sin((k * Math.PI) / 8) * away, body.z - Math.cos((k * Math.PI) / 8) * away];
      const surface = waterAt(x, z, t);
      const y = surface + EYE_AFLOAT - EYE_HEIGHT;
      const ground = land.supportAt(x, z, surface, 0);
      if ((ground?.y ?? -Infinity) > y || overlaps(land, x, z, y)) continue;
      const free: Body = { ...body, x, y, z, vx: 0, vy: 0, vz: 0, mode: 'swim', grounded: false, surface };
      if (hosts.every(({ solid, frame }) => !solid || !pushOut(solid, spheresOf(free, frame.poseAt(t)), HULL_RADIUS))) return free;
    }
  }
  return null;
}

function inWorld(body: Body, input: BodyInput, jumped: boolean, { land, waterAt }: Surroundings, t: number): Step {
  if (body.mode === 'swim' || body.mode === 'dive') {
    if (jumped && body.mode === 'swim' && input.burden !== 'cargo') {
      const to = ledgeAhead(body, land, waterAt(body.x, body.z, t));
      if (to) return only(stepVault(vaultTo(body, to)));
    }
    return only(stepSwim(body, input, land, waterAt, t));
  }
  const cargo = input.burden === 'cargo';
  const before = body.y > HIGHEST_WATER ? null : waterAt(body.x, body.z, t);
  const wading = before === null ? 0 : before - body.y;
  if (body.grounded && wading > SWIM_FROM) return only(stepSwim({ ...body, mode: 'swim', grounded: false }, input, land, waterAt, t));
  const burning = body.grounded && onLava(body, land);
  const walked = stepPlayer(body, input, land, {
    speed: (body.grounded ? wadeSpeed(wading) : 1) * (cargo ? CARGO_WALK : 1) * (burning ? LAVA_SPEED : 1),
    run: !cargo && !burning,
    jump: !cargo && wading <= WADE_FROM,
    drift: body.drift ?? undefined,
  });
  const next: Body = { ...body, ...walked, mode: walked.grounded ? 'walk' : 'air', drift: walked.grounded ? null : body.drift, surface: before };
  const speed = -body.vy;
  if (body.grounded || before === null) return { body: next, contact: !body.grounded && next.grounded ? { kind: 'land', t, speed, depth: 0 } : null };

  const surface = waterAt(next.x, next.z, t);
  const depth = surface - (land.supportAt(next.x, next.z, next.y, STEP_HEIGHT)?.y ?? -Infinity);
  const contact = (kind: Contact['kind']): Contact => ({ kind, t, speed, depth });
  // O primeiro toque do pé na água vale mais que o do chão, a um passo dali.
  const splash = body.y > (body.surface ?? before) && next.y <= surface ? contact('splash') : null;
  if (next.grounded) return { body: next, contact: splash ?? contact('land') };
  if (depth <= SWIM_FROM || next.y + EYE_HEIGHT > surface + EYE_AFLOAT) return { body: next, contact: splash };
  // Os olhos chegaram à água: quem vem depressa afunda, e os outros já ficam na superfície.
  return { body: { ...next, mode: speed > PLUNGE_SPEED && !cargo ? 'dive' : 'swim' }, contact: splash };
}

/** Começa a passar por cima de uma borda, até ficar em pé em `to`. */
const vaultTo = (body: Body, to: Vec3): Body => ({ ...body, vault: { ...to, steps: VAULT_STEPS }, vx: 0, vy: 0, vz: 0, grounded: false, mode: 'air' });

function stepVault(body: Body): Body {
  const { x, y, z, steps } = body.vault!;
  const rising = steps - VAULT_STEPS / 2;
  if (steps <= 1) return { ...body, x, y, z, vault: null, mode: 'walk', grounded: true, firm: { x, y, z } };
  const vault = { x, y, z, steps: steps - 1 };
  if (rising > 0) return { ...body, y: body.y + (y - body.y) / rising, vault };
  return { ...body, x: body.x + (x - body.x) / steps, z: body.z + (z - body.z) / steps, vault };
}

/** Quantos passos cabem num quadro; o resto de um quadro longo se perde. */
const MAX_STEPS = Math.round(MAX_FRAME / STEP_TIME);
/** Folga da conta do passo: o relógio passa de 30 milhões de segundos. */
const TICK_SLACK = 1e-6;

/**
 * O corpo no ritmo dos quadros. Está sempre um passo adiante do relógio, e mostra-se o lugar dele no instante do
 * quadro: assim, passar do navio ao mundo não move os olhos, mesmo com o navio andando.
 */
export class BodySim {
  private previous: Body;
  private tick: number;
  /** Teclas tocadas desde o último passo, mesmo que já soltas. */
  private taps = { jump: false, dive: false, use: false };

  constructor(
    private current: Body,
    t: number,
  ) {
    this.previous = current;
    this.tick = tickAt(t);
  }

  get body(): Body {
    return this.current;
  }

  /** O olhar muda na hora, sem esperar o próximo passo. */
  look(yaw: number, pitch: number): void {
    this.current = turn(this.current, yaw, pitch);
  }

  /** Põe o corpo em outro lugar, sem mostrar o caminho. */
  teleport(body: Body): void {
    this.previous = this.current = body;
  }

  /**
   * Leva o corpo até o instante `t` e diz o que ele tocou. `input` é o que se segurou desde a chamada anterior, e
   * `each` recebe cada passo dado: é por ele que a vida anda, igual em qualquer taxa de quadros.
   */
  update(t: number, input: BodyInput, around: Surroundings, each?: (step: Step, t: number) => void): Contact[] {
    const contacts: Contact[] = [];
    this.taps = { jump: this.taps.jump || input.jump === true, dive: this.taps.dive || input.dive === true, use: this.taps.use || input.use === true };
    const target = tickAt(t) + 1;
    this.tick = Math.max(this.tick, target - MAX_STEPS);
    while (this.tick < target) {
      this.tick++;
      const step = stepBody(this.current, { ...input, ...this.taps }, around, this.tick * STEP_TIME);
      const { body, contact } = step;
      this.previous = body.frame === this.current.frame ? this.current : changeFrame(this.current, frameOf(this.current, around), frameOf(body, around), (this.tick - 1) * STEP_TIME);
      this.current = body;
      if (contact) contacts.push(contact);
      each?.(step, this.tick * STEP_TIME);
      this.taps = { jump: input.jump === true, dive: input.dive === true, use: input.use === true };
    }
    return contacts;
  }

  /** Pés no instante `t`, no espaço em que o corpo está. */
  feet(t: number): Vec3 {
    const [a, b] = [this.previous, this.current];
    const share = Math.min(1, Math.max(0, t / STEP_TIME - (this.tick - 1)));
    return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, z: a.z + (b.z - a.z) * share };
  }

  eye(t: number): Vec3 {
    const feet = this.feet(t);
    return { ...feet, y: feet.y + EYE_HEIGHT };
  }

  /** Olhos no mundo. */
  eyeInWorld(t: number, around: Surroundings): Vec3 {
    return toWorld(frameOf(this.current, around).poseAt(t), this.eye(t));
  }
}

const frameOf = (body: Body, around: Surroundings): Frame => hostOf(body, around)?.frame ?? WORLD;

const tickAt = (t: number): number => Math.floor(t / STEP_TIME + TICK_SLACK);
