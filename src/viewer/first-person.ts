import { Euler, MathUtils, Quaternion, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import { toWorld } from '../combat/flight';
import type { Look } from '../input/actions';
import { BodySim, type BodyInput, type Contact, type Step, type Surroundings } from '../player/body';
import { WORLD, createBody, type Body, type FrameId } from '../player/frames';
import { STEP_HEIGHT, type Vec3 } from '../player/nav';
import { lookDirection } from '../player/targeting';

/** Campo de visão vertical em primeira pessoa, em graus. */
export const FIRST_PERSON_FOV = 75;

/** Pontos de partida em primeira pessoa: anchor do navio e rótulo do seletor de câmera. */
export const FIRST_PERSON_VIEWS = [
  { id: 'captain', anchor: 'helm', label: 'Capitão' },
  { id: 'cabin', anchor: 'captain_cabin', label: 'Sala do capitão' },
  { id: 'hold', anchor: 'hold', label: 'Porão' },
  { id: 'forecastle', anchor: 'forecastle', label: 'Alojamento' },
  { id: 'upper_cabin', anchor: 'upper_cabin', label: 'Camarote' },
] as const;
export type FirstPersonView = (typeof FIRST_PERSON_VIEWS)[number]['id'];

/** Pontos de partida que o navio tem. */
export const viewsOf = (ship: Object3D): FirstPersonView[] =>
  FIRST_PERSON_VIEWS.filter(({ anchor }) => ship.getObjectByName(anchor)).map(({ id }) => id);

/** Mudança de altura num quadro, em metros, tratada como degrau, e a rapidez com que a câmera a alcança (1/s). */
const STEP_JUMP = 0.1;
const STEP_CATCH_UP = 12;
/** Desvio, em metros, que no ar já é um empurrão do costado, e o maior que se suaviza: além dele, o corpo foi a outro lugar. */
const SHOVE = [0.02, 0.6] as const;

const _pushed = new Vector3();
const _frame = new Quaternion();
const _look = new Quaternion();
const _euler = new Euler(0, 0, 0, 'YXZ');
const FORWARD = new Vector3(0, 0, -1);

/** Lugar do corpo num ponto de partida do navio de espaço `frame`, olhando na direção do anchor ou para a proa. */
export function bodyAt(ship: Object3D, view: FirstPersonView, frame: FrameId): Body {
  const { anchor: name } = FIRST_PERSON_VIEWS.find(({ id }) => id === view)!;
  const anchor = ship.getObjectByName(name);
  if (!anchor) throw new Error(`${ship.name} não tem o ponto de partida ${view}`);
  const { x, y, z } = anchor.position;
  const direction = (anchor.userData.direction as Vector3 | undefined) ?? FORWARD;
  // A câmera sem rotação olha para -Z: o yaw leva -Z até a direção horizontal do anchor.
  return createBody(frame, x, y, z, Math.atan2(-direction.x, -direction.z) + 0); // + 0 normaliza -0
}

/** O que leva o corpo de um quadro ao outro. */
export interface Walk {
  /** Instante do quadro, no relógio do mar, e o tempo desde o anterior, em segundos. */
  readonly t: number;
  readonly dt: number;
  readonly input: BodyInput;
  readonly look: Look;
  readonly around: Surroundings;
  /** Recebe cada passo do corpo: é por ele que a vida anda. */
  readonly each?: (step: Step, t: number) => void;
}

/**
 * Câmera nos olhos do jogador, onde quer que ele esteja. Num navio, posição e olhar são os do espaço dele, e
 * acompanham marcha e balanço; no mundo, o corpo fica a prumo. Passar de um a outro não move os olhos.
 */
export class FirstPersonCamera {
  private sim: BodySim | null = null;
  private around: Surroundings | null = null;
  private t = 0;
  /** Atraso da altura dos olhos ao vencer um degrau de uma vez, em metros. */
  private lag = 0;
  /** O mesmo para o empurrão do costado em quem pula rente a ele, no mundo. */
  private readonly shove = new Vector3();

  constructor(private readonly camera: PerspectiveCamera) {}

  get body(): Body | null {
    return this.sim?.body ?? null;
  }

  /** Olhos do jogador, sem o atraso dos degraus, e direção do olhar, no espaço em que ele está. */
  get sight(): { eye: Vec3; look: Vec3 } | null {
    return this.sim && { eye: this.sim.eye(this.t), look: lookDirection(this.sim.body.yaw, this.sim.body.pitch) };
  }

  /** Pés do jogador no espaço em que ele está. */
  get feet(): Vec3 | null {
    return this.sim?.feet(this.t) ?? null;
  }

  /** Olhos no mundo, sem o que a tela acrescenta (degraus, água, tremor). */
  get eye(): Vec3 | null {
    return this.sim && this.around && this.sim.eyeInWorld(this.t, this.around);
  }

  /** Leva os pés do jogador a um ponto do espaço em que ele está, sem mexer no olhar. */
  stand({ x, y, z }: Vec3): void {
    if (!this.sim) return;
    const { frame, yaw, pitch, jumpHeld } = this.sim.body;
    this.sim.teleport({ ...createBody(frame, x, y, z, yaw), pitch, jumpHeld });
  }

  /** Põe o corpo em qualquer lugar, sem mostrar o caminho. */
  place(body: Body, t: number): void {
    this.sim = new BodySim(body, t);
    this.t = t;
    this.lag = 0;
    this.shove.set(0, 0, 0);
  }

  /** Leva o corpo e a câmera até o instante do quadro, com os navios de `around` já nesse instante. Devolve o que o corpo tocou. */
  update({ t, dt, input, look, around, each }: Walk): Contact[] {
    const { sim } = this;
    if (!sim) return [];
    const [before, was, span] = [sim.feet(this.t), sim.body, t - this.t];
    sim.look(look.yaw, look.pitch);
    const contacts = sim.update(t, input, around, each);
    this.t = t;
    this.around = around;

    const { body } = sim;
    const now = sim.feet(t);
    const rise = now.y - before.y;
    if (was.grounded && body.grounded && was.frame === body.frame && Math.abs(rise) > STEP_JUMP) this.lag = MathUtils.clamp(this.lag - rise, -STEP_HEIGHT, STEP_HEIGHT);
    if (was.frame === WORLD.id && body.frame === WORLD.id && was.mode === 'air') {
      const moved = (from: number, to: number, v0: number, v1: number) => to - from - ((v0 + v1) / 2) * span;
      _pushed.set(moved(before.x, now.x, was.vx, body.vx), moved(before.y, now.y, was.vy, body.vy), moved(before.z, now.z, was.vz, body.vz));
      if (_pushed.length() > SHOVE[0] && _pushed.length() < SHOVE[1]) this.shove.sub(_pushed);
    }
    this.shove.multiplyScalar(Math.exp(-STEP_CATCH_UP * dt));
    this.lag *= Math.exp(-STEP_CATCH_UP * dt);

    const pose = (around.hosts?.find(({ frame }) => frame.id === body.frame)?.frame ?? WORLD).poseAt(t);
    const eye = sim.eye(t);
    const at = toWorld(pose, { ...eye, y: eye.y + this.lag });
    this.camera.position.set(at.x, at.y, at.z).add(this.shove);
    _frame.setFromEuler(_euler.set(pose.pitch, -pose.heading, pose.roll));
    // A proa fica em -Z, como a direção da câmera sem rotação.
    this.camera.quaternion.copy(_frame).multiply(_look.setFromEuler(_euler.set(body.pitch, body.yaw, body.tilt)));
    return contacts;
  }
}
