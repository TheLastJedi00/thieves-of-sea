import { Quaternion, Vector3, type PerspectiveCamera } from 'three';
import type { Cannon } from '../combat/cannon';
import { startGuide, stepGuide, type Guide } from '../combat/gun-guide';
import { clamp, lerp, smoothstep } from '../core/math';
import { NO_LOOK, type InputActions } from '../input/actions';
import { direction } from '../items/crew';
import { BREECH, cannonFrame, TRAVERSE_PIVOT, TRUNNION, type CannonPlace, type CannonPose } from '../ships/cannon-geometry';
import { FIRST_PERSON_FOV } from './first-person';
import type { Vessel } from './vessel';

/** Tempo para ir dos olhos ao canhão, e para voltar, em segundos. */
export const GUN_TIME = 0.35;
/** Campo de visão vertical atrás do canhão, em graus: mais aberto que o dos olhos, para caber o tubo logo abaixo e o mar adiante. */
export const GUN_FOV = 90;
/** Parte do recuo do canhão que a câmera sente. */
const RECOIL_SHARE = 0.25;
/** Menor altura acima das ondas, em metros: a da portinhola fica a menos de 1 m da linha d'água. */
export const WATER_GAP = 0.35;

/** De onde se vê um canhão. Distâncias em metros, ângulos em radianos. */
interface Seat {
  /** Ao longo do tubo a partir do costado, positivo para fora, num canhão desta escala. */
  readonly along: (scale: number) => number;
  /** Acima do eixo do tubo. */
  readonly up: number;
  /** Quanto se olha abaixo do rumo do tiro, com o tubo na horizontal. */
  readonly tilt: number;
  /** Parte da inclinação do tubo que a câmera acompanha. */
  readonly follow: number;
}
/** No convés: atrás da culatra e acima da amurada. */
const DECK: Seat = { along: (scale) => BREECH * scale - 0.55, up: 0.82, tilt: 0.23, follow: 0.85 };
/** Na bateria do porão: do lado de fora, entre a tampa erguida da portinhola e a boca do tubo. */
const PORT: Seat = { along: () => 0.35, up: 0.36, tilt: 0.3, follow: 0.85 };
const seatOf = (outside: boolean): Seat => (outside ? PORT : DECK);

const OUT = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2);
const RIGHT = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);

/** Lugar e giro da câmera de um canhão, no espaço do navio. `outside`: os que atiram por portinholas. */
export function gunView(place: CannonPlace, { yaw, pitch, recoil }: CannonPose, outside: boolean): { position: Vector3; look: Quaternion } {
  const { along, up, tilt, follow } = seatOf(outside);
  const trunnion = TRUNNION * place.scale;
  const lean = pitch * follow;
  const turn = new Quaternion().setFromAxisAngle(UP, -yaw);
  const position = new Vector3(along(place.scale) - trunnion, up, 0).applyAxisAngle(new Vector3(0, 0, 1), lean);
  position.x += trunnion - TRAVERSE_PIVOT - recoil * RECOIL_SHARE;
  position.applyQuaternion(turn).x += TRAVERSE_PIVOT;
  const frame = cannonFrame(place);
  position.applyMatrix4(frame);
  const look = new Quaternion().setFromRotationMatrix(frame).multiply(turn).multiply(OUT).multiply(new Quaternion().setFromAxisAngle(RIGHT, lean - tilt));
  return { position, look };
}

/** Altura do rumo do tiro na tela, de 0 (no centro) a 1 (no alto). */
export function boreOnScreen(pitch: number, outside: boolean): number {
  const { tilt, follow } = seatOf(outside);
  return Math.tan(tilt + pitch * (1 - follow)) / Math.tan((GUN_FOV * Math.PI) / 360);
}

/** O que a câmera lê do navio do jogador. */
export interface Battery {
  readonly object: Vessel['object'];
  readonly config: { readonly cannons: Pick<Vessel['config']['cannons'], 'style'> };
  readonly data: { readonly guns: readonly CannonPlace[]; readonly traverse: number; readonly parts: Pick<Vessel['data']['parts'], 'gunPose'> };
  readonly gear: { readonly cannons: readonly Cannon[] };
}

const _at = new Vector3();
const _look = new Quaternion();

/**
 * Leva a câmera dos olhos ao canhão assumido, em terceira pessoa, e de volta. Parte da câmera em primeira pessoa já
 * posta no quadro, como a `ReadingCamera`, e diz como o olhar guia o canhão.
 */
export class GunCamera {
  private progress = 0;
  /** O último canhão assumido: é dele que se volta aos olhos. */
  private gun: number | null = null;
  private port = false;
  private guide: { readonly gun: number; readonly state: Guide } | null = null;

  /** `hud` recebe em `--bore` a altura da mira, que marca o rumo do tiro. */
  constructor(private readonly camera: PerspectiveCamera, private readonly hud: { setProperty(name: string, value: string): void }) {}

  /** Quanto a câmera já saiu dos olhos, de 0 a 1. */
  get amount(): number {
    return smoothstep(0, 1, this.progress);
  }

  /** A câmera já atravessou o costado: o que se vê é o lado de fora, com o corpo ainda no porão. */
  get outside(): boolean {
    return this.port && this.progress > 0.5;
  }

  /** O que chega às mãos atrás do canhão `gun`: o olhar vira movimento da mira, e não gira a cabeça. */
  steer(input: InputActions, { gear, data }: Battery, gun: number | null, t: number, dt: number): InputActions {
    if (gun === null) {
      this.guide = null;
      return input;
    }
    const { look, move } = input;
    const cannon = gear.cannons[gun];
    const keys = { yaw: direction(move.x), pitch: direction(move.y) };
    const before = this.guide?.gun === gun ? this.guide.state : startGuide(cannon, data.traverse, t);
    const state = stepGuide(before, cannon, data.traverse, { turn: { yaw: -look.yaw, pitch: look.pitch }, manual: keys.yaw || keys.pitch ? keys : null, t, dt });
    this.guide = { gun, state };
    return { ...input, look: NO_LOOK, move: { x: state.dirs.yaw, y: state.dirs.pitch } };
  }

  /** Chamar com a câmera nos olhos e o navio já no lugar do quadro. */
  update(ship: Battery, gun: number | null, waterAt: (x: number, z: number, t: number) => number, t: number, dt: number): void {
    if (gun === null && this.progress === 0) return;
    if (gun !== null) this.gun = gun;
    this.progress = clamp(this.progress + ((gun === null ? -1 : 1) * dt) / GUN_TIME, 0, 1);
    const { camera, amount } = this;
    this.port = ship.config.cannons.style === 'port';
    const pose = ship.data.parts.gunPose(ship.gear.cannons[this.gun!], t);
    const { position, look } = gunView(ship.data.guns[this.gun!], pose, this.port);
    ship.object.localToWorld(_at.copy(position));
    if (this.port) _at.y = Math.max(_at.y, waterAt(_at.x, _at.z, t) + WATER_GAP);
    camera.position.lerp(_at, amount);
    camera.quaternion.slerp(ship.object.getWorldQuaternion(_look).multiply(look), amount);
    this.show(lerp(FIRST_PERSON_FOV, GUN_FOV, amount), boreOnScreen(pose.pitch, this.port) * amount);
  }

  /** Volta já aos olhos do jogador (troca de navio). */
  reset(): void {
    this.guide = null;
    if (this.progress === 0) return;
    this.progress = 0;
    this.show(FIRST_PERSON_FOV, 0);
  }

  private show(fov: number, bore: number): void {
    this.hud.setProperty('--bore', `${(-50 * bore).toFixed(2)}%`);
    if (this.camera.fov === fov) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }
}
