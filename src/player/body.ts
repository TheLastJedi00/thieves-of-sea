import { settleTilt, type Body } from './frames';
import { STEP_HEIGHT, type NavSpace, type Vec3 } from './nav';
import { EYE_HEIGHT, MAX_FRAME, STEP_TIME, stepPlayer, turn } from './player';
import { EYE_AFLOAT, ledgeAhead, stepSwim, SWIM_FROM, wadeSpeed, type WaterAt, type WaterInput } from './water';

/**
 * O corpo do jogador em qualquer lugar: no navio, em terra, na água. Puro, em passos fixos contados do relógio do
 * mar, porque a altura da água depende do instante. A mesma sequência de entradas dá sempre o mesmo corpo.
 */

/** Teclas seguradas agora. Os toques saem delas: o corpo guarda o que estava apertado no passo anterior. */
export type BodyInput = WaterInput;

/** O que há em volta do corpo, no mundo. */
export interface Surroundings {
  readonly land: NavSpace;
  readonly waterAt: WaterAt;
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
  const jumped = input.jump === true && !body.jumpHeld;
  const { body: moved, contact } = body.vault ? only(stepVault(body)) : inWorld(body, input, jumped, around, t);
  return { body: { ...settleTilt(moved), jumpHeld: input.jump === true }, contact };
}

function inWorld(body: Body, input: BodyInput, jumped: boolean, { land, waterAt }: Surroundings, t: number): Step {
  if (body.mode === 'swim' || body.mode === 'dive') {
    if (jumped && body.mode === 'swim' && input.burden !== 'cargo') {
      const to = ledgeAhead(body, land, waterAt(body.x, body.z, t));
      if (to) return only(stepVault(vaultTo(body, to)));
    }
    return only(stepSwim(body, input, land, waterAt, t));
  }
  const before = body.y > HIGHEST_WATER ? null : waterAt(body.x, body.z, t);
  const wading = before === null ? 0 : before - body.y;
  if (body.grounded && wading > SWIM_FROM) return only(stepSwim({ ...body, mode: 'swim', grounded: false }, input, land, waterAt, t));
  const walked = stepPlayer(body, input, land, { speed: body.grounded ? wadeSpeed(wading) : 1 });
  const next: Body = { ...body, ...walked, mode: walked.grounded ? 'walk' : 'air', surface: before };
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
  return { body: { ...next, mode: speed > PLUNGE_SPEED && input.burden !== 'cargo' ? 'dive' : 'swim' }, contact: splash };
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
  private taps = { jump: false, dive: false };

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

  /** Leva o corpo até o instante `t` e diz o que ele tocou. `input` é o que se segurou desde a chamada anterior. */
  update(t: number, input: BodyInput, around: Surroundings): Contact[] {
    const contacts: Contact[] = [];
    this.taps = { jump: this.taps.jump || input.jump === true, dive: this.taps.dive || input.dive === true };
    const target = tickAt(t) + 1;
    this.tick = Math.max(this.tick, target - MAX_STEPS);
    while (this.tick < target) {
      this.tick++;
      const { body, contact } = stepBody(this.current, { ...input, ...this.taps }, around, this.tick * STEP_TIME);
      this.previous = this.current;
      this.current = body;
      if (contact) contacts.push(contact);
      this.taps = { jump: input.jump === true, dive: input.dive === true };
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
}

const tickAt = (t: number): number => Math.floor(t / STEP_TIME + TICK_SLACK);
