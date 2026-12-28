import { Euler, MathUtils, Quaternion, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import type { Look, Move } from '../input/actions';
import { STEP_HEIGHT, type Vec3 } from '../player/nav';
import { PlayerSim, createPlayer, type PlayerState } from '../player/player';
import { lookDirection } from '../player/targeting';
import type { ShipUserData } from '../ships/build-ship';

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

const _shipQuaternion = new Quaternion();
const _look = new Quaternion();
const _euler = new Euler(0, 0, 0, 'YXZ');
const FORWARD = new Vector3(0, 0, -1);

/**
 * Câmera nos olhos do jogador, que anda pelo navio e é levado por ele: posição e olhar ficam no
 * espaço do navio e acompanham o balanço (rolagem e arfagem).
 */
export class FirstPersonCamera {
  private ship: Object3D | null = null;
  private sim: PlayerSim | null = null;
  /** Atraso da altura dos olhos ao vencer um degrau de uma vez, em metros. */
  private lag = 0;

  constructor(private readonly camera: PerspectiveCamera) {}

  get state(): PlayerState | null {
    return this.sim?.state ?? null;
  }

  /** Olhos do jogador, sem o atraso dos degraus, e direção do olhar, no espaço do navio. */
  get sight(): { eye: Vec3; look: Vec3 } | null {
    return this.sim && { eye: this.sim.eye(), look: lookDirection(this.sim.state.yaw, this.sim.state.pitch) };
  }

  /** Leva os pés do jogador a um ponto do navio, sem mexer no olhar. */
  stand({ x, y, z }: Vec3): void {
    if (!this.sim) return;
    const { yaw, pitch } = this.sim.state;
    this.sim.teleport({ ...createPlayer(x, y, z, yaw), pitch });
  }

  /** Pés do jogador no espaço do navio. */
  get feet(): Vec3 | null {
    return this.sim?.position() ?? null;
  }

  /** Põe o jogador num ponto de partida do navio, olhando na direção do anchor ou para a proa. */
  start(ship: Object3D, view: FirstPersonView): void {
    const { anchor: name } = FIRST_PERSON_VIEWS.find(({ id }) => id === view)!;
    const anchor = ship.getObjectByName(name);
    if (!anchor) throw new Error(`${ship.name} não tem o ponto de partida ${view}`);
    const { x, y, z } = anchor.position;
    const direction = (anchor.userData.direction as Vector3 | undefined) ?? FORWARD;
    // A câmera sem rotação olha para -Z: o yaw leva -Z até a direção horizontal do anchor.
    const player = createPlayer(x, y, z, Math.atan2(-direction.x, -direction.z) + 0); // + 0 normaliza -0
    this.ship = ship;
    this.sim = new PlayerSim((ship.userData as ShipUserData).nav, player);
    this.lag = 0;
  }

  update(dt: number, { move, look }: { readonly move: Move; readonly look: Look }): void {
    const { ship, sim } = this;
    if (!ship || !sim) return;
    const before = sim.position().y;
    const wasGrounded = sim.state.grounded;
    sim.look(look.yaw, look.pitch);
    sim.update(dt, { moveX: move.x, moveY: move.y });

    const eye = sim.eye();
    const rise = sim.position().y - before;
    if (wasGrounded && sim.state.grounded && Math.abs(rise) > STEP_JUMP) this.lag = MathUtils.clamp(this.lag - rise, -STEP_HEIGHT, STEP_HEIGHT);
    this.lag *= Math.exp(-STEP_CATCH_UP * dt);

    ship.updateMatrixWorld(true);
    this.camera.position.set(eye.x, eye.y + this.lag, eye.z);
    ship.localToWorld(this.camera.position);
    ship.getWorldQuaternion(_shipQuaternion);
    _euler.set(sim.state.pitch, sim.state.yaw, 0);
    // A proa do navio fica em -Z, como a direção da câmera sem rotação.
    this.camera.quaternion.copy(_shipQuaternion).multiply(_look.setFromEuler(_euler));
  }
}
